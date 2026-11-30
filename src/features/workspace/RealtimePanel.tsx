import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Download, Info, Loader2, Plug, PlugZap, Save, SendHorizonal, Trash2, TriangleAlert } from 'lucide-react'
import { Tag } from '@/components/ui/Badges'
import { Button, IconButton } from '@/components/ui/Button'
import { Input, Select, Textarea } from '@/components/ui/Controls'
import { Tabs, type TabDef } from '@/components/ui/Tabs'
import { VarInput } from '@/components/ui/VarInput'
import { useRequestContext } from '@/hooks/use-vars'
import { dnrAvailable } from '@/lib/client/dnr'
import { download } from '@/lib/export'
import { formatBytes, formatTime, prettyJson, tryParseJson } from '@/lib/formatting'
import { cn } from '@/lib/utils'
import { useRealtimeStore, type RtMessage, type RtSession } from '@/stores/realtime-store'
import { useWorkspaceStore } from '@/stores/workspace-store'
import type { Tab } from '@/types/workspace'
import { AuthEditor } from './AuthEditor'
import { KeyValueEditor } from './KeyValueEditor'

type View = 'messages' | 'headers' | 'auth' | 'settings'
const IDLE: RtSession = { status: 'idle', messages: [], bytesIn: 0, bytesOut: 0 }

function StatusChip({ s }: { s: RtSession }) {
  const map = {
    idle: ['Not connected', 'bg-elevated text-muted'], connecting: ['Connecting…', 'bg-warning/15 text-warning'], open: ['Connected', 'bg-success/15 text-success'],
    closed: ['Closed', 'bg-elevated text-muted'], error: ['Error', 'bg-danger/15 text-danger'],
  } as const
  const [label, cls] = map[s.status]
  return <span className={cn('inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-2xs font-medium', cls)}>{s.status === 'connecting' ? <Loader2 className="h-3 w-3 animate-spin" /> : <span className={cn('h-1.5 w-1.5 rounded-full bg-current', s.status === 'open' && 'rec-dot')} />}{label}</span>
}

/** Explains whether handshake headers/auth can actually be sent in this environment. */
function HandshakeNote({ isWs }: { isWs: boolean }) {
  if (!isWs) return <p className="px-3 pt-2 text-2xs text-muted">Sent with the stream request. Unlike the browser’s EventSource, custom headers and auth work here.</p>
  return dnrAvailable()
    ? <p className="flex items-start gap-2 px-3 pt-2 text-2xs text-muted"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />Sent with the WebSocket handshake. The extension adds them for you (a browser WebSocket normally can’t).</p>
    : <p role="note" className="m-3 flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 p-2.5 text-xs"><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" />Headers and auth are <span className="font-medium">not sent</span> in the web app — browsers can’t set them on WebSocket handshakes. They work in the Chrome extension. Here, put a token in the URL query (<span className="mono">?token={'{{token}}'}</span>), a subprotocol, or the first message.</p>
}

function MessageRow({ m, open, onToggle }: { m: RtMessage; open: boolean; onToggle: () => void }) {
  const json = useMemo(() => (m.dir === 'in' || m.dir === 'out') && !m.binary && tryParseJson(m.data).ok, [m])
  const preview = m.data.replace(/\s+/g, ' ').slice(0, 220)
  return (
    <li className={cn('border-b border-border/50', m.dir === 'out' && 'bg-primary/[0.06]', m.dir === 'error' && 'bg-danger/[0.07]')}>
      <button onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-2 px-3 py-1 text-left text-xs hover:bg-elevated/50">
        <span className="mono shrink-0 text-muted">{formatTime(m.ts)}</span>
        {m.dir === 'in' && <ArrowDown className="h-3.5 w-3.5 shrink-0 text-info" aria-label="received" />}
        {m.dir === 'out' && <ArrowUp className="h-3.5 w-3.5 shrink-0 text-primary" aria-label="sent" />}
        {m.dir === 'sys' && <Info className="h-3.5 w-3.5 shrink-0 text-muted" aria-label="system" />}
        {m.dir === 'error' && <TriangleAlert className="h-3.5 w-3.5 shrink-0 text-danger" aria-label="error" />}
        {m.event && m.event !== 'message' && <Tag tone="primary" className="normal-case">{m.event}</Tag>}
        <span className={cn('mono min-w-0 flex-1 truncate', (m.dir === 'sys') && 'italic text-muted', m.dir === 'error' && 'text-danger')}>{preview || '(empty)'}</span>
        {(m.dir === 'in' || m.dir === 'out') && <span className="shrink-0 text-2xs text-muted">{formatBytes(m.size)}</span>}
      </button>
      {open && <pre className="mono mx-3 mb-2 max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-lg border border-border bg-bg p-2.5 leading-[18px]">{json ? prettyJson(m.data) : m.data}</pre>}
    </li>
  )
}

export function RealtimePanel({ tab, onSave }: { tab: Tab; onSave: () => void }) {
  const d = tab.draft
  const isWs = d.kind === 'ws'
  const session = useRealtimeStore((s) => s.sessions[d.id]) ?? IDLE
  const { connect, disconnect, send, clear } = useRealtimeStore.getState()
  const update = useWorkspaceStore((s) => s.updateDraft)
  const { vars } = useRequestContext(tab.collectionId)
  const patch = (p: Parameters<typeof update>[1]) => update(d.id, p)

  const [view, setView] = useState<View>('messages')
  const [filter, setFilter] = useState<'all' | 'in' | 'out' | 'sys'>('all')
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const list = useRef<HTMLDivElement>(null)
  const stick = useRef(true)

  const live = session.status === 'open' || session.status === 'connecting'
  const shown = useMemo(() => session.messages.filter((m) => (filter === 'all' || (filter === 'sys' ? m.dir === 'sys' || m.dir === 'error' : m.dir === filter)) && (!query || m.data.toLowerCase().includes(query.toLowerCase()))), [session.messages, filter, query])

  useEffect(() => { if (stick.current) list.current?.scrollTo({ top: list.current.scrollHeight }) }, [shown.length])
  const onScroll = () => { const el = list.current; if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40 }
  const toggle = (id: string) => setExpanded((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const doSend = () => { if (d.body.trim() && send(d.id, d.body)) stick.current = true }

  const tabs: TabDef<View>[] = [
    { id: 'messages', label: 'Messages', badge: session.messages.length ? <span className="rounded bg-elevated px-1 text-2xs text-muted">{session.messages.length}</span> : null },
    { id: 'headers' as const, label: 'Headers', badge: d.headers.some((h) => h.enabled && h.key) ? <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-label="has headers" /> : null },
    { id: 'auth' as const, label: 'Auth', badge: d.auth.type !== 'none' && d.auth.type !== 'inherit' ? <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-label="auth configured" /> : null },
    ...(isWs ? [{ id: 'settings' as const, label: 'Subprotocols' }] : []),
  ]

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-2 p-3">
        <Input aria-label="Request name" value={d.name} onChange={(e) => patch({ name: e.target.value })} placeholder={isWs ? 'Untitled WebSocket' : 'Untitled stream'} className="h-7 max-w-[260px] border-transparent bg-transparent px-1 text-sm font-medium hover:border-border" />
        <Tag tone="primary">{isWs ? 'WebSocket' : 'Server-Sent Events'}</Tag>
        <span className="ml-auto flex items-center gap-2">
          <StatusChip s={session} />
          <Button size="sm" onClick={onSave}><Save className="h-3.5 w-3.5" />Save</Button>
        </span>
        <form className="flex w-full min-w-0 items-stretch" onSubmit={(e) => { e.preventDefault(); if (!live) void connect(d.id) }}>
          <VarInput aria-label={isWs ? 'WebSocket URL' : 'Stream URL'} value={d.url} vars={vars} spellCheck={false} autoComplete="off" onChange={(e) => patch({ url: e.target.value })}
            placeholder={isWs ? 'wss://echo.websocket.events  or  {{wsUrl}}' : 'https://example.com/events  or  {{baseUrl}}/stream'}
            box="h-9 px-3" className="rounded-l-lg border-border bg-bg placeholder:text-muted/60 hover:border-muted/40 focus-visible:z-10 focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30" />
          {live
            ? <Button variant="danger" className="h-9 rounded-l-none" onClick={() => disconnect(d.id)}><PlugZap className="h-3.5 w-3.5" />Disconnect</Button>
            : <Button type="submit" variant="primary" className="h-9 rounded-l-none px-4"><Plug className="h-3.5 w-3.5" />Connect</Button>}
        </form>
      </div>
      <div className="shrink-0 border-b border-border px-2"><Tabs tabs={tabs} value={view} onChange={setView} label="Connection sections" idPrefix="rt" /></div>

      <div role="tabpanel" id={`rt-panel-${view}`} aria-labelledby={`rt-tab-${view}`} className="flex min-h-0 flex-1 flex-col">
        {view === 'messages' && (
          <>
            <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-3 py-1.5">
              <Select aria-label="Filter messages" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} className="h-7 text-xs">
                <option value="all">All</option><option value="in">Received</option><option value="out">Sent</option><option value="sys">System</option>
              </Select>
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search messages" aria-label="Search messages" spellCheck={false} className="h-7 w-44 rounded-md border border-border bg-bg px-2 text-xs placeholder:text-muted/70 focus-visible:border-primary focus-visible:outline-none" />
              <span className="text-2xs tabular-nums text-muted">↓ {formatBytes(session.bytesIn)} · ↑ {formatBytes(session.bytesOut)}</span>
              <span className="ml-auto flex items-center gap-0.5">
                <IconButton label="Download log (JSON)" onClick={() => download(`${isWs ? 'websocket' : 'sse'}-log.json`, JSON.stringify(session.messages, null, 2), 'application/json')} disabled={!session.messages.length}><Download className="h-3.5 w-3.5" /></IconButton>
                <IconButton label="Clear messages" tipSide="left" onClick={() => clear(d.id)} disabled={!session.messages.length}><Trash2 className="h-3.5 w-3.5" /></IconButton>
              </span>
            </div>
            <div ref={list} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto" role="log" aria-live="polite" aria-label="Messages">
              {shown.length ? <ul>{shown.map((m) => <MessageRow key={m.id} m={m} open={expanded.has(m.id)} onToggle={() => toggle(m.id)} />)}</ul>
                : <p className="p-6 text-center text-xs text-muted">{session.messages.length ? 'No messages match the filter.' : isWs ? 'Connect, then send a message below. Incoming and outgoing messages appear here.' : 'Connect to start receiving events.'}</p>}
            </div>
            {isWs && (
              <div className="shrink-0 border-t border-border bg-surface p-3">
                <Textarea aria-label="Message to send" rows={3} spellCheck={false} value={d.body} onChange={(e) => patch({ body: e.target.value, bodyType: 'text' })} placeholder={'{"type":"ping"}   (supports {{variables}}; Ctrl/⌘ Enter to send)'}
                  onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); e.stopPropagation(); doSend() } }} />
                <div className="mt-2 flex items-center gap-2">
                  <Button size="sm" variant="ghost" onClick={() => { const r = tryParseJson(d.body); if (r.ok) patch({ body: JSON.stringify(r.value, null, 2) }) }}>Format JSON</Button>
                  <Button variant="primary" className="ml-auto" disabled={session.status !== 'open' || !d.body.trim()} onClick={doSend}><SendHorizonal className="h-3.5 w-3.5" />Send</Button>
                </div>
              </div>
            )}
          </>
        )}
        {view === 'headers' && <div className="overflow-auto"><HandshakeNote isWs={isWs} /><KeyValueEditor label="Headers" rows={d.headers} onChange={(headers) => patch({ headers })} keyListId="common-headers" /></div>}
        {view === 'auth' && <div className="overflow-auto p-3"><HandshakeNote isWs={isWs} /><AuthEditor auth={d.auth} allowInherit={!!tab.collectionId} vars={vars} onChange={(auth) => patch({ auth })} /></div>}
        {view === 'settings' && (
          <div className="max-w-lg space-y-3 overflow-auto p-3">
            <label className="block space-y-1.5"><span className="block text-xs font-medium">Subprotocols</span>
              <Input value={d.wsProtocols ?? ''} onChange={(e) => patch({ wsProtocols: e.target.value })} placeholder="chat, v1.json" className="font-mono text-xs" />
              <span className="block text-xs text-muted">Comma separated; offered to the server during the handshake.</span></label>
            <p className="flex items-start gap-2 rounded-lg border border-border bg-surface p-2.5 text-xs text-muted"><Info className="mt-0.5 h-4 w-4 shrink-0" />A subprotocol is also a common place for a token: <span className="mono">chat, access_token.{'{{token}}'}</span> (names may only contain letters, digits and <span className="mono">- . _</span>).</p>
          </div>
        )}
      </div>
    </div>
  )
}
