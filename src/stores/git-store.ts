import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { ProviderKind } from '@/lib/git/providers/types'

interface GitState {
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
  set: (patch: Partial<Pick<GitState, 'provider' | 'baseUrl' | 'username' | 'repo' | 'branch' | 'base' | 'includeEnvironments' | 'rememberToken'>>) => void
  markSynced: (collectionId: string, sha: string, hashes?: Record<string, string>) => void
}

export const useGitStore = create<GitState>()(persist(
  (set) => ({
    provider: 'github', baseUrl: '', username: '', repo: '', branch: 'main', base: '', includeEnvironments: true, tokens: { github: '', gitlab: '', gitea: '', bitbucket: '' }, rememberToken: true, synced: {},
    set: (patch) => set(patch),
    setToken: (kind, token) => set((st) => ({ tokens: { ...st.tokens, [kind]: token } })),
    markSynced: (id, sha, hashes) => set((s) => ({ synced: { ...s.synced, [id]: { sha, at: Date.now(), hashes: hashes ?? s.synced[id]?.hashes } } })),
  }),
  {
    name: 'inspectly:git',
    version: 2,
    migrate: (old) => { const o = old as { token?: string } & Record<string, unknown>; return { ...o, tokens: { github: o.token ?? '', gitlab: '', gitea: '', bitbucket: '' } } as never },
    partialize: (s) => ({ provider: s.provider, baseUrl: s.baseUrl, username: s.username, repo: s.repo, branch: s.branch, base: s.base, includeEnvironments: s.includeEnvironments, rememberToken: s.rememberToken, tokens: s.rememberToken ? s.tokens : { github: '', gitlab: '', gitea: '', bitbucket: '' }, synced: s.synced }),
  },
))
