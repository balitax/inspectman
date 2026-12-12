import type { Files } from '../format'

export type ProviderKind = 'github' | 'gitlab' | 'gitea' | 'bitbucket'

export interface ProviderConfig {
  kind: ProviderKind
  /** github/gitea: owner/name · gitlab: group/sub/project · bitbucket: workspace/repo (a pasted web URL also works) */
  repo: string
  branch: string
  token: string
  /** Self-hosted server (GitLab, Gitea/Forgejo, GitHub Enterprise). Empty = the public instance. */
  baseUrl?: string
  /** Bitbucket app-password login. Empty = token is used as a Bearer (repository/workspace access token). */
  username?: string
}

export interface Head { sha: string; treeSha?: string }

export interface CommitChange {
  put: Files
  remove: string[]
  message: string
  /** Remote files that already exist (path → provider ref, e.g. blob sha). Lets providers tell create from update. */
  existing: Record<string, string>
}

export interface GitProvider {
  kind: ProviderKind
  label: string
  whoAmI(): Promise<string>
  /** Repository default branch (used when importing a URL without an explicit branch). */
  getDefaultBranch?(): Promise<string>
  getHead(): Promise<Head>
  /** All `.json` files (path → opaque ref) under `prefix` at `head`. Missing folder = {}. */
  listJson(head: Head, prefix: string): Promise<Record<string, string>>
  readFiles(head: Head, refs: Record<string, string>): Promise<Files>
  /** One atomic commit on top of `head`; throws ConflictError instead of overwriting newer work. */
  commit(head: Head, change: CommitChange): Promise<string>
}

export class GitProviderError extends Error {
  constructor(message: string, public status = 0) { super(message) }
}
export class ConflictError extends GitProviderError {}

export const BRANCH_MOVED = 'The branch changed on the server while pushing. Pull first, then push again.'
