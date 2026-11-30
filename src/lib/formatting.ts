import type { HttpMethod, StatusClass } from '@/types/request'

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B'
  const units = ['B', 'kB', 'MB', 'GB']
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)))
  const v = bytes / 1024 ** i
  return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)} ${units[i]}`
}

export function formatDuration(ms: number): string {
  if (ms < 1) return '<1 ms'
  if (ms < 1000) return `${Math.round(ms)} ms`
  return `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1)} s`
}

export const formatTime = (ts: number) =>
  new Date(ts).toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })

export const formatDateTime = (ts: number) =>
  `${new Date(ts).toLocaleDateString([], { year: 'numeric', month: 'short', day: '2-digit' })} ${formatTime(ts)}.${String(ts % 1000).padStart(3, '0')}`

export const formatNumber = (n: number) => n.toLocaleString('en-US')
export const formatPercent = (ratio: number) => `${(ratio * 100).toFixed(ratio > 0 && ratio < 0.1 ? 1 : 0)}%`

export function statusClassOf(status: number): StatusClass {
  if (status < 100) return '5xx' // 0 = network failure / blocked
  if (status >= 500) return '5xx'
  if (status >= 400) return '4xx'
  if (status >= 300) return '3xx'
  return '2xx'
}
export const isFailed = (status: number) => status >= 400 || status < 100

export const METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']

export function tryParseJson(text: string | undefined): { ok: true; value: unknown } | { ok: false } {
  if (text === undefined || text.trim() === '') return { ok: false }
  try {
    return { ok: true, value: JSON.parse(text) }
  } catch {
    return { ok: false }
  }
}

export const prettyJson = (text: string): string => {
  const r = tryParseJson(text)
  return r.ok ? JSON.stringify(r.value, null, 2) : text
}

export function shortPath(path: string, max = 80): string {
  return path.length > max ? `${path.slice(0, max - 1)}…` : path
}
