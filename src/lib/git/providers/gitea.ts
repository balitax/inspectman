import type { Files } from '../format'
import { b64, http, pool, trimUrl, unb64 } from './http'
import { BRANCH_MOVED, ConflictError, GitProviderError, type CommitChange, type GitProvider, type ProviderConfig } from './types'

/** Gitea / Forgejo / Codeberg (API v1). Atomic multi-file commits need Gitea ≥ 1.20 or Forgejo. */
export function giteaProvider(c: ProviderConfig, owner: string, repo: string): GitProvider {
  const base = trimUrl(c.baseUrl) || 'https://gitea.com'
  const api = `${base}/api/v1`
  const o = { label: 'Gitea', tokenHelp: 'The token needs the “repository” scope with write access.' }
  const headers = (json?: boolean) => ({ ...(c.token ? { Authorization: `token ${c.token}` } : {}), Accept: 'application/json', ...(json ? { 'Content-Type': 'application/json' } : {}) })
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
    getDefaultBranch: async () => (await http<{ default_branch: string }>(o, r, { headers: headers() })).default_branch,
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
      if (!Object.keys(ch.put).length && !ch.remove.length) return head.sha
      if ((await tip()) !== head.sha) throw new ConflictError(BRANCH_MOVED, 409)
      /** Current blob sha of a file on the branch, or undefined when it doesn't exist. */
      const lookup = async (path: string): Promise<string | undefined> => {
        try { return (await http<{ sha: string }>(o, `${r}/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${head.sha}`, { headers: headers() })).sha }
        catch (e) { if (e instanceof GitProviderError && e.status === 404) return undefined; throw e }
      }
      const build = async (known: (p: string) => Promise<string | undefined> | string | undefined) => Promise.all([
        ...Object.entries(ch.put).map(async ([path, content]) => { const sha = await known(path); return sha !== undefined ? { operation: 'update', path, content: b64(content), sha } : { operation: 'create', path, content: b64(content) } }),
        ...ch.remove.map(async (path) => ({ operation: 'delete', path, sha: await known(path) })),
      ])
      const send = async (files: unknown[]) => (await http<{ commit: { sha: string } }>(o, `${r}/contents`, { method: 'POST', headers: headers(true), body: JSON.stringify({ branch: c.branch, message: ch.message, files }) })).commit.sha
      try {
        return await send(await build((p) => ch.existing[p]))
      } catch (e) {
        if (e instanceof GitProviderError && (e.status === 404 || e.status === 405)) throw new GitProviderError('This server does not support multi-file commits (needs Gitea 1.20+ or Forgejo).', e.status)
        // Listing and reality disagreed (file exists / sha mismatch): ask the server per file and retry once.
        if (e instanceof GitProviderError && (e.status === 409 || e.status === 422) && /exist|sha|does not match|outdated/i.test(e.message)) return send(await build(lookup))
        if (e instanceof GitProviderError && /protect/i.test(e.message)) throw new GitProviderError(`${e.message}. The branch is protected — push to another branch, or allow this token to push.`, e.status)
        throw e
      }
    },
  }
}
