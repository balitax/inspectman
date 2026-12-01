import { isDesktop } from '@/lib/env'

/**
 * One WebSocket API for every platform.
 *
 * - Web and extension: the browser's WebSocket (headers are set separately by the extension, see dnr.ts).
 * - Desktop: a native socket that can send handshake headers (Authorization, …) and subprotocols, and that
 *   reports why a connection failed. Messages that arrive before the caller is ready (a greeting, or a close
 *   frame sent right after the handshake) are held back and replayed after `onOpen`; the stock Tauri plugin
 *   drops them (found in the phase-0 spike on Windows).
 */
export interface SocketHandlers {
  onOpen(info: { protocol: string }): void
  onText(text: string): void
  onBinary(bytes: number): void
  /** Exactly once per opened socket. */
  onClose(c: { code: number; reason: string }): void
  /** The browser reports a failed connection without detail; the desktop client says why. */
  onError(detail: string): void
}

export interface Socket {
  readonly isOpen: boolean
  send(text: string): void
  close(): void
}

export interface OpenOptions {
  protocols: string[]
  /** Handshake headers. Only the desktop client can send them. */
  headers: { name: string; value: string }[]
  /** Aborting while connecting gives up (and closes the socket if it opens later). */
  signal?: AbortSignal
}

export const CONNECT_TIMEOUT_MS = 20_000

export async function openSocket(url: string, opts: OpenOptions, h: SocketHandlers): Promise<Socket> {
  return isDesktop() ? openNative(url, opts, h) : openBrowser(url, opts, h)
}

function openBrowser(url: string, opts: OpenOptions, h: SocketHandlers): Socket {
  const ws = opts.protocols.length ? new WebSocket(url, opts.protocols) : new WebSocket(url)
  ws.binaryType = 'arraybuffer'
  ws.onopen = () => h.onOpen({ protocol: ws.protocol })
  ws.onmessage = (e) => { if (typeof e.data === 'string') h.onText(e.data); else h.onBinary((e.data as ArrayBuffer).byteLength) }
  ws.onerror = () => h.onError('')
  ws.onclose = (e) => h.onClose({ code: e.code, reason: e.reason })
  opts.signal?.addEventListener('abort', () => ws.close(1000, 'client closed'), { once: true })
  return { get isOpen() { return ws.readyState === WebSocket.OPEN }, send: (t) => ws.send(t), close: () => ws.close(1000, 'client closed') }
}

type NativeMessage = { type: 'Text'; data: string } | { type: 'Binary'; data: number[] } | { type: 'Ping' | 'Pong'; data: number[] } | { type: 'Close'; data: { code: number; reason: string } | null }

async function openNative(url: string, opts: OpenOptions, h: SocketHandlers): Promise<Socket> {
  const [{ Channel, invoke }, { default: NativeWebSocket }] = await Promise.all([import('@tauri-apps/api/core'), import('@tauri-apps/plugin-websocket')])

  const headers: [string, string][] = opts.headers.map((x) => [x.name, x.value])
  if (opts.protocols.length) headers.push(['Sec-WebSocket-Protocol', opts.protocols.join(', ')])

  let ready = false
  let finished = false
  let open = false
  const held: NativeMessage[] = []
  const finish = (c: { code: number; reason: string }) => { if (finished) return; finished = true; open = false; h.onClose(c) }
  const handle = (m: NativeMessage) => {
    if (m.type === 'Text') h.onText(m.data)
    else if (m.type === 'Binary') h.onBinary(m.data.length)
    else if (m.type === 'Close') finish({ code: m.data?.code ?? 1006, reason: m.data?.reason ?? '' })
  }
  const channel = new Channel<NativeMessage>()
  channel.onmessage = (m) => { if (ready) handle(m); else held.push(m) }

  const connect = invoke<number>('plugin:websocket|connect', { url, onMessage: channel, config: { headers } })
  const asSocket = (socketId: number) => new (NativeWebSocket as unknown as new (id: number, listeners: Set<never>) => InstanceType<typeof NativeWebSocket>)(socketId, new Set())
  let abandoned = false
  let id: number
  try {
    id = await new Promise<number>((resolve, reject) => {
      const timer = setTimeout(() => { abandoned = true; reject(new Error(`Timed out after ${CONNECT_TIMEOUT_MS / 1000} s waiting for the server.`)) }, CONNECT_TIMEOUT_MS)
      const onAbort = () => { abandoned = true; reject(new DOMException('Aborted', 'AbortError')) }
      opts.signal?.addEventListener('abort', onAbort, { once: true })
      connect
        .then(resolve, (e) => reject(new Error(typeof e === 'string' ? e : e instanceof Error ? e.message : 'connection failed')))
        .finally(() => { clearTimeout(timer); opts.signal?.removeEventListener('abort', onAbort) })
    })
  } catch (e) {
    // We stopped waiting. If the connection completes after all, close it again instead of leaking it.
    if (abandoned) void connect.then((lateId) => asSocket(lateId).disconnect()).catch(() => undefined)
    throw e
  }

  const ws = asSocket(id)
  open = true
  h.onOpen({ protocol: '' })
  ready = true
  held.splice(0).forEach(handle)
  opts.signal?.addEventListener('abort', () => { void ws.disconnect().finally(() => finish({ code: 1000, reason: 'client closed' })) }, { once: true })

  return {
    get isOpen() { return open },
    send: (t) => { void ws.send({ type: 'Text', data: t }).catch(() => undefined) },
    close: () => { void ws.disconnect().catch(() => undefined).finally(() => finish({ code: 1000, reason: 'client closed' })) },
  }
}
