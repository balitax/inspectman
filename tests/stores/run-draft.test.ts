import { createHash } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import { newAssertion, newExtraction } from '@/lib/client/assertions'
import { kv, newDraft } from '@/lib/client/build'
import { emptyOAuth } from '@/lib/auth/oauth'
import { setScriptWorker } from '@/lib/script/engine'
import { useConsoleStore } from '@/stores/console-store'
import { useMockStore } from '@/stores/mock-store'
import { useRequestStore } from '@/stores/request-store'
import { runDraft, useWorkspaceStore } from '@/stores/workspace-store'
import { auth, json, setupWorkspace, stubFetch, wait } from '../helpers'

beforeAll(() => setScriptWorker(false))
const env = () => Object.fromEntries(useWorkspaceStore.getState().environments[0].vars.map((v) => [v.key, v.value]))
const md5 = (s: string) => createHash('md5').update(s).digest('hex')

describe('runDraft: request pipeline', () => {
  it('sends the resolved request, records History and Console, evaluates tests, saves extracted variables', async () => {
    const calls = stubFetch(() => json({ token: 'tok-1', user: { id: 7 } }, 201, { 'x-trace': 'abc' }))
    const d = newDraft({ id: 'a', method: 'POST', url: '{{base}}/login', bodyType: 'json', body: '{"u":"{{user}}"}',
      tests: [newAssertion({ source: 'status', op: 'equals', value: '2xx' }), newAssertion({ source: 'jsonpath', target: '$.user.id', op: 'equals', value: '7' }), newAssertion({ source: 'body', op: 'contains', value: 'zzz' })],
      extract: [newExtraction({ target: '$.token', variable: 'token' }), newExtraction({ target: '$.nope', variable: 'missing' })] })
    setupWorkspace([d], { vars: { base: 'https://api.x.io', user: 'maya' } })
    const out = await runDraft(d, 'c1')

    expect(calls[0]).toMatchObject({ method: 'POST', url: 'https://api.x.io/login', body: '{"u":"maya"}' })
    expect(out.request?.status).toBe(201)
    expect(out.tests.map((t) => t.passed)).toEqual([true, true, false])
    expect(out.extracted).toEqual([{ variable: 'token', value: 'tok-1', scope: 'environment', saved: true }, { variable: 'missing', value: '', scope: 'environment', saved: false }])
    expect(env().token).toBe('tok-1')
    expect(env().missing).toBeUndefined()
    expect(useRequestStore.getState().requests).toHaveLength(1)
    expect(useConsoleStore.getState().entries.at(-1)).toMatchObject({ level: 'request' })
  })

  it('does not send when a URL variable is undefined, and explains why', async () => {
    const calls = stubFetch(() => json({}))
    const d = newDraft({ id: 'b', url: '{{nope}}/x' })
    setupWorkspace([d], { vars: { base: 'x' } })
    const out = await runDraft(d, 'c1')
    expect(calls).toHaveLength(0)
    expect(out.errorKind).toBe('variables')
    expect(out.error).toMatch(/\{\{nope\}\}/)
  })

  it('answers from an enabled mock rule without touching the network', async () => {
    const calls = stubFetch(() => json({ real: true }))
    const d = newDraft({ id: 'm', url: 'https://x.io/api/users' })
    setupWorkspace([d])
    useMockStore.setState({ rules: [{ id: 'r', name: 'Users mock', method: 'GET', urlPattern: '/api/users', status: 200, headers: [{ name: 'Content-Type', value: 'application/json' }], body: '{"mock":true}', enabled: true, updatedAt: 0 }] })
    const out = await runDraft(d, 'c1')
    expect(calls).toHaveLength(0)
    expect(out.request).toMatchObject({ mockedBy: 'Users mock', responseBody: '{"mock":true}' })
  })

  it('times out on request, and distinguishes that from a user cancel', async () => {
    stubFetch((c) => new Promise<Response>(() => { void c }))
    globalThis.fetch = ((_u: unknown, init?: RequestInit) => new Promise((_res, rej) => init?.signal?.addEventListener('abort', () => rej(new DOMException('Aborted', 'AbortError'))))) as typeof fetch
    const slow = newDraft({ id: 't1', url: 'https://x.io/slow', settings: { timeoutMs: 120 } })
    setupWorkspace([slow])
    expect((await runDraft(slow, 'c1')).error).toBe('Request timed out after 120 ms.')

    const ac = new AbortController(); setTimeout(() => ac.abort(), 40)
    const c = newDraft({ id: 't2', url: 'https://x.io/slow', settings: { timeoutMs: 5000 } })
    setupWorkspace([c])
    expect((await runDraft(c, 'c1', { signal: ac.signal })).error).toBe('Request cancelled.')
  })

  it('reports an unreachable server', async () => {
    globalThis.fetch = (async () => { throw new TypeError('Failed to fetch') }) as typeof fetch
    const d = newDraft({ id: 'u', url: 'https://nowhere.invalid/x' })
    setupWorkspace([d])
    expect((await runDraft(d, 'c1')).error).toMatch(/Could not get a response from nowhere\.invalid/)
  })
})

describe('runDraft: auth', () => {
  it('Digest: answers the challenge and the server accepts it', async () => {
    const calls = stubFetch((c) => {
      const a = c.headers.get('authorization')
      if (!a) return new Response('no', { status: 401, headers: { 'www-authenticate': 'Digest realm="r1", qop="auth", nonce="abc123", opaque="op9", algorithm=MD5' } })
      const f = Object.fromEntries([...a.matchAll(/(\w+)=(?:"([^"]*)"|([^,\s]+))/g)].map((m) => [m[1], m[2] ?? m[3]]))
      const want = md5(`${md5('Mufasa:r1:Circle Of Life')}:${f.nonce}:${f.nc}:${f.cnonce}:${f.qop}:${md5('GET:/digest')}`)
      return new Response(f.response === want ? 'welcome' : 'bad digest', { status: f.response === want ? 200 : 403 })
    })
    const d = newDraft({ id: 'd1', url: 'https://api.x.io/digest', auth: auth({ type: 'digest', username: 'Mufasa', password: 'Circle Of Life' }) })
    setupWorkspace([d])
    const ok = await runDraft(d, 'c1')
    expect(ok.request).toMatchObject({ status: 200, responseBody: 'welcome' })
    expect(calls).toHaveLength(2)

    const bad = newDraft({ id: 'd2', url: 'https://api.x.io/digest', auth: auth({ type: 'digest', username: 'Mufasa', password: 'WRONG' }) })
    setupWorkspace([bad])
    expect((await runDraft(bad, 'c1')).request?.status).toBe(403)
  })

  it('AWS SigV4: sends a signed Authorization header with the session token', async () => {
    stubFetch(() => json({}))
    const d = newDraft({ id: 'a1', url: 'https://api.x.io/things?b=2&a=1', auth: auth({ type: 'awsv4', aws: { accessKey: 'AKID', secretKey: 'SECRET', sessionToken: 'TOK', region: 'eu-west-1', service: 'execute-api' } }) })
    setupWorkspace([d])
    const h = Object.fromEntries((await runDraft(d, 'c1')).request!.requestHeaders.map((x) => [x.name.toLowerCase(), x.value]))
    expect(h.authorization).toMatch(/^AWS4-HMAC-SHA256 Credential=AKID\/\d{8}\/eu-west-1\/execute-api\/aws4_request, SignedHeaders=host;x-amz-date;x-amz-security-token, Signature=[0-9a-f]{64}$/)
    expect(h['x-amz-security-token']).toBe('TOK')
  })

  describe('OAuth 2.0', () => {
    const oa = { ...emptyOAuth(), tokenUrl: '{{base}}/token', clientId: '{{cid}}', clientSecret: '{{sec}}', scope: 'read' }
    const server = () => {
      let n = 0
      const log: string[] = []
      const calls = stubFetch((c) => {
        const u = new URL(c.url)
        if (u.pathname === '/token') {
          n++
          const body = new URLSearchParams(String(c.body))
          const g = body.get('grant_type')
          log.push(`TOKEN ${g} basic=${c.headers.get('authorization') ? atob(c.headers.get('authorization')!.slice(6)) : '-'} body=${[...body.keys()].join(',')}`)
          return json({ access_token: `tok-${g}-${n}`, refresh_token: 'rt-1', expires_in: g === 'refresh_token' ? 3600 : 20 })
        }
        log.push(`API auth=${c.headers.get('authorization')}`)
        return json({})
      })
      return { calls, log }
    }
    const vars = { base: 'https://api.x.io', cid: 'my-client', sec: 's3cret' }

    it('fetches a token (client credentials, Basic header), uses it, persists it without marking the tab dirty', async () => {
      const { log } = server()
      const d = newDraft({ id: 'o1', url: '{{base}}/api', auth: auth({ type: 'oauth2', oauth: oa }) })
      setupWorkspace([d], { vars })
      await runDraft(d, 'c1')
      expect(log).toEqual(['TOKEN client_credentials basic=my-client:s3cret body=grant_type,scope', 'API auth=Bearer tok-client_credentials-1'])
      const st = useWorkspaceStore.getState()
      expect(st.tabs[0].draft.auth.oauth).toMatchObject({ accessToken: 'tok-client_credentials-1', refreshToken: 'rt-1' })
      expect(st.tabs[0].dirty).toBe(false)
      expect(st.collections[0].requests[0].auth.oauth?.accessToken).toBe('tok-client_credentials-1')
    })
    it('refreshes with the refresh token once the token is about to expire, but not while it is valid', async () => {
      const { log } = server()
      const d = newDraft({ id: 'o2', url: '{{base}}/api', auth: auth({ type: 'oauth2', oauth: { ...oa, accessToken: 'old', refreshToken: 'rt-0', expiresAt: Date.now() + 5_000 } }) })
      setupWorkspace([d], { vars })
      await runDraft(d, 'c1')
      expect(log[0]).toMatch(/^TOKEN refresh_token/)
      log.length = 0
      await runDraft(useWorkspaceStore.getState().tabs[0].draft, 'c1')
      expect(log).toEqual(['API auth=Bearer tok-refresh_token-1']) // long-lived now: no token call
    })
    it('password grant can send client credentials in the body', async () => {
      const { log } = server()
      const d = newDraft({ id: 'o3', url: '{{base}}/api', auth: auth({ type: 'oauth2', oauth: { ...oa, grant: 'password', username: 'maya', password: 'pw', clientAuth: 'body' } }) })
      setupWorkspace([d], { vars })
      await runDraft(d, 'c1')
      expect(log[0]).toBe('TOKEN password basic=- body=grant_type,username,password,scope,client_id,client_secret')
    })
    it('collection-level (inherited) tokens are stored on the collection', async () => {
      server()
      const d = newDraft({ id: 'o4', url: '{{base}}/api', auth: auth({ type: 'inherit' }) })
      setupWorkspace([d], { vars, collection: { auth: auth({ type: 'oauth2', oauth: oa }) } })
      await runDraft(d, 'c1')
      expect(useWorkspaceStore.getState().collections[0].auth?.oauth?.accessToken).toBe('tok-client_credentials-1')
    })
    it('authorization-code without a token sends no header and warns', async () => {
      const { log } = server()
      const d = newDraft({ id: 'o5', url: '{{base}}/api', auth: auth({ type: 'oauth2', oauth: { ...oa, grant: 'authorization_code', authUrl: 'https://a/authorize' } }) })
      setupWorkspace([d], { vars })
      await runDraft(d, 'c1')
      expect(log).toEqual(['API auth=null'])
    })
    it('surfaces a token-endpoint failure and does not send the request', async () => {
      const calls = stubFetch(() => json({ error: 'invalid_client', error_description: 'bad secret' }, 401))
      const d = newDraft({ id: 'o6', url: '{{base}}/api', auth: auth({ type: 'oauth2', oauth: oa }) })
      setupWorkspace([d], { vars })
      const out = await runDraft(d, 'c1')
      expect(out.error).toBe('OAuth 2.0: Token request failed (401): bad secret')
      expect(calls).toHaveLength(1)
    })
  })
})

describe('runDraft: scripts', () => {
  const echo = () => stubFetch((c) => {
    const u = new URL(c.url)
    if (u.pathname === '/login') return json({ token: 'T-1', user: { id: 7 } })
    if (u.pathname === '/me') return json({ me: true, auth: c.headers.get('authorization') })
    return json({ path: u.pathname + u.search, auth: c.headers.get('authorization') })
  })

  it('pre-request edits the outgoing request; post-response saves variables and adds tests', async () => {
    const calls = echo()
    const d = newDraft({ id: 's1', url: '{{base}}/orders',
      preScript: `pm.request.headers.upsert({ key: 'Authorization', value: 'Bearer ' + pm.environment.get('token') }); pm.request.url.query.add({ key: 'it', value: String(pm.info.iteration) }); pm.collectionVariables.set('seen', 'yes');`,
      testScript: `pm.test('echoes', () => pm.expect(pm.response.json().path).to.eql('/orders?it=1')); pm.globals.set('g', 'G');` })
    setupWorkspace([d], { vars: { base: 'https://x.io', token: 'abc' } })
    const out = await runDraft(d, 'c1')
    expect(calls[0].url).toBe('https://x.io/orders?it=1')
    expect(calls[0].headers.get('authorization')).toBe('Bearer abc')
    expect(out.tests).toMatchObject([{ label: 'echoes', passed: true }])
    expect(useWorkspaceStore.getState().collections[0].variables?.[0]).toMatchObject({ key: 'seen', value: 'yes' })
    expect(useWorkspaceStore.getState().globals[0]).toMatchObject({ key: 'g', value: 'G' })
  })

  it('collection scripts run before request scripts, and pm.sendRequest chains a login call', async () => {
    const calls = echo()
    const d = newDraft({ id: 's2', url: '{{base}}/me',
      preScript: `const login = await pm.sendRequest('{{base}}/login'); pm.environment.set('token', login.json().token); pm.request.headers.upsert({ key: 'Authorization', value: 'Bearer ' + pm.environment.get('token') });`,
      testScript: `pm.test('uses the token from the pre-request call', () => pm.expect(pm.response.json().auth).to.eql('Bearer T-1'));` })
    setupWorkspace([d], { vars: { base: 'https://x.io' }, collection: { preScript: `pm.environment.set('order', 'collection')`, testScript: `pm.test('collection test', () => pm.expect(pm.response.code).to.be.below(500))` } })
    const out = await runDraft(d, 'c1')
    expect(calls.map((c) => new URL(c.url).pathname)).toEqual(['/login', '/me'])
    expect(out.tests.map((t) => [t.label, t.passed])).toEqual([['collection test', true], ['uses the token from the pre-request call', true]])
    expect(env().token).toBe('T-1')
    expect(useRequestStore.getState().requests.map((r) => r.path)).toEqual(['/login', '/me']) // pm.sendRequest lands in History
    expect(useConsoleStore.getState().entries.some((e) => e.title.includes('pm.sendRequest GET https://x.io/login'))).toBe(true)
  })

  it('caps pm.sendRequest at 20 calls per run', async () => {
    echo()
    const d = newDraft({ id: 's3', url: 'https://x.io/me', preScript: `let ok = 0, err = ''; for (let i = 0; i < 25; i++) { try { await pm.sendRequest('https://x.io/me'); ok++ } catch (e) { err = e.message } } pm.environment.set('ok', String(ok)); pm.environment.set('err', err);` })
    setupWorkspace([d])
    await runDraft(d, 'c1')
    expect(env().ok).toBe('20')
    expect(env().err).toMatch(/limit reached \(20/)
  })

  it('a pre-request script error blocks the send; a test-script error becomes a failed test', async () => {
    const calls = echo()
    const pre = newDraft({ id: 'p1', url: 'https://x.io/me', preScript: `throw new Error('nope')` })
    setupWorkspace([pre])
    const out = await runDraft(pre, 'c1')
    expect(out).toMatchObject({ error: 'Pre-request script error: nope', errorKind: 'script' })
    expect(calls).toHaveLength(0)

    const post = newDraft({ id: 'p2', url: 'https://x.io/me', testScript: `null.boom()` })
    setupWorkspace([post])
    const res = await runDraft(post, 'c1')
    expect(res.request?.status).toBe(200)
    expect(res.tests.at(-1)).toMatchObject({ label: 'Script error', passed: false })
  })

  it('skips scripts (with a warning) when the collection has them disabled', async () => {
    const calls = echo()
    const d = newDraft({ id: 'x1', url: 'https://x.io/me', preScript: `pm.request.headers.upsert({ key: 'X-Pwned', value: '1' })`, testScript: `pm.test('t', () => {})` })
    setupWorkspace([d], { collection: { scriptsEnabled: false } })
    const out = await runDraft(d, 'c1')
    expect(calls[0].headers.get('x-pwned')).toBeNull()
    expect(out.tests).toEqual([])
    expect(useConsoleStore.getState().entries.some((e) => e.level === 'warn' && /disabled/.test(e.title))).toBe(true)
  })

  it('reports pm.setNextRequest', async () => {
    echo()
    const d = newDraft({ id: 'n1', url: 'https://x.io/me', testScript: `pm.setNextRequest('Other')` })
    setupWorkspace([d])
    expect((await runDraft(d, 'c1')).nextRequest).toEqual({ name: 'Other' })
  })
})

describe('workspace Send', () => {
  it('stores the response per tab, remembers it for restore, and ignores a second Send while one is running', async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => { release = r })
    stubFetch(async () => { await gate; return json({ ok: 1 }) })
    const d = newDraft({ id: 'w1', url: 'https://x.io/a' })
    setupWorkspace([d])
    const first = useWorkspaceStore.getState().send('w1')
    await wait(20)
    expect(useWorkspaceStore.getState().responses.w1.sending).toBe(true)
    void useWorkspaceStore.getState().send('w1') // ignored
    release(); await first
    const st = useWorkspaceStore.getState()
    expect(st.responses.w1.request?.status).toBe(200)
    expect(st.lastResponses.w1.requestId).toBe(st.responses.w1.request?.id)
    expect(useRequestStore.getState().requests).toHaveLength(1)
  })
  it('requires a URL', async () => {
    const d = newDraft({ id: 'w2', url: '   ' })
    setupWorkspace([d])
    await useWorkspaceStore.getState().send('w2')
    expect(useWorkspaceStore.getState().responses.w2).toBeUndefined()
  })
})

void kv
