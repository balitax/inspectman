import { describe, expect, it } from 'vitest'
import { looksLikeCurl, parseCurl, shellSplit } from '@/lib/client/curl-import'

describe('shellSplit', () => {
  it('handles quotes, escapes, ANSI-C strings and line continuations', () => {
    expect(shellSplit(`a "b c" 'd e' f\\ g`)).toEqual(['a', 'b c', 'd e', 'f g'])
    expect(shellSplit("curl \\\n -X POST")).toEqual(['curl', '-X', 'POST'])
    expect(shellSplit(`$'it\\'s\\nok'`)).toEqual(["it's\nok"])
  })
})

describe('parseCurl', () => {
  it('imports a “Copy as cURL” request from Chrome', () => {
    const d = parseCurl(`curl 'https://api.x.io/v1/users?page=2' \\
      -H 'accept: application/json' \\
      -H 'authorization: Bearer abc.def' \\
      -H 'content-type: application/json' \\
      --data-raw '{"name":"Maya"}' --compressed`)
    expect(d.method).toBe('POST')
    expect(d.url).toBe('https://api.x.io/v1/users?page=2')
    expect(d.params.map((p) => p.key)).toEqual(['page'])
    expect(d.bodyType).toBe('json')
    expect(JSON.parse(d.body)).toEqual({ name: 'Maya' })
    expect(d.auth).toMatchObject({ type: 'bearer', token: 'abc.def' })
    expect(d.headers.map((h) => h.key)).toEqual(['accept'])
  })
  it('maps -u to Basic auth and -d form data to urlencoded', () => {
    const d = parseCurl(`curl -X PUT "https://x.io/a" -u user:p@ss -d "a=1&b=2"`)
    expect(d.method).toBe('PUT')
    expect(d.auth).toMatchObject({ type: 'basic', username: 'user', password: 'p@ss' })
    expect(d.bodyType).toBe('urlencoded')
    expect(d.form.map((f) => [f.key, f.value])).toEqual([['a', '1'], ['b', '2']])
  })
  it('maps -F to multipart with file fields', () => {
    const d = parseCurl(`curl https://x.io/up -F 'name=Maya' -F 'avatar=@./me.png;type=image/png'`)
    expect(d.bodyType).toBe('formdata')
    expect(d.multipart?.map((f) => [f.key, f.type, f.fileName ?? f.value])).toEqual([['name', 'text', 'Maya'], ['avatar', 'file', 'me.png']])
  })
  it('handles -G, -I and unknown flags that take values', () => {
    expect(parseCurl(`curl -G https://x.io/s --data-urlencode "q=hello world" -d lang=en`).url).toBe('https://x.io/s?q=hello%20world&lang=en')
    expect(parseCurl('curl -I https://x.io/ping').method).toBe('HEAD')
    expect(parseCurl('curl -o out.txt --max-time 5 https://x.io/a').url).toBe('https://x.io/a')
  })
  it('rejects things that are not cURL', () => {
    expect(looksLikeCurl('wget x')).toBe(false)
    expect(() => parseCurl('wget x')).toThrow(/curl/i)
    expect(() => parseCurl('curl -H "a: b"')).toThrow(/URL/)
  })
})
