import type { Header, HttpMethod, HttpRequest, RequestTiming, ResourceType } from '@/types/request'

/**
 * Realistic mock traffic for a fictional storefront ("ShopWave").
 * Everything on the Requests and Statistics pages derives from this list.
 */

export const INSPECTED_ORIGIN = 'https://app.shopwave.io'
const API = 'https://api.shopwave.io'
const CDN = 'https://cdn.shopwave.io'
const TOKEN =
  'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c3JfOGYzYTIxIiwicm9sZSI6ImN1c3RvbWVyIiwiaWF0IjoxNzY0NDkxMjAwfQ.Zk3vQp9mWb2xN7sYh1TqLr0dC4aE8uJf6GiHnOyV5Ps'

const STATUS_TEXT: Record<number, string> = {
  200: 'OK', 201: 'Created', 204: 'No Content', 301: 'Moved Permanently', 304: 'Not Modified',
  400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found',
  409: 'Conflict', 422: 'Unprocessable Entity', 429: 'Too Many Requests',
  500: 'Internal Server Error', 502: 'Bad Gateway', 503: 'Service Unavailable',
}
export const statusTextFor = (s: number) => STATUS_TEXT[s] ?? 'Unknown'

interface Spec {
  m: HttpMethod
  url: string
  s: number
  t: ResourceType
  /** duration (ms) */
  d: number
  /** seconds before "now" the request started */
  ago: number
  req?: unknown
  res?: unknown
  /** raw (non-JSON) response body + content type */
  raw?: { body: string; ct: string }
  authed?: boolean
  resHeaders?: Header[]
  /** override size in bytes (e.g. binary assets) */
  size?: number
  newConn?: boolean
}

const SPECS: Spec[] = [
  { m: 'GET', url: `${CDN}/assets/app.3f9a1c.js`, s: 200, t: 'other', d: 142, ago: 1790, newConn: true, size: 284_113, raw: { body: '/* bundled application code */', ct: 'application/javascript' }, resHeaders: [{ name: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
  { m: 'GET', url: `${CDN}/assets/inter-var.woff2`, s: 200, t: 'other', d: 61, ago: 1788, size: 48_212, raw: { body: '', ct: 'font/woff2' } },
  {
    m: 'GET', url: `${API}/api/v1/dashboard/summary`, s: 200, t: 'fetch', d: 318, ago: 1780, authed: true, newConn: true,
    res: { period: '30d', revenue: { total: 128450.75, currency: 'USD', change: 0.124 }, orders: { total: 1893, pending: 41, refunded: 17 }, customers: { new: 312, returning: 904 }, topProducts: [{ id: 'prd_123', name: 'Aeron Ergonomic Chair', sold: 214 }, { id: 'prd_207', name: 'Keychron Q1 Pro Keyboard', sold: 188 }, { id: 'prd_311', name: 'LG UltraFine 5K Display', sold: 97 }] },
  },
  {
    m: 'GET', url: `${API}/api/v1/users?page=1&limit=20`, s: 200, t: 'fetch', d: 187, ago: 1760, authed: true,
    res: { data: [{ id: 'usr_8f3a21', name: 'Maya Chen', email: 'maya.chen@shopwave.io', role: 'admin', createdAt: '2025-03-14T09:21:07Z' }, { id: 'usr_2b91de', name: 'Diego Alvarez', email: 'diego.alvarez@shopwave.io', role: 'support', createdAt: '2025-05-02T14:02:51Z' }, { id: 'usr_a77c04', name: 'Priya Nair', email: 'priya.nair@example.com', role: 'customer', createdAt: '2025-08-19T18:44:30Z' }], meta: { page: 1, limit: 20, total: 3482, hasNext: true } },
    resHeaders: [{ name: 'X-Total-Count', value: '3482' }],
  },
  {
    m: 'POST', url: `${API}/api/v1/auth/login`, s: 200, t: 'fetch', d: 412, ago: 1740,
    req: { email: 'maya.chen@shopwave.io', password: 'correct-horse-battery', remember: true },
    res: { user: { id: 'usr_8f3a21', name: 'Maya Chen', role: 'admin' }, accessToken: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c3JfOGYzYTIxIn0.sig_a91f', refreshToken: 'rt_4c7b0e92d1f8a3560b7e', expiresIn: 3600 },
    resHeaders: [{ name: 'Set-Cookie', value: 'session=s%3Ak2j9fh2k1; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=3600' }],
  },
  {
    m: 'GET', url: `${API}/api/v1/products?category=furniture&sort=-popularity&limit=24`, s: 200, t: 'fetch', d: 264, ago: 1700, authed: true,
    res: { data: [{ id: 'prd_123', name: 'Aeron Ergonomic Chair', price: 1395, currency: 'USD', stock: 42, rating: 4.7 }, { id: 'prd_124', name: 'Uplift V2 Standing Desk', price: 799, currency: 'USD', stock: 18, rating: 4.8 }, { id: 'prd_131', name: 'Herman Miller Sayl', price: 649, currency: 'USD', stock: 0, rating: 4.4 }], meta: { total: 86, limit: 24, nextCursor: 'c_Zm9vYmFy' } },
  },
  {
    m: 'GET', url: `${API}/api/v1/products/123`, s: 200, t: 'fetch', d: 96, ago: 1680, authed: true,
    res: { id: 'prd_123', sku: 'AER-B-GRY', name: 'Aeron Ergonomic Chair', description: 'Size B, graphite frame, PostureFit SL lumbar support.', price: 1395, currency: 'USD', stock: 42, rating: 4.7, tags: ['office', 'ergonomic', 'chair'], dimensions: { w: 27.0, d: 26.5, h: 41.0, unit: 'in' }, images: ['https://cdn.shopwave.io/p/123/front.webp', 'https://cdn.shopwave.io/p/123/side.webp'] },
    resHeaders: [{ name: 'ETag', value: 'W/"a3f9-prd123"' }, { name: 'Cache-Control', value: 'private, max-age=60' }],
  },
  { m: 'GET', url: `${CDN}/img/hero-banner.webp`, s: 304, t: 'other', d: 38, ago: 1650, size: 0, raw: { body: '', ct: 'image/webp' } },
  {
    m: 'POST', url: `${API}/api/v1/cart/items`, s: 201, t: 'xhr', d: 143, ago: 1600, authed: true,
    req: { productId: 'prd_123', quantity: 1, variant: 'graphite-B' },
    res: { cartId: 'crt_91ac', item: { id: 'itm_5521', productId: 'prd_123', quantity: 1, unitPrice: 1395 }, subtotal: 1395, currency: 'USD' },
    resHeaders: [{ name: 'Location', value: '/api/v1/cart/items/itm_5521' }],
  },
  {
    m: 'GET', url: `${API}/api/v1/orders?status=pending`, s: 200, t: 'fetch', d: 231, ago: 1540, authed: true,
    res: { data: [{ id: 'ord_20418', total: 1395, currency: 'USD', status: 'pending', items: 1, placedAt: '2026-11-30T08:12:44Z' }, { id: 'ord_20417', total: 248.5, currency: 'USD', status: 'pending', items: 3, placedAt: '2026-11-30T07:58:02Z' }], meta: { total: 41, page: 1 } },
  },
  {
    m: 'POST', url: `${API}/api/v1/orders`, s: 201, t: 'fetch', d: 689, ago: 1480, authed: true,
    req: { cartId: 'crt_91ac', shippingAddress: { name: 'Maya Chen', line1: '548 Market St', city: 'San Francisco', region: 'CA', postalCode: '94104', country: 'US' }, payment: { method: 'card', token: 'tok_visa_4242' } },
    res: { id: 'ord_20419', status: 'confirmed', total: 1395, currency: 'USD', estimatedDelivery: '2026-12-04', trackingUrl: null },
    resHeaders: [{ name: 'Location', value: '/api/v1/orders/ord_20419' }, { name: 'Idempotency-Key', value: 'ik_7d1c2a9e' }],
  },
  {
    m: 'PUT', url: `${API}/api/v1/users/profile`, s: 200, t: 'xhr', d: 204, ago: 1400, authed: true,
    req: { name: 'Maya Chen', phone: '+1 415 555 0134', locale: 'en-US', notifications: { email: true, sms: false } },
    res: { id: 'usr_8f3a21', name: 'Maya Chen', phone: '+1 415 555 0134', locale: 'en-US', notifications: { email: true, sms: false }, updatedAt: '2026-11-30T08:21:09Z' },
  },
  {
    m: 'PUT', url: `${API}/api/v1/users/profile`, s: 422, t: 'xhr', d: 88, ago: 1350, authed: true,
    req: { name: '', phone: '555-0134', locale: 'en-US' },
    res: { error: { code: 'validation_failed', message: 'One or more fields are invalid.', details: [{ field: 'name', message: 'Name must not be empty.' }, { field: 'phone', message: 'Phone must be in E.164 format.' }] } },
  },
  {
    m: 'DELETE', url: `${API}/api/v1/cart/items/123`, s: 204, t: 'xhr', d: 117, ago: 1300, authed: true,
  },
  {
    m: 'GET', url: `${API}/api/v1/orders/ord_99999`, s: 404, t: 'fetch', d: 74, ago: 1250, authed: true,
    res: { error: { code: 'not_found', message: 'Order ord_99999 does not exist.', requestId: 'req_7f21a' } },
  },
  {
    m: 'POST', url: `${API}/api/v1/auth/login`, s: 401, t: 'fetch', d: 356, ago: 1200,
    req: { email: 'maya.chen@shopwave.io', password: 'hunter2', remember: false },
    res: { error: { code: 'invalid_credentials', message: 'The email or password you entered is incorrect.', attemptsRemaining: 4 } },
    resHeaders: [{ name: 'WWW-Authenticate', value: 'Bearer realm="shopwave"' }],
  },
  {
    m: 'GET', url: 'https://shopwave.io/shop', s: 301, t: 'other', d: 52, ago: 1150, newConn: true,
    resHeaders: [{ name: 'Location', value: 'https://app.shopwave.io/shop' }],
  },
  {
    m: 'PATCH', url: `${API}/api/v1/orders/ord_20419`, s: 200, t: 'fetch', d: 173, ago: 1000, authed: true,
    req: { shippingAddress: { line2: 'Suite 400' }, giftMessage: 'Happy birthday!' },
    res: { id: 'ord_20419', status: 'confirmed', shippingAddress: { line1: '548 Market St', line2: 'Suite 400', city: 'San Francisco' }, giftMessage: 'Happy birthday!' },
  },
  {
    m: 'POST', url: `${API}/api/v1/orders`, s: 400, t: 'fetch', d: 63, ago: 900, authed: true,
    req: { cartId: null, payment: { method: 'card' } },
    res: { error: { code: 'bad_request', message: 'cartId is required and must be a non-empty string.' } },
  },
  {
    m: 'GET', url: `${API}/api/v1/dashboard/summary`, s: 200, t: 'fetch', d: 1264, ago: 780, authed: true,
    res: { period: '30d', revenue: { total: 128702.1, currency: 'USD', change: 0.126 }, orders: { total: 1897, pending: 43, refunded: 17 }, customers: { new: 313, returning: 906 }, topProducts: [{ id: 'prd_123', name: 'Aeron Ergonomic Chair', sold: 215 }] },
    resHeaders: [{ name: 'Server-Timing', value: 'db;dur=1021, cache;desc="miss"' }],
  },
  {
    m: 'GET', url: `${API}/api/v1/products/124/reviews?page=2`, s: 200, t: 'xhr', d: 301, ago: 640, authed: true,
    res: { data: [{ id: 'rev_881', author: 'Tomás R.', rating: 5, title: 'Worth every dollar', body: 'Lumbar support is excellent after 8 hour days.', createdAt: '2026-11-21T10:04:00Z' }, { id: 'rev_880', author: 'Anika S.', rating: 4, title: 'Great but heavy', body: 'Assembly took two people.', createdAt: '2026-11-19T17:31:00Z' }], meta: { page: 2, total: 57 } },
  },
  {
    m: 'POST', url: `${API}/api/v1/payments/charge`, s: 500, t: 'fetch', d: 2143, ago: 560, authed: true,
    req: { orderId: 'ord_20419', amount: 1395, currency: 'USD', card: { number: '4242424242424242', exp: '12/28', cvc: '123' } },
    res: { error: { code: 'internal_error', message: 'Payment provider did not respond in time.', requestId: 'req_c01d9', retryable: true } },
    resHeaders: [{ name: 'Retry-After', value: '3' }],
  },
  {
    m: 'POST', url: `${API}/api/v1/payments/charge`, s: 200, t: 'fetch', d: 1187, ago: 540, authed: true,
    req: { orderId: 'ord_20419', amount: 1395, currency: 'USD', card: { number: '4242424242424242', exp: '12/28', cvc: '123' } },
    res: { id: 'ch_3Qx91', status: 'succeeded', amount: 1395, currency: 'USD', receiptUrl: 'https://pay.shopwave.io/r/ch_3Qx91' },
  },
  {
    m: 'GET', url: `${API}/api/v1/users?page=2&limit=20`, s: 503, t: 'fetch', d: 5012, ago: 420, authed: true,
    res: { error: { code: 'service_unavailable', message: 'Upstream database is under maintenance.' } },
    resHeaders: [{ name: 'Retry-After', value: '30' }],
  },
  {
    m: 'GET', url: `${API}/api/v1/search?q=standing+desk&limit=10`, s: 200, t: 'xhr', d: 129, ago: 300, authed: true,
    res: { query: 'standing desk', took: 14, hits: [{ id: 'prd_124', name: 'Uplift V2 Standing Desk', score: 0.98 }, { id: 'prd_140', name: 'Flexispot E7 Pro', score: 0.91 }] },
  },
  {
    m: 'GET', url: `${API}/api/v1/orders?status=shipped&page=3`, s: 429, t: 'fetch', d: 46, ago: 180, authed: true,
    res: { error: { code: 'rate_limited', message: 'Too many requests. Slow down.', retryAfterSeconds: 12 } },
    resHeaders: [{ name: 'Retry-After', value: '12' }, { name: 'X-RateLimit-Remaining', value: '0' }],
  },
  {
    m: 'DELETE', url: `${API}/api/v1/cart/items/itm_5521`, s: 403, t: 'xhr', d: 81, ago: 90, authed: true,
    res: { error: { code: 'forbidden', message: 'You do not have permission to modify this cart.' } },
  },
  {
    m: 'GET', url: `${API}/api/v1/dashboard/summary`, s: 200, t: 'fetch', d: 241, ago: 20, authed: true,
    res: { period: '30d', revenue: { total: 128990.4, currency: 'USD', change: 0.127 }, orders: { total: 1901, pending: 40, refunded: 17 }, customers: { new: 315, returning: 909 }, topProducts: [] },
  },
]

const enc = new TextEncoder()
const byteLength = (s: string) => enc.encode(s).length

function buildTiming(d: number, newConn: boolean, seed: number): RequestTiming {
  const dns = newConn ? Math.max(4, Math.round(d * 0.06)) : 0
  const connect = newConn ? Math.max(6, Math.round(d * 0.09)) : 0
  const ssl = newConn ? Math.max(8, Math.round(d * 0.1)) : 0
  const send = Math.max(1, Math.round(d * 0.01) + (seed % 2))
  const receive = Math.max(1, Math.round(d * (0.04 + (seed % 4) * 0.015)))
  const wait = Math.max(1, d - dns - connect - ssl - send - receive)
  return { dns, connect, ssl, send, wait, receive }
}

function buildRequest(spec: Spec, i: number, now: number): HttpRequest {
  const u = new URL(spec.url)
  const hasReqBody = spec.req !== undefined
  const reqBody = hasReqBody ? JSON.stringify(spec.req, null, 2) : undefined

  const ct = spec.raw?.ct ?? (spec.res !== undefined ? 'application/json; charset=utf-8' : undefined)
  const resBody = spec.raw ? spec.raw.body : spec.res !== undefined ? JSON.stringify(spec.res, null, 2) : undefined
  const compact = spec.res !== undefined ? JSON.stringify(spec.res) : resBody
  const size = spec.size ?? (compact ? byteLength(compact) : 0)
  const isApi = u.host.startsWith('api.')
  const startedAt = now - spec.ago * 1000

  const requestHeaders: Header[] = [
    { name: ':authority', value: u.host },
    { name: ':method', value: spec.m },
    { name: ':path', value: u.pathname + u.search },
    { name: 'Accept', value: isApi ? 'application/json, text/plain, */*' : '*/*' },
    { name: 'Accept-Encoding', value: 'gzip, deflate, br, zstd' },
    { name: 'Accept-Language', value: 'en-US,en;q=0.9' },
    ...(spec.authed ? [{ name: 'Authorization', value: TOKEN }] : []),
    ...(hasReqBody ? [{ name: 'Content-Type', value: 'application/json' }, { name: 'Content-Length', value: String(byteLength(JSON.stringify(spec.req))) }] : []),
    ...(isApi ? [{ name: 'Cookie', value: 'session=s%3Ak2j9fh2k1; _ga=GA1.2.1801927.1764490000; theme=dark' }] : []),
    { name: 'Origin', value: INSPECTED_ORIGIN },
    { name: 'Referer', value: `${INSPECTED_ORIGIN}/` },
    { name: 'Sec-Fetch-Dest', value: 'empty' },
    { name: 'Sec-Fetch-Mode', value: 'cors' },
    { name: 'Sec-Fetch-Site', value: 'same-site' },
    { name: 'User-Agent', value: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36' },
    ...(isApi ? [{ name: 'X-Request-ID', value: `req_${(0x7f21a + i * 977).toString(16)}` }] : []),
  ]

  const responseHeaders: Header[] = [
    ...(ct ? [{ name: 'Content-Type', value: ct }] : []),
    { name: 'Content-Length', value: String(size) },
    { name: 'Date', value: new Date(startedAt + spec.d).toUTCString() },
    { name: 'Server', value: 'cloudflare' },
    { name: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
    ...(isApi
      ? [
          { name: 'Access-Control-Allow-Origin', value: INSPECTED_ORIGIN },
          { name: 'Access-Control-Allow-Credentials', value: 'true' },
          { name: 'Cache-Control', value: spec.m === 'GET' && spec.s === 200 ? 'private, max-age=0, must-revalidate' : 'no-store' },
          { name: 'Vary', value: 'Origin, Accept-Encoding' },
          { name: 'X-Request-ID', value: `req_${(0x7f21a + i * 977).toString(16)}` },
        ]
      : []),
    ...(spec.resHeaders ?? []).filter((h, idx, arr) => arr.findIndex((x) => x.name === h.name) === idx),
  ]

  return {
    id: `req_${String(i + 1).padStart(3, '0')}`,
    method: spec.m,
    url: spec.url,
    host: u.host,
    path: u.pathname + u.search,
    status: spec.s,
    statusText: statusTextFor(spec.s),
    resourceType: spec.t,
    protocol: 'h2',
    remoteAddress: isApi ? '104.18.32.47:443' : '172.67.74.12:443',
    startedAt,
    duration: spec.d,
    size,
    timing: buildTiming(spec.d, !!spec.newConn, i),
    requestHeaders,
    responseHeaders,
    requestBody: reqBody,
    responseBody: resBody,
    contentType: ct,
  }
}

export function createMockRequests(now = Date.now()): HttpRequest[] {
  return SPECS.map((s, i) => buildRequest(s, i, now))
}
