import { beforeEach, describe, expect, it } from 'vitest'
import { kv } from '@/lib/client/build'
import { ConflictError, getHead, parseRepo, whoAmI } from '@/lib/git/github'
import { diffFiles, isEmptyDiff, localFiles, preview, pull, push } from '@/lib/git/sync'
import type { Files } from '@/lib/git/format'
import { auth, draft } from '../helpers'
import type { Collection } from '@/types/workspace'

/** In-memory GitHub: one repo, one branch, Git Data API subset. */
function fakeGithub(initial: Files = {}) {
  let n = 0
  const commits = new Map<string, { files: Files; treeSha: string }>()
  const trees = new Map<string, Files>()
  const blobs = new Map<string, string>()
  const mk = (files: Files) => {
    const treeSha = `tree${++n}`; trees.set(treeSha, files)
    for (const [p, t] of Object.entries(files)) blobs.set(`blob:${treeSha}:${p}`, t)
    return treeSha
  }
  const t0 = mk(initial); commits.set('c0', { files: initial, treeSha: t0 })
  const state = { head: 'c0', calls: [] as string[], failRef: 0, tokens: new Set<string>() }
  const res = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status })
  globalThis.fetch = (async (url: any, init: any = {}) => {
    const u = String(url).replace('https://api.github.com', '')
    const m = init.method ?? 'GET'
    state.tokens.add(init.headers?.Authorization)
    state.calls.push(`${m} ${u.split('?')[0]}`)
    const body = init.body ? JSON.parse(init.body) : null
    if (u === '/user') return res({ login: 'octo' })
    if (u.startsWith('/repos/o/r/branches/')) {
      if (!u.endsWith('/main')) return res({ message: 'Branch not found' }, 404)
      const c = commits.get(state.head)!
      return res({ commit: { sha: state.head, commit: { tree: { sha: c.treeSha } } } })
    }
    if (u.startsWith('/repos/o/r/git/trees/') && m === 'GET') {
      const files = trees.get(u.split('/').pop()!.split('?')[0])!
      return res({ truncated: false, tree: Object.keys(files).map((p) => ({ path: p, type: 'blob', sha: `blob:${u.split('/').pop()!.split('?')[0]}:${p}` })) })
    }
    if (u.startsWith('/repos/o/r/git/blobs/')) {
      const text = blobs.get(decodeURIComponent(u.split('/blobs/')[1]))!
      return res({ encoding: 'base64', content: btoa(String.fromCharCode(...new TextEncoder().encode(text))) })
    }
    if (u === '/repos/o/r/git/trees' && m === 'POST') {
      const next: Files = { ...trees.get(body.base_tree)! }
      for (const e of body.tree) { if (e.sha === null) delete next[e.path]; else next[e.path] = e.content }
      return res({ sha: mk(next) })
    }
    if (u === '/repos/o/r/git/commits') {
      const sha = `c${++n}`; commits.set(sha, { files: trees.get(body.tree)!, treeSha: body.tree }); (commits.get(sha) as any).parent = body.parents[0]
      return res({ sha })
    }
    if (u === '/repos/o/r/git/refs/heads/main' && m === 'PATCH') {
      if (state.failRef) return res({ message: 'Update is not a fast forward' }, 422)
      state.head = body.sha; return res({})
    }
    return res({ message: 'unhandled ' + m + ' ' + u }, 500)
  }) as typeof fetch
  return { state, commits, files: () => commits.get(state.head)!.files, advance: (files: Files) => { const sha = `c${++n}`; commits.set(sha, { files, treeSha: mk(files) }); state.head = sha } }
}

const T = { owner: 'o', repo: 'r', branch: 'main', token: 'ghp_x' }
const cfg = { base: 'api', includeEnvironments: false }
const col = (): Collection => ({ id: 'c1', name: 'My API', requests: [{ ...draft(), id: 'r1', name: 'A', url: 'http://a', auth: auth({ type: 'bearer', token: 'MINE' }) }, { ...draft(), id: 'r2', name: 'B' }] })

describe('github client', () => {
  it('parses repo references', () => {
    expect(parseRepo('balitax/inspectman')).toEqual({ owner: 'balitax', repo: 'inspectman' })
    expect(parseRepo('https://github.com/a/b.git/')).toEqual({ owner: 'a', repo: 'b' })
    expect(parseRepo('nope')).toBeNull()
  })

  it('maps errors to actionable messages', async () => {
    globalThis.fetch = (async () => new Response('{"message":"Bad credentials"}', { status: 401 })) as typeof fetch
    await expect(whoAmI('x')).rejects.toThrow(/rejected the token/)
    globalThis.fetch = (async () => new Response('{}', { status: 403 })) as typeof fetch
    await expect(whoAmI('x')).rejects.toThrow(/Contents: Read and write/)
    globalThis.fetch = (async () => { throw new TypeError('net') }) as typeof fetch
    await expect(whoAmI('x')).rejects.toThrow(/Could not reach/)
    fakeGithub()
    await expect(getHead({ ...T, branch: 'nope' })).rejects.toThrow(/Branch “nope” was not found/)
  })
})

describe('diffFiles', () => {
  it('classifies added / modified / removed', () => {
    const d = diffFiles({ a: '1', b: '2', c: '3' }, { b: '2x', c: '3', d: '4' })
    expect(d).toEqual({ added: ['a'], modified: ['b'], removed: ['d'], same: 1 })
    expect(isEmptyDiff(diffFiles({ a: '1' }, { a: '1' }))).toBe(true)
  })
})

describe('push / pull', () => {
  let gh: ReturnType<typeof fakeGithub>
  beforeEach(() => { gh = fakeGithub({ 'README.json': '{}' }) })

  it('first push creates one commit with only this collection, and never secrets', async () => {
    const c = col()
    const pv = await preview(T, c, [], cfg)
    expect(pv.remoteExists).toBe(false)
    const r = await push(T, pv, 'Add API')
    expect(r.changed).toBe(3)
    expect(Object.keys(gh.files()).sort()).toEqual(['README.json', 'api/my-api/a.request.json', 'api/my-api/b.request.json', 'api/my-api/inspectman.collection.json'])
    expect(JSON.stringify(gh.files())).not.toContain('MINE')
    expect(gh.state.calls.filter((x) => x.startsWith('POST /repos/o/r/git/commits'))).toHaveLength(1)
    expect(gh.state.tokens).toEqual(new Set(['Bearer ghp_x']))
  })

  it('second push with no changes is empty; edit + delete produce a minimal commit', async () => {
    const c = col()
    await push(T, await preview(T, c, [], cfg), 'init')
    expect(isEmptyDiff((await preview(T, c, [], cfg)).diff)).toBe(true)

    const edited = { ...c, requests: [{ ...c.requests[0], url: 'http://changed' }] }   // r2 deleted
    const pv = await preview(T, edited, [], cfg)
    expect(pv.diff.modified).toEqual(['api/my-api/a.request.json'])
    expect(pv.diff.removed).toEqual(['api/my-api/b.request.json'])
    await push(T, pv, 'edit')
    expect(gh.files()['api/my-api/a.request.json']).toContain('http://changed')
    expect(gh.files()['api/my-api/b.request.json']).toBeUndefined()
    expect(gh.files()['README.json']).toBe('{}')
  })

  it('refuses to overwrite when the branch moved during the push (fast-forward only)', async () => {
    const pv = await preview(T, col(), [], cfg)
    gh.state.failRef = 1
    await expect(push(T, pv, 'x')).rejects.toBeInstanceOf(ConflictError)
    expect(gh.state.head).toBe('c0')
  })

  it('pull applies remote changes, keeps local secrets, and reports a missing remote', async () => {
    const c = col()
    await expect(async () => pull(await preview(T, c, [], cfg), c, [], cfg)).rejects.toThrow(/isn't on the remote yet/)
    await push(T, await preview(T, c, [], cfg), 'init')

    // a teammate changes a request upstream
    const upstream = { ...gh.files() }
    upstream['api/my-api/a.request.json'] = upstream['api/my-api/a.request.json'].replace('http://a', 'http://teammate')
    gh.advance(upstream)

    const pv = await preview(T, c, [], cfg)
    expect(pv.diff.modified).toEqual(['api/my-api/a.request.json'])
    const out = pull(pv, c, [], cfg)
    expect(out.collection.id).toBe('c1')
    expect(out.collection.requests[0]).toMatchObject({ url: 'http://teammate', auth: { token: 'MINE' } })
  })

  it('environments are synced by name only and values stay local', async () => {
    const c = col(), env = { id: 'e1', name: 'Prod', vars: [kv('host', 'p.test')] }
    const withEnv = { ...cfg, includeEnvironments: true }
    await push(T, await preview(T, c, [env], withEnv), 'init')
    expect(Object.keys(gh.files())).toContain('api/environments/prod.env.json')
    expect(gh.files()['api/environments/prod.env.json']).not.toContain('p.test')
    const out = pull(await preview(T, c, [env], withEnv), c, [env], withEnv)
    expect(out.environments[0].vars[0]).toMatchObject({ key: 'host', value: 'p.test' })
    expect(Object.keys(localFiles(c, [env], withEnv))).toContain('api/environments/prod.env.json')
  })
})
