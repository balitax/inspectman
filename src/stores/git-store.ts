import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface GitState {
  /** "owner/name" or a github.com URL */
  repo: string
  branch: string
  /** Folder inside the repo that holds collections ("" = repo root) */
  base: string
  includeEnvironments: boolean
  /** Fine-grained token with Contents: read & write on the repo. Stored in this browser only. */
  token: string
  rememberToken: boolean
  /** Commit seen at the last successful pull/push, per collection id */
  synced: Record<string, { sha: string; at: number }>
  set: (patch: Partial<Pick<GitState, 'repo' | 'branch' | 'base' | 'includeEnvironments' | 'token' | 'rememberToken'>>) => void
  markSynced: (collectionId: string, sha: string) => void
}

export const useGitStore = create<GitState>()(persist(
  (set) => ({
    repo: '', branch: 'main', base: '', includeEnvironments: true, token: '', rememberToken: true, synced: {},
    set: (patch) => set(patch),
    markSynced: (id, sha) => set((s) => ({ synced: { ...s.synced, [id]: { sha, at: Date.now() } } })),
  }),
  {
    name: 'inspectly:git',
    version: 1,
    partialize: (s) => ({ repo: s.repo, branch: s.branch, base: s.base, includeEnvironments: s.includeEnvironments, rememberToken: s.rememberToken, token: s.rememberToken ? s.token : '', synced: s.synced }),
  },
))
