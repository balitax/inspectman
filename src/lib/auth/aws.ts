import type { Header } from '@/types/request'

/** AWS Signature Version 4 (header-based). */
const enc = new TextEncoder()
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('')
const sha256 = async (s: string | Uint8Array) => hex(await crypto.subtle.digest('SHA-256', typeof s === 'string' ? enc.encode(s) : (s as BufferSource)))

async function hmac(key: ArrayBuffer | Uint8Array, data: string): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey('raw', key as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return crypto.subtle.sign('HMAC', k, enc.encode(data))
}

/** RFC 3986 percent-encoding (what SigV4 requires). */
const rfc3986 = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)

export interface AwsSignInput {
  method: string
  url: string
  headers: Header[]
  /** undefined = empty body; 'UNSIGNED-PAYLOAD' for bodies we can't hash (multipart) */
  body?: string | 'UNSIGNED-PAYLOAD'
  accessKey: string
  secretKey: string
  sessionToken?: string
  region: string
  service: string
  now?: Date
}

export interface AwsSigned { headers: Header[]; canonicalRequest: string; stringToSign: string; signature: string; authorization: string }

export async function signAwsV4(i: AwsSignInput): Promise<AwsSigned> {
  const u = new URL(i.url)
  const now = i.now ?? new Date()
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '') // 20150830T123600Z
  const date = amzDate.slice(0, 8)
  const payloadHash = i.body === 'UNSIGNED-PAYLOAD' ? 'UNSIGNED-PAYLOAD' : await sha256(i.body ?? '')

  // Headers that are signed: host, x-amz-*, content-type. (S3 also needs x-amz-content-sha256 to be present.)
  const h = new Map<string, string>()
  for (const x of i.headers) { const n = x.name.toLowerCase(); if (n === 'content-type' || n.startsWith('x-amz-')) h.set(n, x.value.trim().replace(/\s+/g, ' ')) }
  h.set('host', u.host)
  h.set('x-amz-date', amzDate)
  if (i.sessionToken) h.set('x-amz-security-token', i.sessionToken)
  if (i.service === 's3') h.set('x-amz-content-sha256', payloadHash)

  const names = [...h.keys()].sort()
  const canonicalHeaders = names.map((n) => `${n}:${h.get(n)}\n`).join('')
  const signedHeaders = names.join(';')

  // Path segments are encoded once by URL; every service except S3 encodes them a second time.
  const path = u.pathname || '/'
  const canonicalUri = i.service === 's3' ? path : path.split('/').map((seg) => rfc3986(seg)).join('/')
  const query = [...u.searchParams.entries()].map(([k, v]) => [rfc3986(k), rfc3986(v)] as const).sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : 1) : a[0] < b[0] ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join('&')

  const canonicalRequest = [i.method.toUpperCase(), canonicalUri, query, canonicalHeaders, signedHeaders, payloadHash].join('\n')
  const scope = `${date}/${i.region}/${i.service}/aws4_request`
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, await sha256(canonicalRequest)].join('\n')

  const kDate = await hmac(enc.encode(`AWS4${i.secretKey}`), date)
  const kRegion = await hmac(kDate, i.region)
  const kService = await hmac(kRegion, i.service)
  const kSigning = await hmac(kService, 'aws4_request')
  const signature = hex(await hmac(kSigning, stringToSign))
  const authorization = `AWS4-HMAC-SHA256 Credential=${i.accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`

  const out: Header[] = [{ name: 'X-Amz-Date', value: amzDate }, { name: 'Authorization', value: authorization }]
  if (i.sessionToken) out.push({ name: 'X-Amz-Security-Token', value: i.sessionToken })
  if (i.service === 's3') out.push({ name: 'X-Amz-Content-Sha256', value: payloadHash })
  return { headers: out, canonicalRequest, stringToSign, signature, authorization }
}
