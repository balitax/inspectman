import { isDesktop, isExtension } from '@/lib/env'
import { cookieHeaderFor, storeResponseCookies } from '@/lib/cookie-jar'
import { diagnoseConnection, httpFetch, networkErrorDetail } from '@/lib/transport/http'
import { statusTextFor } from '@/data/mock-requests'
import { ruleMatches } from '@/lib/match'
import { uid } from '@/lib/utils'
import type { MockRule } from '@/types/mock'
import type { Header, HttpRequest, RequestTiming } from '@/types/request'
import type { Resolved } from './build'
import { getFile } from './files'
import { applyHeaderRule } from './dnr'
import { digestAuthorization, parseDigestChallenge } from '@/lib/auth/digest'
import { signAwsV4 } from '@/lib/auth/aws'

export class SendError extends Error {}

const MAX_BODY = 2_000_000
const REDIRECT = new Set([301, 302, 303, 307, 308])
const MAX_REDIRECTS = 10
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

// Headers a page-level fetch() may not set. Extensions can still send them via declarativeNetRequest (see dnr.ts).
const RESTRICTED = new Set(['cookie', 'user-agent', 'origin', 'referer'])

async function applyRestrictedHeaders(url: string, headers: Header[]): Promise<() => Promise<void>> {
  return (await applyHeaderRule(url, headers.filter((h) => RESTRICTED.has(h.name.toLowerCase())), 'xmlhttprequest')).cleanup
}

/** Performs a real fetch() — or, when an enabled mock rule matches, returns the mock locally without touching the network. */
export async function executeRequest(req: Resolved, rules: MockRule[], signal?: AbortSignal, opts: { sendCookies?: boolean } = {}): Promise<HttpRequest> {
  let u: URL
  try { u = new URL(req.url) } catch { throw new SendError(`Invalid URL: ${req.url}`) }
  const startedAt = Date.now()
  const path = u.pathname + u.search
  // History keeps a readable summary of multipart bodies (files can't be stored).
  const summary = req.multipart?.map((f) => `${f.key}=${f.kind === 'file' ? `@${f.fileName ?? 'file'}` : f.value}`).join('\n')
  const common: { id: string; method: Resolved['method']; url: string; host: string; path: string; resourceType: 'fetch'; startedAt: number; requestHeaders: Header[]; requestBody: string | undefined } = { id: uid('req'), method: req.method, url: u.href, host: u.host, path, resourceType: 'fetch' as const, startedAt, requestHeaders: req.headers, requestBody: req.body ?? (summary ? `[multipart/form-data]\n${summary}` : undefined) }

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

  // Credentials that depend on the final request: AWS SigV4 is computed up front, Digest after the server's challenge.
  let sendHeaders = req.headers
  if (req.signing?.type === 'aws') {
    const s = req.signing
    if (!s.accessKey || !s.secretKey || !s.region || !s.service) throw new SendError('AWS Signature needs an access key, secret key, region and service (Auth tab).')
    const signed = await signAwsV4({ method: req.method, url: u.href, headers: req.headers, body: req.multipart ? 'UNSIGNED-PAYLOAD' : req.body, accessKey: s.accessKey, secretKey: s.secretKey, sessionToken: s.sessionToken || undefined, region: s.region, service: s.service })
    sendHeaders = [...req.headers.filter((h) => !/^(authorization|x-amz-date|x-amz-security-token|x-amz-content-sha256)$/i.test(h.name)), ...signed.headers]
  }
  // Desktop: the app's own cookie jar (the browser and the extension have theirs). An explicit Cookie header always wins.
  const jarOn = isDesktop() && !!opts.sendCookies
  const explicitCookie = sendHeaders.some((h) => h.name.toLowerCase() === 'cookie')
  if (jarOn && !explicitCookie) {
    const cookie = cookieHeaderFor(u)
    if (cookie) sendHeaders = [...sendHeaders, { name: 'Cookie', value: cookie }]
  }
  common.requestHeaders = sendHeaders

  // Our own abort controller so we can add a timeout on top of the caller's cancel signal.
  const ctl = new AbortController()
  let timedOut = false
  const onAbort = () => ctl.abort()
  signal?.addEventListener('abort', onAbort, { once: true })
  const timer = req.timeoutMs && req.timeoutMs > 0 ? setTimeout(() => { timedOut = true; ctl.abort() }, req.timeoutMs) : undefined
  const redirects: { status: number; url: string }[] = []
  const attempt = async (hdrs: Header[]): Promise<Response> => {
    const toHeaders = (list: Header[]) => {
      const headers = new Headers()
      for (const h of list) { try { headers.append(h.name, h.value) } catch { /* invalid header name/value: skip */ } }
      return headers
    }
    const cleanup = await applyRestrictedHeaders(u.href, hdrs)
    try {
      if (!isDesktop()) return await httpFetch(u.href, { method: req.method, headers: toHeaders(hdrs), body: reqBody, signal: ctl.signal, cache: 'no-store', credentials: opts.sendCookies ? 'include' : 'omit' })
      // Desktop: redirects are followed here, one hop at a time, so cookies set on each hop are kept and the chain can be shown.
      redirects.length = 0
      let cur = u, method = req.method, body = reqBody, list = hdrs
      for (;;) {
        const res = await httpFetch(cur.href, { method, headers: toHeaders(list), body, signal: ctl.signal, maxRedirections: 0 } as RequestInit)
        const location = res.headers.get('location')
        if (!REDIRECT.has(res.status) || !location) return res
        if (redirects.length >= MAX_REDIRECTS) throw new SendError(`Stopped after ${MAX_REDIRECTS} redirects. The server keeps redirecting (a loop?). Last location: ${location}`)
        let next: URL
        try { next = new URL(location, cur) } catch { return res }
        if (next.protocol !== 'http:' && next.protocol !== 'https:') return res
        await res.arrayBuffer()   // drain, so the connection can be reused
        if (jarOn) {
          const h = res.headers as Headers & { getSetCookie?: () => string[] }
          const setCookies = typeof h.getSetCookie === 'function' ? h.getSetCookie() : []
          if (setCookies.length) storeResponseCookies(cur, setCookies)
        }
        redirects.push({ status: res.status, url: next.href })
        const sameOrigin = next.origin === cur.origin
        const toGet = res.status === 303 ? method !== 'HEAD' : (res.status === 301 || res.status === 302) && method === 'POST'
        if (toGet) { method = 'GET'; body = undefined }
        list = list.filter((h) => {
          const n = h.name.toLowerCase()
          if (toGet && (n === 'content-type' || n === 'content-length')) return false
          if (!sameOrigin && (n === 'authorization' || n === 'cookie')) return false   // never carry credentials to another origin
          if (n === 'cookie' && !explicitCookie) return false                              // ours: recomputed for the new URL below
          return true
        })
        if (jarOn && !explicitCookie) { const c = cookieHeaderFor(next); if (c) list = [...list, { name: 'Cookie', value: c }] }
        cur = next
      }
    } finally { await cleanup() }
  }

  const t0 = performance.now()
  let res: Response
  let buf: ArrayBuffer
  try {
    res = await attempt(sendHeaders)
    if (req.signing?.type === 'digest' && res.status === 401) {
      const challenge = parseDigestChallenge(res.headers.get('www-authenticate'))
      if (challenge) {
        await res.arrayBuffer() // drain the 401 so the connection can be reused
        const authorization = await digestAuthorization({ challenge, method: req.method, uri: u.pathname + u.search, username: req.signing.username, password: req.signing.password, body: req.body })
        sendHeaders = [...sendHeaders.filter((h) => h.name.toLowerCase() !== 'authorization'), { name: 'Authorization', value: authorization }]
        common.requestHeaders = sendHeaders
        res = await attempt(sendHeaders)
      }
    }
    buf = await res.arrayBuffer()
    if (jarOn) {
      const h = res.headers as Headers & { getSetCookie?: () => string[] }
      const setCookies = typeof h.getSetCookie === 'function' ? h.getSetCookie() : []
      if (setCookies.length) storeResponseCookies(u, setCookies)
    }
  } catch (e) {
    if (timedOut) throw new SendError(`Request timed out after ${req.timeoutMs} ms.`)
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    if (ctl.signal.aborted) throw new DOMException('Aborted', 'AbortError')   // cancelled while the body was being read
    if (isDesktop()) {
      const why = (await diagnoseConnection(u.href)) || networkErrorDetail(e)
      throw new SendError(`Could not get a response from ${u.host}. The server may be unreachable, the URL or port may be wrong, or its certificate may be invalid.${why ? `\n\nDetails: ${why}` : ''}`)
    }
    throw new SendError(isExtension
      ? `Could not get a response from ${u.host}. The server may be unreachable, the URL or port may be wrong, or its certificate may be invalid.`
      : `Could not get a response from ${u.host}. The server may be unreachable, or the browser blocked the request (CORS / mixed content).`)
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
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
    duration, size: buf.byteLength, timing, responseHeaders, responseBody: body, contentType, ...(redirects.length ? { redirects: [...redirects] } : {}),
  }
}
