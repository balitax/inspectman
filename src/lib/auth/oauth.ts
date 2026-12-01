import { isDesktop, isExtension } from '@/lib/env'
import { httpFetch } from '@/lib/transport/http'
import type { OAuthConfig } from '@/types/workspace'

/** OAuth 2.0 token acquisition (client credentials, password, refresh, authorization code + PKCE). */
export class OAuthError extends Error {}

export interface OAuthTokens { accessToken: string; refreshToken?: string; expiresAt?: number; tokenType?: string }

export const emptyOAuth = (): OAuthConfig => ({
  grant: 'client_credentials', tokenUrl: '', authUrl: '', clientId: '', clientSecret: '', scope: '', username: '', password: '',
  usePkce: true, clientAuth: 'header', headerPrefix: 'Bearer', accessToken: '', refreshToken: '',
})

/** Token is missing or expires within 30 s. */
export const tokenNeedsRefresh = (c: OAuthConfig, now = Date.now()) => !c.accessToken || (c.expiresAt !== undefined && now > c.expiresAt - 30_000)
/** Can we get a token without user interaction? */
export const canFetchSilently = (c: OAuthConfig) => !!c.tokenUrl && (c.grant !== 'authorization_code' || !!c.refreshToken)

const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)))
const b64url = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

async function requestToken(c: OAuthConfig, form: Record<string, string>, resolve: (s: string) => string): Promise<OAuthTokens> {
  const url = resolve(c.tokenUrl.trim())
  if (!url) throw new OAuthError('Enter the token URL first.')
  const body = new URLSearchParams(form)
  const headers: Record<string, string> = { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }
  const id = resolve(c.clientId), secret = resolve(c.clientSecret)
  if (c.clientAuth === 'header' && id) headers.Authorization = `Basic ${b64(`${encodeURIComponent(id)}:${encodeURIComponent(secret)}`)}`
  else { if (id) body.set('client_id', id); if (secret) body.set('client_secret', secret) }

  let res: Response
  try { res = await httpFetch(url, { method: 'POST', headers, body, credentials: 'omit' }) }
  catch { throw new OAuthError(`Could not reach the token endpoint (${new URL(url, location.href).host}). Check the URL${isExtension || isDesktop() ? '' : ' — in the web app the server must allow CORS'}.`) }
  const text = await res.text()
  let j: Record<string, unknown> = {}
  try { j = JSON.parse(text) } catch { /* some servers answer form-encoded */ if (text.includes('=')) j = Object.fromEntries(new URLSearchParams(text)) }
  if (!res.ok || !j.access_token) throw new OAuthError(`Token request failed (${res.status}): ${String(j.error_description ?? j.error ?? text.slice(0, 160)) || res.statusText}`)
  const expires = Number(j.expires_in)
  return { accessToken: String(j.access_token), refreshToken: j.refresh_token ? String(j.refresh_token) : undefined, expiresAt: Number.isFinite(expires) && expires > 0 ? Date.now() + expires * 1000 : undefined, tokenType: j.token_type ? String(j.token_type) : undefined }
}

/** Silent flows: refresh token if we have one, otherwise client-credentials / password. */
export async function acquireTokenSilently(c: OAuthConfig, resolve: (s: string) => string = (s) => s): Promise<OAuthTokens> {
  const scope = resolve(c.scope).trim()
  if (c.refreshToken) {
    try { const t = await requestToken(c, { grant_type: 'refresh_token', refresh_token: c.refreshToken, ...(scope ? { scope } : {}) }, resolve); return { ...t, refreshToken: t.refreshToken ?? c.refreshToken } }
    catch (e) { if (c.grant === 'authorization_code') throw e /* can't fall back */ }
  }
  if (c.grant === 'client_credentials') return requestToken(c, { grant_type: 'client_credentials', ...(scope ? { scope } : {}) }, resolve)
  if (c.grant === 'password') return requestToken(c, { grant_type: 'password', username: resolve(c.username), password: resolve(c.password), ...(scope ? { scope } : {}) }, resolve)
  throw new OAuthError('Authorization code flow needs you to sign in: use “Get New Access Token”.')
}

/* ---------- authorization code + PKCE ---------- */

export async function generatePkce(verifier?: string): Promise<{ verifier: string; challenge: string }> {
  const v = verifier ?? b64url(crypto.getRandomValues(new Uint8Array(32)))
  return { verifier: v, challenge: b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v))) }
}

/** Desktop app: the provider redirects the system browser back to this fixed loopback address (RFC 8252). */
export const DESKTOP_OAUTH_PORT = 53682
const DESKTOP_REDIRECT = `http://127.0.0.1:${DESKTOP_OAUTH_PORT}/callback`

export const redirectUri = () => (isDesktop() ? DESKTOP_REDIRECT : isExtension && typeof chrome !== 'undefined' && chrome.identity?.getRedirectURL ? chrome.identity.getRedirectURL('oauth') : new URL('oauth-callback.html', location.href).href)

export function buildAuthUrl(c: OAuthConfig, resolve: (s: string) => string, state: string, challenge: string | undefined, redirect: string): string {
  const u = new URL(resolve(c.authUrl.trim()))
  u.searchParams.set('response_type', 'code')
  u.searchParams.set('client_id', resolve(c.clientId))
  u.searchParams.set('redirect_uri', redirect)
  u.searchParams.set('state', state)
  if (c.scope.trim()) u.searchParams.set('scope', resolve(c.scope).trim())
  if (challenge) { u.searchParams.set('code_challenge', challenge); u.searchParams.set('code_challenge_method', 'S256') }
  return u.href
}

/** Desktop: the system browser does the sign-in; a loopback listener in the app receives the redirect. */
async function launchDesktopSignIn(authUrl: string): Promise<string> {
  const [{ Channel, invoke }, { openUrl }] = await Promise.all([import('@tauri-apps/api/core'), import('@tauri-apps/plugin-opener')])
  const ready = new Channel<number>()
  const waiting = invoke<string>('oauth_loopback', { port: DESKTOP_OAUTH_PORT, timeoutSecs: 300, onReady: ready })
  const reason = (e: unknown) => new OAuthError(typeof e === 'string' ? e : e instanceof Error ? e.message : 'Sign-in failed.')
  // Open the browser only once the listener is up. If binding the port fails, `waiting` rejects first.
  try { await Promise.race([new Promise<void>((resolve) => { ready.onmessage = () => resolve() }), waiting.then(() => undefined)]) } catch (e) { throw reason(e) }
  try { await openUrl(authUrl) } catch (e) { void invoke('oauth_loopback_cancel'); throw new OAuthError(`Could not open your browser: ${reason(e).message}`) }
  try { return `http://127.0.0.1:${DESKTOP_OAUTH_PORT}${await waiting}` } catch (e) { throw reason(e) }
}

/** Gives up a sign-in that is waiting for the browser (desktop). */
export async function cancelSignIn() {
  if (!isDesktop()) return
  const { invoke } = await import('@tauri-apps/api/core')
  await invoke('oauth_loopback_cancel').catch(() => undefined)
}

/** Opens the provider's sign-in page and resolves with the redirect URL it ends up at. */
async function launchSignIn(authUrl: string): Promise<string> {
  if (isDesktop()) return launchDesktopSignIn(authUrl)
  if (isExtension && typeof chrome !== 'undefined' && chrome.identity?.launchWebAuthFlow) {
    const res = await chrome.identity.launchWebAuthFlow({ url: authUrl, interactive: true })
    if (!res) throw new OAuthError('Sign-in was cancelled.')
    return res
  }
  // Web app: popup that lands on public/oauth-callback.html, which posts its URL back to us.
  return new Promise((resolveUrl, reject) => {
    const w = window.open(authUrl, 'inspectman-oauth', 'width=520,height=680')
    if (!w) return reject(new OAuthError('The sign-in popup was blocked. Allow popups for this page and try again.'))
    const done = (fn: () => void) => { window.removeEventListener('message', onMsg); clearInterval(timer); fn() }
    const onMsg = (e: MessageEvent) => { if (e.origin === location.origin && e.data?.type === 'inspectman-oauth') { done(() => resolveUrl(String(e.data.href))); w.close() } }
    const timer = setInterval(() => { if (w.closed) done(() => reject(new OAuthError('Sign-in window was closed.'))) }, 500)
    window.addEventListener('message', onMsg)
  })
}

export async function authorizeWithCode(c: OAuthConfig, resolve: (s: string) => string = (s) => s): Promise<OAuthTokens> {
  if (!c.authUrl.trim()) throw new OAuthError('Enter the authorization URL first.')
  const state = b64url(crypto.getRandomValues(new Uint8Array(16)))
  const pkce = c.usePkce ? await generatePkce() : undefined
  const redirect = redirectUri()
  const landed = new URL(await launchSignIn(buildAuthUrl(c, resolve, state, pkce?.challenge, redirect)))
  const err = landed.searchParams.get('error')
  if (err) throw new OAuthError(`Authorization failed: ${landed.searchParams.get('error_description') ?? err}`)
  if (landed.searchParams.get('state') !== state) throw new OAuthError('Authorization failed: the state value did not match (possible tampering).')
  const code = landed.searchParams.get('code')
  if (!code) throw new OAuthError('The provider did not return an authorization code.')
  return requestToken(c, { grant_type: 'authorization_code', code, redirect_uri: redirect, ...(pkce ? { code_verifier: pkce.verifier } : {}) }, resolve)
}
