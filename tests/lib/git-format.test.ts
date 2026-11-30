import { describe, expect, it } from 'vitest'
import { kv } from '@/lib/client/build'
import { collectionToFiles, environmentsToFiles, filesToCollection, filesToEnvironments, findCollectionDirs, FormatError, mergeLocalEnvValues, mergeLocalSecrets, slug, stable } from '@/lib/git/format'
import { auth, draft } from '../helpers'
import type { Collection } from '@/types/workspace'

const sample = (): Collection => ({
  id: 'c1', name: 'My API', variables: [kv('base', 'https://x.test')], preScript: 'pm.variables.set("a",1)', scriptsEnabled: true,
  auth: auth({ type: 'bearer', token: 'SECRET-COL' }),
  requests: [
    { ...draft(), id: 'r1', name: 'Get user', method: 'GET', url: '{{base}}/u', folder: ['Users', 'Admin'], headers: [kv('X-A', '1')], auth: auth({ type: 'bearer', token: 'SECRET-REQ' }), tests: [{ id: 'a', enabled: true, source: 'status', target: '', op: 'equals', value: '200' }] },
    { ...draft(), id: 'r2', name: 'Get user', method: 'DELETE', url: '{{base}}/u', folder: ['Users', 'Admin'] },
    { ...draft(), id: 'r3', name: 'Ping', url: '{{base}}/ping' },
  ],
})

describe('git format', () => {
  it('slugifies safely', () => {
    expect(slug('Créer un Utilisateur!')).toBe('creer-un-utilisateur')
    expect(slug('///')).toBe('untitled')
  })

  it('writes one file per request in folder dirs, with unique names', () => {
    const files = collectionToFiles(sample())
    expect(Object.keys(files).sort()).toEqual([
      'inspectman.collection.json',
      'ping.request.json',
      'users/admin/get-user-2.request.json',
      'users/admin/get-user.request.json',
    ])
  })

  it('never writes secrets by default', () => {
    const text = Object.values(collectionToFiles(sample())).join('\n')
    expect(text).not.toContain('SECRET')
    expect(Object.values(collectionToFiles(sample(), { includeSecrets: true })).join('\n')).toContain('SECRET-REQ')
  })

  it('is deterministic and id-free for rows', () => {
    const a = collectionToFiles(sample()), b = collectionToFiles(sample())
    expect(a).toEqual(b)
    expect(a['users/admin/get-user.request.json']).not.toMatch(/"id": "kv_/)
    expect(a['ping.request.json'].endsWith('\n')).toBe(true)
    expect(stable({ b: 1, a: { d: 1, c: undefined } })).toBe('{\n  "a": {\n    "d": 1\n  },\n  "b": 1\n}\n')
  })

  it('round-trips structure, order, ids and folders', () => {
    const src = sample()
    const back = filesToCollection(collectionToFiles(src))
    expect(back.id).toBe('c1')
    expect(back.name).toBe('My API')
    expect(back.requests.map((r) => r.id)).toEqual(['r1', 'r2', 'r3'])
    expect(back.requests[0].folder).toEqual(['Users', 'Admin'])
    expect(back.requests[0].headers.map(({ key, value }) => [key, value])).toEqual([['X-A', '1']])
    expect(back.requests[0].tests?.[0]).toMatchObject({ source: 'status', value: '200' })
    expect(back.requests[0].headers[0].id).toBeTruthy()
    expect(back.variables?.[0]).toMatchObject({ key: 'base', value: 'https://x.test' })
    expect(back.preScript).toBe('pm.variables.set("a",1)')
    expect(back.requests[2].folder).toBeUndefined()
  })

  it('preserves request order independent of file names', () => {
    const c = sample(); c.requests = [c.requests[2], c.requests[0], c.requests[1]]
    expect(filesToCollection(collectionToFiles(c)).requests.map((r) => r.id)).toEqual(['r3', 'r1', 'r2'])
  })

  it('works under a directory prefix and ignores nested collections', () => {
    const files = { ...collectionToFiles(sample(), { dir: 'a' }), ...collectionToFiles({ ...sample(), id: 'c2', name: 'Inner' }, { dir: 'a/inner' }) }
    expect(findCollectionDirs(files)).toEqual(['a', 'a/inner'])
    expect(filesToCollection(files, 'a').requests).toHaveLength(3)
    expect(filesToCollection(files, 'a/inner').name).toBe('Inner')
  })

  it('pull keeps local secrets and does not invent new ones', () => {
    const local = sample()
    const pulled = mergeLocalSecrets(filesToCollection(collectionToFiles(local)), local)
    expect(pulled.auth?.token).toBe('SECRET-COL')
    expect(pulled.requests[0].auth.token).toBe('SECRET-REQ')
    expect(pulled.requests[2].auth.token).toBe('')
    // a request whose auth type changed upstream must not inherit an old token
    const changed = filesToCollection(collectionToFiles({ ...local, requests: [{ ...local.requests[0], auth: auth({ type: 'basic' }) }] }))
    expect(mergeLocalSecrets(changed, local).requests[0].auth.token).toBe('')
  })

  it('environments: names only by default, values restored from local on pull', () => {
    const env = { id: 'e1', name: 'Prod', vars: [kv('host', 'p.test'), kv('key', 's3cret')] }
    const files = environmentsToFiles([env])
    expect(Object.keys(files)).toEqual(['environments/prod.env.json'])
    expect(files['environments/prod.env.json']).not.toContain('s3cret')
    const [back] = filesToEnvironments(files)
    expect(back.vars.map((v) => v.key)).toEqual(['host', 'key'])
    expect(mergeLocalEnvValues(back, env).vars.map((v) => v.value)).toEqual(['p.test', 's3cret'])
    expect(Object.values(environmentsToFiles([env], { includeValues: true }))[0]).toContain('s3cret')
  })

  it('reports bad input clearly', () => {
    expect(() => filesToCollection({})).toThrow(FormatError)
    expect(() => filesToCollection({ 'inspectman.collection.json': '{nope' })).toThrow(/invalid JSON/)
    expect(() => filesToCollection({ 'inspectman.collection.json': '{"format":99}' })).toThrow(/newer Inspectman/)
  })

  it('tolerates a hand-edited request missing optional fields', () => {
    const files = { 'inspectman.collection.json': '{"name":"X"}', 'a.request.json': '{"name":"A","method":"POST","url":"http://x"}' }
    const r = filesToCollection(files).requests[0]
    expect(r).toMatchObject({ name: 'A', method: 'POST', url: 'http://x', headers: [], params: [] })
    expect(r.auth.type).toBeTruthy()
  })
})
