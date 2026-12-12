import { isDesktop } from '@/lib/env'
import type { Collection, Environment } from '@/types/workspace'
import { COLLECTION_FILE, ENV_SUFFIX, REQUEST_SUFFIX, filesToCollection, filesToEnvironments, findCollectionDirs, type Files } from './format'
import { gitImportDesktop } from './desktop'
import { createProvider, providerInfo, type ProviderKind } from './providers'
import type { GitProvider } from './providers/types'
import { hashText } from './sync'
import type { SyncLink } from '@/stores/git-store'

/**
 * Import a collection from a Git repository URL.
 *
 * GitHub, GitLab, Gitea/Forgejo and Bitbucket are read through their REST API, so an HTTPS or SSH URL works in
 * the web app and the extension too. Any other URL (including real SSH transport) needs the desktop app, where
 * the system `git` clone is used.
 */

export type ImportProvider = ProviderKind | 'generic'
export type ProviderChoice = ImportProvider | 'auto'

export class GitImportError extends Error {}

export interface GitUrlInfo {
  /** Normalized input (no credentials). */
  input: string
  transport: 'https' | 'ssh'
  /** HTTPS base for self-hosted providers; undefined for the public instance. */
  baseUrl?: string
  provider: ImportProvider
  /** Repository path, e.g. owner/name or group/sub/project (no .git). */
  repo: string
  /** Branch from #branch, ?ref=, /tree/ or /src/. */
  branch?: string
  /** Token embedded in an HTTPS URL (never displayed). */
  token?: string
  /** Bitbucket app-password username embedded in an HTTPS URL. */
  username?: string
}

export interface ImportedCollection {
  dir: string
  collection: Collection
  environments: Environment[]
}

export interface RemoteImport {
  headSha: string
  url: GitUrlInfo
  branch: string
  files: Files
  collections: ImportedCollection[]
}

const PUBLIC_HOSTS = new Set(['github.com', 'gitlab.com', 'gitea.com', 'codeberg.org', 'bitbucket.org', 'bitbucket.com'])
const HTTP = /^https?:\/\//i
const SSH_SCHEME = /^(?:ssh|git\+ssh):\/\//i

const decode = (s: string) => { try { return decodeURIComponent(s) } catch { return s } }
const cleanPath = (p: string) => decode(p).replace(/^\/+|\/+$/g, '')
const withoutGit = (p: string) => p.replace(/\.git$/i, '')

function detectProvider(host: string): ImportProvider {
  const h = host.toLowerCase()
  if (h === 'github.com' || h.startsWith('github.')) return 'github'
  if (h === 'gitlab.com' || h.includes('gitlab')) return 'gitlab'
  if (h === 'gitea.com' || h === 'codeberg.org' || h.includes('gitea') || h.includes('forgejo')) return 'gitea'
  if (h === 'bitbucket.org' || h === 'bitbucket.com') return 'bitbucket'
  return 'generic'
}

/** A provider API base for self-hosted installations, or undefined for the public instance. */
function apiBase(provider: ImportProvider, host: string, port: string, ssh: boolean): string | undefined {
  // Gitea's adapter defaults to gitea.com; Codeberg is a different public instance.
  if (provider === 'gitea' && host.toLowerCase() === 'codeberg.org') return 'https://codeberg.org'
  if (provider === 'generic' || provider === 'bitbucket' || PUBLIC_HOSTS.has(host.toLowerCase())) return undefined
  // An SSH port (often 2222) is not the web/API port; self-hosted APIs live on 443 unless the URL is HTTPS.
  return `https://${host}${!ssh && port ? `:${port}` : ''}`
}

/** Splits a web URL path into the repository path and an optional branch (tree/src/blob URLs). */
function splitRepoPath(path: string, provider: ImportProvider): { repo: string; full: string; branch?: string } {
  let p = cleanPath(path)
  let branch: string | undefined
  if (provider === 'gitlab') {
    const i = p.indexOf('/-/')
    if (i >= 0) {
      const rest = p.slice(i + 3)
      p = p.slice(0, i)
      const m = rest.match(/^(?:tree|blob)\/(.+)$/)
      if (m) branch = m[1]
    }
  } else {
    const m = p.match(/^(.*?)\/(?:tree|src)\/(.+)$/)
    if (m) { p = m[1]; branch = m[2] }
  }
  p = withoutGit(p)
  const parts = p.split('/').filter(Boolean)
  return { full: parts.join('/'), repo: provider === 'gitlab' ? parts.join('/') : parts.slice(0, 2).join('/'), branch }
}

/** Parses an HTTPS or SSH Git URL. Throws a readable GitImportError for unsupported input. */
export function parseGitUrl(input: string, override: ProviderChoice = 'auto'): GitUrlInfo {
  const raw = input.trim()
  if (!raw) throw new GitImportError('Enter a Git URL first.')
  if (raw.startsWith('-') || /[\u0000-\u001f\u007f]/.test(raw)) throw new GitImportError('That Git URL is not valid.')

  let transport: GitUrlInfo['transport']
  let host: string
  let port = ''
  let path: string
  let httpUser = ''
  let httpPass = ''
  let branchFromScp: string | undefined
  let canonicalBase: string

  if (SSH_SCHEME.test(raw)) {
    const u = new URL(raw.replace(/^git\+ssh:/i, 'ssh:'))
    transport = 'ssh'
    host = u.hostname
    port = u.port
    path = u.pathname
    canonicalBase = `ssh://${u.username ? `${u.username}@` : ''}${u.hostname}${u.port ? `:${u.port}` : ''}`
  } else if (HTTP.test(raw)) {
    const u = new URL(raw)
    transport = 'https'
    host = u.hostname
    port = u.port
    path = u.pathname
    httpUser = decode(u.username)
    httpPass = decode(u.password)
    canonicalBase = `${u.protocol}//${u.host}`
  } else {
    // SCP-like syntax: git@github.com:owner/repo.git (SSH), or host/owner/repo (HTTPS).
    const scp = raw.match(/^(?:([^@\s]+)@)?([^:/\s]+):(.+)$/)
    if (scp) {
      transport = 'ssh'
      host = scp[2]
      let scpPath = scp[3]
      const hash = scpPath.indexOf('#')
      if (hash >= 0) { branchFromScp = decode(scpPath.slice(hash + 1)); scpPath = scpPath.slice(0, hash) }
      path = scpPath
      canonicalBase = `ssh://${scp[1] ? `${scp[1]}@` : ''}${host}`
    } else {
      const u = new URL(`https://${raw}`)
      transport = 'https'
      host = u.hostname
      port = u.port
      path = u.pathname
      canonicalBase = `https://${u.host}`
    }
  }

  const provider = override === 'auto' ? detectProvider(host) : override
  const split = splitRepoPath(path, provider)
  const repo = split.repo
  const canonical = `${canonicalBase}/${provider === 'generic' ? split.full : split.repo}`
  if (!repo || (provider !== 'gitlab' && repo.split('/').length < 2)) {
    throw new GitImportError(`Could not find a repository in “${raw}”. Use a URL like https://github.com/owner/repo.git or git@github.com:owner/repo.git.`)
  }

  let branch = branchFromScp || split.branch
  if (!branch) {
    try {
      const u = new URL(raw.replace(/^git\+ssh:/i, 'ssh:'))
      branch = u.hash ? decode(u.hash.slice(1)) : undefined
      branch ||= u.searchParams.get('ref') || u.searchParams.get('branch') || undefined
    } catch { /* scp-like URL: no query string */ }
  }

  // Credentials in an HTTPS URL: user:token (Bitbucket app password) or token@host (GitHub/GitLab).
  const token = httpPass || httpUser || undefined
  const username = httpPass ? httpUser : undefined

  return {
    input: canonical,
    transport,
    baseUrl: apiBase(provider, host, port, transport === 'ssh'),
    provider,
    repo,
    branch,
    token,
    username,
  }
}

/** Only the collection format files are read; package.json and other JSON in the repository are ignored. */
export function filterImportFiles(refs: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(refs).filter(([p]) => p === COLLECTION_FILE || p.endsWith('/' + COLLECTION_FILE) || p.endsWith(REQUEST_SUFFIX) || p.endsWith(ENV_SUFFIX)))
}

function collectionsFromFiles(files: Files, headSha: string, url: GitUrlInfo, branch: string): RemoteImport {
  const dirs = findCollectionDirs(files)
  if (!dirs.length) throw new GitImportError(`No Inspectman collection found in ${url.repo}${branch ? ` (${branch})` : ''}. Expected ${COLLECTION_FILE} in a folder.`)
  const environments = filesToEnvironments(Object.fromEntries(Object.entries(files).filter(([p]) => p.endsWith(ENV_SUFFIX))))
  const collections = dirs.map((dir) => {
    try {
      return { dir, collection: filesToCollection(files, dir), environments }
    } catch (e) {
      throw new GitImportError(`Could not read “${dir}”: ${e instanceof Error ? e.message : 'invalid collection file'}`)
    }
  })
  return { headSha, url, branch, files, collections }
}

/** Reads every collection from an already connected provider (also the test seam for the API path). */
export async function readRemote(provider: GitProvider, url: GitUrlInfo, branch: string): Promise<RemoteImport> {
  const head = await provider.getHead()
  const refs = filterImportFiles(await provider.listJson(head, ''))
  const files = await provider.readFiles(head, refs)
  return collectionsFromFiles(files, head.sha, url, branch)
}

/** Re-attaches credentials to a URL for `git clone` (the normalized URL intentionally never contains them). */
function cloneUrl(info: GitUrlInfo, token?: string): string {
  // SSH uses the user's agent/keys; a pasted token is not a credential for the SSH transport.
  if (info.transport === 'ssh') return info.input
  const t = token?.trim() || info.token
  if (!t && !info.username) return info.input
  try {
    const u = new URL(info.input)
    if (info.username) { u.username = info.username; u.password = t || '' }
    else if (t) u.username = t
    return u.toString()
  } catch {
    return info.input
  }
}

async function providerFor(info: GitUrlInfo, opts: { token?: string; branch?: string }): Promise<{ provider: GitProvider; branch: string }> {
  const kind = info.provider as ProviderKind
  const config = {
    kind,
    repo: info.repo,
    branch: opts.branch?.trim() || info.branch || 'main',
    token: opts.token?.trim() || info.token || '',
    baseUrl: info.baseUrl,
    username: info.username,
  }
  let provider = createProvider(config, { allowAnonymous: true })
  if (opts.branch?.trim() || info.branch) return { provider, branch: config.branch }
  try {
    const def = await provider.getDefaultBranch?.()
    if (def && def !== config.branch) {
      provider = createProvider({ ...config, branch: def }, { allowAnonymous: true })
      return { provider, branch: def }
    }
    return { provider, branch: def || config.branch }
  } catch {
    // The repository endpoint may be restricted; getHead() below reports the useful error.
    return { provider, branch: config.branch }
  }
}

/** Loads the collection list from a URL without importing anything. */
export async function previewImport(input: string, opts: { token?: string; branch?: string; provider?: ProviderChoice } = {}): Promise<RemoteImport> {
  const info = parseGitUrl(input, opts.provider)
  if (info.provider === 'generic') {
    if (!isDesktop()) {
      throw new GitImportError('This host is not one of the built-in providers. Use the Inspectman desktop app to import from any Git URL (including SSH), or choose the correct provider above.')
    }
    try {
      const remote = await gitImportDesktop(cloneUrl(info, opts.token), opts.branch?.trim() || info.branch)
      return collectionsFromFiles(remote.files, remote.head, info, opts.branch?.trim() || info.branch || remote.branch || 'main')
    } catch (e) {
      throw e instanceof GitImportError ? e : new GitImportError(e instanceof Error ? e.message : 'Could not clone the repository.')
    }
  }
  const { provider, branch } = await providerFor(info, opts)
  try {
    return await readRemote(provider, { ...info, branch }, branch)
  } catch (e) {
    if (e instanceof GitImportError) throw e
    const label = providerInfo(info.provider as ProviderKind).label
    throw new GitImportError(`${label}: ${e instanceof Error ? e.message : 'could not read the repository.'}`)
  }
}

/** Selected collections from a preview. */
export function pickCollections(remote: RemoteImport, dirs: string[]): ImportedCollection[] {
  const wanted = new Set(dirs)
  return remote.collections.filter((c) => wanted.has(c.dir))
}

/** A Sync link that keeps an imported collection pointing at the exact folder it came from. */
export function syncLinkFor(remote: RemoteImport, dir: string): SyncLink | null {
  if (remote.url.provider === 'generic') return null
  const base = dir.includes('/') ? dir.slice(0, dir.lastIndexOf('/')) : ''
  return {
    provider: remote.url.provider,
    baseUrl: remote.url.baseUrl ?? '',
    username: remote.url.username ?? '',
    repo: remote.url.repo,
    branch: remote.branch,
    base,
    // Importing a collection must not push this machine's unrelated environments to the repository.
    includeEnvironments: false,
    dir,
  }
}

/** Hashes of the files a collection owns, so the sidebar shows “in sync” immediately after importing. */
export function importedHashes(remote: RemoteImport, dir: string, base: string, includeEnvironments = true): Record<string, string> {
  const prefix = base.trim() ? base.replace(/^\/+|\/+$/g, '') + '/' : ''
  const collectionPrefix = dir.trim() ? dir.replace(/^\/+|\/+$/g, '') + '/' : ''
  const envPrefix = prefix + 'environments/'
  const nested = findCollectionDirs(remote.files).filter((d) => d && d !== dir)
  return Object.fromEntries(
    Object.entries(remote.files)
      .filter(([p]) => !nested.some((d) => p.startsWith(d + '/')))
      .filter(([p]) => p.startsWith(collectionPrefix) || (includeEnvironments && p.startsWith(envPrefix)))
      .map(([p, text]) => [p, hashText(text)]),
  )
}
