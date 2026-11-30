import { describe, expect, it } from 'vitest'
import { buildResolved, kv, newDraft, paramsFromUrl, parseQuery, stripQuery, withParams } from '@/lib/client/build'
import { auth } from '../helpers'

describe('query helpers', () => {
  it('parses and decodes a query string', () => {
    expect(parseQuery('http://a/b?x=1%202&y=&z').map((p) => [p.key, p.value])).toEqual([['x', '1 2'], ['y', ''], ['z', '']])
    expect(stripQuery('http://a/b?x=1#h')).toBe('http://a/b')
  })
  it('rebuilds a URL from params, skipping disabled ones, keeping {{vars}} readable', () => {
    expect(withParams('http://a/b?old=1', [kv('k', 'v w'), kv('off', '1', false), kv('t', '{{token}}')])).toBe('http://a/b?k=v%20w&t={{token}}')
  })
  it('keeps disabled params when the URL text is edited', () => {
    const next = paramsFromUrl('http://a?x=2&n=3', [kv('x', '1'), kv('d', 'z', false)])
    expect(next.map((p) => [p.key, p.value, p.enabled])).toEqual([['x', '2', true], ['n', '3', true], ['d', 'z', false]])
  })
})

describe('buildResolved', () => {
  const vars = { base: 'https://x.io', t: 'abc' }
  it('resolves variables and adds the scheme for bare hosts', () => {
    expect(buildResolved(newDraft({ url: '{{base}}/p' }), vars).url).toBe('https://x.io/p')
    expect(buildResolved(newDraft({ url: 'example.com/a' }), {}).url).toBe('https://example.com/a')
    expect(buildResolved(newDraft({ url: 'localhost:3000/a' }), {}).url).toBe('http://localhost:3000/a')
  })
  it('adds Bearer, Basic (UTF-8 safe) and API-key headers', () => {
    const h = (a: object) => Object.fromEntries(buildResolved(newDraft({ url: 'x', auth: auth(a) }), vars).headers.map((x) => [x.name, x.value]))
    expect(h({ type: 'bearer', token: '{{t}}' }).Authorization).toBe('Bearer abc')
    expect(h({ type: 'basic', username: 'üser', password: 'pw' }).Authorization).toBe('Basic w7xzZXI6cHc=')
    expect(h({ type: 'apikey', keyName: 'X-K', keyValue: 'v' })['X-K']).toBe('v')
  })
  it('does not override an explicit Authorization header', () => {
    const r = buildResolved(newDraft({ url: 'x', headers: [kv('Authorization', 'Custom')], auth: auth({ type: 'bearer', token: 't' }) }), {})
    expect(r.headers.filter((h) => h.name === 'Authorization')).toHaveLength(1)
  })
  it('uses the inherited auth for type "inherit"', () => {
    const r = buildResolved(newDraft({ url: 'x', auth: auth({ type: 'inherit' }) }), {}, auth({ type: 'bearer', token: 'col' }))
    expect(r.headers.find((h) => h.name === 'Authorization')?.value).toBe('Bearer col')
  })
  it('sets Content-Type per body type and omits bodies on GET', () => {
    expect(buildResolved(newDraft({ method: 'POST', url: 'x', bodyType: 'json', body: '{"a":1}' }), {}).headers).toContainEqual({ name: 'Content-Type', value: 'application/json' })
    expect(buildResolved(newDraft({ method: 'POST', url: 'x', bodyType: 'xml', body: '<a/>' }), {}).headers).toContainEqual({ name: 'Content-Type', value: 'application/xml' })
    const form = buildResolved(newDraft({ method: 'POST', url: 'x', bodyType: 'urlencoded', form: [kv('a', 'b c'), kv('off', '1', false)] }), {})
    expect(form.body).toBe('a=b+c')
    expect(buildResolved(newDraft({ method: 'GET', url: 'x', bodyType: 'json', body: '{}' }), {}).body).toBeUndefined()
  })
  it('drops a manual Content-Type for multipart so the browser can add the boundary', () => {
    const r = buildResolved(newDraft({ method: 'POST', url: 'x', bodyType: 'formdata', headers: [kv('Content-Type', 'multipart/form-data')], multipart: [{ ...kv('k', 'v'), type: 'text' }] }), {})
    expect(r.multipart).toHaveLength(1)
    expect(r.headers.some((h) => h.name.toLowerCase() === 'content-type')).toBe(false)
  })
  it('requests signing for Digest and AWS, and carries the timeout', () => {
    const d = buildResolved(newDraft({ url: 'x', auth: auth({ type: 'digest', username: 'u', password: 'p' }), settings: { timeoutMs: 500 } }), {})
    expect(d.signing).toEqual({ type: 'digest', username: 'u', password: 'p' })
    expect(d.timeoutMs).toBe(500)
    const a = buildResolved(newDraft({ url: 'x', auth: auth({ type: 'awsv4', aws: { accessKey: '{{t}}', secretKey: 's', sessionToken: '', region: 'r', service: 'svc' } }) }), vars)
    expect(a.signing).toMatchObject({ type: 'aws', accessKey: 'abc', region: 'r' })
  })
  it('adds an OAuth access token with the configured prefix', () => {
    const o = { grant: 'client_credentials', tokenUrl: '', authUrl: '', clientId: '', clientSecret: '', scope: '', username: '', password: '', usePkce: false, clientAuth: 'header', headerPrefix: 'Token', accessToken: 'abc', refreshToken: '' } as const
    expect(buildResolved(newDraft({ url: 'x', auth: auth({ type: 'oauth2', oauth: o }) }), {}).headers).toContainEqual({ name: 'Authorization', value: 'Token abc' })
  })
})
