import { Channel, invoke } from '@tauri-apps/api/core'
import { fetch as pluginFetch } from '@tauri-apps/plugin-http'
import WebSocket, { type Message } from '@tauri-apps/plugin-websocket'
import { runScripts, type ScriptContext } from '@/lib/script/engine'
import { executeRequest, SendError } from '@/lib/client/send'
import { registerFile } from '@/lib/client/files'
import { httpFetch } from '@/lib/transport/http'
import { openSocket, type SocketHandlers } from '@/lib/transport/ws'
import { isDesktop } from '@/lib/env'

/**
 * Phase-0 checks, run inside the real Tauri webview (WKWebView on macOS, WebView2 on Windows).
 * The result is handed to Rust (`report`), which writes it to a file and exits, so the run needs no human.
 */

const HTTP = 'http://127.0.0.1:47123'
const WS = 'ws://127.0.0.1:47124'

interface Check { name: string; ok: boolean; detail: unknown }
const checks: Check[] = []
const out = document.getElementById('out')!
const trace = (msg: string) => { void invoke('trace', { msg: `${new Date().toISOString().slice(11, 23)} ${msg}` }).catch(() => undefined) }
window.addEventListener('error', (e) => trace(`window.onerror: ${e.message}`))
window.addEventListener('unhandledrejection', (e) => trace(`unhandledrejection: ${String(e.reason)}`))
trace('page script started')
const log = (c: Check) => { checks.push(c); out.textContent += `${c.ok ? 'PASS' : 'FAIL'}  ${c.name}  ${typeof c.detail === 'string' ? c.detail : JSON.stringify(c.detail)}\n` }

async function check(name: string, fn: () => Promise<{ ok: boolean; detail?: unknown } | void>) {
  trace(`> ${name}`)
  try {
    const r = await Promise.race([fn(), new Promise<never>((_, rej) => setTimeout(() => rej(new Error('check did not finish within 45 s')), 45_000))])
    log({ name, ok: r ? r.ok : true, detail: r?.detail ?? '' })
    trace(`< ${name} ${r && !r.ok ? 'FAIL' : 'ok'}`)
  } catch (e) {
    log({ name, ok: false, detail: `threw: ${e instanceof Error ? e.message : String(e)}` })
  }
}
const timeout = <T,>(p: Promise<T>, ms: number, what: string) => Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error(`timeout after ${ms} ms: ${what}`)), ms))])

/**
 * Same as WebSocket.connect(), but messages that arrive before the first listener is attached are kept and replayed.
 * The plugin drops them, which loses a close frame sent right after the handshake (seen on Windows/WebView2).
 */
async function connectBuffered(url: string, headers?: Record<string, string>) {
  const listeners = new Set<(m: Message) => void>()
  const buffer: Message[] = []
  const onMessage = new Channel<Message>()
  onMessage.onmessage = (m) => { if (listeners.size === 0) buffer.push(m); else listeners.forEach((l) => l(m)) }
  const config = headers ? { headers: Array.from(new Headers(headers).entries()) } : undefined
  const id = await invoke<number>('plugin:websocket|connect', { url, onMessage, config })
  const ws = new (WebSocket as unknown as new (id: number, l: Set<(m: Message) => void>) => WebSocket)(id, listeners)
  return { ws, listen: (cb: (m: Message) => void) => { listeners.add(cb); buffer.splice(0).forEach(cb); return () => listeners.delete(cb) } }
}

const ctx = (): ScriptContext => ({
  event: 'test', environment: {}, collectionVariables: {}, globals: {}, iterationData: {},
  request: { method: 'GET', url: 'http://x.test', headers: [], body: { mode: 'raw', raw: '' }, name: 'r', id: 'r1' },
  response: { code: 200, status: 'OK', headers: [], body: '{}', responseTime: 1, size: 2 },
  info: { iteration: 0, iterationCount: 1 },
})

async function main() {
  // ---- environment (informational) -------------------------------------------------------------------------------
  await check('env', async () => ({
    ok: true,
    detail: {
      userAgent: navigator.userAgent, origin: location.origin, secureContext: isSecureContext,
      worker: typeof Worker, wasm: typeof WebAssembly, indexedDB: typeof indexedDB,
      css: Object.fromEntries([['color-mix', 'color: color-mix(in srgb, red, blue)'], ['has', 'selector(:has(a))'], ['dvh', 'height: 100dvh'], ['text-wrap', 'text-wrap: balance'], ['container', 'container-type: inline-size']].map(([k, v]) => [k, v.startsWith('selector') ? CSS.supports(v) : CSS.supports(v.split(':')[0], v.split(':').slice(1).join(':').trim())])),
    },
  }))

  await check('secure-context-and-crypto-subtle', async () => {
    if (!isSecureContext || !crypto?.subtle) return { ok: false, detail: { secureContext: isSecureContext, subtle: !!crypto?.subtle } }
    const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('abc'))
    const hex = [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('')
    return { ok: hex === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', detail: hex.slice(0, 16) }
  })

  // ---- storage persistence (previous value comes from the previous launch) -----------------------------------------
  await check('storage-persists-between-launches', async () => {
    const prevLs = localStorage.getItem('spike')
    const wroteLs = `ls-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    localStorage.setItem('spike', wroteLs)
    const db = await new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open('spike', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) })
    const wroteIdb = `idb-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const prevIdb = await new Promise<unknown>((res) => { const g = db.transaction('kv').objectStore('kv').get('k'); g.onsuccess = () => res(g.result); g.onerror = () => res(null) })
    await new Promise<void>((res) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(wroteIdb, 'k'); t.oncomplete = () => res() })
    db.close()
    // The runner checks that launch 2 reads back exactly what launch 1 wrote.
    return { ok: true, detail: { previousLocalStorage: prevLs, previousIndexedDB: prevIdb ?? null, wroteLocalStorage: wroteLs, wroteIndexedDB: wroteIdb } }
  })

  // ---- script sandbox (the real engine and worker from src/lib/script) ----------------------------------------------
  await check('script-sandbox-runs-pm-test', async () => {
    const r = await timeout(runScripts([`pm.test('adds', () => pm.expect(1 + 1).to.equal(2)); pm.environment.set('a', '1')`], ctx()), 20_000, 'script')
    return { ok: !r.error && r.tests[0]?.passed === true && r.environment.a === '1', detail: { backend: r.backend, tests: r.tests.length, error: r.error } }
  })

  await check('script-infinite-loop-stopped-and-ui-stays-responsive', async () => {
    let ticks = 0
    const timer = setInterval(() => { ticks++ }, 50)
    const t0 = performance.now()
    const r = await timeout(runScripts(['while (true) {}'], ctx()), 30_000, 'infinite loop')
    const ms = Math.round(performance.now() - t0)
    clearInterval(timer)
    const after = await timeout(runScripts([`pm.test('still works', () => {})`], ctx()), 20_000, 'script after loop')
    // ~3 s limit at 50 ms per tick => ~60 ticks if the main thread was free. Demand at least a third of that.
    const responsive = ticks >= Math.floor(ms / 50 / 3)
    return { ok: !!r.error && /timed out|time/i.test(r.error) && responsive && !after.error && after.tests.length === 1, detail: { ms, ticks, error: r.error, backend: r.backend, enginesHealthyAfter: !after.error } }
  })

  // ---- HTTP: what a plain browser fetch can't do -------------------------------------------------------------------
  await check('http-browser-fetch-is-blocked-by-cors (expected, for contrast)', async () => {
    try { await fetch(`${HTTP}/plain`); return { ok: false, detail: 'browser fetch unexpectedly succeeded' } } catch (e) { return { ok: true, detail: `blocked: ${e instanceof Error ? e.message : e}` } }
  })

  await check('http-plugin-fetch-bypasses-cors', async () => {
    const r = await timeout(pluginFetch(`${HTTP}/plain`), 10_000, 'plugin fetch')
    const body = await r.text()
    return { ok: r.status === 200 && body === 'plain', detail: { status: r.status, body } }
  })

  await check('http-forbidden-request-headers-are-sent', async () => {
    const sent = { Cookie: 'a=b', Origin: 'http://example.test', Referer: 'http://example.test/x', 'User-Agent': 'InspectmanSpike/1', 'X-Test': '1' }
    const r = await timeout(pluginFetch(`${HTTP}/echo`, { method: 'POST', headers: sent, body: JSON.stringify({ hello: 'world' }) }), 10_000, 'echo')
    const echo = (await r.json()) as { method: string; headers: Record<string, string>; body: string }
    const seen = echo.headers
    const got = { cookie: seen.cookie, origin: seen.origin, referer: seen.referer, userAgent: seen['user-agent'], x: seen['x-test'] }
    const ok = got.cookie === 'a=b' && got.origin === 'http://example.test' && got.referer === 'http://example.test/x' && got.userAgent === 'InspectmanSpike/1' && got.x === '1' && echo.method === 'POST' && echo.body === '{"hello":"world"}'
    return { ok, detail: got }
  })

  await check('http-has-no-hidden-cookie-jar (cookies from one response must not reappear on the next request)', async () => {
    await pluginFetch(`${HTTP}/setcookie`)
    const echo = (await (await pluginFetch(`${HTTP}/echo`)).json()) as { headers: Record<string, string> }
    return { ok: !('cookie' in echo.headers), detail: { cookieSeenByServer: echo.headers.cookie ?? null } }
  })

  await check('http-redirects-can-be-followed-or-observed', async () => {
    const follow = await pluginFetch(`${HTTP}/redirect`)
    const followed = { status: follow.status, body: await follow.text() }
    const manual = await pluginFetch(`${HTTP}/redirect`, { maxRedirections: 0 })
    const observed = { status: manual.status, location: manual.headers.get('location') }
    return { ok: followed.status === 200 && followed.body === 'final' && observed.status === 302 && observed.location === '/final', detail: { followed, observed } }
  })

  await check('http-request-can-be-aborted', async () => {
    const ac = new AbortController()
    setTimeout(() => ac.abort(), 300)
    const t0 = performance.now()
    try { await pluginFetch(`${HTTP}/slow`, { signal: ac.signal }); return { ok: false, detail: 'slow request was not aborted' } }
    catch (e) { const ms = Math.round(performance.now() - t0); return { ok: ms < 2500, detail: { abortedAfterMs: ms, error: e instanceof Error ? e.message : String(e) } } }
  })

  await check('http-sse-streams-incrementally', async () => {
    const t0 = performance.now()
    const r = await pluginFetch(`${HTTP}/sse`)
    const reader = r.body?.getReader()
    if (!reader) return { ok: false, detail: 'response has no readable body stream' }
    let chunks = 0, firstAt = -1, text = ''
    for (;;) {
      const { done, value } = await timeout(reader.read(), 10_000, 'sse read')
      if (done) break
      if (firstAt < 0) firstAt = Math.round(performance.now() - t0)
      chunks++; text += new TextDecoder().decode(value)
    }
    const total = Math.round(performance.now() - t0)
    const events = (text.match(/event: tick/g) ?? []).length
    return { ok: events === 4 && chunks >= 2 && firstAt < total - 200, detail: { events, chunks, firstChunkMs: firstAt, totalMs: total } }
  })

  await check('http-response-set-cookie-is-readable (needed for our own cookie jar)', async () => {
    const r = await pluginFetch(`${HTTP}/setcookie`)
    const h = r.headers as Headers & { getSetCookie?: () => string[] }
    const list = typeof h.getSetCookie === 'function' ? h.getSetCookie() : []
    const joined = h.get('set-cookie')
    return { ok: (list.length === 2) || (joined?.includes('a=1') === true && joined.includes('b=2')), detail: { getSetCookie: list, get: joined } }
  })

  // ---- The app's own send pipeline (src/lib/client/send.ts) running on the desktop transport ---------------------------
  await check('app-detects-desktop', async () => ({ ok: isDesktop(), detail: { isDesktop: isDesktop() } }))

  await check('app-send-post-with-forbidden-headers', async () => {
    const r = await executeRequest({ method: 'POST', url: `${HTTP}/echo`, headers: [{ name: 'Cookie', value: 'sid=1' }, { name: 'Origin', value: 'http://o.test' }, { name: 'Content-Type', value: 'application/json' }, { name: 'X-A', value: 'b' }], body: '{"a":1}' }, [])
    const echo = JSON.parse(r.responseBody ?? '{}') as { headers: Record<string, string>; body: string }
    return { ok: r.status === 200 && echo.headers.cookie === 'sid=1' && echo.headers.origin === 'http://o.test' && echo.headers['x-a'] === 'b' && echo.body === '{"a":1}', detail: { status: r.status, durationMs: r.duration, protocol: r.protocol } }
  })

  await check('app-send-multipart-file-upload', async () => {
    const fileId = registerFile(new File(['hello-file'], 'a.txt', { type: 'text/plain' }))
    const r = await executeRequest({ method: 'POST', url: `${HTTP}/echo`, headers: [], multipart: [{ key: 'note', kind: 'text', value: 'hi' }, { key: 'file', kind: 'file', value: '', fileName: 'a.txt', fileId }] }, [])
    const echo = JSON.parse(r.responseBody ?? '{}') as { headers: Record<string, string>; body: string }
    return { ok: /^multipart\/form-data; boundary=/.test(echo.headers['content-type'] ?? '') && echo.body.includes('name="note"') && echo.body.includes('hi') && echo.body.includes('filename="a.txt"') && echo.body.includes('hello-file'), detail: { contentType: echo.headers['content-type'] } }
  })

  await check('app-send-follows-redirects-and-reports-non-2xx', async () => {
    const a = await executeRequest({ method: 'GET', url: `${HTTP}/redirect`, headers: [] }, [])
    const b = await executeRequest({ method: 'GET', url: `${HTTP}/nope`, headers: [] }, [])
    return { ok: a.status === 200 && a.responseBody === 'final' && b.status === 404 && b.responseBody === 'nope', detail: { redirect: a.status, missing: b.status } }
  })

  await check('app-send-redirect-hops-keep-their-cookies-and-show-the-chain', async () => {
    const r = await executeRequest({ method: 'GET', url: `${HTTP}/hop1`, headers: [] }, [], undefined, { sendCookies: true })
    return { ok: r.status === 200 && r.responseBody === 'cookie:hop=1' && r.redirects?.length === 1 && r.redirects[0].status === 302, detail: { body: r.responseBody, redirects: r.redirects } }
  })

  await check('app-send-binary-response-is-summarised', async () => {
    const r = await executeRequest({ method: 'GET', url: `${HTTP}/binary`, headers: [] }, [])
    return { ok: r.size === 1000 && (r.responseBody ?? '').startsWith('[Binary response'), detail: { size: r.size, body: r.responseBody } }
  })

  await check('app-send-timeout-message', async () => {
    try { await executeRequest({ method: 'GET', url: `${HTTP}/slow`, headers: [], timeoutMs: 400 }, []); return { ok: false, detail: 'did not time out' } }
    catch (e) { return { ok: e instanceof SendError && /timed out after 400 ms/.test(e.message), detail: e instanceof Error ? e.message : String(e) } }
  })

  await check('app-send-cancel-is-an-AbortError', async () => {
    const ac = new AbortController(); setTimeout(() => ac.abort(), 300)
    try { await executeRequest({ method: 'GET', url: `${HTTP}/slow`, headers: [] }, [], ac.signal); return { ok: false, detail: 'was not cancelled' } }
    catch (e) { return { ok: e instanceof DOMException && e.name === 'AbortError', detail: e instanceof Error ? `${e.name}: ${e.message}` : String(e) } }
  })

  await check('app-send-unreachable-host-gives-a-clear-message (no CORS talk)', async () => {
    let raw = ''
    try { await httpFetch('http://127.0.0.1:1/') } catch (e) { raw = e instanceof Error ? e.message : String(e) }   // what the native client says on its own
    try { await executeRequest({ method: 'GET', url: 'http://127.0.0.1:1/', headers: [] }, []); return { ok: false, detail: 'unexpectedly connected' } }
    catch (e) { const m = e instanceof Error ? e.message : String(e); return { ok: e instanceof SendError && /^Could not get a response from 127\.0\.0\.1:1/.test(m) && !/CORS/.test(m) && /Details: .*(refused|os error)/i.test(m), detail: { message: m.replace(/\n+/g, ' | '), nativeClientSaid: raw } } }
  })

  await check('app-stream-cancel-ends-the-reader-and-flags-the-signal (SSE disconnect)', async () => {
    const ac = new AbortController()
    const res = await httpFetch(`${HTTP}/sse`, { signal: ac.signal })
    const reader = res.body!.getReader()
    await reader.read()
    ac.abort()
    let ended: string
    try { const { done } = await timeout(reader.read(), 3000, 'read after abort'); ended = done ? 'done' : 'got more data' } catch (e) { ended = `rejected: ${e instanceof Error ? e.message : e}` }
    return { ok: ac.signal.aborted && (ended === 'done' || ended.startsWith('rejected')), detail: { aborted: ac.signal.aborted, afterAbort: ended } }
  })

  // ---- The app's own WebSocket transport (src/lib/transport/ws.ts) ---------------------------------------------------
  const recorder = () => { const log: string[] = []; const h: SocketHandlers = { onOpen: () => log.push('open'), onText: (t) => log.push(`text:${t}`), onBinary: (n) => log.push(`binary:${n}`), onClose: (c) => log.push(`close:${c.code}:${c.reason}`), onError: (d) => log.push(`error:${d}`) }; return { log, h } }
  const until = (cond: () => boolean, ms: number, what: string) => timeout(new Promise<void>((res) => { const t = setInterval(() => { if (cond()) { clearInterval(t); res() } }, 20) }), ms, what)

  await check('app-ws-headers-subprotocol-greeting-and-echo', async () => {
    const { log, h } = recorder()
    const sock = await timeout(openSocket(WS, { protocols: ['chat'], headers: [{ name: 'Authorization', value: 'Bearer app-token' }] }, h), 10_000, 'openSocket')
    await until(() => log.some((l) => l.startsWith('text:')), 3000, 'greeting')
    sock.send('ping')
    await until(() => log.includes('text:echo:ping'), 3000, 'echo')
    const greeting = JSON.parse(log.find((l) => l.startsWith('text:{'))!.slice(5)) as { handshakeAuthorization?: string; selectedProtocol?: string }
    sock.close()
    await until(() => log.some((l) => l.startsWith('close:')), 3000, 'close')
    return { ok: log[0] === 'open' && greeting.handshakeAuthorization === 'Bearer app-token' && greeting.selectedProtocol === 'chat' && log.filter((l) => l.startsWith('close:')).length === 1, detail: { log: log.map((l) => l.slice(0, 60)), greeting } }
  })

  await check('app-ws-close-code-4401-after-handshake-is-delivered', async () => {
    const { log, h } = recorder()
    await timeout(openSocket(WS, { protocols: [], headers: [] }, h), 10_000, 'openSocket without auth')
    await until(() => log.some((l) => l.startsWith('close:')), 4000, 'close 4401')
    return { ok: log.includes('close:4401:unauthorized') && log.indexOf('open') < log.indexOf('close:4401:unauthorized'), detail: log }
  })

  await check('app-ws-connection-failure-says-why', async () => {
    const { h } = recorder()
    try { await timeout(openSocket('ws://127.0.0.1:1', { protocols: [], headers: [] }, h), 12_000, 'openSocket to a closed port'); return { ok: false, detail: 'unexpectedly connected' } }
    catch (e) { const m = e instanceof Error ? e.message : String(e); return { ok: m.length > 0 && !/timeout after/.test(m), detail: m } }
  })

  // ---- WebSocket ----------------------------------------------------------------------------------------------------
  // The server greets right after the handshake. With the plugin as-is the greeting can arrive before a listener exists and is lost.
  await check('websocket-via-plugin-as-is (informational: first server message can be lost)', async () => {
    const msgs: string[] = []
    const ws = await timeout(WebSocket.connect(WS, { headers: { Authorization: 'Bearer spike-token' } }), 10_000, 'ws connect')
    ws.addListener((m) => { if (m.type === 'Text') msgs.push(m.data as string) })
    await ws.send({ type: 'Text', data: 'ping' })
    await new Promise((r) => setTimeout(r, 1500))
    await ws.disconnect()
    const greeting = msgs.find((m) => m.startsWith('{'))
    return { ok: true, detail: { greetingReceived: !!greeting, echoReceived: msgs.includes('echo:ping'), headerSeenByServer: greeting ? (JSON.parse(greeting) as { handshakeAuthorization?: string }).handshakeAuthorization : null } }
  })

  // The server closes with 4401 straight after the handshake. With the plugin as-is the frame can be lost (a race).
  await check('websocket-close-code-via-plugin-as-is (informational: known race)', async () => {
    let close: { code?: number; reason?: string } | null = null
    const ws = await timeout(WebSocket.connect(WS), 10_000, 'ws connect without auth')
    ws.addListener((m) => { if (m.type === 'Close') close = (m.data as { code?: number; reason?: string } | null) ?? {} })
    await new Promise((r) => setTimeout(r, 1500))
    return { ok: true, detail: { closeFrameReceived: !!close, close } }
  })

  await check('websocket-close-code-via-buffered-connect (4401 unauthorized)', async () => {
    let close: { code?: number; reason?: string } | null = null
    const { listen } = await timeout(connectBuffered(WS), 10_000, 'buffered ws connect without auth')
    await new Promise((r) => setTimeout(r, 300))   // listener attached late on purpose, like real UI code
    listen((m) => { if (m.type === 'Close') close = (m.data as { code?: number; reason?: string } | null) ?? {} })
    await timeout(new Promise<void>((res) => { const t = setInterval(() => { if (close) { clearInterval(t); res() } }, 25) }), 5000, 'close frame')
    return { ok: (close as { code?: number } | null)?.code === 4401, detail: close }
  })

  await check('websocket-buffered-connect-handshake-headers-and-echo', async () => {
    const msgs: string[] = []
    const { ws, listen } = await timeout(connectBuffered(WS, { Authorization: 'Bearer spike-token' }), 10_000, 'buffered ws connect')
    await new Promise((r) => setTimeout(r, 300))   // the first message is already waiting in the buffer
    listen((m) => { if (m.type === 'Text') msgs.push(m.data as string) })
    await ws.send({ type: 'Text', data: 'ping' })
    await timeout(new Promise<void>((res) => { const t = setInterval(() => { if (msgs.length >= 2) { clearInterval(t); res() } }, 25) }), 5000, 'ws messages')
    await ws.disconnect()
    const first = JSON.parse(msgs[0]) as { handshakeAuthorization?: string }
    return { ok: first.handshakeAuthorization === 'Bearer spike-token' && msgs[1] === 'echo:ping', detail: { first, second: msgs[1] } }
  })
}

main()
  .catch((e) => log({ name: 'spike-crashed', ok: false, detail: String(e) }))
  .finally(async () => {
    const summary = { when: new Date().toISOString(), passed: checks.filter((c) => c.ok).length, failed: checks.filter((c) => !c.ok).length, checks }
    document.querySelector('h1')!.textContent = `Inspectman desktop spike: ${summary.passed} passed, ${summary.failed} failed`
    try { await invoke('report', { json: JSON.stringify(summary, null, 2) }) } catch (e) { out.textContent += `\nreport failed: ${e}\n` }
  })
