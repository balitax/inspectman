import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { mockRequestSource, type RequestSource } from '@/adapters/request-source'
import { idbStorage } from '@/lib/idb-storage'
import { isDevtools } from '@/lib/env'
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

const noStorage = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }
const KEEP = 200 // most recent requests kept across reloads
const MAX_BODY = 100_000 // per body, characters

const slim = (r: HttpRequest): HttpRequest => ({
  ...r,
  requestBody: r.requestBody && r.requestBody.length > MAX_BODY ? `${r.requestBody.slice(0, MAX_BODY)}\n… [truncated]` : r.requestBody,
  responseBody: r.responseBody && r.responseBody.length > MAX_BODY ? `${r.responseBody.slice(0, MAX_BODY)}\n… [truncated]` : r.responseBody,
})

/** What survives a reload: requests sent from the app, not live DevTools captures (those belong to the inspected page). */
export const persistable = (requests: HttpRequest[]) => requests.filter((r) => !r.id.startsWith('cap_')).slice(-KEEP).map(slim)

export const useRequestStore = create<RequestState>()(persist((set, get) => ({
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
}), {
  name: 'inspectly:history',
  version: 1,
  // The DevTools panel shares storage with the app tab; it must neither read nor overwrite the app's history.
  storage: createJSONStorage(() => (isDevtools ? noStorage : idbStorage)),
  partialize: (s) => ({ requests: persistable(s.requests) }),
  merge: (persisted, current) => ({ ...current, requests: (persisted as { requests?: HttpRequest[] } | undefined)?.requests ?? current.requests }),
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
