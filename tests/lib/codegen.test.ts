import { describe, expect, it } from 'vitest'
import { buildResolved, newDraft } from '@/lib/client/build'
import { CODE_LANGS, curlCommand, generateCode } from '@/lib/client/codegen'
import { parseCurl } from '@/lib/client/curl-import'
import { auth } from '../helpers'

const post = () => buildResolved(parseCurl(`curl -X POST https://x.io/p -H 'Content-Type: application/json' -H 'X-K: v' -d '{"a":1,"ok":true,"n":null,"s":"true story"}'`), {})

describe('generateCode', () => {
  it('produces code for every language', () => {
    for (const l of CODE_LANGS) expect(generateCode(l.id, post()).length, l.label).toBeGreaterThan(30)
  })
  it('fetch / axios embed the JSON body and headers', () => {
    expect(generateCode('fetch', post())).toContain('JSON.stringify({')
    expect(generateCode('fetch', post())).toContain('"X-K": "v"')
    expect(generateCode('axios', post())).toContain("axios.request")
  })
  it('Python uses True/False/None without touching string contents', () => {
    const py = generateCode('python', post())
    expect(py).toMatch(/"ok": True/)
    expect(py).toMatch(/"n": None/)
    expect(py).toContain('"s": "true story"')
  })
  it('quotes single quotes safely in cURL', () => {
    const r = buildResolved(newDraft({ method: 'POST', url: 'https://x.io', bodyType: 'text', body: "it's" }), {})
    expect(curlCommand(r)).toContain(`--data-raw 'it'\\''s'`)
  })
  it('uses native cURL flags for Digest and AWS signing', () => {
    expect(curlCommand(buildResolved(newDraft({ url: 'https://x/d', auth: auth({ type: 'digest', username: 'u', password: 'p' }) }), {}))).toContain("--digest")
    const aws = curlCommand(buildResolved(newDraft({ url: 'https://x/a', auth: auth({ type: 'awsv4', aws: { accessKey: 'AK', secretKey: 'SK', sessionToken: '', region: 'eu-west-1', service: 's3' } }) }), {}))
    expect(aws).toContain("--aws-sigv4 'aws:amz:eu-west-1:s3'")
  })
  it('emits -F for multipart', () => {
    const r = buildResolved(parseCurl(`curl https://x.io/up -F 'name=Maya' -F 'f=@a.png'`), {})
    expect(curlCommand(r)).toContain("-F 'name=Maya'")
    expect(curlCommand(r)).toContain("-F 'f=@a.png'")
    expect(generateCode('python', r)).toContain('files = [')
  })
})
