import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authorizeWithCode, cancelSignIn, DESKTOP_OAUTH_PORT, redirectUri } from '@/lib/auth/oauth'
import { emptyOAuth } from '@/lib/auth/oauth'

class FakeChannel<T> { onmessage: (m: T) => void = () => {} }
const invoke = vi.fn()
const openUrl = vi.fn(async (_u: string) => undefined)
vi.mock('@tauri-apps/api/core', () => ({ Channel: FakeChannel, invoke: (...a: unknown[]) => invoke(...a) }))
vi.mock('@tauri-apps/plugin-opener', () => ({ openUrl: (u: string) => openUrl(u) }))
const nativeFetch = vi.fn()
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: (...a: unknown[]) => nativeFetch(...a) }))

const cfg = () => ({ ...emptyOAuth(), grant: 'authorization_code' as const, authUrl: 'https://auth.test/authorize', tokenUrl: 'https://auth.test/token', clientId: 'cid', scope: 'read', usePkce: true })

beforeEach(() => { (globalThis as Record<string, unknown>).__TAURI_INTERNALS__ = {}; invoke.mockReset(); openUrl.mockReset(); openUrl.mockResolvedValue(undefined); nativeFetch.mockReset() })
afterEach(() => { delete (globalThis as Record<string, unknown>).__TAURI_INTERNALS__ })

/** The Rust side: reports ready, then (when told to) resolves with the redirect target the browser ended up at. */
const rust = (target: (authUrl: string) => string | Promise<string>) => {
  let authUrl = ''
  openUrl.mockImplementation(async (u: string) => { authUrl = u })
  invoke.mockImplementation((cmd: string, args: { onReady?: FakeChannel<number> }) => {
    if (cmd !== 'oauth_loopback') return Promise.resolve(undefined)
    return new Promise<string>((resolve, reject) => {
      setTimeout(() => {
        args.onReady?.onmessage(DESKTOP_OAUTH_PORT)
        const poll = setInterval(() => { if (authUrl) { clearInterval(poll); Promise.resolve(target(authUrl)).then(resolve, reject) } }, 5)
      }, 0)
    })
  })
}

describe('OAuth authorization code on desktop', () => {
  it('redirects to a fixed loopback address that can be registered with the provider', () => {
    expect(redirectUri()).toBe(`http://127.0.0.1:${DESKTOP_OAUTH_PORT}/callback`)
  })

  it('opens the system browser once the listener is ready, then exchanges the code (with PKCE) for a token', async () => {
    rust((authUrl) => { const state = new URL(authUrl).searchParams.get('state'); return `/callback?code=THE-CODE&state=${state}` })
    nativeFetch.mockResolvedValue(new Response(JSON.stringify({ access_token: 'tok', refresh_token: 'ref', expires_in: 3600 }), { headers: { 'content-type': 'application/json' } }))
    const t = await authorizeWithCode(cfg())
    expect(t.accessToken).toBe('tok')
    const auth = new URL(openUrl.mock.calls[0][0])
    expect(auth.origin + auth.pathname).toBe('https://auth.test/authorize')
    expect(auth.searchParams.get('redirect_uri')).toBe(redirectUri())
    expect(auth.searchParams.get('code_challenge_method')).toBe('S256')
    const [, init] = nativeFetch.mock.calls[0]
    const body = new URLSearchParams(String(init.body))
    expect(body.get('code')).toBe('THE-CODE')
    expect(body.get('redirect_uri')).toBe(redirectUri())
    expect(body.get('code_verifier')).toBeTruthy()
  })

  it('rejects a redirect whose state does not match', async () => {
    rust(() => '/callback?code=x&state=someone-elses')
    await expect(authorizeWithCode(cfg())).rejects.toThrow(/state value did not match/)
    expect(nativeFetch).not.toHaveBeenCalled()
  })

  it('shows the provider’s error', async () => {
    rust((authUrl) => `/callback?error=access_denied&error_description=User%20said%20no&state=${new URL(authUrl).searchParams.get('state')}`)
    await expect(authorizeWithCode(cfg())).rejects.toThrow(/User said no/)
  })

  it('a port that is already in use is reported before any browser opens', async () => {
    invoke.mockImplementation((cmd: string) => (cmd === 'oauth_loopback' ? Promise.reject('Port 53682 is already in use (Address already in use). Close whatever is using it and try again.') : Promise.resolve(undefined)))
    await expect(authorizeWithCode(cfg())).rejects.toThrow(/Port 53682 is already in use/)
    expect(openUrl).not.toHaveBeenCalled()
  })

  it('a browser that cannot be opened frees the port and says so', async () => {
    invoke.mockImplementation((cmd: string, args: { onReady?: FakeChannel<number> }) => {
      if (cmd === 'oauth_loopback') return new Promise(() => { setTimeout(() => args.onReady?.onmessage(DESKTOP_OAUTH_PORT), 0) })
      return Promise.resolve(undefined)
    })
    openUrl.mockRejectedValue(new Error('no default browser'))
    await expect(authorizeWithCode(cfg())).rejects.toThrow(/Could not open your browser: no default browser/)
    expect(invoke).toHaveBeenCalledWith('oauth_loopback_cancel')
  })

  it('Cancel asks the listener to stop; the sign-in rejects with the reason', async () => {
    invoke.mockImplementation((cmd: string, args: { onReady?: FakeChannel<number> }) => {
      if (cmd === 'oauth_loopback') return new Promise((_res, rej) => { setTimeout(() => args.onReady?.onmessage(DESKTOP_OAUTH_PORT), 0); (globalThis as Record<string, unknown>).__stop = () => rej('Sign-in was cancelled.') })
      if (cmd === 'oauth_loopback_cancel') { (globalThis as unknown as { __stop: () => void }).__stop(); return Promise.resolve(undefined) }
      return Promise.resolve(undefined)
    })
    const p = authorizeWithCode(cfg())
    await new Promise((r) => setTimeout(r, 20))
    await cancelSignIn()
    await expect(p).rejects.toThrow('Sign-in was cancelled.')
  })
})
