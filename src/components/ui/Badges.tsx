import { cn } from '@/lib/utils'
import { statusClassOf } from '@/lib/formatting'
import type { HttpMethod } from '@/types/request'

const METHOD_STYLES: Record<string, string> = {
  GET: 'text-info bg-info/10',
  POST: 'text-success bg-success/10',
  PUT: 'text-warning bg-warning/10',
  PATCH: 'text-violet bg-violet/10',
  DELETE: 'text-danger bg-danger/10',
  ANY: 'text-muted bg-elevated',
  WS: 'text-[rgb(20_184_166)] bg-[rgb(20_184_166)]/10',
  SSE: 'text-[rgb(20_184_166)] bg-[rgb(20_184_166)]/10',
}

export const METHOD_TEXT: Record<string, string> = {
  WS: 'text-[rgb(20_184_166)]', SSE: 'text-[rgb(20_184_166)]', GET: 'text-info', POST: 'text-success', PUT: 'text-warning', PATCH: 'text-violet', DELETE: 'text-danger', HEAD: 'text-muted', OPTIONS: 'text-muted',
}

/** Label shown for a request: its HTTP method, or WS / SSE for realtime requests. */
export const requestLabel = (r: { method: string; kind?: 'http' | 'ws' | 'sse' }) => (r.kind === 'ws' ? 'WS' : r.kind === 'sse' ? 'SSE' : r.method)

export function MethodBadge({ method, className }: { method: HttpMethod | 'ANY' | 'WS' | 'SSE'; className?: string }) {
  return (
    <span className={cn('inline-flex h-[18px] min-w-[46px] items-center justify-center rounded px-1.5 font-mono text-[10.5px] font-semibold tracking-wide', METHOD_STYLES[method] ?? METHOD_STYLES.ANY, className)}>
      {method}
    </span>
  )
}

const STATUS_STYLES = {
  '2xx': 'text-success bg-success/10',
  '3xx': 'text-warning bg-warning/10',
  '4xx': 'text-danger bg-danger/10',
  '5xx': 'text-danger bg-danger/20 ring-1 ring-inset ring-danger/40',
}

export function StatusBadge({ status, text, className }: { status: number; text?: string; className?: string }) {
  return (
    <span className={cn('inline-flex h-[18px] items-center gap-1 rounded px-1.5 font-mono text-[11px] font-medium tabular-nums', STATUS_STYLES[statusClassOf(status)], className)}>
      {status === 0 ? 'ERR' : status}
      {text && <span className="font-sans font-normal opacity-80">{text}</span>}
    </span>
  )
}

export function Tag({ children, tone = 'neutral', className }: { children: React.ReactNode; tone?: 'neutral' | 'primary' | 'warning'; className?: string }) {
  return (
    <span className={cn('inline-flex h-[18px] items-center rounded px-1.5 text-2xs font-medium uppercase tracking-wide',
      tone === 'primary' ? 'bg-primary/15 text-primary' : tone === 'warning' ? 'bg-warning/15 text-warning' : 'bg-elevated text-muted', className)}>
      {children}
    </span>
  )
}
