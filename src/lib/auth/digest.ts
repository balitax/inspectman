import { md5 } from './md5'

/** HTTP Digest (RFC 7616 / 2617): parse a `WWW-Authenticate: Digest ...` challenge and compute the Authorization header. */
export interface DigestChallenge { realm: string; nonce: string; opaque?: string; algorithm: string; qop?: string[]; stale?: boolean }

export function parseDigestChallenge(header: string | null | undefined): DigestChallenge | undefined {
  if (!header) return undefined
  const m = /digest\s+(.*)$/i.exec(header)
  if (!m) return undefined
  const params: Record<string, string> = {}
  for (const p of m[1].matchAll(/(\w+)=(?:"([^"]*)"|([^,\s]*))/g)) params[p[1].toLowerCase()] = p[2] ?? p[3]
  if (!params.nonce) return undefined
  return {
    realm: params.realm ?? '', nonce: params.nonce, opaque: params.opaque, algorithm: (params.algorithm ?? 'MD5').toUpperCase(),
    qop: params.qop ? params.qop.split(',').map((s) => s.trim()) : undefined, stale: params.stale?.toLowerCase() === 'true',
  }
}

async function sha256Hex(s: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('')
}

export async function digestAuthorization(opts: {
  challenge: DigestChallenge; method: string; uri: string; username: string; password: string; body?: string
  nc?: number; cnonce?: string
}): Promise<string> {
  const { challenge: c, method, uri, username, password } = opts
  const sess = c.algorithm.endsWith('-SESS')
  const h = c.algorithm.startsWith('SHA-256') ? sha256Hex : async (s: string) => md5(s)
  const qop = c.qop?.includes('auth') ? 'auth' : c.qop?.includes('auth-int') ? 'auth-int' : undefined
  const nc = (opts.nc ?? 1).toString(16).padStart(8, '0')
  const cnonce = opts.cnonce ?? Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('')

  let ha1 = await h(`${username}:${c.realm}:${password}`)
  if (sess) ha1 = await h(`${ha1}:${c.nonce}:${cnonce}`)
  const ha2 = qop === 'auth-int' ? await h(`${method}:${uri}:${await h(opts.body ?? '')}`) : await h(`${method}:${uri}`)
  const response = qop ? await h(`${ha1}:${c.nonce}:${nc}:${cnonce}:${qop}:${ha2}`) : await h(`${ha1}:${c.nonce}:${ha2}`)

  const q = (v: string) => `"${v.replace(/(["\\])/g, '\\$1')}"`
  const parts = [`username=${q(username)}`, `realm=${q(c.realm)}`, `nonce=${q(c.nonce)}`, `uri=${q(uri)}`, `algorithm=${c.algorithm}`, `response=${q(response)}`]
  if (qop) parts.push(`qop=${qop}`, `nc=${nc}`, `cnonce=${q(cnonce)}`)
  if (c.opaque) parts.push(`opaque=${q(c.opaque)}`)
  return `Digest ${parts.join(', ')}`
}
