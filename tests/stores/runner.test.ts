import { beforeAll, describe, expect, it } from 'vitest'
import { newAssertion } from '@/lib/client/assertions'
import { newDraft } from '@/lib/client/build'
import { parseCsv, parseDataFile, resultFailed, runCollection, type RunResult } from '@/lib/client/runner'
import { setScriptWorker } from '@/lib/script/engine'
import { useWorkspaceStore } from '@/stores/workspace-store'
import { json, setupWorkspace, stubFetch } from '../helpers'

beforeAll(() => setScriptWorker(false))
const run = async (opts: Partial<Parameters<typeof runCollection>[0]> & { requests: ReturnType<typeof newDraft>[] }) => {
  const out: RunResult[] = []
  const res = await runCollection({ collectionId: 'c1', iterations: 1, delayMs: 0, stopOnFailure: false, ...opts }, (r) => out.push(r), new AbortController().signal)
  return { out, ...res }
}

describe('data files', () => {
  it('parses CSV with quotes, escaped quotes and CRLF', () => {
    expect(parseCsv('user,note\r\nmaya,"hello, ""world"""\nbudi,x\n')).toEqual([{ user: 'maya', note: 'hello, "world"' }, { user: 'budi', note: 'x' }])
    expect(parseCsv('')).toEqual([])
  })
  it('parses JSON arrays (stringifying values) and rejects other JSON', () => {
    expect(parseDataFile('[{"user":"z","n":1}]', 'd.json')).toEqual([{ user: 'z', n: '1' }])
    expect(() => parseDataFile('{"a":1}', 'd.json')).toThrow(/array/)
  })
})

describe('runCollection', () => {
  const server = () => stubFetch((c) => {
    const u = new URL(c.url)
    if (u.pathname === '/login') return json({ token: 'tok-' + JSON.parse(String(c.body)).user })
    if (u.pathname === '/me') return c.headers.get('authorization') ? json({ ok: true }) : new Response('{}', { status: 401 })
    return new Response('x', { status: 500 })
  })
  const login = newDraft({ id: 'a', name: 'Login', method: 'POST', url: '{{base}}/login', bodyType: 'json', body: '{"user":"{{user}}"}', extract: [{ id: 'x', enabled: true, source: 'jsonpath', target: '$.token', variable: 'token', scope: 'environment' }], tests: [newAssertion({ source: 'status', value: '200' })] })
  const me = newDraft({ id: 'b', name: 'Me', url: '{{base}}/me', auth: { type: 'bearer', token: '{{token}}', username: '', password: '', keyName: '', keyValue: '' }, tests: [newAssertion({ source: 'status', value: '200' })] })

  it('chains requests through saved variables, one iteration per data row', async () => {
    const calls = server()
    setupWorkspace([login, me], { vars: { base: 'https://api.x.io' } })
    const { out } = await run({ requests: [login, me], iterations: 2, data: [{ user: 'maya' }, { user: 'budi' }] })
    expect(out.map((r) => `${r.iteration}:${r.name}:${r.status}`)).toEqual(['1:Login:200', '1:Me:200', '2:Login:200', '2:Me:200'])
    expect(calls.filter((c) => c.url.endsWith('/me')).map((c) => c.headers.get('authorization'))).toEqual(['Bearer tok-maya', 'Bearer tok-budi'])
    expect(out.every((r) => !resultFailed(r))).toBe(true)
  })
  it('records failures and (optionally) stops at the first one', async () => {
    server()
    const bad = newDraft({ id: 'c', name: 'Broken', url: '{{nope}}/x' })
    setupWorkspace([login, bad, me], { vars: { base: 'https://api.x.io', user: 'u' } })
    const all = await run({ requests: [login, bad, me] })
    expect(all.out.map((r) => resultFailed(r))).toEqual([false, true, false])
    expect(all.out[1].error).toMatch(/nope/)
    const stop = await run({ requests: [login, bad, me], stopOnFailure: true })
    expect(stop.out).toHaveLength(2)
    expect(stop.stopped).toBe(true)
  })
  it('pm.setNextRequest jumps to a request by name and null ends the run', async () => {
    server()
    const first = newDraft({ id: 'f', name: 'First', url: '{{base}}/me', auth: me.auth, testScript: `pm.setNextRequest('Third')` })
    const second = newDraft({ id: 's', name: 'Second', url: '{{base}}/me' })
    const third = newDraft({ id: 't', name: 'Third', url: '{{base}}/me', testScript: `pm.setNextRequest(null)` })
    const fourth = newDraft({ id: 'z', name: 'Fourth', url: '{{base}}/me' })
    setupWorkspace([first, second, third, fourth], { vars: { base: 'https://api.x.io' } })
    const { out } = await run({ requests: [first, second, third, fourth] })
    expect(out.map((r) => r.name)).toEqual(['First', 'Third']) // Second skipped by the jump, Fourth never reached
  })
  it('guards against setNextRequest loops', async () => {
    server()
    const loop = newDraft({ id: 'l', name: 'Loop', url: '{{base}}/me', testScript: `pm.setNextRequest('Loop')` })
    setupWorkspace([loop], { vars: { base: 'https://api.x.io' } })
    const { out, stopped } = await run({ requests: [loop] })
    expect(stopped).toBe(true)
    expect(out.length).toBeLessThanOrEqual(50)
  })
  it('can be cancelled', async () => {
    server()
    setupWorkspace([login, me], { vars: { base: 'https://api.x.io', user: 'u' } })
    const ac = new AbortController(); ac.abort()
    const out: RunResult[] = []
    const res = await runCollection({ collectionId: 'c1', requests: [login, me], iterations: 3, delayMs: 0, stopOnFailure: false }, (r) => out.push(r), ac.signal)
    expect(res.stopped).toBe(true)
    expect(out).toHaveLength(0)
  })
  it('has the active environment in effect', () => {
    setupWorkspace([login])
    expect(useWorkspaceStore.getState().activeEnvId).toBe('e1')
  })
})
