import { isExtension } from '@/lib/env'
import { statusTextFor } from '@/data/mock-requests'
import { ruleMatches } from '@/lib/match'
import { uid } from '@/lib/utils'
import type { MockRule } from '@/types/mock'
import type { Header, HttpRequest, RequestTiming } from '@/types/request'
import type { Resolved } from './build'
import { getFile } from './files'

export class SendError extends Error {}

const MAX_BODY = 2_000_000
const TEXTUAL = /json|text|xml|javascript|html|csv|x-www-form-urlencoded|svg/i
const prettyName = (n: string) => n.replace(/(^|-)([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase())
const bytes = (s: string) => new TextEncoder().encode(s).length

function resourceTiming(url: string, t0: number, duration: number): { timing: RequestTiming; protocol: string } {
  const e = performance.getEntriesByName(url, 'resource').filter((x) => x.startTime >= t0 - 20).pop() as PerformanceResourceTiming | undefined
  // Cross-origin responses without Timing-Allow-Origin expose no phase detail — fall back to a single "waiting" phase.
  if (!e || !(e.requestStart > 0 && e.responseStart > 0))
    return { timing: { dns: 0, connect: 0, ssl: 0, send: 0, wait: duration, receive: 0 }, protocol: e?.nextHopProtocol || '—' }
  const ssl = e.secureConnectionStart > 0 ? Math.max(0, e.connectEnd - e.secureConnectionStart) : 0
  const p = (n: number) => Math.max(0, Math.round(n))
  return {
    protocol: e.nextHopProtocol || '—',
    timing: { dns: p(e.domainLookupEnd - e.domainLookupStart), connect: p(e.connectEnd - e.connectStart - ssl), ssl: p(ssl), send: 0, wait: p(e.responseStart - e.requestStart), receive: p(e.responseEnd - e.responseStart) },
  }
}

// Headers a page-level fetch() may not set. Extensions can still send them via declarativeNetRequest.
const RESTRICTED = new Set(['cookie', 'user-agent', 'origin', 'referer'])
let ruleSeq = 1000

/** Temporarily installs a session rule that sets restricted headers on requests this extension makes to `url`. Returns a cleanup fn. */
async function applyRestrictedHeaders(url: string, headers: Header[]): Promise<() => Promise<void>> {
  const special = headers.filter((h) => RESTRICTED.has(h.name.toLowerCase()))
  if (!isExtension || !special.length || !chrome.declarativeNetRequest?.updateSessionRules) return async () => {}
  const id = ++ruleSeq
  try {
    await chrome.declarativeNetRequest.updateSessionRules({
      addRules: [{
        id, priority: 1,
        action: { type: 'modifyHeaders', requestHeaders: special.map((h) => ({ header: h.name, operation: 'set', value: h.value })) },
        condition: { urlFilter: `|${url}|`, resourceTypes: ['xmlhttprequest'], initiatorDomains: [chrome.runtime.id] },
      }],
    } as unknown as chrome.declarativeNetRequest.UpdateRuleOptions)
  } catch { return async () => {} }
  return async () => { try { await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [id] }) } catch { /* ignore */ } }
}

/** Performs a real fetch() — or, when an enabled mock rule matches, returns the mock locally without touching the network. */
export async function executeRequest(req: Resolved, rules: MockRule[], signal?: AbortSignal, opts: { sendCookies?: boolean } = {}): Promise<HttpRequest> {
  let u: URL
  try { u = new URL(req.url) } catch { throw new SendError(`Invalid URL: ${req.url}`) }
  const startedAt = Date.now()
  const path = u.pathname + u.search
  // History keeps a readable summary of multipart bodies (files can't be stored).
  const summary = req.multipart?.map((f) => `${f.key}=${f.kind === 'file' ? `@${f.fileName ?? 'file'}` : f.value}`).join('\n')
  const common = { id: uid('req'), method: req.method, url: u.href, host: u.host, path, resourceType: 'fetch' as const, startedAt, requestHeaders: req.headers, requestBody: req.body ?? (summary ? `[multipart/form-data]\n${summary}` : undefined) }

  const rule = rules.find((r) => ruleMatches(r, { method: req.method, url: u.href, path }))
  if (rule) {
    const duration = 6 + Math.round(Math.random() * 18)
    await new Promise((r) => setTimeout(r, duration))
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    return {
      ...common, status: rule.status, statusText: statusTextFor(rule.status), protocol: 'mock', remoteAddress: 'local mock', duration,
      size: bytes(rule.body), timing: { dns: 0, connect: 0, ssl: 0, send: 0, wait: duration, receive: 0 },
      responseHeaders: rule.headers, responseBody: rule.body, contentType: rule.headers.find((h) => h.name.toLowerCase() === 'content-type')?.value, mockedBy: rule.name,
    }
  }

  let reqBody: BodyInit | undefined = req.body
  if (req.multipart) {
    const fd = new FormData()
    for (const f of req.multipart) {
      if (f.kind === 'text') { fd.append(f.key, f.value); continue }
      const file = getFile(f.fileId)
      if (!file) throw new SendError(`The file for form field “${f.key}”${f.fileName ? ` (${f.fileName})` : ''} isn't attached any more — choose it again in the Body tab.`)
      fd.append(f.key, file, file.name)
    }
    reqBody = fd
  }

  const headers = new Headers()
  for (const h of req.headers) { try { headers.append(h.name, h.value) } catch { /* invalid header name/value: skip */ } }

  const cleanup = await applyRestrictedHeaders(u.href, req.headers)
  const t0 = performance.now()
  let res: Response
  try {
    res = await fetch(u.href, { method: req.method, headers, body: reqBody, signal, cache: 'no-store', credentials: opts.sendCookies ? 'include' : 'omit' })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    throw new SendError(isExtension
      ? `Could not get a response from ${u.host}. The server may be unreachable, the URL or port may be wrong, or its certificate may be invalid.`
      : `Could not get a response from ${u.host}. The server may be unreachable, or the browser blocked the request (CORS / mixed content).`)
  } finally {
    await cleanup()
  }
  const buf = await res.arrayBuffer()
  const duration = Math.max(1, Math.round(performance.now() - t0))
  const contentType = res.headers.get('content-type') ?? undefined
  const textual = !buf.byteLength || !contentType || TEXTUAL.test(contentType)
  let body: string | undefined
  if (!buf.byteLength) body = undefined
  else if (!textual) body = `[Binary response: ${contentType}, ${buf.byteLength.toLocaleString()} bytes — preview not available]`
  else {
    body = new TextDecoder().decode(buf.byteLength > MAX_BODY ? buf.slice(0, MAX_BODY) : buf)
    if (buf.byteLength > MAX_BODY) body += `\n… [truncated, showing first ${MAX_BODY.toLocaleString()} bytes]`
  }
  const { timing, protocol } = resourceTiming(u.href, t0, duration)
  const responseHeaders: Header[] = [...res.headers.entries()].map(([name, value]) => ({ name: prettyName(name), value }))
  return {
    ...common, url: u.href, status: res.status, statusText: res.statusText || statusTextFor(res.status), protocol, remoteAddress: u.host,
    duration, size: buf.byteLength, timing, responseHeaders, responseBody: body, contentType,
  }
}
