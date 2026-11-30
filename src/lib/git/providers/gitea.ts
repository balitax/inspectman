import type { Files } from '../format'
import { b64, http, pool, trimUrl, unb64 } from './http'
import { BRANCH_MOVED, ConflictError, GitProviderError, type CommitChange, type GitProvider, type ProviderConfig } from './types'

/** Gitea / Forgejo / Codeberg (API v1). Atomic multi-file commits need Gitea ≥ 1.20 or Forgejo. */
export function giteaProvider(c: ProviderConfig, owner: string, repo: string): GitProvider {
  const base = trimUrl(c.baseUrl) || 'https://gitea.com'
  const api = `${base}/api/v1`
  const o = { label: 'Gitea', tokenHelp: 'The token needs the “repository” scope with write access.' }
  const headers = (json?: boolean) => ({ Authorization: `token ${c.token}`, Accept: 'application/json', ...(json ? { 'Content-Type': 'application/json' } : {}) })
  const r = `${api}/repos/${owner}/${repo}`

  const tip = async () => {
    try { return (await http<{ commit: { id: string } }>(o, `${r}/branches/${encodeURIComponent(c.branch)}`, { headers: headers() })).commit.id }
    catch (e) {
      if (e instanceof GitProviderError && e.status === 404) throw new GitProviderError(`Branch “${c.branch}” was not found in ${owner}/${repo}, or the repository isn't visible to this token.`, 404)
      throw e
    }
  }

  return {
    kind: 'gitea', label: 'Gitea',
    whoAmI: async () => (await http<{ login: string }>(o, `${api}/user`, { headers: headers() })).login,
    getHead: async () => ({ sha: await tip() }),
    async listJson(head, prefix) {
      const p = prefix ? prefix.replace(/\/$/, '') + '/' : ''
      const out: Record<string, string> = {}
      for (let page = 1; page < 200; page++) {
        const t = await http<{ tree: { path: string; type: string; sha: string }[] | null; truncated?: boolean }>(o, `${r}/git/trees/${head.sha}?recursive=true&per_page=1000&page=${page}`, { headers: headers() })
        const items = t.tree ?? []
        for (const e of items) if (e.type === 'blob' && e.path.startsWith(p) && e.path.endsWith('.json')) out[e.path] = e.sha
        if (!t.truncated || !items.length) break
      }
      return out
    },
    async readFiles(_h, refs) {
      const out: Files = {}
      await pool(Object.entries(refs), 6, async ([path, sha]) => {
        const b = await http<{ content: string; encoding: string }>(o, `${r}/git/blobs/${sha}`, { headers: headers() })
        out[path] = b.encoding === 'base64' ? unb64(b.content) : b.content
      })
      return out
    },
    async commit(head, ch: CommitChange) {
      const files = [
        ...Object.entries(ch.put).map(([path, content]) => (ch.existing[path] !== undefined ? { operation: 'update', path, content: b64(content), sha: ch.existing[path] } : { operation: 'create', path, content: b64(content) })),
        ...ch.remove.map((path) => ({ operation: 'delete', path, sha: ch.existing[path] })),
      ]
      if (!files.length) return head.sha
      if ((await tip()) !== head.sha) throw new ConflictError(BRANCH_MOVED, 409)
      try {
        const res = await http<{ commit: { sha: string } }>(o, `${r}/contents`, { method: 'POST', headers: headers(true), body: JSON.stringify({ branch: c.branch, message: ch.message, files }) })
        return res.commit.sha
      } catch (e) {
        if (e instanceof GitProviderError && (e.status === 409 || e.status === 422)) throw new ConflictError(BRANCH_MOVED, e.status)
        if (e instanceof GitProviderError && (e.status === 404 || e.status === 405)) throw new GitProviderError('This server does not support multi-file commits (needs Gitea 1.20+ or Forgejo).', e.status)
        throw e
      }
    },
  }
}
