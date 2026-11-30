import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { SCRIPT_LIMITS, diffVars, runScripts, setScriptBackend, setScriptWorker, type ScriptContext, type ScriptHost, type ScriptResult } from '@/lib/script/engine'

// In Node there is no Worker, so scripts run in-process — the same engine code the Worker hosts in the browser.
const LIMITS = { ...SCRIPT_LIMITS }
beforeAll(() => setScriptWorker(false))
afterEach(() => { Object.assign(SCRIPT_LIMITS, LIMITS); setScriptBackend('auto') })

const ctx = (over: Partial<ScriptContext> = {}): ScriptContext => ({
  event: 'test',
  environment: { base: 'https://x.io', n: '5' }, collectionVariables: { c1: 'cv' }, globals: { g: 'gv' }, iterationData: { user: 'maya' },
  request: { method: 'POST', url: '{{base}}/orders?a=1', headers: [{ key: 'Content-Type', value: 'application/json' }], body: { mode: 'raw', raw: '{"id":1}' }, name: 'Create', id: 'r1' },
  response: { code: 201, status: 'Created', headers: [{ key: 'Content-Type', value: 'application/json; charset=utf-8' }, { key: 'X-Trace', value: 'abc' }], body: '{"token":"tok-1","user":{"id":7,"name":"Maya","tags":["a","b"]},"ok":true,"n":3}', responseTime: 120, size: 99 },
  info: { iteration: 2, iterationCount: 3 },
  ...over,
})
const run = (code: string | string[], c = ctx(), host?: ScriptHost): Promise<ScriptResult> => runScripts(Array.isArray(code) ? code : [code], c, host)
const names = (r: ScriptResult, passed: boolean) => r.tests.filter((t) => t.passed === passed && !t.skipped).map((t) => t.name)

describe('pm.test / pm.expect / pm.response', () => {
  it('runs a typical test script', async () => {
    const r = await run(`
      const json = pm.response.json();
      pm.test('status', () => pm.response.to.have.status(201));
      pm.test('json', () => pm.response.to.be.json);
      pm.test('success', () => pm.response.to.be.success);
      pm.test('time', () => pm.expect(pm.response.responseTime).to.be.below(500));
      pm.test('token', () => { pm.expect(json).to.have.property('token'); pm.expect(json.token).to.be.a('string').and.to.match(/^tok-/); });
      pm.test('deep', () => { pm.expect(json.user).to.deep.equal({ id: 7, name: 'Maya', tags: ['a','b'] }); pm.expect(json.user.tags).to.have.lengthOf(2); pm.expect(json.user.tags).to.include('a'); });
      pm.test('header', () => { pm.response.to.have.header('X-Trace', 'abc'); pm.expect(pm.response.headers.get('content-type')).to.include('json'); });
      pm.test('not', () => pm.expect(json.ok).to.not.be.false);
      pm.test('length chain', () => pm.expect(json.user.tags).to.have.length.above(1));
      pm.test('keys', () => pm.expect(json.user).to.have.all.keys('id','name','tags'));
      pm.test.skip('skipped', () => {});
    `)
    expect(r.error).toBeNull()
    expect(names(r, false)).toEqual([])
    expect(names(r, true)).toHaveLength(10)
    expect(r.tests.find((t) => t.name === 'skipped')?.skipped).toBe(true)
  })
  it('reports failing assertions with readable messages', async () => {
    const r = await run(`pm.test('bad', () => pm.expect(3).to.equal(4)); pm.test('status', () => pm.response.to.have.status(200));`)
    expect(r.tests[0]).toMatchObject({ passed: false, error: 'AssertionError: expected 3 to equal 4' })
    expect(r.tests[1].error).toMatch(/status code 200 but got 201/)
  })
  it('supports async tests and top-level await', async () => {
    const r = await run(`
      pm.test('ok', async () => { const v = await Promise.resolve(41); pm.expect(v + 1).to.eql(42); });
      pm.test('late failure', async () => { await null; throw new Error('late'); });
      const x = await new Promise((res) => res('done')); pm.environment.set('x', x);
    `)
    expect(names(r, true)).toEqual(['ok'])
    expect(r.tests[1]).toMatchObject({ passed: false, error: 'late' })
    expect(r.environment.x).toBe('done')
  })
  it('supports the legacy tests[] / postman.* / responseCode API', async () => {
    const r = await run(`tests['Status is 201'] = responseCode.code === 201; postman.setEnvironmentVariable('legacy', responseBody.length); postman.setNextRequest(null);`)
    expect(names(r, true)).toEqual(['Status is 201'])
    expect(r.environment.legacy).toBe('80')
    expect(r).toMatchObject({ nextSet: true, next: null })
  })
})

describe('variables', () => {
  it('reads and writes every scope, and local variables stay local', async () => {
    const c = ctx()
    const r = await run(`
      pm.environment.set('token', pm.response.json().token);
      pm.environment.set('obj', { a: 1 });
      pm.collectionVariables.set('c2', 7);
      pm.globals.set('last', pm.response.code);
      pm.environment.unset('n');
      pm.variables.set('tmp', 'x');
      pm.test('reads', () => { pm.expect(pm.variables.get('user')).to.eql('maya'); pm.expect(pm.variables.get('c1')).to.eql('cv'); pm.expect(pm.variables.get('g')).to.eql('gv'); pm.expect(pm.variables.replaceIn('{{base}}/{{user}}')).to.eql('https://x.io/maya'); });
    `, c)
    expect(names(r, false)).toEqual([])
    const env = diffVars(c.environment, r.environment)
    expect(env.set).toEqual({ token: 'tok-1', obj: '{"a":1}' })
    expect(env.unset).toEqual(['n'])
    expect(diffVars(c.collectionVariables, r.collectionVariables).set).toEqual({ c2: '7' })
    expect(diffVars(c.globals, r.globals).set).toEqual({ last: '201' })
    expect(r.local).toEqual({ tmp: 'x' })
  })
  it('runs blocks in order, each in its own scope', async () => {
    const r = await run([`const a = 1; pm.environment.set('order', 'A');`, `const a = 2; pm.environment.set('order', pm.environment.get('order') + 'B' + a);`])
    expect(r.environment.order).toBe('AB2')
  })
  it('keeps variables set before an error, and stops later blocks', async () => {
    const r = await run([`pm.environment.set('before', '1'); null.boom();`, `pm.environment.set('never', '1')`])
    expect(r.error).toMatch(/TypeError/)
    expect(r.environment.before).toBe('1')
    expect(r.environment.never).toBeUndefined()
  })
  it('reports syntax errors', async () => {
    expect((await run('let = ;')).error).toMatch(/SyntaxError/)
  })
})

describe('pm.request (pre-request edits)', () => {
  it('edits method, URL query, headers and body', async () => {
    const r = await run(`
      pm.request.headers.add({ key: 'X-Req-Id', value: 'abc' });
      pm.request.headers.upsert({ key: 'Content-Type', value: 'application/x-test' });
      pm.request.url.query.add({ key: 'b', value: '2' });
      pm.request.method = 'PUT';
      pm.request.body.raw = JSON.stringify({ id: 2 });
      pm.setNextRequest('Other');
    `, ctx({ event: 'prerequest', response: undefined }))
    expect(r.request.method).toBe('PUT')
    expect(r.request.url).toBe('{{base}}/orders?a=1&b=2')
    expect(r.request).toMatchObject({ headersChanged: true, bodyChanged: true, bodyRaw: '{"id":2}' })
    expect(r.request.headers.map((h) => `${h.key}=${h.value}`)).toEqual(['Content-Type=application/x-test', 'X-Req-Id=abc'])
    expect(r).toMatchObject({ nextSet: true, next: 'Other' })
  })
  it('leaves an untouched request unchanged', async () => {
    const r = await run('pm.environment.set("a","1")', ctx({ event: 'prerequest', response: undefined }))
    expect(r.request).toMatchObject({ url: '{{base}}/orders?a=1', headersChanged: false, bodyChanged: false })
  })
})

describe('console and encoding helpers', () => {
  it('captures console output and encodes base64', async () => {
    const r = await run(`console.log('hi', {a:1}); console.warn('careful'); pm.environment.set('b', btoa('abc:5')); pm.environment.set('d', atob('YWJjOjU='));`)
    expect(r.logs).toEqual([{ level: 'log', text: 'hi {"a":1}' }, { level: 'warn', text: 'careful' }])
    expect(r.environment.b).toBe('YWJjOjU=')
    expect(r.environment.d).toBe('abc:5')
  })
})

describe('bundled libraries', () => {
  it('lodash, CryptoJS and moment work, as globals and via require', async () => {
    const r = await run(`
      pm.test('lodash', () => pm.expect(_.chunk([1,2,3,4,5], 2).length).to.eql(3));
      pm.test('lodash require', () => pm.expect(require('lodash').sum([1,2,3])).to.eql(6));
      pm.test('sha256', () => pm.expect(CryptoJS.SHA256('abc').toString()).to.eql('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'));
      pm.test('hmac', () => pm.expect(CryptoJS.HmacSHA256('msg', 'key').toString()).to.have.lengthOf(64));
      pm.test('moment', () => pm.expect(moment('2024-03-15').add(1, 'month').format('YYYY-MM-DD')).to.eql('2024-04-15'));
      pm.test('uuid', () => pm.expect(require('uuid').v4()).to.match(/^[0-9a-f-]{36}$/));
    `)
    expect(r.error).toBeNull()
    expect(names(r, false)).toEqual([])
    expect(names(r, true)).toHaveLength(6)
  })
  it('does not load libraries a script does not mention', async () => {
    // The probe builds the names at run time so the script text itself never mentions a library.
    const r = await run(`pm.test('none injected', () => pm.expect([String.fromCharCode(95), 'Crypto' + 'JS', 'mo' + 'ment'].filter((k) => k in globalThis)).to.eql([]))`)
    expect(names(r, true)).toEqual(['none injected'])
  })
  it('explains an unavailable module', async () => {
    const r = await run(`try { require('left-pad') } catch (e) { pm.environment.set('err', e.message) }`)
    expect(r.environment.err).toMatch(/not available.*Available: chai, lodash/)
  })
})

describe('pm.sendRequest', () => {
  const host = (calls: unknown[] = []): ScriptHost => ({
    sendRequest: async (req) => {
      calls.push(req)
      if (req.url.includes('boom')) throw new Error('network down')
      return { code: 200, status: 'OK', headers: [{ key: 'Content-Type', value: 'application/json' }], body: JSON.stringify({ url: req.url, auth: req.headers.find((h) => h.name === 'Authorization')?.value ?? null, body: req.body ?? null }), responseTime: 12, size: 10 }
    },
  })

  it('works with await, resolves {{variables}}, and builds the response helpers', async () => {
    const calls: { url: string; method: string }[] = []
    const r = await run(`
      const res = await pm.sendRequest('{{base}}/me');
      pm.test('code', () => pm.expect(res.code).to.eql(200));
      pm.test('json', () => pm.expect(res.json().url).to.eql('https://x.io/me'));
      pm.test('matchers', () => { res.to.have.status(200); res.to.be.json; });
    `, ctx(), host(calls))
    expect(names(r, false)).toEqual([])
    expect(calls[0]).toMatchObject({ method: 'GET', url: 'https://x.io/me' })
  })
  it('supports the callback style, object requests, headers and urlencoded bodies', async () => {
    const calls: { headers: { name: string; value: string }[]; body?: string }[] = []
    const r = await run(`
      await new Promise((resolve) => pm.sendRequest({ url: 'https://api.io/x', method: 'POST', header: { Authorization: 'Bearer {{user}}' }, body: { mode: 'urlencoded', urlencoded: [{ key: 'a', value: 'b c' }] } }, (err, res) => { pm.environment.set('seen', res.json().auth); resolve(); }));
    `, ctx(), host(calls))
    expect(r.environment.seen).toBe('Bearer maya')
    expect(calls[0].body).toBe('a=b%20c')
    expect(calls[0].headers).toContainEqual({ name: 'Content-Type', value: 'application/x-www-form-urlencoded' })
  })
  it('surfaces host errors to the script (promise and callback)', async () => {
    const r = await run(`
      try { await pm.sendRequest('https://x/boom') } catch (e) { pm.environment.set('p', e.message) }
      await new Promise((resolve) => pm.sendRequest('https://x/boom', (err) => { pm.environment.set('cb', err && err.message); resolve(); }));
    `, ctx(), host())
    expect(r.environment).toMatchObject({ p: 'network down', cb: 'network down' })
  })
  it('is unavailable without a host, and rejects form-data bodies', async () => {
    expect((await run(`try { await pm.sendRequest('https://x') } catch (e) { pm.environment.set('e', e.message) }`)).environment.e).toMatch(/not available/)
    expect((await run(`try { await pm.sendRequest({ url: 'https://x', method: 'POST', body: { mode: 'formdata' } }) } catch (e) { pm.environment.set('e', e.message) }`, ctx(), host())).environment.e).toMatch(/form-data/)
  })
  it('network wait time does not count against the CPU budget', async () => {
    SCRIPT_LIMITS.timeoutMs = 300
    const slow: ScriptHost = { sendRequest: () => new Promise((r) => setTimeout(() => r({ code: 200, status: 'OK', headers: [], body: '{}', responseTime: 1, size: 2 }), 700)) }
    const r = await run(`await pm.sendRequest('https://x'); pm.environment.set('after', 'yes')`, ctx(), slow)
    expect(r.error).toBeNull()
    expect(r.environment.after).toBe('yes')
  })
})

describe('sandbox isolation and limits', () => {
  it('has no network, timers, DOM or Node globals', async () => {
    const r = await run(`pm.test('isolated', () => { for (const g of ['fetch','XMLHttpRequest','setTimeout','setInterval','window','document','process','WebSocket','importScripts','chrome','localStorage']) pm.expect(typeof globalThis[g], g).to.equal('undefined'); });`)
    expect(names(r, false)).toEqual([])
    expect(names(r, true)).toEqual(['isolated'])
  })
  it('stops an infinite loop and the engine stays usable', async () => {
    SCRIPT_LIMITS.timeoutMs = 300
    const t0 = Date.now()
    expect((await run('while(true){}')).error).toBe('Script timed out after 0.3s')
    expect(Date.now() - t0).toBeLessThan(3000)
    expect((await run(`pm.environment.set('ok','1')`)).environment.ok).toBe('1')
  })
  it('stops a loop that starts after an await', async () => {
    SCRIPT_LIMITS.timeoutMs = 300
    expect((await run('await null; while(true){}')).error).toMatch(/timed out/)
    expect((await run(`pm.environment.set('ok','1')`)).environment.ok).toBe('1')
  })
  it('stops a runaway allocation loop and the engine stays usable', async () => {
    SCRIPT_LIMITS.timeoutMs = 500
    expect((await run(`const a = []; while (true) a.push('x'.repeat(1e5))`)).error).toMatch(/timed out|out of memory/)
    expect((await run(`pm.environment.set('ok','1')`)).environment.ok).toBe('1')
  })
  it('a script that blows past the memory limit still returns a result instead of rejecting', async () => {
    // Regression: QuickJS abort()s while freeing a VM pushed past its limit; that used to surface as a thrown RuntimeError.
    SCRIPT_LIMITS.memoryBytes = 4 * 1024 * 1024
    await expect(run(`const a = []; for (let i = 0; i < 500; i++) a.push('x'.repeat(1e5) + i); pm.environment.set('n', String(a.length))`)).resolves.toBeTruthy()
    expect((await run(`pm.environment.set('ok','1')`)).environment.ok).toBe('1')
  })
  it('keeps working on the plain-JavaScript fallback engine', async () => {
    setScriptBackend('asmjs')
    const r = await run(`pm.test('fallback', () => pm.expect(1 + 1).to.eql(2)); pm.environment.set('v', _.add(1, 2));`)
    expect(r.backend).toBe('asmjs')
    expect(names(r, true)).toEqual(['fallback'])
    expect(r.environment.v).toBe('3')
  })
})
