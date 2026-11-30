import type { Files } from '../format'
import { http, pool, trimUrl } from './http'
import { BRANCH_MOVED, ConflictError, GitProviderError, type CommitChange, type GitProvider, type ProviderConfig } from './types'

/** GitLab (gitlab.com or self-managed) via REST API v4. */
export function gitlabProvider(c: ProviderConfig, path: string): GitProvider {
  const base = trimUrl(c.baseUrl) || 'https://gitlab.com'
  const api = `${base}/api/v4`
  const o = { label: 'GitLab', tokenHelp: 'The token needs the “api” scope (or “write_repository”) and at least Developer access to this project.' }
  const headers = (json?: boolean) => ({ 'PRIVATE-TOKEN': c.token, ...(json ? { 'Content-Type': 'application/json' } : {}) })
  const proj = `${api}/projects/${encodeURIComponent(path)}`
  const branchUrl = `${proj}/repository/branches/${encodeURIComponent(c.branch)}`

  const tip = async (): Promise<string> => {
    try { return (await http<{ commit: { id: string } }>(o, branchUrl, { headers: headers() })).commit.id }
    catch (e) {
      if (e instanceof GitProviderError && e.status === 404) throw new GitProviderError(`Branch “${c.branch}” was not found in ${path}, or the project isn't visible to this token.`, 404)
      throw e
    }
  }

  return {
    kind: 'gitlab', label: 'GitLab',
    whoAmI: async () => (await http<{ username: string }>(o, `${api}/user`, { headers: headers() })).username,
    getHead: async () => ({ sha: await tip() }),
    async listJson(head, prefix) {
      const out: Record<string, string> = {}
      const dir = prefix.replace(/\/$/, '')
      for (let page = 1; page < 200; page++) {
        const q = new URLSearchParams({ recursive: 'true', per_page: '100', page: String(page), ref: head.sha, ...(dir ? { path: dir } : {}) })
        let items: { id: string; type: string; path: string }[]
        try { items = await http(o, `${proj}/repository/tree?${q}`, { headers: headers() }) }
        catch (e) { if (e instanceof GitProviderError && e.status === 404 && page === 1 && dir) return {}; throw e }
        for (const i of items) if (i.type === 'blob' && i.path.endsWith('.json')) out[i.path] = i.id
        if (items.length < 100) break
      }
      return out
    },
    async readFiles(_h, refs) {
      const out: Files = {}
      await pool(Object.entries(refs), 6, async ([p, sha]) => { out[p] = await http<string>(o, `${proj}/repository/blobs/${sha}/raw`, { headers: headers(), as: 'text' }) })
      return out
    },
    async commit(head, ch: CommitChange) {
      const actions = [
        ...Object.entries(ch.put).map(([file_path, content]) => ({ action: ch.existing[file_path] !== undefined ? 'update' : 'create', file_path, content })),
        ...ch.remove.map((file_path) => ({ action: 'delete', file_path })),
      ]
      if (!actions.length) return head.sha
      // The commits API has no fast-forward-only flag: re-check the tip right before writing.
      if ((await tip()) !== head.sha) throw new ConflictError(BRANCH_MOVED, 409)
      try {
        const r = await http<{ id: string }>(o, `${proj}/repository/commits`, { method: 'POST', headers: headers(true), body: JSON.stringify({ branch: c.branch, commit_message: ch.message, start_sha: head.sha, actions }) })
        return r.id
      } catch (e) {
        if (e instanceof GitProviderError && (e.status === 400 || e.status === 409) && /already exists|doesn't exist|does not exist|conflict/i.test(e.message)) throw new ConflictError(BRANCH_MOVED, e.status)
        throw e
      }
    },
  }
}
