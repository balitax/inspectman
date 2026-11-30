import { statusTextFor } from '@/data/mock-requests'
import type { Header, HttpMethod, HttpRequest, ResourceType } from '@/types/request'

/**
 * HAR 1.2 conversion. `fromHar` is the adapter a Chrome extension would use with
 * `chrome.devtools.network.getHAR()` / `onRequestFinished` entries.
 */

interface HarEntry {
  startedDateTime: string
  time: number
  _resourceType?: string
  serverIPAddress?: string
  request: { method: string; url: string; httpVersion: string; headers: Header[]; postData?: { mimeType: string; text: string } }
  response: { status: number; statusText: string; headers: Header[]; content: { size: number; mimeType: string; text?: string }; bodySize?: number }
  timings: { blocked?: number; dns?: number; connect?: number; ssl?: number; send: number; wait: number; receive: number }
}

export interface HarLog {
  log: { version: '1.2'; creator: { name: string; version: string }; pages?: unknown[]; entries: HarEntry[] }
}

const pos = (n: number | undefined) => (n && n > 0 ? n : 0)

export function toHar(requests: HttpRequest[], version: string): HarLog {
  return {
    log: {
      version: '1.2',
      creator: { name: 'Inspectman', version },
      entries: requests.map((r) => ({
        startedDateTime: new Date(r.startedAt).toISOString(),
        time: r.duration,
        _resourceType: r.resourceType,
        serverIPAddress: r.remoteAddress.replace(/:\d+$/, ''),
        request: {
          method: r.method,
          url: r.url,
          httpVersion: r.protocol,
          headers: r.requestHeaders,
          ...(r.requestBody ? { postData: { mimeType: 'application/json', text: r.requestBody } } : {}),
        },
        response: {
          status: r.status,
          statusText: r.statusText,
          headers: r.responseHeaders,
          content: { size: r.size, mimeType: r.contentType ?? '', ...(r.responseBody ? { text: r.responseBody } : {}) },
          bodySize: r.size,
        },
        timings: { dns: r.timing.dns, connect: r.timing.connect, ssl: r.timing.ssl, send: r.timing.send, wait: r.timing.wait, receive: r.timing.receive },
      })),
    },
  }
}

export function fromHar(har: unknown): HttpRequest[] {
  const entries = (har as HarLog | undefined)?.log?.entries
  if (!Array.isArray(entries)) throw new Error('Not a valid HAR file: missing log.entries')
  return entries.map((e, i) => {
    const u = new URL(e.request.url)
    const t = e.timings
    const rt = (e._resourceType ?? '').toLowerCase()
    const resourceType: ResourceType = rt === 'fetch' ? 'fetch' : rt === 'xhr' ? 'xhr' : 'other'
    return {
      id: `har_${Date.now().toString(36)}_${i}`,
      method: e.request.method.toUpperCase() as HttpMethod,
      url: e.request.url,
      host: u.host,
      path: u.pathname + u.search,
      status: e.response.status,
      statusText: e.response.statusText || statusTextFor(e.response.status),
      resourceType,
      protocol: e.request.httpVersion || 'h2',
      remoteAddress: e.serverIPAddress ? `${e.serverIPAddress}:443` : '—',
      startedAt: new Date(e.startedDateTime).getTime(),
      duration: Math.max(0, Math.round(e.time)),
      size: Math.max(0, e.response.content?.size ?? e.response.bodySize ?? 0),
      timing: { dns: pos(t.dns), connect: pos(t.connect), ssl: pos(t.ssl), send: pos(t.send), wait: pos(t.wait), receive: pos(t.receive) },
      requestHeaders: e.request.headers ?? [],
      responseHeaders: e.response.headers ?? [],
      requestBody: e.request.postData?.text,
      responseBody: e.response.content?.text,
      contentType: e.response.content?.mimeType || undefined,
    }
  })
}
