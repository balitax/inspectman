import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { executeRequest } from '@/lib/client/send'
import { listJar, resetJar } from '@/lib/cookie-jar'

const nativeFetch = vi.fn()
const invoke = vi.fn()
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: (...a: unknown[]) => nativeFetch(...a) }))
vi.mock('@tauri-apps/api/core', () => ({ invoke: (...a: unknown[]) => invoke(...a) }))

const redirect = (status: number, location: string, cookies: string[] = []) => {
  const h = new Headers({ location }); cookies.forEach((c) => h.append('set-cookie', c))
  return new Response(null, { status, headers: h })
}
const ok = () => new Response('done', { headers: { 'content-type': 'text/plain' } })
const call = (i: number) => ({ url: nativeFetch.mock.calls[i][0] as string, init: nativeFetch.mock.calls[i][1] as RequestInit & { maxRedirections?: number } })
const hdr = (i: number, n: string) => new Headers(call(i).init.headers).get(n)
const run = (req: Partial<Parameters<typeof executeRequest>[0]> & { url: string }, cookies = true) =>
  executeRequest({ method: 'GET', headers: [], ...req }, [], undefined, { sendCookies: cookies })

beforeEach(() => { nativeFetch.mockReset(); invoke.mockReset(); resetJar(); (globalThis as Record<string, unknown>).__TAURI_INTERNALS__ = {} })
afterEach(() => { delete (globalThis as Record<string, unknown>).__TAURI_INTERNALS__ })

describe('redirects (desktop)', () => {
  it('follows hop by hop, keeps cookies set on each hop and reports the chain', async () => {
    nativeFetch
      .mockResolvedValueOnce(redirect(302, '/home', ['sid=abc']))
      .mockResolvedValueOnce(ok())
    const r = await run({ url: 'https://app.test/login' })
    expect(call(0).init.maxRedirections).toBe(0)
    expect(call(1).url).toBe('https://app.test/home')
    expect(hdr(1, 'cookie')).toBe('sid=abc')            // set on the redirect, sent on the next hop
    expect(listJar('app.test')[0]).toMatchObject({ name: 'sid', value: 'abc' })
    expect(r.status).toBe(200)
    expect(r.redirects).toEqual([{ status: 302, url: 'https://app.test/home' }])
  })

  it('302 on POST becomes GET without a body; 307 keeps method and body', async () => {
    nativeFetch.mockResolvedValueOnce(redirect(302, '/a')).mockResolvedValueOnce(ok())
    await run({ method: 'POST', url: 'https://x.test/p', body: '{"a":1}', headers: [{ name: 'Content-Type', value: 'application/json' }] })
    expect(call(1).init.method).toBe('GET')
    expect(call(1).init.body).toBeUndefined()
    expect(hdr(1, 'content-type')).toBeNull()

    nativeFetch.mockReset()
    nativeFetch.mockResolvedValueOnce(redirect(307, '/b')).mockResolvedValueOnce(ok())
    await run({ method: 'POST', url: 'https://x.test/p', body: '{"a":1}', headers: [{ name: 'Content-Type', value: 'application/json' }] })
    expect(call(1).init.method).toBe('POST')
    expect(call(1).init.body).toBe('{"a":1}')
  })

  it('never sends Authorization or an explicit Cookie to another origin', async () => {
    nativeFetch.mockResolvedValueOnce(redirect(301, 'https://evil.test/x')).mockResolvedValueOnce(ok())
    await run({ url: 'https://app.test/', headers: [{ name: 'Authorization', value: 'Bearer secret' }, { name: 'Cookie', value: 'sid=manual' }] })
    expect(hdr(0, 'authorization')).toBe('Bearer secret')
    expect(hdr(1, 'authorization')).toBeNull()
    expect(hdr(1, 'cookie')).toBeNull()
  })

  it('stops at 10 redirects with a clear message', async () => {
    nativeFetch.mockImplementation(async () => redirect(302, '/again'))
    await expect(run({ url: 'https://loop.test/' })).rejects.toThrow(/Stopped after 10 redirects/)
    expect(nativeFetch).toHaveBeenCalledTimes(11)
  })

  it('a 3xx without Location is returned as is', async () => {
    nativeFetch.mockResolvedValueOnce(new Response(null, { status: 302 }))
    const r = await run({ url: 'https://x.test/' })
    expect(r.status).toBe(302)
    expect(r.redirects).toBeUndefined()
  })
})

describe('connection errors (desktop)', () => {
  it('shows the native cause instead of the plugin message', async () => {
    nativeFetch.mockRejectedValue(new Error('error sending request for url (https://api.test/)'))
    invoke.mockResolvedValue('client error (Connect): dns error: failed to lookup address information')
    await expect(run({ url: 'https://api.test/' })).rejects.toThrow(/Details: client error \(Connect\): dns error/)
    expect(invoke).toHaveBeenCalledWith('diagnose_connection', { url: 'https://api.test/' })
  })

  it('falls back to the plugin message when the diagnosis has nothing', async () => {
    nativeFetch.mockRejectedValue(new Error('error sending request for url (https://api.test/): connection reset'))
    invoke.mockResolvedValue(null)
    await expect(run({ url: 'https://api.test/' })).rejects.toThrow(/Details: connection reset/)
  })
})
