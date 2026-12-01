import { isDesktop } from '@/lib/env'
import { httpFetch } from '@/lib/transport/http'
import { openSocket, type Socket } from '@/lib/transport/ws'
import { create } from 'zustand'
import { SseParser } from '@/lib/realtime/sse'
import { buildResolved } from '@/lib/client/build'
import { applyHeaderRule, dnrAvailable, WS_RESERVED } from '@/lib/client/dnr'
import { explainUrlVariables, resolveVars } from '@/lib/client/vars'
import { uid } from '@/lib/utils'
import { consoleLog } from './console-store'
import { useSettingsStore } from './settings-store'
import { toast } from './toast-store'
import { requestContext, useWorkspaceStore } from './workspace-store'

export interface RtMessage {
  id: string
  ts: number
  /** out = sent by us, in = received, sys = connection lifecycle, error */
  dir: 'in' | 'out' | 'sys' | 'error'
  /** SSE event name */
  event?: string
  data: string
  size: number
  binary?: boolean
}
export type RtStatus = 'idle' | 'connecting' | 'open' | 'closed' | 'error'
export interface RtSession { status: RtStatus; messages: RtMessage[]; connectedAt?: number; bytesIn: number; bytesOut: number }

const MAX_MESSAGES = 2000
const empty = (): RtSession => ({ status: 'idle', messages: [], bytesIn: 0, bytesOut: 0 })
const sockets = new Map<string, Socket>()
const aborts = new Map<string, AbortController>()
const byteLen = (s: string) => new TextEncoder().encode(s).length

interface RtState {
  sessions: Record<string, RtSession>
  connect: (tabId: string) => Promise<void>
  disconnect: (tabId: string) => void
  send: (tabId: string, text: string) => boolean
  clear: (tabId: string) => void
  forget: (tabId: string) => void
}

export const useRealtimeStore = create<RtState>((set, get) => {
  // Late callbacks (a socket closing after its tab was closed) must not resurrect a forgotten session.
  const patch = (id: string, f: (s: RtSession) => Partial<RtSession>, create = false) => set((st) => {
    const cur = st.sessions[id]
    if (!cur && !create) return st
    const base = cur ?? empty()
    return { sessions: { ...st.sessions, [id]: { ...base, ...f(base) } } }
  })
  const push = (id: string, m: Omit<RtMessage, 'id' | 'ts' | 'size'> & { size?: number }) => patch(id, (s) => {
    const size = m.size ?? byteLen(m.data)
    const messages = [...s.messages, { ...m, id: uid('rt'), ts: Date.now(), size }]
    return { messages: messages.length > MAX_MESSAGES ? messages.slice(-MAX_MESSAGES) : messages, bytesIn: s.bytesIn + (m.dir === 'in' ? size : 0), bytesOut: s.bytesOut + (m.dir === 'out' ? size : 0) }
  })
  const fail = (id: string, text: string) => { push(id, { dir: 'error', data: text }); patch(id, () => ({ status: 'error' })); consoleLog({ level: 'error', title: text }) }

  return {
    sessions: {},

    connect: async (tabId) => {
      const st = useWorkspaceStore.getState()
      const tab = st.tabs.find((t) => t.draft.id === tabId)
      if (!tab) return
      const cur = get().sessions[tabId]?.status
      if (cur === 'open' || cur === 'connecting') return
      const d = tab.draft
      const kind = d.kind === 'sse' ? 'sse' : 'ws'
      const ctx = requestContext(st, tab.collectionId)
      const envName = st.environments.find((e) => e.id === st.activeEnvId)?.name
      const problem = explainUrlVariables(d.url, ctx.vars, envName)
      if (problem) { toast.error(problem); return }
      let url = resolveVars(d.url.trim(), ctx.vars)
      if (!url) { toast.error('Enter a URL first'); return }
      if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) url = `${kind === 'ws' ? 'wss' : 'https'}://${url}`
      let u: URL
      try { u = new URL(url) } catch { toast.error(`Invalid URL: ${url}`); return }
      if (kind === 'ws' && !/^wss?:$/.test(u.protocol)) { toast.error('WebSocket URLs must start with ws:// or wss://'); return }
      if (kind === 'sse' && !/^https?:$/.test(u.protocol)) { toast.error('SSE URLs must start with http:// or https://'); return }

      patch(tabId, () => ({ ...empty(), status: 'connecting' }), true)
      push(tabId, { dir: 'sys', data: `Connecting to ${u.host}…` })

      if (kind === 'ws') {
        const protocols = (d.wsProtocols ?? '').split(',').map((p) => resolveVars(p.trim(), ctx.vars)).filter(Boolean)

        // Headers + auth for the handshake. The browser's WebSocket can't set them; the extension can, via declarativeNetRequest.
        let hdrs: { name: string; value: string }[] = []
        try { hdrs = buildResolved({ ...d, method: 'GET', bodyType: 'none', body: '' }, ctx.vars, ctx.auth).headers.filter((h) => !WS_RESERVED.test(h.name)) } catch { /* auth that needs signing etc. */ }
        let release = async () => {}
        if (hdrs.length) {
          if (dnrAvailable()) {
            const r = await applyHeaderRule(u.href, hdrs, 'websocket')
            release = r.cleanup
            push(tabId, { dir: 'sys', data: r.applied ? `Sending ${hdrs.length} handshake header${hdrs.length === 1 ? '' : 's'}: ${hdrs.map((h) => h.name).join(', ')}` : 'Could not apply the custom headers (declarativeNetRequest rejected the rule)' })
          } else push(tabId, { dir: 'sys', data: `Not sent: ${hdrs.map((h) => h.name).join(', ')} — browsers can't set headers on WebSocket handshakes. Use the Chrome extension, a token in the URL query, or a subprotocol.` })
        }
        const ac = new AbortController()
        aborts.set(tabId, ac)
        try {
          const sock = await openSocket(u.href, { protocols, headers: isDesktop() ? hdrs : [], signal: ac.signal }, {
            onOpen: ({ protocol }) => {
              void release()
              patch(tabId, () => ({ status: 'open', connectedAt: Date.now() }))
              push(tabId, { dir: 'sys', data: `Connected${protocol ? ` · subprotocol ${protocol}` : ''}` })
              consoleLog({ level: 'info', title: `WebSocket connected: ${u.host}` })
            },
            onText: (text) => push(tabId, { dir: 'in', data: text }),
            onBinary: (n) => push(tabId, { dir: 'in', data: `[binary message, ${n.toLocaleString()} bytes]`, binary: true, size: n }),
            onError: (detail) => { void release(); if (get().sessions[tabId]?.status === 'connecting') fail(tabId, `Could not connect to ${u.host}. ${detail || 'Check the URL, that the server is running, and (for wss://) its certificate.'}`) },
            onClose: (c) => {
              void release()
              sockets.delete(tabId)
              aborts.delete(tabId)
              push(tabId, { dir: 'sys', data: `Closed · code ${c.code}${c.reason ? ` · ${c.reason}` : ''}` })
              patch(tabId, (s) => ({ status: s.status === 'error' ? 'error' : 'closed' }))
            },
          })
          if (sock.isOpen || get().sessions[tabId]?.status === 'connecting') sockets.set(tabId, sock)
        } catch (e) {
          await release()
          aborts.delete(tabId)
          if (ac.signal.aborted) { push(tabId, { dir: 'sys', data: 'Disconnected' }); patch(tabId, () => ({ status: 'closed' })); return }
          return fail(tabId, e instanceof Error && !(e instanceof TypeError) ? `Could not connect to ${u.host}. ${e.message}` : 'Could not open the WebSocket')
        }
        return
      }

      // ---- SSE (fetch stream, so custom headers and auth work — unlike EventSource)
      const ac = new AbortController()
      aborts.set(tabId, ac)
      try {
        const resolved = buildResolved({ ...d, method: 'GET', bodyType: 'none', body: '' }, ctx.vars, ctx.auth)
        const headers = new Headers({ Accept: 'text/event-stream', 'Cache-Control': 'no-cache' })
        for (const h of resolved.headers) { try { headers.set(h.name, h.value) } catch { /* skip invalid */ } }
        const res = await httpFetch(u.href, { headers, signal: ac.signal, cache: 'no-store', credentials: useSettingsStore.getState().sendCookies ? 'include' : 'omit' })
        if (!res.ok || !res.body) return fail(tabId, `Server answered ${res.status} ${res.statusText}`.trim())
        const type = res.headers.get('content-type') ?? ''
        patch(tabId, () => ({ status: 'open', connectedAt: Date.now() }))
        push(tabId, { dir: 'sys', data: `Connected · ${res.status}${type ? ` · ${type}` : ''}` })
        consoleLog({ level: 'info', title: `SSE connected: ${u.host}` })
        if (type && !/event-stream/i.test(type)) push(tabId, { dir: 'sys', data: `Warning: Content-Type is “${type}”, not text/event-stream` })

        const reader = res.body.getReader()
        const dec = new TextDecoder()
        const parser = new SseParser()
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          for (const ev of parser.push(dec.decode(value, { stream: true }))) push(tabId, { dir: 'in', event: ev.event, data: ev.data })
        }
        push(tabId, { dir: 'sys', data: 'Stream ended by the server' })
        patch(tabId, () => ({ status: 'closed' }))
      } catch (e) {
        if ((e instanceof DOMException && e.name === 'AbortError') || ac.signal.aborted) { push(tabId, { dir: 'sys', data: 'Disconnected' }); patch(tabId, () => ({ status: 'closed' })) }
        else fail(tabId, `Connection failed: ${e instanceof Error ? e.message : 'network error'}${/failed to fetch/i.test(String(e)) ? ' (the server may be unreachable, or the browser blocked it — CORS)' : ''}`)
      } finally { aborts.delete(tabId) }
    },

    disconnect: (tabId) => {
      sockets.get(tabId)?.close()
      aborts.get(tabId)?.abort()
    },

    send: (tabId, text) => {
      const ws = sockets.get(tabId)
      if (!ws || !ws.isOpen) { toast.error('Not connected'); return false }
      const st = useWorkspaceStore.getState()
      const tab = st.tabs.find((t) => t.draft.id === tabId)
      const out = resolveVars(text, requestContext(st, tab?.collectionId).vars)
      ws.send(out)
      push(tabId, { dir: 'out', data: out })
      return true
    },

    clear: (tabId) => patch(tabId, () => ({ messages: [], bytesIn: 0, bytesOut: 0 })),
    forget: (tabId) => { get().disconnect(tabId); set((st) => { const { [tabId]: _x, ...rest } = st.sessions; void _x; return { sessions: rest } }) },
  }
})

// Closing a tab tears down its connection.
useWorkspaceStore.subscribe((s, prev) => {
  if (s.tabs === prev.tabs) return
  const open = new Set(s.tabs.map((t) => t.draft.id))
  for (const id of Object.keys(useRealtimeStore.getState().sessions)) if (!open.has(id)) useRealtimeStore.getState().forget(id)
})
