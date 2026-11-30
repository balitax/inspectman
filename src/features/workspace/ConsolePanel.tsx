import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, AlertTriangle, CheckCircle2, ChevronRight, Info, Trash2, X, XCircle } from 'lucide-react'
import { MethodBadge, StatusBadge } from '@/components/ui/Badges'
import { Button, IconButton } from '@/components/ui/Button'
import { formatBytes, formatDuration, formatTime } from '@/lib/formatting'
import { cn } from '@/lib/utils'
import { useConsoleStore, type ConsoleEntry } from '@/stores/console-store'

const clip = (s: string | undefined, n = 3000) => (!s ? '(empty)' : s.length > n ? `${s.slice(0, n)}\n… [${s.length - n} more characters]` : s)
const hdrs = (h: { name: string; value: string }[]) => (h.length ? h.map((x) => `${x.name}: ${x.value}`).join('\n') : '(none)')

function Block({ title, text }: { title: string; text: string }) {
  return (
    <div>
      <p className="mb-0.5 text-2xs font-medium uppercase tracking-wide text-muted">{title}</p>
      <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all rounded bg-bg p-2 font-mono text-[11px] leading-4">{text}</pre>
    </div>
  )
}

function Row({ e }: { e: ConsoleEntry }) {
  const [open, setOpen] = useState(false)
  const r = e.request
  const failedTests = e.tests?.filter((t) => !t.passed).length ?? 0
  const expandable = !!(r || e.detail)
  const icon = e.level === 'error' ? <AlertCircle className="h-3.5 w-3.5 text-danger" /> : e.level === 'warn' ? <AlertTriangle className="h-3.5 w-3.5 text-warning" /> : e.level === 'info' ? <Info className="h-3.5 w-3.5 text-info" /> : null
  return (
    <li className={cn('border-b border-border/50', e.level === 'error' && 'bg-danger/[0.05]')}>
      <button onClick={() => expandable && setOpen(!open)} aria-expanded={expandable ? open : undefined} className="flex w-full items-center gap-2 px-3 py-1 text-left text-xs hover:bg-elevated/50">
        <ChevronRight className={cn('h-3 w-3 shrink-0 text-muted transition-transform', open && 'rotate-90', !expandable && 'invisible')} />
        <span className="mono shrink-0 text-muted">{formatTime(e.ts)}</span>
        {r ? (<>
          <MethodBadge method={r.method} className="min-w-[40px] text-[9.5px]" />
          <span className="mono min-w-0 flex-1 truncate" title={r.url}>{r.url}</span>
          {r.mockedBy && <span className="rounded bg-primary/15 px-1 text-[9px] font-semibold uppercase text-primary">mock</span>}
          <StatusBadge status={r.status} />
          <span className="mono w-14 shrink-0 text-right text-muted">{formatDuration(r.duration)}</span>
          {e.tests && e.tests.length > 0 && <span className={cn('flex shrink-0 items-center gap-0.5', failedTests ? 'text-danger' : 'text-success')}>{failedTests ? <XCircle className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}{e.tests.length - failedTests}/{e.tests.length}</span>}
        </>) : (<>{icon}<span className="min-w-0 flex-1 truncate">{e.title}</span></>)}
      </button>
      {open && (
        <div className="space-y-2 bg-surface px-9 py-2">
          {e.detail && <p className={cn('text-xs', e.level === 'error' ? 'text-danger' : 'text-muted')}>{e.detail}</p>}
          {r && (<>
            <p className="text-2xs text-muted">{r.status} {r.statusText} · {formatDuration(r.duration)} · {formatBytes(r.size)} · {r.protocol}{r.mockedBy ? ` · mocked by “${r.mockedBy}”` : ''}</p>
            <div className="grid gap-2 lg:grid-cols-2">
              <Block title="Request headers" text={hdrs(r.requestHeaders)} />
              <Block title="Response headers" text={hdrs(r.responseHeaders)} />
              <Block title="Request body" text={clip(r.requestBody)} />
              <Block title="Response body" text={clip(r.responseBody)} />
            </div>
            {e.tests && e.tests.length > 0 && <Block title="Tests" text={e.tests.map((t) => `${t.passed ? '✓' : '✗'} ${t.label}${t.detail ? ` — ${t.detail}` : ''}`).join('\n')} />}
            {e.extracted && e.extracted.length > 0 && <Block title="Variables" text={e.extracted.map((x) => `{{${x.variable}}} = ${x.saved ? x.value : '(not saved)'}`).join('\n')} />}
          </>)}
        </div>
      )}
    </li>
  )
}

export function ConsolePanel({ onClose }: { onClose: () => void }) {
  const entries = useConsoleStore((s) => s.entries)
  const clear = useConsoleStore((s) => s.clear)
  const [errorsOnly, setErrorsOnly] = useState(false)
  const end = useRef<HTMLDivElement>(null)
  const shown = useMemo(() => (errorsOnly ? entries.filter((e) => e.level === 'error' || e.level === 'warn' || (e.tests?.some((t) => !t.passed) ?? false)) : entries), [entries, errorsOnly])
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [shown.length])
  return (
    <section aria-label="Console" className="flex h-full min-h-0 flex-col bg-bg">
      <header className="flex shrink-0 items-center gap-2 border-b border-border bg-surface px-3 py-1">
        <h2 className="text-xs font-semibold">Console</h2>
        <span className="text-2xs text-muted">{entries.length} entr{entries.length === 1 ? 'y' : 'ies'}</span>
        <label className="ml-3 flex cursor-pointer items-center gap-1.5 text-xs text-muted"><input type="checkbox" checked={errorsOnly} onChange={(e) => setErrorsOnly(e.target.checked)} className="h-3.5 w-3.5 accent-[rgb(var(--primary))]" />Errors and failed tests only</label>
        <Button size="sm" variant="ghost" className="ml-auto" onClick={clear} disabled={!entries.length}><Trash2 className="h-3.5 w-3.5" />Clear</Button>
        <IconButton label="Close console" tipSide="left" onClick={onClose}><X className="h-4 w-4" /></IconButton>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {shown.length ? <ul>{shown.map((e) => <Row key={e.id} e={e} />)}</ul> : <p className="p-4 text-xs text-muted">{entries.length ? 'No entries match the filter.' : 'Requests you send, warnings, errors and test results are logged here.'}</p>}
        <div ref={end} />
      </div>
    </section>
  )
}
