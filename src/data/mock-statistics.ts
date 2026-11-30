import { isFailed, statusClassOf } from '@/lib/formatting'
import type { HttpMethod, HttpRequest, StatusClass } from '@/types/request'

/** All statistics are derived from the request list — nothing here is independently hardcoded. */

export interface EndpointStat { endpoint: string; method?: HttpMethod; count: number; avgDuration: number; maxDuration: number; errorRate: number }
export interface Statistics {
  total: number
  successful: number
  redirects: number
  failed: number
  avgDuration: number
  p95Duration: number
  totalBytes: number
  overTime: { label: string; ts: number; total: number; failed: number }[]
  byStatus: { name: StatusClass; value: number }[]
  byMethod: { method: string; count: number }[]
  slowest: EndpointStat[]
  endpoints: EndpointStat[]
}

/** `/api/v1/products/123?x=1` → `/api/v1/products/:id` so related calls group together. */
export function normalizeEndpoint(path: string): string {
  return path
    .split('?')[0]
    .replace(/\/(\d+|[a-z]{2,4}_[a-z0-9]{3,})(?=\/|$)/gi, '/:id')
}

export function computeStatistics(requests: HttpRequest[], fixedBucketMs?: number): Statistics {
  const times = requests.map((r) => r.startedAt)
  const span = times.length ? Math.max(...times) - Math.min(...times) : 0
  // Pick a bucket size that gives a readable number of points for the time range.
  const bucketMs = fixedBucketMs ?? (span <= 2 * 60_000 ? 10_000 : span <= 20 * 60_000 ? 60_000 : 5 * 60_000)
  const total = requests.length
  const durations = requests.map((r) => r.duration).sort((a, b) => a - b)
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)

  const groups = new Map<string, HttpRequest[]>()
  for (const r of requests) {
    const key = `${r.method} ${normalizeEndpoint(r.path)}`
    groups.set(key, [...(groups.get(key) ?? []), r])
  }
  const endpoints: EndpointStat[] = [...groups.entries()].map(([key, rs]) => {
    const [method, ...rest] = key.split(' ')
    return {
      endpoint: rest.join(' '),
      method: method as HttpMethod,
      count: rs.length,
      avgDuration: sum(rs.map((r) => r.duration)) / rs.length,
      maxDuration: Math.max(...rs.map((r) => r.duration)),
      errorRate: rs.filter((r) => isFailed(r.status)).length / rs.length,
    }
  })

  const buckets = new Map<number, { total: number; failed: number }>()
  for (const r of requests) {
    const k = Math.floor(r.startedAt / bucketMs) * bucketMs
    const b = buckets.get(k) ?? { total: 0, failed: 0 }
    b.total++
    if (isFailed(r.status)) b.failed++
    buckets.set(k, b)
  }
  const keys = [...buckets.keys()].sort((a, b) => a - b)
  const overTime = keys.length
    ? Array.from({ length: (keys[keys.length - 1] - keys[0]) / bucketMs + 1 }, (_, i) => {
        const ts = keys[0] + i * bucketMs
        const b = buckets.get(ts) ?? { total: 0, failed: 0 }
        return { ts, label: new Date(ts).toLocaleTimeString([], bucketMs < 60_000 ? { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false } : { hour: '2-digit', minute: '2-digit', hour12: false }), ...b }
      })
    : []

  const classes: StatusClass[] = ['2xx', '3xx', '4xx', '5xx']
  const methodCounts = new Map<string, number>()
  for (const r of requests) methodCounts.set(r.method, (methodCounts.get(r.method) ?? 0) + 1)

  return {
    total,
    successful: requests.filter((r) => r.status >= 100 && r.status < 300).length,
    redirects: requests.filter((r) => r.status >= 300 && r.status < 400).length,
    failed: requests.filter((r) => isFailed(r.status)).length,
    avgDuration: total ? sum(durations) / total : 0,
    p95Duration: total ? durations[Math.min(total - 1, Math.ceil(total * 0.95) - 1)] : 0,
    totalBytes: sum(requests.map((r) => r.size)),
    overTime,
    byStatus: classes.map((c) => ({ name: c, value: requests.filter((r) => statusClassOf(r.status) === c).length })).filter((s) => s.value > 0),
    byMethod: [...methodCounts.entries()].map(([method, count]) => ({ method, count })).sort((a, b) => b.count - a.count),
    slowest: [...endpoints].sort((a, b) => b.avgDuration - a.avgDuration).slice(0, 6),
    endpoints: [...endpoints].sort((a, b) => b.count - a.count || b.avgDuration - a.avgDuration),
  }
}
