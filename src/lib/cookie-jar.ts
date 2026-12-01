/**
 * Cookie jar for the desktop app (the browser keeps its own, and the extension uses chrome.cookies).
 * Visible and editable in Cookies, stored in localStorage, only used when "Send cookies with requests" is on.
 *
 * Follows RFC 6265 closely enough for API work: host-only vs domain cookies, path matching, Max-Age / Expires,
 * Secure. It does not know the public-suffix list, so a server can set a cookie for a shared parent domain
 * (`Domain=co.uk`); single-label domains other than localhost are refused as a cheap guard.
 */
export interface JarCookie {
  name: string
  value: string
  /** lower-case, no leading dot */
  domain: string
  hostOnly: boolean
  path: string
  secure: boolean
  httpOnly: boolean
  sameSite?: string
  /** epoch ms; absent = session cookie */
  expiresAt?: number
  createdAt: number
}

const KEY = 'inspectly:cookie-jar'
const MAX_COOKIES = 3000
let jar: JarCookie[] | null = null

const storage = () => { try { return localStorage } catch { return null } }
function load(): JarCookie[] {
  if (jar) return jar
  try { const raw = storage()?.getItem(KEY); jar = raw ? (JSON.parse(raw) as JarCookie[]) : [] } catch { jar = [] }
  return jar
}
let saveTimer: ReturnType<typeof setTimeout> | undefined
function persist() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => { try { storage()?.setItem(KEY, JSON.stringify(load())) } catch { /* quota or private mode: keep working in memory */ } }, 150)
}
/** For tests: forget everything held in memory (and optionally what was saved). */
export function resetJar(clearStorage = true) { jar = null; clearTimeout(saveTimer); if (clearStorage) { try { storage()?.removeItem(KEY) } catch { /* ignore */ } } }

const isIp = (h: string) => /^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(':')
const isLocal = (h: string) => h === 'localhost' || h.endsWith('.localhost') || h === '127.0.0.1' || h === '[::1]' || h === '::1'
const domainMatches = (host: string, domain: string) => host === domain || (!isIp(host) && host.endsWith('.' + domain))
const pathMatches = (reqPath: string, cookiePath: string) =>
  reqPath === cookiePath || (reqPath.startsWith(cookiePath) && (cookiePath.endsWith('/') || reqPath[cookiePath.length] === '/'))
const defaultPath = (url: URL) => { const p = url.pathname; const i = p.lastIndexOf('/'); return !p.startsWith('/') || i <= 0 ? '/' : p.slice(0, i) }
const secureOrigin = (url: URL) => url.protocol === 'https:' || isLocal(url.hostname)

export type SetCookieResult = 'stored' | 'deleted' | 'rejected'

/** Parses one Set-Cookie header received from `url` and stores (or removes) the cookie. */
export function applySetCookie(url: URL, header: string, now = Date.now()): SetCookieResult {
  const parts = header.split(';')
  const first = parts.shift() ?? ''
  const eq = first.indexOf('=')
  if (eq <= 0) return 'rejected'
  const name = first.slice(0, eq).trim()
  const value = first.slice(eq + 1).trim()
  if (!name) return 'rejected'

  let domainAttr: string | undefined, pathAttr: string | undefined, maxAge: number | undefined, expires: number | undefined
  let secure = false, httpOnly = false, sameSite: string | undefined
  for (const raw of parts) {
    const i = raw.indexOf('=')
    const k = (i < 0 ? raw : raw.slice(0, i)).trim().toLowerCase()
    const v = i < 0 ? '' : raw.slice(i + 1).trim()
    if (k === 'domain') domainAttr = v.replace(/^\./, '').toLowerCase()
    else if (k === 'path') pathAttr = v
    else if (k === 'max-age') { if (/^-?\d+$/.test(v)) maxAge = parseInt(v, 10) }
    else if (k === 'expires') { const t = Date.parse(v); if (!Number.isNaN(t)) expires = t }
    else if (k === 'secure') secure = true
    else if (k === 'httponly') httpOnly = true
    else if (k === 'samesite') sameSite = v.toLowerCase()
  }

  const host = url.hostname.toLowerCase()
  let domain = host
  let hostOnly = true
  if (domainAttr) {
    const ok = domainAttr === host || (!isIp(host) && host.endsWith('.' + domainAttr) && (domainAttr.includes('.') || isLocal(domainAttr)))
    if (!ok) return 'rejected'
    domain = domainAttr
    hostOnly = false
  }
  if (secure && !secureOrigin(url)) return 'rejected'
  const path = pathAttr && pathAttr.startsWith('/') ? pathAttr : defaultPath(url)
  const expiresAt = maxAge !== undefined ? now + maxAge * 1000 : expires

  const list = load()
  const same = (c: JarCookie) => c.name === name && c.domain === domain && c.path === path
  const existing = list.find(same)
  if (expiresAt !== undefined && expiresAt <= now) {
    if (existing) { list.splice(list.indexOf(existing), 1); persist() }
    return 'deleted'
  }
  const next: JarCookie = { name, value, domain, hostOnly, path, secure, httpOnly, sameSite, expiresAt, createdAt: existing?.createdAt ?? now }
  if (existing) list[list.indexOf(existing)] = next
  else { list.push(next); if (list.length > MAX_COOKIES) list.splice(0, list.length - MAX_COOKIES) }
  persist()
  return 'stored'
}

/** Stores every Set-Cookie header of a response. Returns how many cookies were kept. */
export function storeResponseCookies(url: URL, setCookies: string[], now = Date.now()): number {
  let n = 0
  for (const h of setCookies) if (applySetCookie(url, h, now) === 'stored') n++
  return n
}

function purgeExpired(now: number) {
  const list = load()
  const kept = list.filter((c) => c.expiresAt === undefined || c.expiresAt > now)
  if (kept.length !== list.length) { jar = kept; persist() }
}

/** Cookies a request to `url` should carry, in the order they are sent (longest path first, then oldest). */
export function cookiesFor(url: URL, now = Date.now()): JarCookie[] {
  purgeExpired(now)
  const host = url.hostname.toLowerCase()
  const path = url.pathname || '/'
  return load()
    .filter((c) => (c.hostOnly ? host === c.domain : domainMatches(host, c.domain)) && pathMatches(path, c.path) && (!c.secure || secureOrigin(url)))
    .sort((a, b) => b.path.length - a.path.length || a.createdAt - b.createdAt)
}

/** The `Cookie` header value for `url`, or `undefined` when there is nothing to send. */
export function cookieHeaderFor(url: URL, now = Date.now()): string | undefined {
  const list = cookiesFor(url, now)
  return list.length ? list.map((c) => `${c.name}=${c.value}`).join('; ') : undefined
}

// ---- management (Cookies dialog) ------------------------------------------------------------------------------------

/** Cookies relevant to `domain`: stored for it or one of its subdomains, or sent to it from a parent domain. */
export function listJar(domain: string, now = Date.now()): JarCookie[] {
  purgeExpired(now)
  const d = domain.trim().toLowerCase().replace(/^\./, '')
  return load().filter((c) => c.domain === d || c.domain.endsWith('.' + d) || d.endsWith('.' + c.domain))
}

export function setJarCookie(c: Omit<JarCookie, 'createdAt'> & { createdAt?: number }) {
  const list = load()
  const i = list.findIndex((x) => x.name === c.name && x.domain === c.domain && x.path === c.path)
  const next: JarCookie = { ...c, domain: c.domain.replace(/^\./, '').toLowerCase(), createdAt: c.createdAt ?? list[i]?.createdAt ?? Date.now() }
  if (i >= 0) list[i] = next; else list.push(next)
  persist()
}

export function removeJarCookie(c: Pick<JarCookie, 'name' | 'domain' | 'path'>) {
  const list = load()
  const i = list.findIndex((x) => x.name === c.name && x.domain === c.domain && x.path === c.path)
  if (i >= 0) { list.splice(i, 1); persist() }
}

export const clearJar = () => { jar = []; persist() }
