import { isDesktop } from '@/lib/env'

type FetchFn = typeof fetch

let desktopFetch: Promise<FetchFn> | undefined
/** The native client is loaded on demand so web and extension builds never touch it. */
const loadDesktopFetch = () => (desktopFetch ??= import('@tauri-apps/plugin-http').then((m) => m.fetch as FetchFn))

/**
 * `fetch()` for everything that talks to the outside world.
 *
 * - Web app and extension: the browser's `fetch`, unchanged.
 * - Desktop app: the request is made by the native HTTP client, so there is no CORS, headers a browser forbids
 *   (Cookie, Origin, Referer, User-Agent) are sent as given, and responses expose every Set-Cookie value.
 *
 * Cancelling always rejects with an `AbortError`, like the browser does (the native client uses a plain Error).
 */
export async function httpFetch(input: string | URL, init: RequestInit = {}): Promise<Response> {
  if (!isDesktop()) return fetch(input, init)
  const f = await loadDesktopFetch()
  // `cache` and `credentials` are browser-only options; the native client has no cookie jar of its own to toggle.
  const { cache: _cache, credentials: _credentials, ...rest } = init
  try {
    return await f(input, rest)
  } catch (e) {
    if (init.signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    throw e
  }
}

/** A short, human-readable reason for a failed request. Desktop errors carry the real cause (DNS, TLS, refused, …). */
export function networkErrorDetail(e: unknown): string {
  const raw = e instanceof Error ? e.message : typeof e === 'string' ? e : ''
  return raw.replace(/^error sending request for url \([^)]*\):?\s*/i, '').trim()
}

/**
 * Desktop only: asks the native side why a connection failed (DNS, refused, certificate, timeout).
 * The HTTP plugin hides the cause. Returns `undefined` on the web or when nothing more is known.
 */
export async function diagnoseConnection(url: string): Promise<string | undefined> {
  if (!isDesktop()) return undefined
  try {
    const { invoke } = await import('@tauri-apps/api/core')
    return (await invoke<string | null>('diagnose_connection', { url })) ?? undefined
  } catch { return undefined }
}
