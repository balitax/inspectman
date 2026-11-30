import type { Header, HttpRequest } from '@/types/request'

const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`
// HTTP/2 pseudo-headers and browser-managed headers aren't useful in a cURL command.
const SKIP = /^(:|content-length$|host$|accept-encoding$|sec-|user-agent$)/i

export function toCurl(r: HttpRequest): string {
  const parts = [`curl ${q(r.url)}`]
  if (r.method !== 'GET') parts.push(`-X ${r.method}`)
  for (const h of r.requestHeaders) if (!SKIP.test(h.name)) parts.push(`-H ${q(`${h.name}: ${h.value}`)}`)
  if (r.requestBody) parts.push(`--data-raw ${q(r.requestBody.replace(/\s*\n\s*/g, ''))}`)
  parts.push('--compressed')
  return parts.join(' \\\n  ')
}

export const headersToText = (headers: Header[]) => headers.map((h) => `${h.name}: ${h.value}`).join('\n')
