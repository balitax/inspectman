import type { MockRule } from '@/types/mock'

const now = Date.now()

export const INITIAL_MOCK_RULES: MockRule[] = [
  {
    id: 'mock_1', name: 'Dashboard summary — empty state', method: 'GET', urlPattern: '*/api/v1/dashboard/summary',
    status: 200, enabled: true, updatedAt: now - 3_600_000,
    headers: [{ name: 'Content-Type', value: 'application/json' }, { name: 'X-Mocked-By', value: 'Inspectly' }],
    body: JSON.stringify({ period: '30d', revenue: { total: 0, currency: 'USD', change: 0 }, orders: { total: 0, pending: 0, refunded: 0 }, customers: { new: 0, returning: 0 }, topProducts: [] }, null, 2),
  },
  {
    id: 'mock_2', name: 'Payments — simulate gateway timeout', method: 'POST', urlPattern: '*/api/v1/payments/charge',
    status: 504, enabled: false, updatedAt: now - 86_400_000,
    headers: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Retry-After', value: '5' }],
    body: JSON.stringify({ error: { code: 'gateway_timeout', message: 'Upstream payment provider timed out.', retryable: true } }, null, 2),
  },
  {
    id: 'mock_3', name: 'Users — rate limited', method: 'GET', urlPattern: '/api/v1/users*',
    status: 429, enabled: false, updatedAt: now - 2 * 86_400_000,
    headers: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Retry-After', value: '30' }],
    body: JSON.stringify({ error: { code: 'rate_limited', message: 'Too many requests.', retryAfterSeconds: 30 } }, null, 2),
  },
  {
    id: 'mock_4', name: 'Product 123 — out of stock', method: 'GET', urlPattern: '/api/v1/products/123',
    status: 200, enabled: true, updatedAt: now - 5 * 86_400_000,
    headers: [{ name: 'Content-Type', value: 'application/json' }],
    body: JSON.stringify({ id: 'prd_123', name: 'Aeron Ergonomic Chair', price: 1395, currency: 'USD', stock: 0, availability: 'out_of_stock' }, null, 2),
  },
]
