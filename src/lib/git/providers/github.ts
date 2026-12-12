import type { Files } from '../format'
import { http, pool, trimUrl, unb64 } from './http'
import { ConflictError, BRANCH_MOVED, GitProviderError, type CommitChange, type GitProvider, type Head, type ProviderConfig } from './types'

/** GitHub (github.com or GitHub Enterprise Server) via the Git Data API. */
export function githubProvider(c: ProviderConfig, owner: string, repo: string): GitProvider {
  const api = c.baseUrl ? `${trimUrl(c.baseUrl)}/api/v3` : 'https://api.github.com'
  const o = { label: 'GitHub', tokenHelp: 'The token needs “Contents: Read and write” on this repository.' }
  const headers = (json?: boolean) => ({ Accept: 'application/vnd.github+json', ...(c.token ? { Authorization: `Bearer ${c.token}` } : {}), 'X-GitHub-Api-Version': '2022-11-28', ...(json ? { 'Content-Type': 'application/json' } : {}) })
  const r = `${api}/repos/${owner}/${repo}`
  const get = <T>(path: string) => http<T>(o, r + path, { headers: headers() })
  const send = <T>(path: string, method: string, body: unknown) => http<T>(o, r + path, { method, headers: headers(true), body: JSON.stringify(body) })

  return {
    kind: 'github', label: 'GitHub',
    whoAmI: async () => (await http<{ login: string }>(o, `${api}/user`, { headers: headers() })).login,
    getDefaultBranch: async () => (await get<{ default_branch: string }>('')).default_branch,
    async getHead() {
      try {
        const b = await get<{ commit: { sha: string; commit: { tree: { sha: string } } } }>(`/branches/${encodeURIComponent(c.branch)}`)
        return { sha: b.commit.sha, treeSha: b.commit.commit.tree.sha }
      } catch (e) {
        if (e instanceof GitProviderError && e.status === 404) throw new GitProviderError(`Branch “${c.branch}” was not found in ${owner}/${repo}. Create it first (an empty repository needs one initial commit).`, 404)
        throw e
      }
    },
    async listJson(head, prefix) {
      const tree = await get<{ tree: { path: string; type: string; sha: string }[]; truncated: boolean }>(`/git/trees/${head.treeSha}?recursive=1`)
      if (tree.truncated) throw new GitProviderError('The repository is too large to list in one request. Use a smaller repo or a dedicated one for collections.')
      const p = prefix ? prefix.replace(/\/$/, '') + '/' : ''
      const out: Record<string, string> = {}
      for (const e of tree.tree) if (e.type === 'blob' && e.path.startsWith(p) && e.path.endsWith('.json')) out[e.path] = e.sha
      return out
    },
    async readFiles(_h, refs) {
      const out: Files = {}
      await pool(Object.entries(refs), 6, async ([path, sha]) => {
        const b = await get<{ content: string; encoding: string }>(`/git/blobs/${sha}`)
        out[path] = b.encoding === 'base64' ? unb64(b.content) : b.content
      })
      return out
    },
    async commit(head: Head, ch: CommitChange) {
      const entries = [
        ...Object.entries(ch.put).map(([path, content]) => ({ path, mode: '100644', type: 'blob', content })),
        ...ch.remove.map((path) => ({ path, mode: '100644', type: 'blob', sha: null })),
      ]
      if (!entries.length) return head.sha
      const tree = await send<{ sha: string }>('/git/trees', 'POST', { base_tree: head.treeSha, tree: entries })
      const commit = await send<{ sha: string }>('/git/commits', 'POST', { message: ch.message, tree: tree.sha, parents: [head.sha] })
      try {
        await send(`/git/refs/heads/${encodeURIComponent(c.branch).replace(/%2F/g, '/')}`, 'PATCH', { sha: commit.sha, force: false })
      } catch (e) {
        if (e instanceof GitProviderError && e.status === 422 && /fast.?forward/i.test(e.message)) throw new ConflictError(BRANCH_MOVED, 422)
        if (e instanceof GitProviderError && e.status === 422) throw new GitProviderError(`${e.message}. If the branch is protected, push to another branch (or allow this token to bypass protection).`, 422)
        throw e
      }
      return commit.sha
    },
  }
}
