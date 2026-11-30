import { create } from 'zustand'
import { mockRequestSource, type RequestSource } from '@/adapters/request-source'
import { isFailed, statusClassOf } from '@/lib/formatting'
import type { HttpRequest, RequestFilters, SortDir, SortKey } from '@/types/request'
import { toast } from './toast-store'

export const DEFAULT_FILTERS: RequestFilters = { search: '', method: 'all', status: 'all', type: 'all' }

interface RequestState {
  requests: HttpRequest[]
  loadState: 'loading' | 'ready' | 'error'
  loadError?: string
  selectedId: string | null
  /** DevTools panel: false = paused, new traffic is ignored */
  capturing: boolean
  toggleCapturing: () => void
  filters: RequestFilters
  sort: { key: SortKey; dir: SortDir }

  load: (source?: RequestSource) => Promise<void>
  select: (id: string | null) => void
  setFilter: <K extends keyof RequestFilters>(key: K, value: RequestFilters[K]) => void
  clearFilters: () => void
  toggleSort: (key: SortKey) => void
  clear: () => void
  addMany: (rs: HttpRequest[]) => void
}

export const useRequestStore = create<RequestState>((set, get) => ({
  requests: [],
  loadState: 'ready',
  selectedId: null,
  capturing: true,
  toggleCapturing: () => set((s) => ({ capturing: !s.capturing })),
  filters: DEFAULT_FILTERS,
  sort: { key: 'startedAt', dir: 'asc' },

  load: async (source = mockRequestSource) => {
    set({ loadState: 'loading', loadError: undefined })
    try {
      const requests = await source.load()
      set({ requests, loadState: 'ready' })
    } catch (e) {
      set({ loadState: 'error', loadError: e instanceof Error ? e.message : 'Failed to load requests' })
    }
  },

  select: (id) => set({ selectedId: id }),
  setFilter: (key, value) => set((s) => ({ filters: { ...s.filters, [key]: value } })),
  clearFilters: () => set({ filters: DEFAULT_FILTERS }),
  toggleSort: (key) =>
    set((s) => ({
      sort: s.sort.key === key ? { key, dir: s.sort.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'duration' || key === 'size' ? 'desc' : 'asc' },
    })),
  clear: () => {
    const prev = get().requests
    const prevSelected = get().selectedId
    if (!prev.length) return
    set({ requests: [], selectedId: null })
    toast.success(`Cleared ${prev.length} request${prev.length === 1 ? '' : 's'}`, {
      label: 'Undo',
      onClick: () => set({ requests: prev, selectedId: prevSelected }),
    })
  },

  addMany: (rs) => set((s) => ({ requests: [...s.requests, ...rs], loadState: 'ready' })),
}))

/** Pure filter + sort used by the list, export, and counts. */
export function applyFilters(requests: HttpRequest[], f: RequestFilters, sort: { key: SortKey; dir: SortDir }): HttpRequest[] {
  const q = f.search.trim().toLowerCase()
  const out = requests.filter((r) => {
    if (q && !r.url.toLowerCase().includes(q) && !r.method.toLowerCase().includes(q) && !String(r.status).includes(q)) return false
    if (f.method !== 'all' && r.method !== f.method) return false
    if (f.type !== 'all' && r.resourceType !== f.type) return false
    if (f.status === 'failed') return isFailed(r.status)
    if (f.status !== 'all' && statusClassOf(r.status) !== f.status) return false
    return true
  })
  const dir = sort.dir === 'asc' ? 1 : -1
  return out.sort((a, b) => {
    const x = a[sort.key], y = b[sort.key]
    return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * dir || a.startedAt - b.startedAt
  })
}
