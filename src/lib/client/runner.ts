import { runDraft } from '@/stores/workspace-store'
import type { RequestDraft, TestResult } from '@/types/workspace'

export interface RunOptions {
  collectionId: string
  requests: RequestDraft[]
  iterations: number
  delayMs: number
  stopOnFailure: boolean
  /** One variable set per iteration (cycled). */
  data?: Record<string, string>[]
}

export interface RunResult {
  key: string
  iteration: number
  requestId: string
  name: string
  method: string
  url: string
  status?: number
  duration?: number
  size?: number
  error?: string
  tests: TestResult[]
  mocked?: boolean
}

export const resultFailed = (r: RunResult) => !!r.error || r.tests.some((t) => !t.passed)

const wait = (ms: number, signal: AbortSignal) => new Promise<void>((res) => { const t = setTimeout(res, ms); signal.addEventListener('abort', () => { clearTimeout(t); res() }, { once: true }) })

/** Runs the selected requests in order, `iterations` times. Reports each result as it completes. */
export async function runCollection(opts: RunOptions, onResult: (r: RunResult) => void, signal: AbortSignal): Promise<{ stopped: boolean }> {
  let n = 0
  for (let it = 0; it < opts.iterations; it++) {
    const row = opts.data?.length ? opts.data[it % opts.data.length] : undefined
    for (const req of opts.requests) {
      if (signal.aborted) return { stopped: true }
      const out = await runDraft(req, opts.collectionId, { signal, extraVars: row })
      if (signal.aborted && out.error === 'Request cancelled.') return { stopped: true }
      const result: RunResult = {
        key: `${it}-${req.id}-${n++}`, iteration: it + 1, requestId: req.id, name: req.name || req.url || 'Untitled', method: req.method,
        url: out.request?.url ?? req.url, status: out.request?.status, duration: out.request?.duration, size: out.request?.size,
        error: out.error, tests: out.tests, mocked: !!out.request?.mockedBy,
      }
      onResult(result)
      if (opts.stopOnFailure && resultFailed(result)) return { stopped: true }
      if (opts.delayMs > 0) await wait(opts.delayMs, signal)
    }
  }
  return { stopped: false }
}

/** Minimal CSV parser: header row, quoted fields, escaped quotes, CRLF. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = []
  let row: string[] = [], cur = '', quoted = false
  const src = text.replace(/^﻿/, '')
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cur += '"'; i++ } else if (c === '"') { quoted = false } else { cur += c }
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(cur); cur = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && src[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = '' }
    else cur += c
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row) }
  const [head, ...body] = rows.filter((r) => r.some((x) => x.trim() !== ''))
  if (!head) return []
  const keys = head.map((h) => h.trim())
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i] ?? ''])))
}

/** Data file (CSV or JSON array of objects) → one variable set per iteration. */
export function parseDataFile(text: string, fileName: string): Record<string, string>[] {
  if (/\.json$/i.test(fileName) || text.trimStart().startsWith('[')) {
    const j = JSON.parse(text)
    if (!Array.isArray(j) || !j.every((x) => x && typeof x === 'object' && !Array.isArray(x))) throw new Error('JSON data must be an array of objects')
    return j.map((o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)])))
  }
  const rows = parseCsv(text)
  if (!rows.length) throw new Error('The CSV file has no data rows')
  return rows
}
