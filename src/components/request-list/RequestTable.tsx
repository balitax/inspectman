import { useEffect, useRef } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { MethodBadge, StatusBadge } from '@/components/ui/Badges'
import { useElementWidth } from '@/hooks/use-element-width'
import { formatBytes, formatDuration, isFailed } from '@/lib/formatting'
import { cn } from '@/lib/utils'
import { useRequestStore } from '@/stores/request-store'
import type { HttpRequest, SortKey } from '@/types/request'

interface Col { key: SortKey; label: string; align?: 'right'; narrowHide?: boolean }
const COLS: Col[] = [
  { key: 'method', label: 'Method' },
  { key: 'status', label: 'Status' },
  { key: 'path', label: 'Name' },
  { key: 'resourceType', label: 'Type', narrowHide: true },
  { key: 'duration', label: 'Duration', align: 'right' },
  { key: 'size', label: 'Size', align: 'right', narrowHide: true },
]
const TYPE_LABEL = { fetch: 'Fetch', xhr: 'XHR', other: 'Other' } as const

export function RequestTable({ requests }: { requests: HttpRequest[] }) {
  const { selectedId, select, sort, toggleSort } = useRequestStore()
  const [wrapRef, width] = useElementWidth<HTMLDivElement>()
  const narrow = width > 0 && width < 520
  const cols = COLS.filter((c) => !(narrow && c.narrowHide))
  const template = narrow ? '58px 52px minmax(0,1fr) 68px' : '64px 56px minmax(0,1fr) 60px 76px 72px'
  const slowest = Math.max(...requests.map((r) => r.duration), 1)
  const bodyRef = useRef<HTMLDivElement>(null)

  // Keep keyboard selection visible.
  useEffect(() => {
    if (selectedId) bodyRef.current?.querySelector(`[data-id="${selectedId}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [selectedId])

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return
    e.preventDefault()
    const i = requests.findIndex((r) => r.id === selectedId)
    const n = e.key === 'Home' ? 0 : e.key === 'End' ? requests.length - 1 : Math.min(requests.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))
    if (requests[n]) select(requests[n].id)
  }

  return (
    <div ref={wrapRef} className="flex h-full min-h-0 flex-col">
      <div role="row" className="grid shrink-0 items-center gap-x-2 border-b border-border bg-surface px-3" style={{ gridTemplateColumns: template }}>
        {cols.map((c) => {
          const active = sort.key === c.key
          return (
            <div key={c.key} role="columnheader" aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'} className={cn(c.align === 'right' && 'text-right')}>
              <button onClick={() => toggleSort(c.key)} title={`Sort by ${c.label}`}
                className={cn('inline-flex h-7 items-center gap-1 text-2xs font-medium uppercase tracking-wide hover:text-fg', active ? 'text-fg' : 'text-muted')}>
                {c.label}
                {active && (sort.dir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
              </button>
            </div>
          )
        })}
      </div>

      <div ref={bodyRef} role="grid" aria-label="Network requests" aria-rowcount={requests.length} tabIndex={0} onKeyDown={onKeyDown}
        className="min-h-0 flex-1 overflow-y-auto scroll-smooth focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-primary/50">
        {requests.map((r) => {
          const selected = r.id === selectedId
          const failed = isFailed(r.status)
          return (
            <div key={r.id} data-id={r.id} role="row" aria-selected={selected} onClick={() => select(r.id)}
              style={{ gridTemplateColumns: template, height: 'var(--row-h)' }}
              className={cn('relative grid cursor-pointer items-center gap-x-2 border-b border-border/40 px-3 text-xs transition-colors',
                selected ? 'bg-primary/15' : failed ? 'bg-danger/[0.06] hover:bg-danger/10' : 'hover:bg-elevated/70')}>
              {selected && <span className="absolute inset-y-0 left-0 w-0.5 bg-primary" />}
              <div role="gridcell"><MethodBadge method={r.method} /></div>
              <div role="gridcell"><StatusBadge status={r.status} /></div>
              <div role="gridcell" className="flex min-w-0 items-baseline gap-2" title={r.url}>
                <span className={cn('mono truncate', failed && 'text-danger')}>{r.path}</span>
                <span className="mono hidden shrink-0 text-2xs text-muted/80 xl:inline">{r.host}</span>
                {r.mockedBy && <span className="shrink-0 rounded bg-primary/15 px-1 text-[9px] font-semibold uppercase text-primary">mock</span>}
              </div>
              {!narrow && <div role="gridcell" className="text-muted">{TYPE_LABEL[r.resourceType]}</div>}
              <div role="gridcell" className="relative text-right">
                <span className={cn('mono tabular-nums', r.duration > 1000 ? 'text-warning' : 'text-fg')}>{formatDuration(r.duration)}</span>
                <span className="absolute inset-x-0 -bottom-[5px] h-px overflow-hidden"><span className="block h-px bg-primary/50" style={{ width: `${(r.duration / slowest) * 100}%`, marginLeft: 'auto' }} /></span>
              </div>
              {!narrow && <div role="gridcell" className="mono text-right tabular-nums text-muted">{formatBytes(r.size)}</div>}
            </div>
          )
        })}
      </div>
    </div>
  )
}
