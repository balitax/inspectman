import { uid } from '@/lib/utils'
import type { Header, HttpMethod } from '@/types/request'
import type { Auth, KV, RequestDraft } from '@/types/workspace'
import { resolveVars } from './vars'

export const kv = (key = '', value = '', enabled = true): KV => ({ id: uid('kv'), key, value, enabled })
export const emptyAuth = (): Auth => ({ type: 'none', token: '', username: '', password: '', keyName: 'X-API-Key', keyValue: '' })

export function newDraft(patch: Partial<RequestDraft> = {}): RequestDraft {
  return { id: uid('req'), name: '', method: 'GET', url: '', params: [], headers: [], bodyType: 'none', body: '', form: [], multipart: [], auth: emptyAuth(), ...patch }
}

/* ---------- URL <-> params syncing ---------- */

const TOKEN = /(\{\{[^}]+\}\})/
/** Percent-encode, but leave {{variable}} tokens readable so they can be resolved later. */
const enc = (s: string) => s.split(TOKEN).map((p) => (TOKEN.test(p) ? p : encodeURIComponent(p))).join('')
const dec = (s: string) => { try { return decodeURIComponent(s.replace(/\+/g, ' ')) } catch { return s } }

export const stripQuery = (url: string) => url.split('#')[0].split('?')[0]

export function parseQuery(url: string): KV[] {
  const i = url.indexOf('?')
  if (i < 0) return []
  return url.slice(i + 1).split('#')[0].split('&').filter(Boolean).map((p) => {
    const [k, ...v] = p.split('=')
    return kv(dec(k), dec(v.join('=')))
  })
}

export const withParams = (url: string, params: KV[]): string => {
  const live = params.filter((p) => p.enabled && p.key)
  return stripQuery(url) + (live.length ? `?${live.map((p) => `${enc(p.key)}=${enc(p.value)}`).join('&')}` : '')
}

/** When the URL text is edited, rebuild the params table (keeping disabled rows). */
export function paramsFromUrl(url: string, old: KV[]): KV[] {
  const parsed = parseQuery(url)
  const reuse = [...old.filter((p) => p.enabled)]
  const merged = parsed.map((p) => { const m = reuse.shift(); return m ? { ...m, key: p.key, value: p.value } : p })
  return [...merged, ...old.filter((p) => !p.enabled)]
}

/* ---------- resolve a draft into something sendable ---------- */

export interface MultipartField { key: string; kind: 'text' | 'file'; value: string; fileName?: string; fileId?: string }
/** Credentials that must be applied at send time (they depend on the final request / a server challenge). */
export type Signing =
  | { type: 'digest'; username: string; password: string }
  | { type: 'aws'; accessKey: string; secretKey: string; sessionToken: string; region: string; service: string }

export interface Resolved { method: HttpMethod; url: string; headers: Header[]; body?: string; multipart?: MultipartField[]; signing?: Signing; timeoutMs?: number }

const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)))
const RAW_TYPES: Record<string, string> = { json: 'application/json', text: 'text/plain', xml: 'application/xml', html: 'text/html' }

export function buildResolved(d: RequestDraft, vars: Record<string, string>, inheritedAuth?: Auth): Resolved {
  const r = (s: string) => resolveVars(s, vars)
  let url = r(d.url.trim())
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) url = `${/^(localhost|127\.|\[::1\])/.test(url) ? 'http' : 'https'}://${url}`

  const headers: Header[] = d.headers.filter((h) => h.enabled && h.key.trim()).map((h) => ({ name: r(h.key.trim()), value: r(h.value) }))
  const has = (n: string) => headers.some((h) => h.name.toLowerCase() === n.toLowerCase())

  const a = d.auth.type === 'inherit' ? inheritedAuth ?? emptyAuth() : d.auth
  if (a.type === 'bearer' && a.token && !has('Authorization')) headers.push({ name: 'Authorization', value: `Bearer ${r(a.token)}` })
  if (a.type === 'basic' && (a.username || a.password) && !has('Authorization')) headers.push({ name: 'Authorization', value: `Basic ${b64(`${r(a.username)}:${r(a.password)}`)}` })
  if (a.type === 'apikey' && a.keyName && !has(a.keyName)) headers.push({ name: r(a.keyName), value: r(a.keyValue) })
  if (a.type === 'oauth2' && a.oauth?.accessToken && !has('Authorization')) headers.push({ name: 'Authorization', value: `${r(a.oauth.headerPrefix || 'Bearer')} ${a.oauth.accessToken}` })
  let signing: Signing | undefined
  if (a.type === 'digest' && (a.username || a.password)) signing = { type: 'digest', username: r(a.username), password: r(a.password) }
  if (a.type === 'awsv4' && a.aws) signing = { type: 'aws', accessKey: r(a.aws.accessKey), secretKey: r(a.aws.secretKey), sessionToken: r(a.aws.sessionToken), region: r(a.aws.region), service: r(a.aws.service) }

  let body: string | undefined
  let multipart: MultipartField[] | undefined
  if (d.method !== 'GET' && d.method !== 'HEAD') {
    if (d.bodyType in RAW_TYPES) body = d.body.trim() ? r(d.body) : undefined
    if (d.bodyType === 'urlencoded') {
      const f = d.form.filter((x) => x.enabled && x.key)
      body = f.length ? new URLSearchParams(f.map((x) => [r(x.key), r(x.value)])).toString() : undefined
    }
    if (d.bodyType === 'formdata') {
      const f = (d.multipart ?? []).filter((x) => x.enabled && x.key)
      if (f.length) {
        multipart = f.map((x) => ({ key: r(x.key), kind: x.type === 'file' ? 'file' : 'text', value: r(x.value), fileName: x.fileName, fileId: x.fileId }))
        // The browser must set Content-Type itself so the multipart boundary is included.
        for (let i = headers.length - 1; i >= 0; i--) if (headers[i].name.toLowerCase() === 'content-type') headers.splice(i, 1)
      }
    }
    if (body !== undefined && !has('Content-Type'))
      headers.push({ name: 'Content-Type', value: RAW_TYPES[d.bodyType] ?? 'application/x-www-form-urlencoded' })
  }
  return { method: d.method, url, headers, body, multipart, signing, timeoutMs: d.settings?.timeoutMs }
}
