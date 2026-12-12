import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { ProviderKind } from '@/lib/git/providers/types'

/** Where a collection was last synced to. The sidebar status badges use this. */
export interface SyncLink {
  provider: ProviderKind
  baseUrl: string
  username: string
  repo: string
  branch: string
  base: string
  includeEnvironments: boolean
  /** Exact repository-relative collection directory (set when the collection was imported from Git). */
  dir?: string
}

interface GitState {
  /** Check the remote for new commits in the background (only for collections that were synced before) */
  watchRemote: boolean
  links: Record<string, SyncLink>
  provider: ProviderKind
  /** Self-hosted server address (GitLab, Gitea/Forgejo, GitHub Enterprise). Empty = public instance. */
  baseUrl: string
  /** Bitbucket app-password username (empty = token is a Bearer access token) */
  username: string
  /** "owner/name" or a github.com URL */
  repo: string
  branch: string
  /** Folder inside the repo that holds collections ("" = repo root) */
  base: string
  includeEnvironments: boolean
  /** Fine-grained token with Contents: read & write on the repo. Stored in this browser only. */
  /** One token per provider (they are not interchangeable) */
  tokens: Record<ProviderKind, string>
  rememberToken: boolean
  /** Commit seen at the last successful pull/push, per collection id */
  synced: Record<string, { sha: string; at: number; /** path → hash of each file at the last sync */ hashes?: Record<string, string> }>
  setToken: (kind: ProviderKind, token: string) => void
  set: (patch: Partial<Pick<GitState, 'provider' | 'baseUrl' | 'username' | 'repo' | 'branch' | 'base' | 'includeEnvironments' | 'rememberToken' | 'watchRemote'>>) => void
  markSynced: (collectionId: string, link: SyncLink, key: string, sha: string, hashes?: Record<string, string>) => void
}

export const useGitStore = create<GitState>()(persist(
  (set) => ({
    watchRemote: true, links: {}, provider: 'github', baseUrl: '', username: '', repo: '', branch: 'main', base: '', includeEnvironments: true, tokens: { github: '', gitlab: '', gitea: '', bitbucket: '' }, rememberToken: true, synced: {},
    set: (patch) => set(patch),
    setToken: (kind, token) => set((st) => ({ tokens: { ...st.tokens, [kind]: token } })),
    markSynced: (id, link, key, sha, hashes) => set((s) => ({ links: { ...s.links, [id]: link }, synced: { ...s.synced, [key]: { sha, at: Date.now(), hashes: hashes ?? s.synced[key]?.hashes } } })),
  }),
  {
    name: 'inspectly:git',
    version: 4,
    migrate: (old, version) => {
      const o = migrateGitState(old, version) as Record<string, unknown>
      // v4: imported links must not push this machine's unrelated environments on the first sync.
      if (version < 4 && o.links && typeof o.links === 'object') {
        for (const link of Object.values(o.links as Record<string, SyncLink>)) if (link?.dir) link.includeEnvironments = false
      }
      return o as never
    },
    partialize: (s) => ({ watchRemote: s.watchRemote, links: s.links, provider: s.provider, baseUrl: s.baseUrl, username: s.username, repo: s.repo, branch: s.branch, base: s.base, includeEnvironments: s.includeEnvironments, rememberToken: s.rememberToken, tokens: s.rememberToken ? s.tokens : { github: '', gitlab: '', gitea: '', bitbucket: '' }, synced: s.synced }),
  },
))

/** Key under which the last-sync snapshot of a collection is stored (valid only for the same repo/branch/folder). */
export const syncKey = (collectionId: string, l: SyncLink) =>
  `${collectionId}|${l.provider}|${l.baseUrl.trim()}|${l.repo.trim()}|${l.branch.trim() || 'main'}|${l.base.trim()}|${(l.dir ?? '').trim()}|${l.includeEnvironments}`

/**
 * Upgrades persisted state. Only v1 (a single `token`) needs conversion; v2+ already has per-provider `tokens`,
 * which must be kept as they are.
 */
export function migrateGitState(old: unknown, version: number): Record<string, unknown> {
  const o = (old ?? {}) as { token?: string; tokens?: Record<string, string> } & Record<string, unknown>
  if (version < 2) {
    const { token, ...rest } = o
    return { ...rest, tokens: { github: token ?? '', gitlab: '', gitea: '', bitbucket: '' } }
  }
  return o
}
