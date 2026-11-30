import { useMemo, useRef, useState } from 'react'
import { CheckCircle2, ChevronRight, Download, FileSpreadsheet, Loader2, Play, Square, XCircle } from 'lucide-react'
import { MethodBadge, StatusBadge } from '@/components/ui/Badges'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { folderOf, isInFolder, titleOf } from '@/lib/client/folders'
import { parseDataFile, resultFailed, runCollection, type RunResult } from '@/lib/client/runner'
import { download } from '@/lib/export'
import { formatDuration } from '@/lib/formatting'
import { cn } from '@/lib/utils'
import { toast } from '@/stores/toast-store'
import { useWorkspaceStore } from '@/stores/workspace-store'

const num = 'h-7 w-20 rounded-md border border-border bg-bg px-2 text-xs tabular-nums focus-visible:border-primary focus-visible:outline-none'

function Runner({ collectionId, folder }: { collectionId: string; folder?: string[] }) {
  const col = useWorkspaceStore((s) => s.collections.find((c) => c.id === collectionId))
  const requests = useMemo(() => (col?.requests ?? []).filter((r) => (r.kind ?? 'http') === 'http' && (!folder || isInFolder(r, folder))), [col, folder])
  const [selected, setSelected] = useState<Set<string>>(() => new Set(requests.map((r) => r.id)))
  const [iterations, setIterations] = useState(1)
  const [delayMs, setDelayMs] = useState(0)
  const [stopOnFailure, setStop] = useState(false)
  const [data, setData] = useState<{ name: string; rows: Record<string, string>[] }>()
  const [results, setResults] = useState<RunResult[]>([])
  const [running, setRunning] = useState(false)
  const [finished, setFinished] = useState<{ stopped: boolean; ms: number }>()
  const [open, setOpen] = useState<Set<string>>(new Set())
  const abort = useRef<AbortController | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  if (!col) return null
  const chosen = requests.filter((r) => selected.has(r.id))
  const iters = data ? data.rows.length : iterations

  const start = async () => {
    const ac = new AbortController()
    abort.current = ac
    setResults([]); setFinished(undefined); setOpen(new Set()); setRunning(true)
    const t0 = performance.now()
    try {
      const { stopped } = await runCollection({ collectionId, requests: chosen, iterations: iters, delayMs, stopOnFailure, data: data?.rows }, (r) => setResults((x) => [...x, r]), ac.signal)
      setFinished({ stopped, ms: performance.now() - t0 })
    } finally { setRunning(false); abort.current = null }
  }

  const pickData = async (f?: File) => {
    if (!f) return
    try { const rows = parseDataFile(await f.text(), f.name); setData({ name: f.name, rows }); toast.success(`Loaded ${rows.length} data row${rows.length === 1 ? '' : 's'} — one iteration each`) }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Could not read the data file') }
    if (fileInput.current) fileInput.current.value = ''
  }

  const passedTests = results.reduce((n, r) => n + r.tests.filter((t) => t.passed).length, 0)
  const totalTests = results.reduce((n, r) => n + r.tests.length, 0)
  const failedReqs = results.filter(resultFailed).length
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const toggleOpen = (k: string) => setOpen((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n })

  const exportResults = () => download(`run-${col.name.replace(/[^\w.-]+/g, '_')}.json`, JSON.stringify({ collection: col.name, ranAt: new Date().toISOString(), iterations: iters, summary: { requests: results.length, failedRequests: failedReqs, testsPassed: passedTests, testsTotal: totalTests }, results }, null, 2), 'application/json')

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2 text-xs">
        <label className="space-y-1"><span className="block text-muted">Iterations</span><input type="number" min={1} max={1000} disabled={!!data || running} value={iters} onChange={(e) => setIterations(Math.max(1, Math.min(1000, Number(e.target.value) || 1)))} className={num} /></label>
        <label className="space-y-1"><span className="block text-muted">Delay (ms)</span><input type="number" min={0} max={60000} disabled={running} value={delayMs} onChange={(e) => setDelayMs(Math.max(0, Number(e.target.value) || 0))} className={num} /></label>
        <label className="flex items-center gap-1.5 pb-1.5"><input type="checkbox" checked={stopOnFailure} disabled={running} onChange={(e) => setStop(e.target.checked)} className="h-3.5 w-3.5 accent-[rgb(var(--primary))]" />Stop on first failure</label>
        <div className="flex items-center gap-1.5 pb-0.5">
          <Button size="sm" disabled={running} onClick={() => fileInput.current?.click()}><FileSpreadsheet className="h-3.5 w-3.5" />{data ? `${data.name} · ${data.rows.length} rows` : 'Data file (CSV/JSON)'}</Button>
          {data && <Button size="sm" variant="ghost" disabled={running} onClick={() => setData(undefined)}>Remove</Button>}
          <input ref={fileInput} type="file" accept=".csv,.json,text/csv,application/json" hidden aria-label="Data file" onChange={(e) => void pickData(e.target.files?.[0])} />
        </div>
        <div className="ml-auto flex items-center gap-2 pb-0.5">
          {running ? <Button variant="danger" onClick={() => abort.current?.abort()}><Square className="h-3.5 w-3.5" />Stop</Button>
            : <Button variant="primary" disabled={!chosen.length} onClick={() => void start()}><Play className="h-3.5 w-3.5" />Run {chosen.length} request{chosen.length === 1 ? '' : 's'}{iters > 1 ? ` × ${iters}` : ''}</Button>}
        </div>
      </div>
      {data && <p className="text-2xs text-muted">Each data row sets variables for one iteration, e.g. a column <span className="mono">email</span> is available as <span className="mono">{'{{email}}'}</span>. Columns override environment variables.</p>}

      <details open={!results.length} className="rounded-lg border border-border">
        <summary className="cursor-pointer select-none px-3 py-1.5 text-xs font-medium">Requests ({chosen.length}/{requests.length})</summary>
        <ul className="max-h-40 overflow-y-auto border-t border-border">
          {requests.map((r) => (
            <li key={r.id}><label className="flex cursor-pointer items-center gap-2 px-3 py-1 text-xs hover:bg-elevated/50">
              <input type="checkbox" checked={selected.has(r.id)} disabled={running} onChange={() => toggle(r.id)} className="h-3.5 w-3.5 accent-[rgb(var(--primary))]" />
              <MethodBadge method={r.method} className="min-w-[40px] text-[9.5px]" />
              <span className="truncate">{[...folderOf(r), titleOf(r) || r.url].join(' / ')}</span>
            </label></li>
          ))}
        </ul>
        <div className="flex gap-2 border-t border-border px-3 py-1"><button className="text-2xs text-primary hover:underline" disabled={running} onClick={() => setSelected(new Set(requests.map((r) => r.id)))}>Select all</button><button className="text-2xs text-primary hover:underline" disabled={running} onClick={() => setSelected(new Set())}>Deselect all</button></div>
      </details>

      {(results.length > 0 || running) && (
        <section aria-label="Run results" aria-live="polite">
          <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            {running && <span className="flex items-center gap-1.5 text-muted"><Loader2 className="h-3.5 w-3.5 animate-spin" />Running…</span>}
            <span><span className="font-medium">{results.length}</span> request{results.length === 1 ? '' : 's'}</span>
            <span className={failedReqs ? 'text-danger' : 'text-success'}>{failedReqs ? `${failedReqs} failed` : 'none failed'}</span>
            {totalTests > 0 && <span>Tests: <span className="text-success">{passedTests} passed</span>{totalTests - passedTests > 0 && <>, <span className="text-danger">{totalTests - passedTests} failed</span></>}</span>}
            {finished && <span className="text-muted">{finished.stopped ? 'Stopped · ' : ''}{formatDuration(finished.ms)}</span>}
            {results.length > 0 && !running && <Button size="sm" variant="ghost" className="ml-auto" onClick={exportResults}><Download className="h-3.5 w-3.5" />Export results</Button>}
          </div>
          <ul className="max-h-[38vh] overflow-y-auto rounded-lg border border-border">
            {results.map((r) => {
              const bad = resultFailed(r), isOpen = open.has(r.key), nTests = r.tests.length
              return (
                <li key={r.key} className="border-b border-border/60 last:border-0">
                  <button onClick={() => toggleOpen(r.key)} aria-expanded={isOpen} className={cn('flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-elevated/50', bad && 'bg-danger/[0.05]')}>
                    <ChevronRight className={cn('h-3 w-3 shrink-0 text-muted transition-transform', isOpen && 'rotate-90')} />
                    {bad ? <XCircle className="h-4 w-4 shrink-0 text-danger" /> : <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />}
                    {iters > 1 && <span className="shrink-0 rounded bg-elevated px-1 text-2xs text-muted">#{r.iteration}</span>}
                    <MethodBadge method={r.method as never} className="min-w-[40px] text-[9.5px]" />
                    <span className="min-w-0 flex-1 truncate">{r.name}</span>
                    {r.mocked && <span className="rounded bg-primary/15 px-1 text-[9px] font-semibold uppercase text-primary">mock</span>}
                    {r.status !== undefined && <StatusBadge status={r.status} />}
                    {r.duration !== undefined && <span className="mono w-14 shrink-0 text-right text-muted">{formatDuration(r.duration)}</span>}
                    {nTests > 0 && <span className={cn('w-12 shrink-0 text-right tabular-nums', r.tests.every((t) => t.passed) ? 'text-success' : 'text-danger')}>{r.tests.filter((t) => t.passed).length}/{nTests}</span>}
                  </button>
                  {isOpen && (
                    <div className="space-y-1 bg-surface px-9 py-2 text-xs">
                      <p className="mono break-all text-muted">{r.url}</p>
                      {r.error && <p className="text-danger">{r.error}</p>}
                      {r.tests.map((t) => <p key={t.id} className="flex items-start gap-1.5">{t.passed ? <CheckCircle2 className="mt-px h-3.5 w-3.5 shrink-0 text-success" /> : <XCircle className="mt-px h-3.5 w-3.5 shrink-0 text-danger" />}<span>{t.label}{t.detail && <span className="text-muted"> — {t.detail}</span>}</span></p>)}
                      {!r.error && !nTests && <p className="text-muted">No tests on this request.</p>}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </div>
  )
}

export function RunnerDialog({ target, onClose }: { target: { collectionId: string; folder?: string[] } | null; onClose: () => void }) {
  const col = useWorkspaceStore((s) => s.collections.find((c) => c.id === target?.collectionId))
  return (
    <Dialog open={target !== null} onClose={onClose} title={target?.folder ? `Run folder “${target.folder[target.folder.length - 1]}”` : `Run collection${col ? ` “${col.name}”` : ''}`} className="w-[min(860px,calc(100vw-24px))]"
      description="Sends the selected requests in order using the active environment. Real requests are made (or mocked by enabled mock rules) and tests are evaluated. Values saved from responses carry over to the next request."
      footer={<Button onClick={onClose}>Close</Button>}>
      {target && <Runner key={`${target.collectionId}-${target.folder?.join('/') ?? ''}`} collectionId={target.collectionId} folder={target.folder} />}
    </Dialog>
  )
}
