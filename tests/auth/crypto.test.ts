import { describe, expect, it } from 'vitest'
import { signAwsV4 } from '@/lib/auth/aws'
import { digestAuthorization, parseDigestChallenge } from '@/lib/auth/digest'
import { md5 } from '@/lib/auth/md5'
import { buildAuthUrl, canFetchSilently, emptyOAuth, generatePkce, tokenNeedsRefresh } from '@/lib/auth/oauth'

describe('md5 (RFC 1321 vectors)', () => {
  it.each([
    ['', 'd41d8cd98f00b204e9800998ecf8427e'],
    ['abc', '900150983cd24fb0d6963f7d28e17f72'],
    ['message digest', 'f96b697d7cb7938d525a2f31aaf161d0'],
    ['12345678901234567890123456789012345678901234567890123456789012345678901234567890', '57edf4a22be3c955ac49da2e2107b67a'],
  ])('md5(%j)', (input, hash) => expect(md5(input)).toBe(hash))
  it('hashes UTF-8 bytes (matches Node)', async () => {
    const { createHash } = await import('node:crypto')
    expect(md5('é ünïcode ✓')).toBe(createHash('md5').update('é ünïcode ✓', 'utf8').digest('hex'))
  })
})

describe('HTTP Digest (RFC 2617 §3.5 example)', () => {
  const header = 'Digest realm="testrealm@host.com", qop="auth,auth-int", nonce="dcd98b7102dd2f0e8b11d0f600bfb0c093", opaque="5ccc069c403ebaf9f0171e9517f40e41"'
  it('parses a challenge', () => {
    expect(parseDigestChallenge(header)).toMatchObject({ realm: 'testrealm@host.com', algorithm: 'MD5', qop: ['auth', 'auth-int'], nonce: 'dcd98b7102dd2f0e8b11d0f600bfb0c093' })
    expect(parseDigestChallenge('Basic realm="x"')).toBeUndefined()
    expect(parseDigestChallenge(null)).toBeUndefined()
  })
  it('computes the documented response', async () => {
    const a = await digestAuthorization({ challenge: parseDigestChallenge(header)!, method: 'GET', uri: '/dir/index.html', username: 'Mufasa', password: 'Circle Of Life', nc: 1, cnonce: '0a4f113b' })
    expect(a).toContain('response="6629fae49393a05397450978507c4ef1"')
    expect(a).toContain('qop=auth')
    expect(a).toContain('nc=00000001')
  })
})

describe('AWS Signature v4 (official test suite)', () => {
  const base = { accessKey: 'AKIDEXAMPLE', secretKey: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY', region: 'us-east-1', service: 'service', now: new Date('2015-08-30T12:36:00Z') }
  it('get-vanilla', async () => {
    const s = await signAwsV4({ ...base, method: 'GET', url: 'https://example.amazonaws.com/', headers: [] })
    expect(s.signature).toBe('5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31')
    expect(s.authorization).toContain('SignedHeaders=host;x-amz-date')
  })
  it('get-vanilla-query-order-key-case', async () => {
    const s = await signAwsV4({ ...base, method: 'GET', url: 'https://example.amazonaws.com/?Param2=value2&Param1=value1', headers: [] })
    expect(s.signature).toBe('b97d918cfa904a5beff61c982a1b6f458b799221646efd99d3219ec94cdf2500')
  })
  it('post-x-www-form-urlencoded (body + content-type signed)', async () => {
    const s = await signAwsV4({ ...base, method: 'POST', url: 'https://example.amazonaws.com/', headers: [{ name: 'Content-Type', value: 'application/x-www-form-urlencoded' }], body: 'Param1=value1' })
    expect(s.signature).toBe('ff11897932ad3f4e8b18135d722051e5ac45fc38421b1da7b9d196a0fe09473a')
  })
  it('adds the session token and S3 content hash headers', async () => {
    const s = await signAwsV4({ ...base, service: 's3', sessionToken: 'TOK', method: 'GET', url: 'https://b.s3.amazonaws.com/k', headers: [] })
    const names = s.headers.map((h) => h.name)
    expect(names).toEqual(expect.arrayContaining(['X-Amz-Security-Token', 'X-Amz-Content-Sha256']))
  })
})

describe('OAuth helpers', () => {
  it('PKCE challenge matches RFC 7636 appendix B', async () => {
    const p = await generatePkce('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')
    expect(p.challenge).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM')
    const random = await generatePkce()
    expect(random.verifier).toMatch(/^[A-Za-z0-9_-]{43}$/)
  })
  it('builds the authorization URL', () => {
    const u = new URL(buildAuthUrl({ ...emptyOAuth(), authUrl: 'https://auth.x.io/authorize', clientId: 'cid', scope: 'a b' }, (s) => s, 'st8', 'CH', 'https://app/cb'))
    expect(Object.fromEntries(u.searchParams)).toMatchObject({ response_type: 'code', client_id: 'cid', redirect_uri: 'https://app/cb', state: 'st8', scope: 'a b', code_challenge: 'CH', code_challenge_method: 'S256' })
  })
  it('knows when a token needs refreshing', () => {
    const o = { ...emptyOAuth(), tokenUrl: 'https://t', accessToken: 'x' }
    expect(tokenNeedsRefresh({ ...o, accessToken: '' })).toBe(true)
    expect(tokenNeedsRefresh({ ...o, expiresAt: Date.now() + 5_000 })).toBe(true) // inside the 30 s margin
    expect(tokenNeedsRefresh({ ...o, expiresAt: Date.now() + 3_600_000 })).toBe(false)
    expect(tokenNeedsRefresh(o)).toBe(false) // no expiry given
    expect(canFetchSilently({ ...o, grant: 'authorization_code' })).toBe(false)
    expect(canFetchSilently({ ...o, grant: 'authorization_code', refreshToken: 'r' })).toBe(true)
  })
})
