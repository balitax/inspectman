import { useEffect, useRef } from 'react'
import { FilterX, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Select } from '@/components/ui/Controls'
import { useIsFiltering, useCapturedRequests, useVisibleRequests } from '@/hooks/use-requests'
import { formatNumber } from '@/lib/formatting'
import { useRequestStore } from '@/stores/request-store'
import type { HttpMethod, RequestFilters as Filters } from '@/types/request'

export const SEARCH_INPUT_ID = 'request-search'

export function RequestFilterBar() {
  const filters = useRequestStore((s) => s.filters)
  const setFilter = useRequestStore((s) => s.setFilter)
  const clearFilters = useRequestStore((s) => s.clearFilters)
  const filtering = useIsFiltering()
  const total = useCapturedRequests().length
  const shown = useVisibleRequests().length
  const input = useRef<HTMLInputElement>(null)

  // "/" or Cmd/Ctrl+K focuses the search field from anywhere on the page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      const typing = t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
        e.preventDefault()
        input.current?.focus()
        input.current?.select()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface px-3 py-2">
      <div className="relative min-w-[180px] flex-1 sm:max-w-sm">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" aria-hidden />
        <input
          id={SEARCH_INPUT_ID} ref={input} type="search" value={filters.search} autoComplete="off" spellCheck={false}
          onChange={(e) => setFilter('search', e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape' && filters.search) { e.stopPropagation(); setFilter('search', '') } }}
          placeholder="Filter by URL, endpoint, method or status"
          aria-label="Search requests by URL or endpoint"
          className="h-8 w-full rounded-lg border border-border bg-bg pl-8 pr-14 text-sm placeholder:text-muted/70 hover:border-muted/40 focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 [&::-webkit-search-cancel-button]:hidden"
        />
        {filters.search ? (
          <button onClick={() => setFilter('search', '')} aria-label="Clear search" className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-fg"><X className="h-3.5 w-3.5" /></button>
        ) : (
          <kbd className="kbd absolute right-2 top-1/2 -translate-y-1/2">/</kbd>
        )}
      </div>

      <Select aria-label="Filter by HTTP method" value={filters.method} onChange={(e) => setFilter('method', e.target.value as Filters['method'])}>
        <option value="all">All methods</option>
        {(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as HttpMethod[]).map((m) => <option key={m}>{m}</option>)}
      </Select>
      <Select aria-label="Filter by status" value={filters.status} onChange={(e) => setFilter('status', e.target.value as Filters['status'])}>
        <option value="all">All statuses</option>
        <option value="2xx">2xx Success</option>
        <option value="3xx">3xx Redirect</option>
        <option value="4xx">4xx Client error</option>
        <option value="5xx">5xx Server error</option>
        <option value="failed">Failed (4xx + 5xx)</option>
      </Select>
      <Select aria-label="Filter by resource type" value={filters.type} onChange={(e) => setFilter('type', e.target.value as Filters['type'])}>
        <option value="all">All types</option>
        <option value="fetch">Fetch</option>
        <option value="xhr">XHR</option>
        <option value="other">Other</option>
      </Select>

      <Button size="md" variant="ghost" onClick={clearFilters} disabled={!filtering}><FilterX className="h-3.5 w-3.5" />Clear filters</Button>
      <span className="ml-auto whitespace-nowrap text-xs tabular-nums text-muted" aria-live="polite">
        {filtering ? <><span className="text-fg">{formatNumber(shown)}</span> of {formatNumber(total)}</> : formatNumber(total)} request{total === 1 ? '' : 's'}
      </span>
    </div>
  )
}
