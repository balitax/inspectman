import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { WebSocketServer } from 'ws'
import { kv, newDraft } from '@/lib/client/build'
import { useRealtimeStore } from '@/stores/realtime-store'
import { useWorkspaceStore } from '@/stores/workspace-store'
import { auth, setupWorkspace, wait } from '../helpers'

// Node 22+ ships a global WebSocket client; skip on older runtimes.
describe.skipIf(typeof WebSocket === 'undefined')('realtime store (WebSocket + SSE against real local servers)', () => {
  let http: Server
  let wss: WebSocketServer
  let sport = 0
  let wport = 0
  const sseSeen: string[] = []

  beforeAll(async () => {
    http = createServer((req, res) => {
      sseSeen.push(`${req.url} accept=${req.headers.accept} auth=${req.headers.authorization} x=${req.headers['x-custom']}`)
      if (req.url === '/nope') { res.writeHead(403); res.end('no'); return }
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write('data: first\n\n')
      res.write('event: price\ndata: {"p":1.5}\n\n')
      setTimeout(() => { res.write('data: later\n\n'); setTimeout(() => res.end(), 40) }, 40)
    })
    await new Promise<void>((r) => http.listen(0, r))
    sport = (http.address() as AddressInfo).port
    wss = new WebSocketServer({ port: 0 })
    await new Promise((r) => wss.on('listening', r))
    wport = (wss.address() as AddressInfo).port
    wss.on('connection', (s) => { s.send(`hello sub=${s.protocol}`); s.on('message', (m) => s.send(`echo:${m}`)) })
  })
  afterAll(() => { wss.close(); http.close() })

  const sessions = () => useRealtimeStore.getState().sessions
  const texts = (id: string) => sessions()[id].messages.map((m) => `${m.dir}${m.event && m.event !== 'message' ? `[${m.event}]` : ''}:${m.data}`)
  const setup = (drafts: ReturnType<typeof newDraft>[]) => setupWorkspace(drafts, { vars: { sp: String(sport), wp: String(wport), tok: 'T0K' } })

  it('SSE: streams named events, sends custom headers and resolved auth, then closes', async () => {
    const d = newDraft({ id: 's1', kind: 'sse', url: 'http://127.0.0.1:{{sp}}/stream', headers: [kv('X-Custom', 'yes')], auth: auth({ type: 'bearer', token: '{{tok}}' }) })
    setup([d])
    await useRealtimeStore.getState().connect('s1')
    expect(sessions().s1.status).toBe('closed')
    expect(texts('s1')).toEqual(expect.arrayContaining(['in:first', 'in[price]:{"p":1.5}', 'in:later']))
    expect(sseSeen.at(-1)).toContain('accept=text/event-stream')
    expect(sseSeen.at(-1)).toContain('auth=Bearer T0K')
    expect(sseSeen.at(-1)).toContain('x=yes')
  })
  it('SSE: reports a non-2xx answer as an error', async () => {
    setup([newDraft({ id: 's2', kind: 'sse', url: 'http://127.0.0.1:{{sp}}/nope' })])
    await useRealtimeStore.getState().connect('s2')
    expect(sessions().s2.status).toBe('error')
    expect(texts('s2').at(-1)).toContain('403')
  })
  it('WebSocket: connects with a subprotocol, sends with variables, counts bytes, disconnects', async () => {
    setup([newDraft({ id: 'w1', kind: 'ws', url: 'ws://127.0.0.1:{{wp}}/', wsProtocols: 'chat' })])
    const rt = useRealtimeStore.getState()
    await rt.connect('w1'); await wait(150)
    expect(sessions().w1.status).toBe('open')
    expect(texts('w1')).toContain('in:hello sub=chat')
    expect(rt.send('w1', 'ping {{tok}}')).toBe(true)
    await wait(120)
    expect(texts('w1')).toEqual(expect.arrayContaining(['out:ping T0K', 'in:echo:ping T0K']))
    expect(sessions().w1.bytesOut).toBeGreaterThan(0)
    rt.disconnect('w1'); await wait(120)
    expect(sessions().w1.status).toBe('closed')
  })
  it('WebSocket: refuses to send while not connected, and reports unreachable servers', async () => {
    setup([newDraft({ id: 'w2', kind: 'ws', url: 'ws://127.0.0.1:1/' })])
    const rt = useRealtimeStore.getState()
    expect(rt.send('w2', 'x')).toBe(false)
    await rt.connect('w2'); await wait(300)
    expect(sessions().w2.status).toBe('error')
  })
  it('WebSocket: reports that handshake headers are not sent outside the extension', async () => {
    setup([newDraft({ id: 'w3', kind: 'ws', url: 'ws://127.0.0.1:{{wp}}/', auth: auth({ type: 'bearer', token: 't' }) })])
    await useRealtimeStore.getState().connect('w3'); await wait(150)
    expect(texts('w3').join('\n')).toMatch(/Not sent: Authorization/)
  })
  it('validates URL schemes and forgets a session when its tab closes', async () => {
    setup([newDraft({ id: 'v1', kind: 'ws', url: 'http://x.io' })])
    await useRealtimeStore.getState().connect('v1')
    expect(sessions().v1).toBeUndefined()

    setup([newDraft({ id: 'w4', kind: 'ws', url: 'ws://127.0.0.1:{{wp}}/' })])
    await useRealtimeStore.getState().connect('w4'); await wait(150)
    expect(sessions().w4).toBeDefined()
    useWorkspaceStore.setState({ tabs: [] }); await wait(200)
    expect(sessions().w4).toBeUndefined()
  })
})
