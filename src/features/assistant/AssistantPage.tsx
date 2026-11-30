import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, Bot, Eye, KeyRound, Loader2, Plus, SendHorizonal, Shuffle, Sparkles, Square } from 'lucide-react'
import { Tag } from '@/components/ui/Badges'
import { Button } from '@/components/ui/Button'
import { Segmented, Select } from '@/components/ui/Controls'
import { Markdown } from '@/components/ui/Markdown'
import { useCapturedRequests } from '@/hooks/use-requests'
import { buildSystemPrompt, QUICK_ACTIONS, type QuickAction } from '@/lib/ai/context'
import { providerMeta } from '@/lib/ai/providers'
import { tryParseJson } from '@/lib/formatting'
import { cn } from '@/lib/utils'
import { useAiStore } from '@/stores/ai-store'
import { useMockStore } from '@/stores/mock-store'
import { useRequestStore } from '@/stores/request-store'
import { toast } from '@/stores/toast-store'
import { useUiStore } from '@/stores/ui-store'
import type { ContextKind } from '@/types/ai'

export function AssistantPage() {
  const { provider, configs, contextKind, setContextKind, messages, sending, send, stop, reset } = useAiStore()
  const configured = useAiStore((s) => !providerMeta(s.provider).needsKey || s.configs[s.provider].apiKey.trim().length > 0)
  const go = useUiStore((s) => s.go)
  const requests = useCapturedRequests()
  const selectedId = useRequestStore((s) => s.selectedId)
  const select = useRequestStore((s) => s.select)
  const addRule = useMockStore((s) => s.add)
  const [draft, setDraft] = useState('')
  const endRef = useRef<HTMLDivElement>(null)
  const meta = providerMeta(provider)

  const request = requests.find((r) => r.id === selectedId)
  const system = useMemo(() => buildSystemPrompt(contextKind, { request, requests }), [contextKind, request, requests])
  const ctxReady = contextKind === 'none' || (contextKind === 'request' ? !!request : requests.length > 0)

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }) }, [messages, sending])

  const submit = (text: string, kind?: ContextKind) => {
    const t = text.trim()
    if (!t || sending) return
    if (kind && kind !== contextKind) setContextKind(kind)
    const sys = kind && kind !== contextKind ? buildSystemPrompt(kind, { request, requests }) : system
    setDraft('')
    void send(t, sys)
  }
  const runAction = (a: QuickAction) => {
    if (a.kind === 'request' && !request) return toast.error('Select a request first (use the picker above)')
    submit(a.prompt, a.kind)
  }

  const mockButton = (code: string, lang: string) => {
    if (lang !== 'json' || !request || !tryParseJson(code).ok) return null
    return (
      <button className="flex h-5 items-center gap-1 rounded px-1.5 text-2xs text-primary hover:bg-primary/10"
        onClick={() => {
          const r = addRule({ name: `AI mock — ${request.method} ${request.path.split('?')[0]}`, method: request.method, urlPattern: request.path.split('?')[0], status: request.status < 400 ? request.status : 200, enabled: false, headers: [{ name: 'Content-Type', value: 'application/json' }], body: JSON.stringify(JSON.parse(code), null, 2) })
          toast.success(`Created disabled mock rule “${r.name}”`, { label: 'Open Mocks', onClick: () => go('mocks') })
        }}>
        <Shuffle className="h-3 w-3" />Create mock rule
      </button>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface px-3 py-2">
        <Segmented size="sm" label="AI context" value={contextKind} onChange={setContextKind} options={[
          { value: 'request', label: 'Selected request' }, { value: 'traffic', label: 'All traffic' }, { value: 'none', label: 'No context' },
        ]} />
        {contextKind === 'request' && (
          <Select aria-label="Request to discuss" className="max-w-[300px]" value={selectedId ?? ''} onChange={(e) => select(e.target.value || null)}>
            <option value="">Choose a request…</option>
            {requests.map((r) => <option key={r.id} value={r.id}>{r.method} {r.path.split('?')[0]} · {r.status}</option>)}
          </Select>
        )}
        <details className="group relative text-xs">
          <summary className="flex h-8 cursor-pointer list-none items-center gap-1.5 rounded-lg px-2 text-muted hover:bg-elevated hover:text-fg"><Eye className="h-3.5 w-3.5" />Data sent</summary>
          <div className="absolute left-0 top-9 z-30 w-[min(560px,90vw)] rounded-lg border border-border bg-elevated p-2 shadow-xl">
            <p className="mb-1.5 text-2xs text-muted">Exactly what is sent as context (already masked):</p>
            <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-all rounded bg-bg p-2 font-mono text-2xs leading-4">{system}</pre>
          </div>
        </details>
        <div className="ml-auto flex items-center gap-2">
          <Tag>{meta.label.split(' ')[0]} · {configs[provider].model || meta.defaultModel}</Tag>
          <Button size="sm" variant="ghost" onClick={reset} disabled={!messages.length}><Plus className="h-3.5 w-3.5" />New chat</Button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl space-y-4 p-4">
          {!configured && (
            <div className="flex items-start gap-3 rounded-xl border border-warning/30 bg-warning/10 p-3 text-xs">
              <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
              <div className="flex-1"><p className="font-medium">Add an API key to start</p><p className="mt-0.5 text-muted">Inspectman Assistant uses your own key (Anthropic, OpenAI, Gemini, OpenRouter or a local server).</p></div>
              <Button size="sm" variant="primary" onClick={() => go('settings')}>Set up provider</Button>
            </div>
          )}

          {messages.length === 0 && (
            <div>
              <div className="mb-3 flex items-center gap-2"><Sparkles className="h-4 w-4 text-primary" /><h2 className="text-sm font-semibold">What do you want to do?</h2></div>
              <div className="grid gap-2 sm:grid-cols-2">
                {QUICK_ACTIONS.map((a) => (
                  <button key={a.id} onClick={() => runAction(a)} disabled={!configured || sending || (a.kind === 'traffic' ? !requests.length : false)}
                    className="rounded-xl border border-border bg-surface p-3 text-left transition-colors hover:border-primary/50 hover:bg-elevated disabled:opacity-50">
                    <p className="text-sm font-medium">{a.label}</p>
                    <p className="mt-0.5 text-xs text-muted">{a.hint}</p>
                    <p className="mt-1.5 text-2xs text-muted/80">{a.kind === 'traffic' ? 'Uses: all traffic' : 'Uses: selected request'}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m) => (
            <div key={m.id} className={cn('flex gap-2.5', m.role === 'user' && 'justify-end')}>
              {m.role === 'assistant' && <div className={cn('mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg', m.error ? 'bg-danger/15 text-danger' : 'bg-primary/15 text-primary')}>{m.error ? <AlertCircle className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}</div>}
              <div className={cn('min-w-0 max-w-[92%] rounded-xl px-3 py-2', m.role === 'user' ? 'bg-primary/15 text-sm' : m.error ? 'border border-danger/30 bg-danger/10 text-sm' : 'border border-border bg-surface')}>
                {m.role === 'user' || m.error ? <p className="whitespace-pre-wrap break-words">{m.content}</p> : <Markdown text={m.content} codeExtra={mockButton} />}
                {m.via && <p className="mt-1.5 text-2xs text-muted">{m.via}</p>}
              </div>
            </div>
          ))}
          {sending && (
            <div className="flex items-center gap-2 text-xs text-muted" role="status"><Loader2 className="h-3.5 w-3.5 animate-spin" />Thinking…
              <Button size="sm" variant="ghost" onClick={stop}><Square className="h-3 w-3" />Stop</Button></div>
          )}
          <div ref={endRef} />
        </div>
      </div>

      <form className="border-t border-border bg-surface p-3" onSubmit={(e) => { e.preventDefault(); submit(draft) }}>
        <div className="mx-auto flex max-w-3xl items-end gap-2">
          <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={2} aria-label="Message the assistant"
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(draft) } }}
            placeholder={!configured ? 'Add an API key in Settings to chat' : ctxReady ? 'Ask anything about this traffic…  (Enter to send, Shift+Enter for newline)' : contextKind === 'request' ? 'Choose a request above, or switch context' : 'No traffic captured yet'}
            disabled={!configured}
            className="min-h-[52px] flex-1 resize-none rounded-lg border border-border bg-bg p-2.5 text-sm placeholder:text-muted/70 focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-60" />
          <Button type="submit" variant="primary" className="h-[52px]" disabled={!configured || sending || !draft.trim()} aria-label="Send message"><SendHorizonal className="h-4 w-4" /></Button>
        </div>
      </form>
    </div>
  )
}
