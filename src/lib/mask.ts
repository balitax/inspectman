import type { Header, HttpRequest } from '@/types/request'
import type { Settings } from '@/types/settings'
import { tryParseJson } from './formatting'

const MASK = '••••••••'
const SENSITIVE_KEY = /^(password|passwd|pwd|secret|token|access_?token|refresh_?token|id_?token|api_?key|authorization|cvc|cvv|number|card_?number|ssn)$/i

function maskHeaders(headers: Header[], s: Pick<Settings, 'maskAuthorization' | 'maskCookies'>): Header[] {
  return headers.map((h) => {
    const n = h.name.toLowerCase()
    if (s.maskAuthorization && (n === 'authorization' || n === 'proxy-authorization' || n === 'x-api-key')) {
      const scheme = h.value.split(' ')[0]
      return { ...h, value: h.value.includes(' ') ? `${scheme} ${MASK}` : MASK }
    }
    if (s.maskCookies && (n === 'cookie' || n === 'set-cookie')) {
      return { ...h, value: h.value.split(';').map((p, i) => (i === 0 ? p.replace(/=.*/, `=${MASK}`) : p)).join(';') }
    }
    return h
  })
}

function maskValue(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(maskValue)
  if (v && typeof v === 'object') {
    return Object.fromEntries(
      Object.entries(v).map(([k, val]) => [k, SENSITIVE_KEY.test(k) && typeof val !== 'object' ? MASK : maskValue(val)]),
    )
  }
  return v
}

function maskBody(body: string | undefined, enabled: boolean): string | undefined {
  if (!enabled || !body) return body
  const r = tryParseJson(body)
  return r.ok ? JSON.stringify(maskValue(r.value), null, 2) : body
}

/** Returns a display copy of the request with privacy settings applied. Used by every view and copy action. */
export function maskRequest(r: HttpRequest, s: Pick<Settings, 'maskAuthorization' | 'maskCookies' | 'maskSensitiveJson'>): HttpRequest {
  if (!s.maskAuthorization && !s.maskCookies && !s.maskSensitiveJson) return r
  return {
    ...r,
    requestHeaders: maskHeaders(r.requestHeaders, s),
    responseHeaders: maskHeaders(r.responseHeaders, s),
    requestBody: maskBody(r.requestBody, s.maskSensitiveJson),
    responseBody: maskBody(r.responseBody, s.maskSensitiveJson),
  }
}
