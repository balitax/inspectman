import { useState } from 'react'
import { AlertTriangle, BookmarkPlus, CheckCircle2, Loader2, XCircle, Send, Shuffle, Sparkles, Trash2 } from 'lucide-react'
import { BodyViewer } from '@/components/json-viewer/BodyViewer'
import { HeadersTab } from '@/components/request-detail/HeadersTab'
import { TimingTab } from '@/components/request-detail/TimingTab'
import { StatusBadge, Tag } from '@/components/ui/Badges'
import { Button } from '@/components/ui/Button'
import { CopyButton } from '@/components/ui/CopyButton'
import { EmptyState } from '@/components/ui/States'
import { Tabs, type TabDef } from '@/components/ui/Tabs'
import { toCurl } from '@/lib/curl'
import { ruleFromRequest } from '@/lib/mock-from-request'
import { formatBytes, formatDuration } from '@/lib/formatting'
import { useAiStore } from '@/stores/ai-store'
import { isExtension } from '@/lib/env'
import { useRequestStore } from '@/stores/request-store'
import { useUiStore } from '@/stores/ui-store'
import { toast } from '@/stores/toast-store'
import { uid } from '@/lib/utils'
import { useWorkspaceStore } from '@/stores/workspace-store'
import type { ResponseState } from '@/types/workspace'

type View = 'body' | 'headers' | 'timing' | 'tests' | 'examples'

export function ResponsePanel({ tabId, state }: { tabId: string; state?: ResponseState }) {
  const [view, setView] = useState<View>('body')
  const [exIdx, setExIdx] = useState(0)
  const examples = useWorkspaceStore((s) => s.tabs.find((t) => t.draft.id === tabId)?.draft.examples) ?? []
  const updateDraft = useWorkspaceStore((s) => s.updateDraft)
  const cancel = useWorkspaceStore((s) => s.cancel)
  const select = useRequestStore((s) => s.select)
  const go = useUiStore((s) => s.go)
  const setEnvDialog = useUiStore((s) => s.setEnvDialog)
  const startMockFrom = useUiStore((s) => s.startMockFrom)
  const setContextKind = useAiStore((s) => s.setContextKind)

  if (state?.sending)
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-sm text-muted" role="status">
        <Loader2 className="h-5 w-5 animate-spin text-primary" />Sending request…
        <Button size="sm" onClick={() => cancel(tabId)}>Cancel</Button>
      </div>
    )

  if (state?.error)
    return (
      <div className="p-4">
        <div className="max-w-2xl rounded-xl border border-danger/30 bg-danger/10 p-4">
          <p className="flex items-center gap-2 text-sm font-medium text-danger"><AlertTriangle className="h-4 w-4" />Request failed</p>
          <p className="mt-1.5 text-sm">{state.error}</p>
          {state.errorKind === 'variables' && <Button size="sm" className="mt-3" onClick={() => setEnvDialog(true)}>Open environments</Button>}
          {state.error.includes('CORS') && !isExtension && (
            <p className="mt-2 text-xs text-muted">Web pages can only call servers that send CORS headers. The Inspectman Chrome extension (with host permissions) will not have this limit. Meanwhile, try a CORS-enabled API such as JSONPlaceholder or httpbin.org, or enable a <span className="mono">Mocks</span> rule.</p>
          )}
        </div>
      </div>
    )

  const r = state?.request
  if (!r) return <EmptyState icon={<Send className="h-5 w-5" />} title="Hit Send to get a response" description="The response body, headers and timing will show up here. Press Ctrl/⌘ + Enter to send quickly." />

  const saveExample = () => {
    updateDraft(tabId, { examples: [...examples, { id: uid('ex'), name: `${r.status} ${r.statusText}`, status: r.status, statusText: r.statusText, headers: r.responseHeaders, body: r.responseBody ?? '', savedAt: Date.now() }] })
    setExIdx(examples.length)
    toast.success('Saved as example — save the request to keep it')
  }
  const ex = examples[Math.min(exIdx, examples.length - 1)]
  const testResults = state?.tests ?? []
  const extracted = state?.extracted ?? []
  const hasTests = testResults.length > 0 || extracted.length > 0
  const passedN = testResults.filter((t) => t.passed).length
  const failed = passedN < testResults.length

  const tabs: TabDef<View>[] = [
    { id: 'body', label: 'Body' },
    { id: 'headers', label: 'Headers', badge: <span className="rounded bg-elevated px-1 text-2xs text-muted">{r.responseHeaders.length}</span> },
    { id: 'timing', label: 'Timing' },
    ...(hasTests ? [{ id: 'tests' as const, label: 'Tests', badge: <span className={`rounded px-1 text-2xs ${failed ? 'bg-danger/15 text-danger' : 'bg-success/15 text-success'}`}>{passedN}/{testResults.length}</span> }] : []),
    ...(examples.length ? [{ id: 'examples' as const, label: 'Examples', badge: <span className="rounded bg-elevated px-1 text-2xs text-muted">{examples.length}</span> }] : []),
  ]

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-3 py-1.5 text-xs">
        <Tabs tabs={tabs} value={view} onChange={setView} label="Response sections" idPrefix="resp" />
        <div className="ml-auto flex flex-wrap items-center gap-3">
          {r.mockedBy && <Tag tone="primary" className="normal-case">Mocked · {r.mockedBy}</Tag>}
          <span className="flex items-center gap-1.5 text-muted">Status <StatusBadge status={r.status} text={r.statusText} /></span>
          <span className="text-muted">Time <span className="mono text-fg">{formatDuration(r.duration)}</span></span>
          <span className="text-muted">Size <span className="mono text-fg">{formatBytes(r.size)}</span></span>
          <Button size="sm" variant="ghost" onClick={() => { select(r.id); setContextKind('request'); go('assistant') }} title="Ask the AI assistant about this response"><Sparkles className="h-3.5 w-3.5" />Ask AI</Button>
          <Button size="sm" variant="ghost" onClick={saveExample} title="Save this response as an example on the request"><BookmarkPlus className="h-3.5 w-3.5" />Save example</Button>
          {!r.mockedBy && <Button size="sm" variant="ghost" onClick={() => startMockFrom(ruleFromRequest(r))} title="Create a mock rule that returns this response"><Shuffle className="h-3.5 w-3.5" />Mock this</Button>}
          <CopyButton text={toCurl(r)} label="Copy as cURL (the request that was sent)" toast="cURL command copied" icon="curl" />
          {r.responseBody && <CopyButton text={r.responseBody} label="Copy response body" toast="Response copied" />}
        </div>
      </div>
      <div role="tabpanel" id={`resp-panel-${view}`} aria-labelledby={`resp-tab-${view}`} className="min-h-0 flex-1 overflow-auto">
        {view === 'body' && <BodyViewer key={r.id} kind="response" text={r.responseBody} emptyTitle="No response body" emptyHint={`${r.status} ${r.statusText} — the server returned an empty body.`} />}
        {view === 'headers' && <HeadersTab r={r} />}
        {view === 'timing' && <TimingTab r={r} />}
        {view === 'tests' && (
          <div className="space-y-4 p-3">
            {testResults.length > 0 && (
              <section aria-label="Test results">
                <p className={`mb-2 text-xs font-medium ${failed ? 'text-danger' : 'text-success'}`}>{failed ? `${testResults.length - passedN} of ${testResults.length} tests failed` : `All ${testResults.length} tests passed`}</p>
                <ul className="divide-y divide-border/60 rounded-lg border border-border">
                  {testResults.map((t) => (
                    <li key={t.id} className="flex items-start gap-2 px-3 py-2 text-xs">
                      {t.passed ? <CheckCircle2 className="mt-px h-4 w-4 shrink-0 text-success" /> : <XCircle className="mt-px h-4 w-4 shrink-0 text-danger" />}
                      <span className="flex-1">{t.label}</span>
                      {t.detail && <span className="text-muted">{t.detail}</span>}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {extracted.length > 0 && (
              <section aria-label="Saved variables">
                <p className="mb-2 text-xs font-medium">Variables</p>
                <ul className="divide-y divide-border/60 rounded-lg border border-border">
                  {extracted.map((x, i) => (
                    <li key={i} className="flex items-center gap-2 px-3 py-2 text-xs">
                      <span className="mono text-violet">{`{{${x.variable}}}`}</span>
                      <span className="mono min-w-0 flex-1 truncate text-muted">{x.saved ? x.value : x.value === '' ? 'not found in response' : x.value}</span>
                      <span className={x.saved ? 'text-success' : 'text-warning'}>{x.saved ? `saved to ${x.scope}` : x.value === '' ? 'skipped' : `not saved — no active ${x.scope === 'environment' ? 'environment' : 'collection'}`}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
        {view === 'examples' && ex && (
          <div className="flex h-full min-h-0 flex-col">
            <div className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-1.5">
              <select aria-label="Saved example" value={Math.min(exIdx, examples.length - 1)} onChange={(e) => setExIdx(Number(e.target.value))} className="h-7 rounded-md border border-border bg-bg px-2 text-xs">
                {examples.map((e, i) => <option key={e.id} value={i}>{e.name} · {new Date(e.savedAt).toLocaleTimeString()}</option>)}
              </select>
              <StatusBadge status={ex.status} text={ex.statusText} />
              <Button size="sm" variant="ghost" className="ml-auto" onClick={() => { updateDraft(tabId, { examples: examples.filter((x) => x.id !== ex.id) }); setExIdx(0); if (examples.length === 1) setView('body') }}><Trash2 className="h-3.5 w-3.5" />Delete</Button>
            </div>
            <div className="min-h-0 flex-1"><BodyViewer key={ex.id} kind="response" text={ex.body} emptyTitle="Empty example" emptyHint="This example has no body." /></div>
          </div>
        )}
      </div>
    </div>
  )
}
