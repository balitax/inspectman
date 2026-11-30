import { describe, expect, it } from 'vitest'
import { kv } from '@/lib/client/build'
import { ConflictError, createProvider, GitProviderError, parseRepo, PROVIDERS, type ProviderKind } from '@/lib/git/providers'
import { diffFiles, isEmptyDiff, localFiles, preview, pull, push } from '@/lib/git/sync'
import { auth, draft } from '../helpers'
import { installFake } from './git-fakes'
import type { Collection } from '@/types/workspace'

const cfg = { base: 'api', includeEnvironments: false }
const col = (): Collection => ({ id: 'c1', name: 'My API', requests: [{ ...draft(), id: 'r1', name: 'A', url: 'http://a', auth: auth({ type: 'bearer', token: 'MINE' }) }, { ...draft(), id: 'r2', name: 'B' }] })
const KINDS: ProviderKind[] = ['github', 'gitlab', 'gitea', 'bitbucket']

describe('parseRepo', () => {
  it('handles plain, URL, .git and subgroup forms', () => {
    expect(parseRepo('github', 'balitax/inspectman')).toEqual(['balitax', 'inspectman'])
    expect(parseRepo('github', 'https://github.com/a/b.git/')).toEqual(['a', 'b'])
    expect(parseRepo('github', 'https://github.com/a/b/tree/main/x')).toEqual(['a', 'b'])
    expect(parseRepo('gitlab', 'https://gitlab.example.com/grp/sub/proj/-/tree/main')).toEqual(['grp', 'sub', 'proj'])
    expect(parseRepo('gitlab', 'only-one')).toBeNull()
    expect(parseRepo('bitbucket', 'ws/repo')).toEqual(['ws', 'repo'])
    expect(parseRepo('gitea', 'a b/c')).toBeNull()
  })
  it('createProvider validates input with friendly messages', () => {
    expect(() => createProvider({ kind: 'gitlab', repo: 'x', branch: 'main', token: 't' })).toThrow(/group\/project/)
    expect(() => createProvider({ kind: 'github', repo: 'a/b', branch: 'main', token: ' ' })).toThrow(/token/)
    expect(() => createProvider({ kind: 'gitea', repo: 'a/b', branch: 'main', token: 't', baseUrl: 'git.example.com' })).toThrow(/https/)
    expect(PROVIDERS.map((p) => p.kind)).toEqual(KINDS)
  })
})

describe('diffFiles', () => {
  it('classifies added / modified / removed', () => {
    expect(diffFiles({ a: '1', b: '2', c: '3' }, { b: '2x', c: '3', d: '4' })).toEqual({ added: ['a'], modified: ['b'], removed: ['d'], same: 1 })
    expect(isEmptyDiff(diffFiles({ a: '1' }, { a: '1' }))).toBe(true)
  })
})

describe.each(KINDS)('%s provider', (kind) => {
  const setup = (initial = { 'README.json': '{}' } as Record<string, string>, o = {}) => { const f = installFake(kind, initial, o); return { f, t: createProvider(f.cfg) } }

  it('authenticates and identifies the user', async () => {
    const { f, t } = setup()
    expect(await t.whoAmI()).toBeTruthy()
    const h = f.seen.headers[0]
    expect(JSON.stringify(h)).toContain('tok123')
    if (kind === 'gitlab') expect(h['private-token']).toBe('tok123')
    if (kind === 'gitea') expect(h.authorization).toBe('token tok123')
    if (kind === 'github' || kind === 'bitbucket') expect(h.authorization).toBe('Bearer tok123')
  })

  it('first push creates one commit with only this collection, and never secrets', async () => {
    const { f, t } = setup()
    const pv = await preview(t, col(), [], cfg)
    expect(pv.remoteExists).toBe(false)
    const r = await push(t, pv, 'Add API')
    expect(r.changed).toBe(3)
    expect(Object.keys(f.files()).sort()).toEqual(['README.json', 'api/my-api/a.request.json', 'api/my-api/b.request.json', 'api/my-api/inspectman.collection.json'])
    expect(JSON.stringify(f.files())).not.toContain('MINE')
    expect(f.seen.commits).toBe(1)
  })

  it('no-op after push; an edit + delete makes a minimal commit and leaves other files alone', async () => {
    const { f, t } = setup()
    const c = col()
    await push(t, await preview(t, c, [], cfg), 'init')
    expect(isEmptyDiff((await preview(t, c, [], cfg)).diff)).toBe(true)
    const edited = { ...c, requests: [{ ...c.requests[0], url: 'http://changed' }] }
    const pv = await preview(t, edited, [], cfg)
    expect(pv.diff.modified).toEqual(['api/my-api/a.request.json'])
    expect(pv.diff.removed).toEqual(['api/my-api/b.request.json'])
    await push(t, pv, 'edit')
    expect(f.files()['api/my-api/a.request.json']).toContain('http://changed')
    expect(f.files()['api/my-api/b.request.json']).toBeUndefined()
    expect(f.files()['README.json']).toBe('{}')
  })

  it('refuses to overwrite when the branch moves during the push', async () => {
    const { f, t } = setup()
    const pv = await preview(t, col(), [], cfg)
    const before = f.head()
    f.race()
    await expect(push(t, pv, 'x')).rejects.toBeInstanceOf(ConflictError)
    expect(Object.keys(f.files())).not.toContain('api/my-api/a.request.json')
    expect(f.head()).not.toBe('')
    expect(before).toBeTruthy()
  })

  it('pull applies teammate changes, keeps local secrets, and reports a missing remote', async () => {
    const { f, t } = setup()
    const c = col()
    await expect(async () => pull(await preview(t, c, [], cfg), c, [], cfg)).rejects.toThrow(/isn't on the remote yet/)
    await push(t, await preview(t, c, [], cfg), 'init')
    f.advance({ ...f.files(), 'api/my-api/a.request.json': f.files()['api/my-api/a.request.json'].replace('http://a', 'http://teammate') })
    const pv = await preview(t, c, [], cfg)
    expect(pv.diff.modified).toEqual(['api/my-api/a.request.json'])
    const out = pull(pv, c, [], cfg)
    expect(out.collection.requests[0]).toMatchObject({ url: 'http://teammate', auth: { token: 'MINE' } })
  })

  it('environments sync by name; values stay local', async () => {
    const { f, t } = setup()
    const c = col(), env = { id: 'e1', name: 'Prod', vars: [kv('host', 'p.test')] }
    const withEnv = { ...cfg, includeEnvironments: true }
    await push(t, await preview(t, c, [env], withEnv), 'init')
    expect(f.files()['api/environments/prod.env.json']).toBeDefined()
    expect(f.files()['api/environments/prod.env.json']).not.toContain('p.test')
    expect(pull(await preview(t, c, [env], withEnv), c, [env], withEnv).environments[0].vars[0]).toMatchObject({ key: 'host', value: 'p.test' })
    expect(Object.keys(localFiles(c, [env], withEnv))).toContain('api/environments/prod.env.json')
  })

  it('works at the repo root (no folder)', async () => {
    const { f, t } = setup()
    await push(t, await preview(t, col(), [], { base: '', includeEnvironments: false }), 'init')
    expect(Object.keys(f.files())).toContain('my-api/inspectman.collection.json')
  })

  it('maps HTTP errors to actionable messages', async () => {
    const { t } = setup()
    for (const [status, re] of [[401, /rejected the token/], [403, /denied access/], [500, /error 500/]] as const) {
      globalThis.fetch = (async () => new Response('{"message":"boom"}', { status })) as typeof fetch
      await expect(t.whoAmI()).rejects.toThrow(re)
    }
    globalThis.fetch = (async () => { throw new TypeError('net') }) as typeof fetch
    await expect(t.whoAmI()).rejects.toThrow(/Could not reach/)
    installFake(kind)
    await expect(createProvider({ ...t && { kind, repo: kind === 'gitlab' ? 'grp/sub/proj' : 'o/r', token: 'x' }, branch: 'nope' }).getHead()).rejects.toBeInstanceOf(GitProviderError)
  })
})

describe.each(KINDS)('%s: failures that are not conflicts', (kind) => {
  it('shows the server’s reason for a rejected write instead of “branch changed”', async () => {
    const f = installFake(kind, { 'README.json': '{}' }); const t = createProvider(f.cfg)
    const pv = await preview(t, col(), [], cfg)
    f.rejectNextWrite(kind === 'gitlab' || kind === 'bitbucket' ? 403 : 422, 'You are not allowed to push into this branch (protected)')
    const err = await push(t, pv, 'x').catch((e) => e)
    expect(err).toBeInstanceOf(GitProviderError)
    expect(err).not.toBeInstanceOf(ConflictError)
    expect(err.message).toMatch(/not allowed to push/)
    expect(err.message).not.toMatch(/branch changed on the server/)
  })
})

describe.each(['gitlab', 'gitea'] as const)('%s: stale file listing', (kind) => {
  it('recovers when files exist on the server that the listing did not show', async () => {
    const c = col()
    const f = installFake(kind, {}); const t = createProvider(f.cfg)
    await push(t, await preview(t, c, [], cfg), 'init')
    const edited = { ...c, requests: [{ ...c.requests[0], url: 'http://changed' }, c.requests[1]] }
    const pv = await preview(t, edited, [], cfg)
    pv.refs = {}                                  // pretend the listing missed everything
    await push(t, pv, 'edit')
    expect(f.files()['api/my-api/a.request.json']).toContain('http://changed')
  })
})

describe('self-hosted servers', () => {
  it('GitHub Enterprise uses /api/v3 on the given host', async () => {
    const f = installFake('github', {}, { baseUrl: 'https://ghe.example.com/' })
    await createProvider(f.cfg).whoAmI()
    expect(f.seen.urls[0]).toBe('GET https://ghe.example.com/api/v3/user')
  })
  it('GitLab self-managed with nested groups encodes the project path', async () => {
    const f = installFake('gitlab', { 'x.json': '{}' }, { baseUrl: 'https://git.corp.local' })
    const t = createProvider(f.cfg)
    await t.getHead()
    expect(f.seen.urls[0]).toBe('GET https://git.corp.local/api/v4/projects/grp%2Fsub%2Fproj/repository/branches/main')
  })
  it('Gitea/Forgejo on a custom host', async () => {
    const f = installFake('gitea', {}, { baseUrl: 'https://forge.example.org' })
    await createProvider(f.cfg).whoAmI()
    expect(f.seen.urls[0]).toBe('GET https://forge.example.org/api/v1/user')
  })
  it('Bitbucket app password uses Basic auth', async () => {
    const f = installFake('bitbucket')
    await createProvider({ ...f.cfg, username: 'me' }).getHead()
    expect(f.seen.headers[0].authorization).toBe('Basic ' + btoa('me:tok123'))
  })
})
