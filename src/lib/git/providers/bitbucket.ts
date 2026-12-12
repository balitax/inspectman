import type { Files } from '../format'
import { b64, encPath, http, pool } from './http'
import { BRANCH_MOVED, ConflictError, GitProviderError, type CommitChange, type GitProvider, type ProviderConfig } from './types'

/** Bitbucket Cloud (API 2.0). Auth: repository/workspace access token (Bearer) or username + app password (Basic). */
export function bitbucketProvider(c: ProviderConfig, workspace: string, repo: string): GitProvider {
  const api = 'https://api.bitbucket.org/2.0'
  const o = { label: 'Bitbucket', tokenHelp: 'The token or app password needs “Repositories: Read” and “Write” on this repository.' }
  const auth = c.username?.trim() ? `Basic ${b64(`${c.username.trim()}:${c.token}`)}` : `Bearer ${c.token}`
  const headers: Record<string, string> = { Accept: 'application/json', ...(c.token ? { Authorization: auth } : {}) }
  const r = `${api}/repositories/${workspace}/${repo}`

  const tip = async () => {
    try { return (await http<{ target: { hash: string } }>(o, `${r}/refs/branches/${encodeURIComponent(c.branch)}`, { headers })).target.hash }
    catch (e) {
      if (e instanceof GitProviderError && e.status === 404) throw new GitProviderError(`Branch “${c.branch}” was not found in ${workspace}/${repo}, or the repository isn't visible to this token.`, 404)
      throw e
    }
  }

  return {
    kind: 'bitbucket', label: 'Bitbucket',
    async whoAmI() {
      // Repository access tokens can't call /user; the repository itself proves access.
      const repoInfo = await http<{ full_name: string }>(o, r, { headers })
      return `access to ${repoInfo.full_name}`
    },
    getDefaultBranch: async () => (await http<{ mainbranch?: { name?: string } }>(o, r, { headers })).mainbranch?.name || 'main',
    getHead: async () => ({ sha: await tip() }),
    async listJson(head, prefix) {
      const dir = prefix.replace(/\/$/, '')
      const out: Record<string, string> = {}
      let url: string | undefined = `${r}/src/${head.sha}/${dir ? encPath(dir) + '/' : ''}?max_depth=20&pagelen=100`
      for (let i = 0; url && i < 200; i++) {
        let page: { values: { path: string; type: string }[]; next?: string }
        try { page = await http(o, url, { headers }) }
        catch (e) { if (e instanceof GitProviderError && e.status === 404 && i === 0 && dir) return {}; throw e }
        for (const v of page.values) if (v.type === 'commit_file' && v.path.endsWith('.json')) out[v.path] = v.path
        url = page.next
      }
      return out
    },
    async readFiles(head, refs) {
      const out: Files = {}
      await pool(Object.keys(refs), 6, async (path) => { out[path] = await http<string>(o, `${r}/src/${head.sha}/${encPath(path)}`, { headers, as: 'text' }) })
      return out
    },
    async commit(head, ch: CommitChange) {
      if (!Object.keys(ch.put).length && !ch.remove.length) return head.sha
      if ((await tip()) !== head.sha) throw new ConflictError(BRANCH_MOVED, 409)
      const form = new URLSearchParams({ message: ch.message, branch: c.branch, parents: head.sha })
      for (const [path, content] of Object.entries(ch.put)) form.append('/' + path, content)
      for (const path of ch.remove) form.append('files', path)
      try {
        await http(o, `${r}/src`, { method: 'POST', headers, body: form, as: 'none' })
      } catch (e) {
        if (e instanceof GitProviderError && e.status === 409 && (await tip().catch(() => head.sha)) !== head.sha) throw new ConflictError(BRANCH_MOVED, 409)
        if (e instanceof GitProviderError && /restrict|protect|not allowed|permission/i.test(e.message)) throw new GitProviderError(`${e.message}. The branch may have restrictions — push to another branch or adjust the branch permissions.`, e.status)
        throw e
      }
      return tip()
    },
  }
}
