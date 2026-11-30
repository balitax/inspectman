import { describe, expect, it } from 'vitest'
import { createMockRequests } from '@/data/mock-requests'
import { computeStatistics, normalizeEndpoint } from '@/data/mock-statistics'
import { fuzzyScore } from '@/lib/fuzzy'
import { fromHar, toHar } from '@/lib/har'
import { patternToRegExp, ruleMatches } from '@/lib/match'
import { maskRequest } from '@/lib/mask'
import { ruleFromRequest } from '@/lib/mock-from-request'
import { formatBytes, formatDuration, isFailed, statusClassOf } from '@/lib/formatting'
import { copyText } from '@/lib/clipboard'

const reqs = createMockRequests(1_700_000_000_000)

describe('formatting', () => {
  it('formats bytes and durations', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(1536)).toBe('1.5 kB')
    expect(formatDuration(0.2)).toBe('<1 ms')
    expect(formatDuration(1500)).toBe('1.50 s')
  })
  it('treats status 0 (network failure) as failed', () => {
    expect(isFailed(0)).toBe(true)
    expect(isFailed(404)).toBe(true)
    expect(isFailed(200)).toBe(false)
    expect(statusClassOf(0)).toBe('5xx')
    expect(statusClassOf(301)).toBe('3xx')
  })
})

describe('fuzzyScore', () => {
  it('matches subsequences and ranks closer matches higher', () => {
    expect(fuzzyScore('xyz', 'Statistics')).toBe(0)
    expect(fuzzyScore('set', 'Settings')).toBeGreaterThan(fuzzyScore('set', 'Examples / Get a post'))
    expect(fuzzyScore('', 'anything')).toBeGreaterThan(0)
  })
})

describe('mock rules', () => {
  const req = { method: 'GET' as const, url: 'https://x.io/api/v1/users?page=1', path: '/api/v1/users?page=1' }
  const rule = (urlPattern: string, extra = {}) => ({ id: 'r', name: 'n', method: 'ANY' as const, urlPattern, status: 200, headers: [], body: '{}', enabled: true, updatedAt: 0, ...extra })
  it('matches globs against the path (leading /) or the full URL', () => {
    expect(ruleMatches(rule('/api/v1/users*'), req)).toBe(true)
    expect(ruleMatches(rule('*/api/v1/users*'), req)).toBe(true)
    expect(ruleMatches(rule('/api/v1/orders*'), req)).toBe(false)
    expect(patternToRegExp('a.b*').test('a.bxyz')).toBe(true)
    expect(patternToRegExp('a.b').test('aXb')).toBe(false)
  })
  it('respects method and enabled', () => {
    expect(ruleMatches(rule('/api/v1/users*', { method: 'POST' }), req)).toBe(false)
    expect(ruleMatches(rule('/api/v1/users*', { enabled: false }), req)).toBe(false)
  })
  it('a rule made from a request matches that same request (all demo requests)', () => {
    for (const r of reqs) expect(ruleMatches({ ...ruleFromRequest(r), id: 'x', updatedAt: 0 }, r), r.path).toBe(true)
  })
  it('keeps only meaningful response headers', () => {
    const names = ruleFromRequest(reqs.find((r) => r.status === 200 && r.responseBody)!).headers.map((h) => h.name.toLowerCase())
    expect(names).toContain('content-type')
    expect(names).not.toContain('date')
    expect(names).not.toContain('set-cookie')
  })
})

describe('HAR', () => {
  it('round-trips the essentials', () => {
    const back = fromHar(toHar(reqs, '1.0.0'))
    expect(back).toHaveLength(reqs.length)
    expect(back[3]).toMatchObject({ method: reqs[3].method, status: reqs[3].status, url: reqs[3].url })
    expect(back[3].responseBody).toBe(reqs[3].responseBody)
  })
  it('rejects non-HAR input', () => { expect(() => fromHar({})).toThrow(/HAR/) })
})

describe('masking', () => {
  const login = reqs.find((r) => r.requestBody?.includes('password'))!
  const on = { maskAuthorization: true, maskCookies: true, maskSensitiveJson: true }
  it('masks Authorization, cookies and sensitive JSON fields', () => {
    const m = maskRequest(reqs.find((r) => r.requestHeaders.some((h) => h.name === 'Authorization'))!, on)
    expect(m.requestHeaders.find((h) => h.name === 'Authorization')?.value).toMatch(/^Bearer •+$/)
    expect(maskRequest(login, on).requestBody).not.toContain('correct-horse')
  })
  it('is a no-op when everything is off', () => {
    expect(maskRequest(login, { maskAuthorization: false, maskCookies: false, maskSensitiveJson: false })).toBe(login)
  })
})

describe('statistics', () => {
  it('derives counts, percentiles and endpoint groups from the requests', () => {
    const s = computeStatistics(reqs)
    expect(s.total).toBe(reqs.length)
    expect(s.successful + s.redirects + s.failed).toBe(reqs.length)
    expect(s.byStatus.reduce((n, x) => n + x.value, 0)).toBe(reqs.length)
    expect(s.p95Duration).toBeGreaterThanOrEqual(s.avgDuration)
    expect(normalizeEndpoint('/api/v1/products/123?x=1')).toBe('/api/v1/products/:id')
  })
  it('handles an empty history', () => {
    expect(computeStatistics([])).toMatchObject({ total: 0, avgDuration: 0, overTime: [] })
  })
})

describe('clipboard', () => {
  it('uses the async clipboard API when available', async () => {
    let written = ''
    Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText: async (t: string) => { written = t } } }, configurable: true })
    expect(await copyText('hello')).toBe(true)
    expect(written).toBe('hello')
  })
})
