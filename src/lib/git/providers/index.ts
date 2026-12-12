import { bitbucketProvider } from './bitbucket'
import { giteaProvider } from './gitea'
import { githubProvider } from './github'
import { gitlabProvider } from './gitlab'
import { GitProviderError, type GitProvider, type ProviderConfig, type ProviderKind } from './types'

export * from './types'

export interface ProviderInfo { kind: ProviderKind; label: string; repoHint: string; tokenLabel: string; tokenHint: string; selfHosted: 'optional' | 'recommended' | 'none'; serverPlaceholder?: string; note?: string }

export const PROVIDERS: ProviderInfo[] = [
  { kind: 'github', label: 'GitHub', repoHint: 'owner/name', tokenLabel: 'Personal access token', tokenHint: 'Fine-grained, Contents: read & write', selfHosted: 'optional', serverPlaceholder: 'https://github.example.com (Enterprise only)' },
  { kind: 'gitlab', label: 'GitLab', repoHint: 'group/project (subgroups allowed)', tokenLabel: 'Access token', tokenHint: 'Personal/project token with the api scope', selfHosted: 'optional', serverPlaceholder: 'https://gitlab.example.com (blank = gitlab.com)' },
  { kind: 'gitea', label: 'Gitea / Forgejo', repoHint: 'owner/name', tokenLabel: 'Access token', tokenHint: 'Scope: repository (write)', selfHosted: 'recommended', serverPlaceholder: 'https://git.example.com (blank = gitea.com)', note: 'Needs Gitea 1.20+ or Forgejo for atomic multi-file commits.' },
  { kind: 'bitbucket', label: 'Bitbucket Cloud', repoHint: 'workspace/repo', tokenLabel: 'Access token / app password', tokenHint: 'Repositories: read & write', selfHosted: 'none', note: 'Bitbucket’s API may block browser requests (CORS); the Chrome extension is the reliable way to use it.' },
]
export const providerInfo = (k: ProviderKind) => PROVIDERS.find((p) => p.kind === k)!

/** "owner/name" or a pasted web URL → path segments. GitLab keeps every segment (subgroups); others take the first two. */
export function parseRepo(kind: ProviderKind, input: string): string[] | null {
  let s = input.trim()
  if (/^https?:\/\//i.test(s)) { try { s = new URL(s).pathname } catch { return null } }
  s = s.replace(/^\/+|\/+$/g, '').replace(/\.git$/, '')
  if (kind === 'gitlab') s = s.split('/-/')[0]
  const parts = s.split('/').filter(Boolean)
  if (!parts.every((p) => /^[\w.-]+$/.test(p))) return null
  if (kind === 'gitlab') return parts.length >= 2 ? parts : null
  return parts.length >= 2 ? parts.slice(0, 2) : null
}

export function createProvider(c: ProviderConfig, opts: { allowAnonymous?: boolean } = {}): GitProvider {
  const info = providerInfo(c.kind)
  const parts = parseRepo(c.kind, c.repo)
  if (!parts) throw new GitProviderError(`Enter the repository as ${info.repoHint}.`)
  if (!opts.allowAnonymous && !c.token.trim()) throw new GitProviderError(`Paste a ${info.label} token first.`)
  if (c.baseUrl?.trim() && !/^https?:\/\//i.test(c.baseUrl.trim())) throw new GitProviderError('The server address must start with https:// (or http://).')
  const cfg = { ...c, token: c.token.trim(), branch: c.branch.trim() || 'main' }
  switch (c.kind) {
    case 'github': return githubProvider(cfg, parts[0], parts[1])
    case 'gitlab': return gitlabProvider(cfg, parts.join('/'))
    case 'gitea': return giteaProvider(cfg, parts[0], parts[1])
    case 'bitbucket': return bitbucketProvider(cfg, parts[0], parts[1])
  }
}
