import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openSocket, type SocketHandlers } from '@/lib/transport/ws'

// ---- a fake of the native side: a Channel we can push messages into, and the plugin commands ----
class FakeChannel<T> { onmessage: (m: T) => void = () => {} }
let channel: FakeChannel<unknown>
let connectArgs: { url: string; config: { headers: [string, string][] } } | undefined
let connectImpl: () => Promise<number>
const sent: unknown[] = []
const disconnect = vi.fn(async () => undefined)

vi.mock('@tauri-apps/api/core', () => ({
  Channel: FakeChannel,
  invoke: vi.fn(async (cmd: string, args: { url: string; onMessage: FakeChannel<unknown>; config: { headers: [string, string][] } }) => {
    if (cmd !== 'plugin:websocket|connect') throw new Error(`unexpected command ${cmd}`)
    channel = args.onMessage; connectArgs = { url: args.url, config: args.config }
    return connectImpl()
  }),
}))
vi.mock('@tauri-apps/plugin-websocket', () => ({
  default: class { constructor(public id: number) {} send = async (m: unknown) => { sent.push(m) }; disconnect = disconnect },
}))

const setDesktop = (on: boolean) => { if (on) (globalThis as Record<string, unknown>).__TAURI_INTERNALS__ = {}; else delete (globalThis as Record<string, unknown>).__TAURI_INTERNALS__ }
const handlers = () => {
  const log: string[] = []
  const h: SocketHandlers = {
    onOpen: (i) => log.push(`open:${i.protocol}`), onText: (t) => log.push(`text:${t}`), onBinary: (n) => log.push(`binary:${n}`),
    onClose: (c) => log.push(`close:${c.code}:${c.reason}`), onError: (d) => log.push(`error:${d}`),
  }
  return { h, log }
}
const tick = () => new Promise((r) => setTimeout(r, 0))

beforeEach(() => { setDesktop(true); sent.length = 0; disconnect.mockClear(); connectArgs = undefined; connectImpl = async () => 7 })
afterEach(() => { setDesktop(false); vi.unstubAllGlobals() })

describe('desktop WebSocket', () => {
  it('sends handshake headers and the subprotocols', async () => {
    const { h } = handlers()
    await openSocket('wss://x.test/ws', { protocols: ['chat', 'v2'], headers: [{ name: 'Authorization', value: 'Bearer t' }] }, h)
    expect(connectArgs?.url).toBe('wss://x.test/ws')
    expect(connectArgs?.config.headers).toEqual([['Authorization', 'Bearer t'], ['Sec-WebSocket-Protocol', 'chat, v2']])
  })

  it('a greeting sent right after the handshake is delivered after onOpen, in order (the plugin alone loses it)', async () => {
    const { h, log } = handlers()
    connectImpl = async () => { channel.onmessage({ type: 'Text', data: 'hello' }); channel.onmessage({ type: 'Text', data: 'second' }); return 7 }
    const sock = await openSocket('ws://x.test', { protocols: [], headers: [] }, h)
    expect(log).toEqual(['open:', 'text:hello', 'text:second'])
    expect(sock.isOpen).toBe(true)
    channel.onmessage({ type: 'Text', data: 'live' })
    expect(log.at(-1)).toBe('text:live')
  })

  it('a close frame sent right after the handshake is not lost, and onClose fires exactly once', async () => {
    const { h, log } = handlers()
    connectImpl = async () => { channel.onmessage({ type: 'Close', data: { code: 4401, reason: 'unauthorized' } }); return 7 }
    const sock = await openSocket('ws://x.test', { protocols: [], headers: [] }, h)
    expect(log).toEqual(['open:', 'close:4401:unauthorized'])
    expect(sock.isOpen).toBe(false)
    channel.onmessage({ type: 'Close', data: { code: 1000, reason: 'again' } })
    expect(log.filter((l) => l.startsWith('close'))).toHaveLength(1)
  })

  it('reports binary frames by size and ignores ping/pong', async () => {
    const { h, log } = handlers()
    const sock = await openSocket('ws://x.test', { protocols: [], headers: [] }, h)
    channel.onmessage({ type: 'Binary', data: [1, 2, 3] }); channel.onmessage({ type: 'Ping', data: [] }); channel.onmessage({ type: 'Pong', data: [] })
    expect(log).toEqual(['open:', 'binary:3'])
    sock.close()
  })

  it('send() writes a text frame; close() disconnects once and reports 1000', async () => {
    const { h, log } = handlers()
    const sock = await openSocket('ws://x.test', { protocols: [], headers: [] }, h)
    sock.send('ping')
    await tick()
    expect(sent).toEqual([{ type: 'Text', data: 'ping' }])
    sock.close(); await tick(); await tick()
    expect(disconnect).toHaveBeenCalled()
    expect(log).toContain('close:1000:client closed')
    channel.onmessage({ type: 'Close', data: { code: 1000, reason: 'echo' } })
    expect(log.filter((l) => l.startsWith('close'))).toHaveLength(1)
  })

  it('a failed connection rejects with the real reason', async () => {
    const { h } = handlers()
    connectImpl = async () => { throw 'HTTP error: 401 Unauthorized' }
    await expect(openSocket('ws://x.test', { protocols: [], headers: [] }, h)).rejects.toThrow('HTTP error: 401 Unauthorized')
  })

  it('aborting while connecting gives up, and a socket that opens late is closed again', async () => {
    const { h, log } = handlers()
    let finish!: (id: number) => void
    connectImpl = () => new Promise<number>((r) => { finish = r })
    const ac = new AbortController()
    const p = openSocket('ws://x.test', { protocols: [], headers: [], signal: ac.signal }, h)
    await tick(); ac.abort()
    await expect(p).rejects.toMatchObject({ name: 'AbortError' })
    finish(9); await tick(); await tick()
    expect(disconnect).toHaveBeenCalledTimes(1)
    expect(log).toEqual([])
  })

  it('aborting an open socket closes it', async () => {
    const { h, log } = handlers()
    const ac = new AbortController()
    await openSocket('ws://x.test', { protocols: [], headers: [], signal: ac.signal }, h)
    ac.abort(); await tick(); await tick()
    expect(log).toContain('close:1000:client closed')
  })
})

describe('browser WebSocket', () => {
  it('web and extension keep using the browser WebSocket and its events', async () => {
    setDesktop(false)
    const made: { url: string; protocols?: string[]; sock: Record<string, unknown> }[] = []
    class FakeWS {
      static OPEN = 1
      readyState = 0; protocol = 'chat'; binaryType = ''
      onopen: (() => void) | null = null; onmessage: ((e: { data: unknown }) => void) | null = null; onerror: (() => void) | null = null; onclose: ((e: { code: number; reason: string }) => void) | null = null
      constructor(public url: string, public protocols?: string[]) { made.push({ url, protocols, sock: this as never }) }
      send = vi.fn(); close = vi.fn()
    }
    vi.stubGlobal('WebSocket', FakeWS)
    const { h, log } = handlers()
    const sock = await openSocket('wss://x.test', { protocols: ['chat'], headers: [{ name: 'Authorization', value: 'ignored' }] }, h)
    const ws = made[0].sock as unknown as FakeWS
    expect(made[0].protocols).toEqual(['chat'])
    ws.readyState = 1; ws.onopen?.(); ws.onmessage?.({ data: 'hi' }); ws.onmessage?.({ data: new ArrayBuffer(4) }); ws.onclose?.({ code: 1006, reason: '' })
    expect(log).toEqual(['open:chat', 'text:hi', 'binary:4', 'close:1006:'])
    sock.send('x'); expect(ws.send).toHaveBeenCalledWith('x')
  })
})
