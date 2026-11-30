import { useEffect } from 'react'
import { FilterX, Inbox, Radio, SearchX } from 'lucide-react'
import { RequestFilterBar } from '@/components/request-list/RequestFilters'
import { RequestTable } from '@/components/request-list/RequestTable'
import { RequestDetail } from '@/components/request-detail/RequestDetail'
import { Button } from '@/components/ui/Button'
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States'
import { useElementWidth } from '@/hooks/use-element-width'
import { useCapturedRequests, useIsFiltering, useSelectedRequest, useVisibleRequests } from '@/hooks/use-requests'
import { useResizable } from '@/hooks/use-resizable'
import { cn } from '@/lib/utils'
import { useRequestStore } from '@/stores/request-store'
import { createMockRequests } from '@/data/mock-requests'
import { toast } from '@/stores/toast-store'
import { reloadInspectedPage } from '@/adapters/chrome-source'
import { isDevtools } from '@/lib/env'

function LoadingRows() {
  return (
    <div className="space-y-px p-3" aria-busy="true" aria-label="Loading requests">
      {Array.from({ length: 14 }, (_, i) => <Skeleton key={i} className="h-6" />)}
    </div>
  )
}

export function RequestsPage() {
  const loadState = useRequestStore((s) => s.loadState)
  const loadError = useRequestStore((s) => s.loadError)
  const load = useRequestStore((s) => s.load)
  const addMany = useRequestStore((s) => s.addMany)
  const clearFilters = useRequestStore((s) => s.clearFilters)
  const select = useRequestStore((s) => s.select)
  const visible = useVisibleRequests()
  const captured = useCapturedRequests()
  const filtering = useIsFiltering()
  const selected = useSelectedRequest()
  const capturing = useRequestStore((s) => s.capturing)

  const [areaRef, width] = useElementWidth<HTMLDivElement>()
  const stacked = width > 0 && width < 860
  const side = useResizable(560, 360, 1000, 'x')
  const bottom = useResizable(320, 160, 700, 'y')
  const split = stacked ? bottom : side

  // Esc closes the detail panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !(e.target as HTMLElement).closest('dialog')) select(null) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [select])

  const listBody = (() => {
    if (loadState === 'loading') return <LoadingRows />
    if (loadState === 'error') return <ErrorState message={loadError} onRetry={() => load()} />
    if (captured.length === 0)
      return (
        isDevtools ? (
          <EmptyState icon={<Radio className="h-5 w-5" />} title={capturing ? 'Recording network activity…' : 'Capturing is paused'}
            description={capturing ? 'Use the page, or reload it to capture the requests it makes on load. Fetch/XHR calls appear here live.' : 'Press the record button in the toolbar to resume capturing.'}
            action={<Button variant="primary" onClick={reloadInspectedPage}>Reload page</Button>} />
        ) :
        <EmptyState icon={<Inbox className="h-5 w-5" />} title="No requests yet"
          description="Requests you send from the Workspace are logged here. You can also load demo traffic to explore the inspector."
          action={<Button variant="primary" onClick={() => { addMany(createMockRequests()); toast.info('Loaded demo traffic (fictional ShopWave API)') }}><Radio className="h-3.5 w-3.5" />Load demo traffic</Button>} />
      )
    if (visible.length === 0)
      return (
        <EmptyState icon={<SearchX className="h-5 w-5" />} title="No requests match your filters" description={filtering ? 'Try a different search term or clear the active filters.' : undefined}
          action={<Button onClick={clearFilters}><FilterX className="h-3.5 w-3.5" />Clear filters</Button>} />
      )
    return <RequestTable requests={visible} />
  })()

  const handle = (
    <div role="separator" aria-orientation={stacked ? 'horizontal' : 'vertical'} aria-label="Resize detail panel" tabIndex={0}
      {...split.handleProps}
      className={cn('group relative z-10 shrink-0 bg-border transition-colors hover:bg-primary focus-visible:bg-primary', stacked ? 'h-px cursor-row-resize' : 'w-px cursor-col-resize')}>
      <span className={cn('absolute', stacked ? 'inset-x-0 -top-1.5 h-3' : 'inset-y-0 -left-1.5 w-3')} />
    </div>
  )

  return (
    <div className="flex h-full min-h-0 flex-col">
      <RequestFilterBar />
      <div ref={areaRef} className={cn('flex min-h-0 flex-1', stacked ? 'flex-col' : 'flex-row')}>
        <div className="min-h-0 min-w-0 flex-1 overflow-hidden">{listBody}</div>
        {selected && (
          <>
            {handle}
            <aside aria-label="Request details" className="min-h-0 shrink-0 overflow-hidden" style={stacked ? { height: split.size } : { width: split.size }}>
              <RequestDetail />
            </aside>
          </>
        )}
      </div>
      {!selected && loadState === 'ready' && visible.length > 0 && (
        <div className="shrink-0 border-t border-border bg-surface px-3 py-1 text-2xs text-muted">
          Select a request to inspect · <kbd className="kbd">↑</kbd> <kbd className="kbd">↓</kbd> navigate · <kbd className="kbd">/</kbd> search · <kbd className="kbd">Esc</kbd> close
        </div>
      )}
    </div>
  )
}
