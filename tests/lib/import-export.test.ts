import { describe, expect, it } from 'vitest'
import { buildResolved, kv, newDraft } from '@/lib/client/build'
import { buildTree, folderOf, titleOf, type FolderNode } from '@/lib/client/folders'
import { parseImportFile } from '@/lib/client/import'
import { sampleFromSchema } from '@/lib/client/openapi'
import { collectionToHtml, collectionToMarkdown } from '@/lib/client/docs'
import { toPostmanCollection, toPostmanEnvironment } from '@/lib/client/postman-export'
import { emptyOAuth } from '@/lib/auth/oauth'
import { auth } from '../helpers'

const asCollection = (text: string) => {
  const r = parseImportFile(text)
  if (r.kind !== 'collection') throw new Error('expected a collection')
  return r
}

describe('Postman import', () => {
  const pm = {
    info: { name: 'Shop', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' },
    auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{token}}' }] },
    variable: [{ key: 'baseUrl', value: 'https://api.x.io' }],
    item: [
      { name: 'Users', auth: { type: 'noauth' }, item: [
        { name: 'List', request: { method: 'GET', header: [{ key: 'Accept', value: 'application/json' }, { key: 'X-Off', value: '1', disabled: true }], url: { raw: '{{baseUrl}}/users?page=1', query: [{ key: 'page', value: '1' }, { key: 'x', value: '2', disabled: true }] } } },
        { name: 'Create', event: [{ listen: 'test', script: { exec: ['pm.test("t", () => {});'] } }], request: { method: 'POST', url: '{{baseUrl}}/users', body: { mode: 'raw', raw: '{"a":1}', options: { raw: { language: 'json' } } } } },
      ] },
      { name: 'Login', request: { method: 'POST', url: { protocol: 'https', host: ['api', 'x', 'io'], path: ['login'] }, body: { mode: 'urlencoded', urlencoded: [{ key: 'u', value: 'a' }] } } },
      { name: 'Upload', request: { method: 'POST', url: 'https://x.io/up', body: { mode: 'formdata', formdata: [{ key: 'n', value: 'v', type: 'text' }, { key: 'f', type: 'file', src: 'a.png' }] } } },
      { name: 'GQL', request: { method: 'POST', url: 'https://x.io/g', auth: { type: 'apikey', apikey: [{ key: 'key', value: 'k' }, { key: 'value', value: 'v' }, { key: 'in', value: 'query' }] }, body: { mode: 'graphql', graphql: { query: '{ me { id } }', variables: '{"a":1}' } } } },
    ],
  }
  const c = () => asCollection(JSON.stringify(pm))

  it('keeps folders, builds params/headers with their enabled state', () => {
    const reqs = c().collection.requests
    const list = reqs.find((r) => r.name === 'List')!
    expect(list.folder).toEqual(['Users'])
    expect(list.params.map((p) => [p.key, p.enabled])).toEqual([['page', true], ['x', false]])
    expect(list.headers.map((h) => [h.key, h.enabled])).toEqual([['Accept', true], ['X-Off', false]])
  })
  it('inherits collection auth, honours folder noauth and request-level apikey', () => {
    const reqs = Object.fromEntries(c().collection.requests.map((r) => [r.name, r]))
    expect(c().collection.auth).toMatchObject({ type: 'bearer', token: '{{token}}' })
    expect(reqs.Login.auth.type).toBe('inherit')
    expect(reqs.List.auth.type).toBe('none')
    expect(reqs.GQL.params.map((p) => [p.key, p.value])).toContainEqual(['k', 'v'])
  })
  it('maps bodies: raw json, urlencoded, form-data (files need re-selecting) and graphql', () => {
    const reqs = Object.fromEntries(c().collection.requests.map((r) => [r.name, r]))
    expect(reqs.Create.bodyType).toBe('json')
    expect(reqs.Login.bodyType).toBe('urlencoded')
    expect(reqs.Upload.multipart?.map((f) => [f.key, f.type])).toEqual([['n', 'text'], ['f', 'file']])
    expect(JSON.parse(reqs.GQL.body)).toEqual({ query: '{ me { id } }', variables: { a: 1 } })
  })
  it('imports scripts DISABLED and warns', () => {
    const r = c()
    expect(r.collection.scriptsEnabled).toBe(false)
    expect(r.collection.requests.find((q) => q.name === 'Create')?.testScript).toContain('pm.test')
    expect(r.warnings[0]).toMatch(/OFF/)
  })
  it('imports collection variables as collection variables', () => {
    expect(c().collection.variables?.map((v) => v.key)).toEqual(['baseUrl'])
  })
  it('merges folder scripts into each request in separate blocks', () => {
    const r = asCollection(JSON.stringify({ info: { name: 'S', schema: 'v2.1.0' }, item: [{ name: 'F', event: [{ listen: 'test', script: { exec: ['const a = 1;'] } }], item: [{ name: 'R', event: [{ listen: 'test', script: { exec: ['const a = 2;'] } }], request: { method: 'GET', url: 'x' } }] }] }))
    const script = r.collection.requests[0].testScript!
    expect(script).toContain('const a = 1;')
    expect(script).toContain('const a = 2;')
    expect(script.match(/\{\n/g)).toHaveLength(2) // two separate blocks so the consts don't collide
  })
  it('imports Postman environments', () => {
    const r = parseImportFile(JSON.stringify({ name: 'Prod', _postman_variable_scope: 'environment', values: [{ key: 'a', value: 'b', enabled: true }] }))
    expect(r.kind).toBe('environment')
    if (r.kind === 'environment') expect(r.environment.vars.map((v) => [v.key, v.value])).toEqual([['a', 'b']])
  })
  it('rejects unsupported input with readable messages', () => {
    expect(() => parseImportFile('foo: bar')).toThrow(/Unsupported file/)
    expect(() => parseImportFile(JSON.stringify({ info: { name: 'x', schema: 'v1' }, item: [{}] }))).toThrow(/Unsupported collection schema/)
    expect(() => parseImportFile(JSON.stringify({ info: {}, item: [] }))).toThrow(/no requests/)
  })
})

describe('Postman export', () => {
  it('round-trips folders, auth types (incl. OAuth, Digest, AWS), variables and scripts', () => {
    const o = { ...emptyOAuth(), tokenUrl: 'https://a/token', clientId: 'cid', scope: 'read' }
    const reqs = [
      newDraft({ id: '1', name: 'OAuth', url: 'https://x/o', folder: ['Auth', 'Deep'], auth: auth({ type: 'oauth2', oauth: o }), testScript: 'pm.test("a", () => {})' }),
      newDraft({ id: '2', name: 'Dig', url: 'https://x/d', auth: auth({ type: 'digest', username: 'u', password: 'p' }) }),
      newDraft({ id: '3', name: 'Aws', url: 'https://x/a', auth: auth({ type: 'awsv4', aws: { accessKey: 'AK', secretKey: 'SK', sessionToken: '', region: 'eu-west-1', service: 's3' } }) }),
      newDraft({ id: '4', name: 'Live', url: 'wss://x/ws', kind: 'ws' }),
    ]
    const exported = toPostmanCollection({ id: 'c', name: 'API', requests: reqs, variables: [kv('base', 'https://x')], preScript: 'pm.environment.set("a","1")', auth: auth({ type: 'bearer', token: 'T' }) })
    expect(exported.info.schema).toContain('v2.1.0')
    expect(JSON.stringify(exported)).not.toContain('wss://x/ws') // WebSocket requests have no v2.1 equivalent
    const back = asCollection(JSON.stringify(exported)).collection
    expect(back.requests.map((r) => r.auth.type).sort()).toEqual(['awsv4', 'digest', 'oauth2'])
    expect(back.requests.find((r) => r.name === 'OAuth')?.folder).toEqual(['Auth', 'Deep'])
    expect(back.requests.find((r) => r.name === 'OAuth')?.auth.oauth).toMatchObject({ tokenUrl: 'https://a/token', scope: 'read' })
    expect(back.requests.find((r) => r.name === 'Aws')?.auth.aws?.region).toBe('eu-west-1')
    expect(back.preScript).toContain('pm.environment.set')
    expect(back.auth).toMatchObject({ type: 'bearer', token: 'T' })
  })
  it('exports environments in Postman format', () => {
    const e = toPostmanEnvironment({ id: 'e', name: 'Dev', vars: [kv('a', '1'), kv('', 'skip')] })
    expect(e._postman_variable_scope).toBe('environment')
    expect(e.values).toHaveLength(1)
  })
})

describe('OpenAPI import', () => {
  const spec = `
openapi: 3.0.3
info: { title: Pet Store, version: '1' }
servers: [{ url: 'https://{env}.pets.io/v2', variables: { env: { default: api } } }]
security: [{ bearerAuth: [] }]
components:
  securitySchemes: { bearerAuth: { type: http, scheme: bearer } }
  schemas:
    Pet: { type: object, required: [name], properties: { id: { type: integer }, name: { type: string, example: Rex }, tags: { type: array, items: { type: string } }, owner: { $ref: '#/components/schemas/Owner' } } }
    Owner: { type: object, properties: { email: { type: string, format: email }, pet: { $ref: '#/components/schemas/Pet' } } }
paths:
  /pets:
    get:
      tags: [pets]
      summary: List pets
      parameters: [{ name: limit, in: query, schema: { type: integer, default: 10 } }, { name: X-Trace, in: header, required: true, schema: { type: string } }]
    post:
      tags: [pets]
      operationId: createPet
      requestBody: { content: { application/json: { schema: { $ref: '#/components/schemas/Pet' } } } }
  /pets/{petId}:
    parameters: [{ name: petId, in: path, required: true, schema: { type: integer }, example: 7 }]
    delete: { tags: [pets], summary: Delete pet }
  /upload:
    post:
      requestBody: { content: { multipart/form-data: { schema: { type: object, properties: { file: { type: string, format: binary }, note: { type: string } } } } } }
`
  it('builds requests, folders by tag, variables and auth from a YAML spec', () => {
    const { collection: c } = asCollection(spec)
    expect(c.name).toBe('Pet Store')
    expect(c.auth?.type).toBe('bearer')
    expect(c.variables?.map((v) => [v.key, v.value])).toEqual([['baseUrl', 'https://api.pets.io/v2'], ['token', ''], ['petId', '7']])
    const byName = Object.fromEntries(c.requests.map((r) => [r.name, r]))
    expect(byName['List pets'].url).toBe('{{baseUrl}}/pets')
    expect(byName['List pets'].params[0]).toMatchObject({ key: 'limit', enabled: false }) // optional → disabled
    expect(byName['List pets'].headers[0]).toMatchObject({ key: 'X-Trace', enabled: true }) // required → enabled
    expect(byName.Delete_pet ?? byName['Delete pet']).toMatchObject({ method: 'DELETE', url: '{{baseUrl}}/pets/{{petId}}', folder: ['pets'] })
    expect(byName.createPet.bodyType).toBe('json')
    expect(JSON.parse(byName.createPet.body)).toMatchObject({ name: 'Rex', tags: ['string'] })
    expect(byName['POST /upload'].multipart?.map((f) => [f.key, f.type])).toEqual([['file', 'file'], ['note', 'text']])
  })
  it('samples schemas without looping on recursive $refs', () => {
    const doc = { components: { schemas: { A: { type: 'object', properties: { b: { $ref: '#/components/schemas/B' } } }, B: { type: 'object', properties: { a: { $ref: '#/components/schemas/A' } } } } } }
    expect(() => sampleFromSchema(doc, { $ref: '#/components/schemas/A' })).not.toThrow()
  })
  it('requires paths', () => {
    expect(() => parseImportFile('openapi: 3.0.0\ninfo: {title: x, version: 1}')).toThrow(/no paths/i)
  })
})

describe('folders', () => {
  it('builds a nested tree, also from legacy "Folder / Request" names', () => {
    const reqs = [newDraft({ name: 'Auth / Login' }), newDraft({ name: 'Auth / OAuth / Token' }), newDraft({ name: 'Users / List' }), newDraft({ name: 'Ping' })]
    const lines: string[] = []
    const walk = (n: FolderNode, d: number): void => { for (const f of n.folders) { lines.push(`${' '.repeat(d)}📁${f.name}`); walk(f, d + 1) } for (const r of n.requests) lines.push(`${' '.repeat(d)}${titleOf(r)}`) }
    walk(buildTree(reqs), 0)
    expect(lines).toEqual(['📁Auth', ' 📁OAuth', '  Token', ' Login', '📁Users', ' List', 'Ping'])
    expect(folderOf(reqs[1])).toEqual(['Auth', 'OAuth'])
  })
})

describe('documentation generator', () => {
  const login = newDraft({ id: 'r1', name: 'Login', method: 'POST', url: '{{base}}/login', folder: ['Auth'], bodyType: 'json', body: '{"p":"<script>alert(1)</script>"}', headers: [kv('Authorization', 'Bearer literal-secret'), kv('X-Trace', '{{trace}}')], auth: auth({ type: 'bearer', token: 'literal-secret-token' }) })
  const me = newDraft({ id: 'r2', name: 'Me <b>x</b>', url: '{{base}}/me', auth: auth({ type: 'oauth2', oauth: { ...emptyOAuth(), clientSecret: 'oauth-secret', accessToken: 'live-token' } }) })
  const col = { id: 'c', name: 'Shop', requests: [login, me], auth: auth({ type: 'basic', username: 'u', password: 'collection-pass' }), variables: [kv('base', 'https://x.io'), kv('apiKey', 'AK-123')] }

  it('never prints secrets (Markdown or HTML)', () => {
    for (const out of [collectionToMarkdown(col), collectionToHtml(col)])
      for (const secret of ['literal-secret', 'collection-pass', 'oauth-secret', 'live-token', 'AK-123']) expect(out).not.toContain(secret)
  })
  it('keeps variable references and non-secret variable values', () => {
    const md = collectionToMarkdown(col)
    expect(md).toContain('{{trace}}')
    expect(md).toContain('https://x.io')
  })
  it('escapes HTML so request content cannot inject markup', () => {
    const html = collectionToHtml(col)
    expect(html).not.toContain('<script>alert')
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).toContain('Me &lt;b&gt;x&lt;/b&gt;')
  })
  it('resolves a request without throwing when docs are built from drafts', () => {
    expect(() => buildResolved(login, { trace: 'on' })).not.toThrow()
  })
})
