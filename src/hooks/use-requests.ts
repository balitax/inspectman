import { useMemo } from 'react'
import { maskRequest } from '@/lib/mask'
import { applyFilters, useRequestStore } from '@/stores/request-store'
import { useSettingsStore } from '@/stores/settings-store'

/** Requests after capture preferences (Fetch/XHR toggles, static filter, history cap) — before UI filters. */
export function useCapturedRequests() {
  const requests = useRequestStore((s) => s.requests)
  const { captureFetch, captureXhr, ignoreStatic, maxHistory } = useSettingsStore()
  return useMemo(() => {
    const kept = requests.filter((r) =>
      r.resourceType === 'fetch' ? captureFetch : r.resourceType === 'xhr' ? captureXhr : !ignoreStatic,
    )
    return kept.length > maxHistory ? kept.slice(kept.length - maxHistory) : kept
  }, [requests, captureFetch, captureXhr, ignoreStatic, maxHistory])
}

export function useVisibleRequests() {
  const captured = useCapturedRequests()
  const filters = useRequestStore((s) => s.filters)
  const sort = useRequestStore((s) => s.sort)
  return useMemo(() => applyFilters(captured, filters, sort), [captured, filters, sort])
}

/** The selected request with privacy masking applied. */
export function useSelectedRequest() {
  const captured = useCapturedRequests()
  const id = useRequestStore((s) => s.selectedId)
  const { maskAuthorization, maskCookies, maskSensitiveJson } = useSettingsStore()
  return useMemo(() => {
    const r = captured.find((x) => x.id === id)
    return r ? maskRequest(r, { maskAuthorization, maskCookies, maskSensitiveJson }) : undefined
  }, [captured, id, maskAuthorization, maskCookies, maskSensitiveJson])
}

export const useIsFiltering = () => {
  const f = useRequestStore((s) => s.filters)
  return f.search !== '' || f.method !== 'all' || f.status !== 'all' || f.type !== 'all'
}
