import type { Files } from './format'

/** Tiny GitHub REST client (Git Data API), enough to read a folder and push one atomic commit. No dependencies. */

export interface GhTarget { owner: string; repo: string; branch: string; token: string }

export class GitHubError extends Error {
  constructor(message: string, public status = 0) { super(message) }
}

export function parseRepo(input: string): { owner: string; repo: string } | null {
  const m = input.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\/+$/, '').replace(/\.git$/, '').match(/^([\w.-]+)\/([\w.-]+)$/)
  return m ? { owner: m[1], repo: m[2] } : null
}

const API = 'https://api.github.com'

async function call<T>(t: Pick<GhTarget, 'token'>, path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(API + path, {
      method: init.method ?? (init.json ? 'POST' : 'GET'),
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${t.token}`, 'X-GitHub-Api-Version': '2022-11-28', ...(init.json ? { 'Content-Type': 'application/json' } : {}) },
      body: init.json ? JSON.stringify(init.json) : undefined,
      cache: 'no-store',
    })
  } catch {
    throw new GitHubError('Could not reach api.github.com. Check your connection.')
  }
  if (res.ok) return (res.status === 204 ? null : await res.json()) as T
  let msg = ''
  try { msg = ((await res.json()) as { message?: string }).message ?? '' } catch { /* not json */ }
  if (res.status === 401) throw new GitHubError('GitHub rejected the token (401). Check it is valid and not expired.', 401)
  if (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0') throw new GitHubError('GitHub rate limit reached. Try again later.', 403)
  if (res.status === 403) throw new GitHubError(`GitHub denied access (403)${msg ? `: ${msg}` : ''}. The token needs “Contents: Read and write” on this repository.`, 403)
  if (res.status === 404) throw new GitHubError('Not found (404). Check the repository and branch names, and that the token can access this repository.', 404)
  throw new GitHubError(`GitHub error ${res.status}${msg ? `: ${msg}` : ''}`, res.status)
}

const repoPath = (t: GhTarget) => `/repos/${t.owner}/${t.repo}`

export async function whoAmI(token: string): Promise<string> {
  return (await call<{ login: string }>({ token }, '/user')).login
}

export interface Head { sha: string; treeSha: string }

export async function getHead(t: GhTarget): Promise<Head> {
  try {
    const b = await call<{ commit: { sha: string; commit: { tree: { sha: string } } } }>(t, `${repoPath(t)}/branches/${encodeURIComponent(t.branch)}`)
    return { sha: b.commit.sha, treeSha: b.commit.commit.tree.sha }
  } catch (e) {
    if (e instanceof GitHubError && e.status === 404) throw new GitHubError(`Branch “${t.branch}” was not found in ${t.owner}/${t.repo}. Create it first (an empty repository needs one initial commit).`, 404)
    throw e
  }
}

interface TreeEntry { path: string; type: string; sha: string }

/** All `.json` files (path → blob sha) under `prefix` at the given tree. */
export async function listJson(t: GhTarget, head: Head, prefix: string): Promise<Record<string, string>> {
  const tree = await call<{ tree: TreeEntry[]; truncated: boolean }>(t, `${repoPath(t)}/git/trees/${head.treeSha}?recursive=1`)
  if (tree.truncated) throw new GitHubError('The repository is too large to list in one request. Use a smaller repo or a dedicated one for collections.')
  const out: Record<string, string> = {}
  const p = prefix ? prefix.replace(/\/$/, '') + '/' : ''
  for (const e of tree.tree) if (e.type === 'blob' && e.path.startsWith(p) && e.path.endsWith('.json')) out[e.path] = e.sha
  return out
}

const decode = (b64: string) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\n/g, '')), (c) => c.charCodeAt(0)))

/** Downloads blobs (limited concurrency). Keys are the full repo paths. */
export async function readBlobs(t: GhTarget, shas: Record<string, string>, concurrency = 6): Promise<Files> {
  const out: Files = {}
  const entries = Object.entries(shas)
  let i = 0
  await Promise.all(Array.from({ length: Math.min(concurrency, entries.length) }, async () => {
    while (i < entries.length) {
      const [path, sha] = entries[i++]
      const b = await call<{ content: string; encoding: string }>(t, `${repoPath(t)}/git/blobs/${sha}`)
      out[path] = b.encoding === 'base64' ? decode(b.content) : b.content
    }
  }))
  return out
}

export class ConflictError extends GitHubError {}

/**
 * One atomic commit on top of `head`: writes `put`, deletes `remove`. Fast-forward only — if the branch moved
 * in the meantime GitHub refuses and we raise ConflictError instead of overwriting anything.
 */
export async function commitFiles(t: GhTarget, head: Head, change: { put: Files; remove: string[]; message: string }): Promise<string> {
  const entries = [
    ...Object.entries(change.put).map(([path, content]) => ({ path, mode: '100644', type: 'blob', content })),
    ...change.remove.map((path) => ({ path, mode: '100644', type: 'blob', sha: null })),
  ]
  if (!entries.length) return head.sha
  const tree = await call<{ sha: string }>(t, `${repoPath(t)}/git/trees`, { json: { base_tree: head.treeSha, tree: entries } })
  const commit = await call<{ sha: string }>(t, `${repoPath(t)}/git/commits`, { json: { message: change.message, tree: tree.sha, parents: [head.sha] } })
  try {
    await call(t, `${repoPath(t)}/git/refs/heads/${encodeURIComponent(t.branch).replace(/%2F/g, '/')}`, { method: 'PATCH', json: { sha: commit.sha, force: false } })
  } catch (e) {
    if (e instanceof GitHubError && e.status === 422) throw new ConflictError('The branch changed on GitHub while pushing. Pull first, then push again.', 422)
    throw e
  }
  return commit.sha
}
