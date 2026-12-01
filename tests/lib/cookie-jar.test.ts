import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applySetCookie, clearJar, cookieHeaderFor, cookiesFor, listJar, removeJarCookie, resetJar, setJarCookie, storeResponseCookies } from '@/lib/cookie-jar'
import { executeRequest } from '@/lib/client/send'

const nativeFetch = vi.fn()
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: (...a: unknown[]) => nativeFetch(...a) }))

const u = (s: string) => new URL(s)
const NOW = Date.UTC(2026, 0, 1)

beforeEach(() => { resetJar() })
afterEach(() => { vi.useRealTimers(); delete (globalThis as Record<string, unknown>).__TAURI_INTERNALS__; vi.unstubAllGlobals() })

describe('Set-Cookie parsing', () => {
  it('stores a simple session cookie as host-only on the default path', () => {
    expect(applySetCookie(u('https://api.test/v1/users/1'), 'sid=abc', NOW)).toBe('stored')
    expect(listJar('api.test', NOW)[0]).toMatchObject({ name: 'sid', value: 'abc', domain: 'api.test', hostOnly: true, path: '/v1/users', secure: false, expiresAt: undefined })
  })

  it('reads every attribute', () => {
    applySetCookie(u('https://a.example.com/'), 'k=v; Domain=.Example.com; Path=/app; Secure; HttpOnly; SameSite=Lax; Max-Age=60', NOW)
    expect(listJar('example.com', NOW)[0]).toMatchObject({ domain: 'example.com', hostOnly: false, path: '/app', secure: true, httpOnly: true, sameSite: 'lax', expiresAt: NOW + 60_000 })
  })

  it('Max-Age beats Expires; Expires is used otherwise', () => {
    applySetCookie(u('https://a.test/'), 'a=1; Expires=Fri, 01 Jan 2027 00:00:00 GMT; Max-Age=10', NOW)
    applySetCookie(u('https://a.test/'), 'b=1; Expires=Fri, 01 Jan 2027 00:00:00 GMT', NOW)
    const [a, b] = ['a', 'b'].map((n) => listJar('a.test', NOW).find((c) => c.name === n)!)
    expect(a.expiresAt).toBe(NOW + 10_000)
    expect(b.expiresAt).toBe(Date.UTC(2027, 0, 1))
  })

  it('deleting: Max-Age=0 or a past Expires removes the cookie', () => {
    applySetCookie(u('https://a.test/'), 'x=1', NOW)
    expect(applySetCookie(u('https://a.test/'), 'x=; Max-Age=0', NOW)).toBe('deleted')
    expect(listJar('a.test')).toHaveLength(0)
    applySetCookie(u('https://a.test/'), 'y=1', NOW)
    expect(applySetCookie(u('https://a.test/'), 'y=; Expires=Thu, 01 Jan 1970 00:00:00 GMT', NOW)).toBe('deleted')
    expect(listJar('a.test')).toHaveLength(0)
  })

  it('a later Set-Cookie for the same name, domain and path replaces the value and keeps the creation time', () => {
    applySetCookie(u('https://a.test/'), 'x=1', NOW)
    applySetCookie(u('https://a.test/'), 'x=2', NOW + 5000)
    const list = listJar('a.test')
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ value: '2', createdAt: NOW })
  })

  it('rejects what a server must not set', () => {
    expect(applySetCookie(u('https://a.example.com/'), 'x=1; Domain=other.com', NOW)).toBe('rejected')   // not a parent of the host
    expect(applySetCookie(u('https://example.com/'), 'x=1; Domain=com', NOW)).toBe('rejected')            // too broad
    expect(applySetCookie(u('http://example.com/'), 'x=1; Secure', NOW)).toBe('rejected')                 // Secure over plain http
    expect(applySetCookie(u('https://a.test/'), '=novalue', NOW)).toBe('rejected')
    expect(applySetCookie(u('https://a.test/'), 'noequals', NOW)).toBe('rejected')
    expect(applySetCookie(u('http://127.0.0.1:8080/'), 'x=1; Domain=0.1', NOW)).toBe('rejected')          // IP hosts can't use Domain suffixes
    expect(listJar('')).toHaveLength(0)
  })

  it('localhost may use Secure and single-label domains over http', () => {
    expect(applySetCookie(u('http://localhost:3000/'), 's=1; Secure', NOW)).toBe('stored')
    expect(applySetCookie(u('http://127.0.0.1:3000/'), 't=1; Secure', NOW)).toBe('stored')
  })

  it('storeResponseCookies counts only what was kept', () => {
    expect(storeResponseCookies(u('https://a.test/'), ['a=1', 'b=2; Domain=nope.com', 'c=3'], NOW)).toBe(2)
  })
})

describe('which cookies a request carries', () => {
  beforeEach(() => {
    applySetCookie(u('https://api.example.com/'), 'host_only=1', NOW)
    applySetCookie(u('https://api.example.com/'), 'wide=1; Domain=example.com', NOW + 1)
    applySetCookie(u('https://api.example.com/v1/'), 'deep=1; Path=/v1', NOW + 2)
    applySetCookie(u('https://api.example.com/'), 'sec=1; Secure', NOW + 3)
  })

  it('matches host-only vs domain cookies', () => {
    expect(cookiesFor(u('https://api.example.com/x'), NOW + 10).map((c) => c.name).sort()).toEqual(['host_only', 'sec', 'wide'])
    expect(cookiesFor(u('https://www.example.com/x'), NOW + 10).map((c) => c.name)).toEqual(['wide'])
    expect(cookiesFor(u('https://example.com/x'), NOW + 10).map((c) => c.name)).toEqual(['wide'])
    expect(cookiesFor(u('https://notexample.com/x'), NOW + 10)).toEqual([])
    expect(cookiesFor(u('https://evil-api.example.com.attacker.net/'), NOW + 10)).toEqual([])
  })

  it('matches paths on segment boundaries', () => {
    const names = (p: string) => cookiesFor(u(`https://api.example.com${p}`), NOW + 10).map((c) => c.name)
    expect(names('/v1/users')).toContain('deep')
    expect(names('/v1')).toContain('deep')
    expect(names('/v10/users')).not.toContain('deep')
    expect(names('/other')).not.toContain('deep')
  })

  it('Secure cookies are only sent over https (or to localhost)', () => {
    expect(cookiesFor(u('http://api.example.com/'), NOW + 10).map((c) => c.name)).not.toContain('sec')
    expect(cookiesFor(u('https://api.example.com/'), NOW + 10).map((c) => c.name)).toContain('sec')
  })

  it('orders longest path first, then oldest, and builds the header', () => {
    expect(cookieHeaderFor(u('https://api.example.com/v1/a'), NOW + 10)).toBe('deep=1; host_only=1; wide=1; sec=1')
    expect(cookieHeaderFor(u('https://nothing.test/'), NOW + 10)).toBeUndefined()
  })

  it('expired cookies are dropped, not sent', () => {
    applySetCookie(u('https://api.example.com/'), 'short=1; Max-Age=5', NOW)
    expect(cookiesFor(u('https://api.example.com/'), NOW + 4000).map((c) => c.name)).toContain('short')
    expect(cookiesFor(u('https://api.example.com/'), NOW + 6000).map((c) => c.name)).not.toContain('short')
  })
})

describe('management and persistence', () => {
  it('list / add / edit / remove / clear', () => {
    setJarCookie({ name: 'a', value: '1', domain: '.Example.com', hostOnly: false, path: '/', secure: false, httpOnly: false })
    setJarCookie({ name: 'a', value: '2', domain: 'example.com', hostOnly: false, path: '/', secure: false, httpOnly: false })
    expect(listJar('example.com')).toHaveLength(1)
    expect(listJar('www.example.com')[0].value).toBe('2')     // shown for a subdomain it would be sent to
    removeJarCookie({ name: 'a', domain: 'example.com', path: '/' })
    expect(listJar('example.com')).toHaveLength(0)
    setJarCookie({ name: 'b', value: '1', domain: 'x.test', hostOnly: true, path: '/', secure: false, httpOnly: false })
    clearJar()
    expect(listJar('x.test')).toHaveLength(0)
  })

  it('survives a reload', () => {
    vi.useFakeTimers()
    applySetCookie(u('https://a.test/'), 'keep=me', NOW)
    vi.advanceTimersByTime(300)
    resetJar(false)       // forget memory, keep what was saved
    expect(listJar('a.test')[0]).toMatchObject({ name: 'keep', value: 'me' })
  })
})

describe('in the send pipeline (desktop)', () => {
    const reply = (cookies: string[] = []) => { const h = new Headers({ 'content-type': 'text/plain' }); cookies.forEach((c) => h.append('set-cookie', c)); return new Response('ok', { headers: h }) }
  const sentCookie = (call: number) => new Headers(nativeFetch.mock.calls[call][1].headers).get('cookie')

  beforeEach(() => { nativeFetch.mockReset(); (globalThis as Record<string, unknown>).__TAURI_INTERNALS__ = {} })

  it('stores Set-Cookie from a response and sends it with the next request to that site', async () => {
    nativeFetch.mockResolvedValueOnce(reply(['sid=abc; Path=/', 'theme=dark'])).mockImplementation(async () => reply())
    await executeRequest({ method: 'GET', url: 'https://app.test/login', headers: [] }, [], undefined, { sendCookies: true })
    const second = await executeRequest({ method: 'GET', url: 'https://app.test/profile', headers: [] }, [], undefined, { sendCookies: true })
    expect(sentCookie(1)).toMatch(/sid=abc/)
    expect(sentCookie(1)).toMatch(/theme=dark/)
    expect(second.requestHeaders.find((h) => h.name === 'Cookie')?.value).toMatch(/sid=abc/)    // visible in history
    await executeRequest({ method: 'GET', url: 'https://other.test/', headers: [] }, [], undefined, { sendCookies: true })
    expect(sentCookie(2)).toBeNull()
  })

  it('an explicit Cookie header is never overridden', async () => {
    nativeFetch.mockImplementation(async () => reply())
    applySetCookie(u('https://app.test/'), 'sid=jar', NOW)
    await executeRequest({ method: 'GET', url: 'https://app.test/', headers: [{ name: 'Cookie', value: 'sid=manual' }] }, [], undefined, { sendCookies: true })
    expect(sentCookie(0)).toBe('sid=manual')
  })

  it('with the setting off, nothing is stored and nothing is sent', async () => {
    nativeFetch.mockResolvedValueOnce(reply(['sid=abc'])).mockImplementation(async () => reply())
    await executeRequest({ method: 'GET', url: 'https://app.test/login', headers: [] }, [], undefined, { sendCookies: false })
    await executeRequest({ method: 'GET', url: 'https://app.test/profile', headers: [] }, [], undefined, { sendCookies: false })
    expect(sentCookie(1)).toBeNull()
    expect(listJar('app.test')).toHaveLength(0)
  })
})
