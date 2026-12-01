import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { executeRequest, SendError } from '@/lib/client/send'
import { httpFetch, networkErrorDetail } from '@/lib/transport/http'

const nativeFetch = vi.fn()
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: (...a: unknown[]) => nativeFetch(...a) }))

const setDesktop = (on: boolean) => { if (on) (globalThis as Record<string, unknown>).__TAURI_INTERNALS__ = {}; else delete (globalThis as Record<string, unknown>).__TAURI_INTERNALS__ }

beforeEach(() => { nativeFetch.mockReset() })
afterEach(() => { setDesktop(false); vi.unstubAllGlobals() })

describe('httpFetch', () => {
  it('web and extension: delegates to the browser fetch with every option untouched', async () => {
    const browser = vi.fn(async () => new Response('x'))
    vi.stubGlobal('fetch', browser)
    const init = { method: 'POST', cache: 'no-store' as const, credentials: 'omit' as const, body: 'b' }
    await httpFetch('https://a.test/x', init)
    expect(browser).toHaveBeenCalledWith('https://a.test/x', init)
    expect(nativeFetch).not.toHaveBeenCalled()
  })

  it('desktop: uses the native client and drops browser-only options', async () => {
    setDesktop(true)
    nativeFetch.mockResolvedValue(new Response('ok'))
    const browser = vi.fn(); vi.stubGlobal('fetch', browser)
    await httpFetch('https://a.test/x', { method: 'PUT', headers: { Cookie: 'a=b' }, cache: 'no-store', credentials: 'include' })
    expect(browser).not.toHaveBeenCalled()
    expect(nativeFetch).toHaveBeenCalledTimes(1)
    const [url, init] = nativeFetch.mock.calls[0]
    expect(url).toBe('https://a.test/x')
    expect(init).toEqual({ method: 'PUT', headers: { Cookie: 'a=b' } })
  })

  it('desktop: a cancelled request rejects with an AbortError, like the browser', async () => {
    setDesktop(true)
    const ac = new AbortController()
    nativeFetch.mockImplementation(async () => { ac.abort(); throw new Error('Request cancelled') })
    await expect(httpFetch('https://a.test', { signal: ac.signal })).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('desktop: other failures keep their own message', async () => {
    setDesktop(true)
    nativeFetch.mockRejectedValue(new Error('error sending request for url (https://a.test/): invalid peer certificate: UnknownIssuer'))
    await expect(httpFetch('https://a.test')).rejects.toThrow(/invalid peer certificate/)
  })

  it('networkErrorDetail strips the noisy prefix', () => {
    expect(networkErrorDetail(new Error('error sending request for url (http://x.test/): tcp connect error: Connection refused (os error 61)'))).toBe('tcp connect error: Connection refused (os error 61)')
    expect(networkErrorDetail('plain string')).toBe('plain string')
    expect(networkErrorDetail(undefined)).toBe('')
  })
})

describe('executeRequest on desktop', () => {
  const req = { method: 'GET' as const, url: 'https://api.example.test/v1/x', headers: [] }

  it('sends through the native client, restricted headers included, and reads the response', async () => {
    setDesktop(true)
    nativeFetch.mockResolvedValue(new Response('{"ok":true}', { status: 201, headers: { 'content-type': 'application/json' } }))
    const r = await executeRequest({ ...req, method: 'POST', headers: [{ name: 'Cookie', value: 'sid=1' }, { name: 'Origin', value: 'http://o.test' }], body: '{}' }, [])
    expect(r.status).toBe(201)
    expect(r.responseBody).toBe('{"ok":true}')
    const [, init] = nativeFetch.mock.calls[0]
    const sent = new Headers(init.headers)
    expect(sent.get('cookie')).toBe('sid=1')
    expect(sent.get('origin')).toBe('http://o.test')
  })

  it('a network failure says why, and never blames CORS', async () => {
    setDesktop(true)
    nativeFetch.mockRejectedValue(new Error('error sending request for url (https://api.example.test/v1/x): dns error: failed to lookup address information'))
    const err = await executeRequest(req, []).catch((e) => e)
    expect(err).toBeInstanceOf(SendError)
    expect(err.message).toMatch(/Could not get a response from api\.example\.test/)
    expect(err.message).toMatch(/Details: dns error/)
    expect(err.message).not.toMatch(/CORS/)
  })

  it('the web build still explains CORS', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    const err = await executeRequest(req, []).catch((e) => e)
    expect(err.message).toMatch(/CORS/)
  })

  it('a timeout is reported as a timeout, not as a network error', async () => {
    setDesktop(true)
    nativeFetch.mockImplementation((_u: string, init: RequestInit) => new Promise((_res, rej) => { init.signal?.addEventListener('abort', () => rej(new Error('Request cancelled'))) }))
    await expect(executeRequest({ ...req, timeoutMs: 30 }, [])).rejects.toThrow(/timed out after 30 ms/)
  })

  it('cancelling rejects with an AbortError', async () => {
    setDesktop(true)
    nativeFetch.mockImplementation((_u: string, init: RequestInit) => new Promise((_res, rej) => { init.signal?.addEventListener('abort', () => rej(new Error('Request cancelled'))) }))
    const ac = new AbortController(); setTimeout(() => ac.abort(), 20)
    await expect(executeRequest(req, [], ac.signal)).rejects.toMatchObject({ name: 'AbortError' })
  })
})
