import { httpFetch } from '@/lib/transport/http'
import { GitProviderError } from './types'

export interface HttpOpts { label: string; tokenHelp: string }

async function message(res: Response): Promise<string> {
  try {
    const j = (await res.clone().json()) as { message?: unknown; error?: unknown; error_description?: string }
    const m = j.message ?? j.error_description ?? (typeof j.error === 'object' && j.error ? (j.error as { message?: string }).message : j.error)
    return typeof m === 'string' ? m : m ? JSON.stringify(m) : ''
  } catch { return '' }
}

/** fetch with uniform, actionable errors. `as` picks how a successful body is returned. */
export async function http<T = unknown>(o: HttpOpts, url: string, init: RequestInit & { as?: 'json' | 'text' | 'none' } = {}): Promise<T> {
  const { as = 'json', ...rest } = init
  let res: Response
  try { res = await httpFetch(url, { cache: 'no-store', ...rest }) }
  catch { throw new GitProviderError(`Could not reach ${new URL(url).host}. Check the address and your connection${/^https?:\/\/(localhost|127\.)/.test(url) ? '' : ' — for self-hosted servers the browser also needs CORS allowed and a trusted certificate (the Chrome extension avoids the CORS part)'}.`) }
  if (res.ok) return (as === 'none' || res.status === 204 ? null : as === 'text' ? await res.text() : await res.json()) as T
  const msg = await message(res)
  if (res.status === 401) throw new GitProviderError(`${o.label} rejected the token (401). Check it is valid and not expired.`, 401)
  if (res.status === 403) {
    if (res.headers.get('x-ratelimit-remaining') === '0') throw new GitProviderError(`${o.label} rate limit reached. Try again later.`, 403)
    throw new GitProviderError(`${o.label} denied access (403)${msg ? `: ${msg}` : ''}. ${o.tokenHelp}`, 403)
  }
  if (res.status === 404) throw new GitProviderError(`Not found (404). Check the repository, branch and server address, and that the token can access this repository.`, 404)
  throw new GitProviderError(`${o.label} error ${res.status}${msg ? `: ${msg}` : ''}`, res.status)
}

export const trimUrl = (u?: string) => (u ?? '').trim().replace(/\/+$/, '')
export const b64 = (s: string) => { const b = new TextEncoder().encode(s); let bin = ''; b.forEach((c) => { bin += String.fromCharCode(c) }); return btoa(bin) }
export const unb64 = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), (c) => c.charCodeAt(0)))
export const encPath = (p: string) => p.split('/').map(encodeURIComponent).join('/')

/** Runs `fn` over items with limited concurrency, keeping result order irrelevant (callers key by path). */
export async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  let i = 0
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) await fn(items[i++]) }))
}
