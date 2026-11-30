import type { ProviderConfig, ProviderKind } from '@/lib/git/providers'
import type { Files } from '@/lib/git/format'

/**
 * In-memory Git hosts for tests. Each fake speaks the subset of one provider's REST API that Inspectman uses,
 * modelled on that provider's documentation (they are NOT recorded from real servers).
 */
const hash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return 'h' + (h >>> 0).toString(16) }
const b64 = (s: string) => { let bin = ''; new TextEncoder().encode(s).forEach((c) => { bin += String.fromCharCode(c) }); return btoa(bin) }
const unb64 = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)))

export interface Fake {
  cfg: ProviderConfig
  files: () => Files
  head: () => string
  /** Someone else pushes: new head with these files. */
  advance: (files: Files) => void
  /** The branch moves during the next push (after our last read). */
  race: () => void
  /** The next write is rejected like a protected branch would be. */
  rejectNextWrite: (status: number, message: string) => void
  seen: { headers: Record<string, string>[]; urls: string[]; commits: number }
}

const res = (o: unknown, status = 200) => new Response(typeof o === 'string' ? o : JSON.stringify(o), { status, headers: { 'content-type': typeof o === 'string' ? 'text/plain' : 'application/json' } })
const nf = (m = 'Not Found') => res({ message: m }, 404)

export function installFake(kind: ProviderKind, initial: Files = {}, opts: { baseUrl?: string; repo?: string } = {}): Fake {
  let n = 0
  const commits = new Map<string, Files>()
  const blobs = new Map<string, string>()
  const put = (files: Files) => { const sha = `c${++n}`; commits.set(sha, files); for (const t of Object.values(files)) blobs.set(hash(t), t); return sha }
  let head = put(initial)
  let raceNext = false
  let reject: { status: number; message: string } | null = null
  const rejected = () => { if (!reject) return undefined; const r = reject; reject = null; return res({ message: r.message }, r.status) }
  const seen: Fake['seen'] = { headers: [], urls: [], commits: 0 }
  const advance = (files: Files) => { head = put(files) }
  const cur = () => commits.get(head)!
  const apply = (mut: (f: Files) => string | void): Response | undefined => { const f = { ...cur() }; const err = mut(f); if (err) return res({ message: err }, 400); head = put(f); seen.commits++ }
  const branchGet = () => { if (raceNext) { raceNext = false; advance({ ...cur(), 'zz-other.json': '{}' }) } return head }

  const repoPath = opts.repo ?? (kind === 'gitlab' ? 'grp/sub/proj' : 'o/r')
  const baseUrl = opts.baseUrl
  const cfg: ProviderConfig = { kind, repo: repoPath, branch: 'main', token: 'tok123', baseUrl }

  globalThis.fetch = (async (input: any, init: any = {}) => {
    const url = new URL(String(input)); const method = init.method ?? 'GET'
    seen.urls.push(`${method} ${url.origin}${url.pathname}`)
    seen.headers.push(Object.fromEntries(Object.entries(init.headers ?? {}).map(([k, v]) => [k.toLowerCase(), String(v)])))
    const body = typeof init.body === 'string' && init.body.startsWith('{') ? JSON.parse(init.body) : null
    const p = decodeURIComponent(url.pathname)

    if (kind === 'github') {
      const base = (baseUrl ? `/api/v3` : '') + '/repos/o/r'
      if (p === (baseUrl ? '/api/v3/user' : '/user')) return res({ login: 'octo' })
      if (p === `${base}/branches/main`) return res({ commit: { sha: head, commit: { tree: { sha: 'T' + head } } } })
      if (p.startsWith(`${base}/branches/`)) return nf()
      if (p.startsWith(`${base}/git/trees/T`) && method === 'GET') { const f = commits.get(p.split('/T').pop()!)!; return res({ truncated: false, tree: Object.entries(f).map(([path, t]) => ({ path, type: 'blob', sha: hash(t) })) }) }
      if (p.startsWith(`${base}/git/blobs/`)) return res({ encoding: 'base64', content: b64(blobs.get(p.split('/').pop()!)!) })
      if (p === `${base}/git/trees` && method === 'POST') { const f = { ...commits.get(body.base_tree.slice(1))! }; for (const e of body.tree) { if (e.sha === null) delete f[e.path]; else f[e.path] = e.content } const sha = `pending${++n}`; commits.set(sha, f); return res({ sha: 'T' + sha }) }
      if (p === `${base}/git/commits`) { const f = commits.get(body.tree.slice(1))!; void f; return res({ sha: `new:${body.tree.slice(1)}` }) }
      if (p === `${base}/git/refs/heads/main` && method === 'PATCH') {
        { const rj = rejected(); if (rj) return rj }
        if (raceNext) { raceNext = false; return res({ message: 'Update is not a fast forward' }, 422) }
        head = put(commits.get(body.sha.replace('new:', ''))!); seen.commits++; return res({})
      }
    }

    if (kind === 'gitlab') {
      const base = '/api/v4/projects/' + repoPath
      if (p === '/api/v4/user') return res({ username: 'gl-user' })
      if (p === `${base}/repository/branches/main`) return res({ commit: { id: branchGet() } })
      if (p === `${base}/repository/tree`) {
        const dir = url.searchParams.get('path'); const items = Object.entries(commits.get(url.searchParams.get('ref')!)!).filter(([k]) => !dir || k.startsWith(dir + '/')).map(([path, t]) => ({ id: hash(t), type: 'blob', path }))
        if (dir && !items.length) return nf('404 Tree Not Found')
        return res(items)
      }
      if (p.startsWith(`${base}/repository/blobs/`)) return res(blobs.get(p.split('/blobs/')[1].replace('/raw', ''))!)
      if (p.startsWith(`${base}/repository/files/`)) { const f = cur()[p.split('/files/')[1]]; return f === undefined ? nf() : res({}) }
      if (p === `${base}/repository/commits` && method === 'POST') {
        { const rj = rejected(); if (rj) return rj }
        // Real GitLab: start_sha/start_branch means "create the branch", which fails when it exists.
        if (body.start_sha || body.start_branch) return res({ message: "A branch called 'main' already exists. Switch to that branch in order to make changes" }, 400)
        const r = apply((f) => { for (const a of body.actions) {
          if (a.action === 'create') { if (f[a.file_path] !== undefined) return `A file with this name already exists: ${a.file_path}`; f[a.file_path] = a.content }
          else if (a.action === 'update') { if (f[a.file_path] === undefined) return `A file with this name doesn't exist: ${a.file_path}`; f[a.file_path] = a.content }
          else delete f[a.file_path] } })
        return r ?? res({ id: head }, 201)
      }
    }

    if (kind === 'gitea') {
      const base = '/api/v1/repos/o/r'
      if (p === '/api/v1/user') return res({ login: 'gt-user' })
      if (p === `${base}/branches/main`) return res({ commit: { id: branchGet() } })
      if (p.startsWith(`${base}/git/trees/`)) return res({ truncated: false, tree: Object.entries(commits.get(p.split('/').pop()!)!).map(([path, t]) => ({ path, type: 'blob', sha: hash(t) })) })
      if (p.startsWith(`${base}/git/blobs/`)) return res({ encoding: 'base64', content: b64(blobs.get(p.split('/').pop()!)!) })
      if (p.startsWith(`${base}/contents/`) && method === 'GET') { const f = cur()[p.split('/contents/')[1]]; return f === undefined ? nf() : res({ sha: hash(f) }) }
      if (p === `${base}/contents` && method === 'POST') {
        { const rj = rejected(); if (rj) return rj }
        const r = apply((f) => { for (const x of body.files) {
          if (x.operation === 'create') { if (f[x.path] !== undefined) return 'repository file already exists'; f[x.path] = unb64(x.content) }
          else { if (f[x.path] === undefined || hash(f[x.path]) !== x.sha) return 'sha does not match [given: ' + x.sha + ']'; if (x.operation === 'update') f[x.path] = unb64(x.content); else delete f[x.path] } } })
        return r ? res({ message: (await r.json()).message }, 409) : res({ commit: { sha: head } }, 201)
      }
    }

    if (kind === 'bitbucket') {
      const base = '/2.0/repositories/o/r'
      if (p === base) return res({ full_name: 'o/r' })
      if (p === `${base}/refs/branches/main`) return res({ target: { hash: branchGet() } })
      if (p.startsWith(`${base}/src/`) && method === 'GET') {
        const rest = p.slice(`${base}/src/`.length); const [sha, ...parts] = rest.split('/'); const f = commits.get(sha)!; const path = parts.join('/')
        if (path === '' || path.endsWith('/')) { const dir = path; const vals = Object.keys(f).filter((k) => k.startsWith(dir)).map((k) => ({ path: k, type: 'commit_file' })); if (dir && !vals.length) return nf(); return res({ values: vals }) }
        return f[path] === undefined ? nf() : res(f[path])
      }
      if (p === `${base}/src` && method === 'POST') {
        { const rj = rejected(); if (rj) return rj }
        const form = init.body as URLSearchParams
        const r = apply((f) => { for (const [k, v] of form.entries()) { if (k.startsWith('/')) f[k.slice(1)] = v; else if (k === 'files') delete f[v] } })
        return r ?? res('', 201)
      }
    }
    return res({ message: `unhandled ${method} ${p}` }, 500)
  }) as typeof fetch

  return { cfg, files: cur, head: () => head, advance, race: () => { raceNext = true }, rejectNextWrite: (status, message) => { reject = { status, message } }, seen }
}
