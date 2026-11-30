import { describe, expect, it } from 'vitest'
import { load } from 'js-yaml'
import { kv } from '@/lib/client/build'
import { parseOpenApi } from '@/lib/client/openapi'
import { collectionToOpenApi, inferSchema, splitUrl, toJson, toSwaggerHtml, toYaml } from '@/lib/client/openapi-export'
import type { Collection, RequestDraft } from '@/types/workspace'
import { auth, draft } from '../helpers'

const req = (p: Partial<RequestDraft>): RequestDraft => ({ ...draft(), auth: auth({ type: 'inherit' }), ...p })
const vars = { baseUrl: 'https://api.example.com/v1', userId: '42' }

const col = (): Collection => ({
  id: 'c1', name: 'Shop API', auth: auth({ type: 'bearer', token: 'SUPER-SECRET' }),
  requests: [
    req({ id: 'r1', name: 'List users', method: 'GET', url: '{{baseUrl}}/users?limit=10&q=', params: [kv('limit', '10'), kv('q', '')], headers: [kv('X-Trace', 'abc'), kv('Authorization', 'Bearer SUPER-SECRET'), kv('Content-Type', 'application/json')], folder: ['Users'],
      examples: [{ id: 'e', name: 'ok', status: 200, statusText: 'OK', headers: [{ name: 'content-type', value: 'application/json; charset=utf-8' }], body: '{"items":[{"id":1,"name":"Ann","created":"2024-01-02T03:04:05Z"}],"total":1}', savedAt: 0 }] }),
    req({ id: 'r2', name: 'Get user', method: 'GET', url: '{{baseUrl}}/users/{{userId}}', folder: ['Users'] }),
    req({ id: 'r3', name: 'Create user', method: 'POST', url: '{{baseUrl}}/users', bodyType: 'json', body: '{"name":"Ann","age":30,"tags":["a"],"active":true,"meta":null}', folder: ['Users'], tests: [{ id: 't', enabled: true, source: 'status', target: '', op: 'equals', value: '201' }] }),
    req({ id: 'r4', name: 'Public ping', method: 'GET', url: '{{baseUrl}}/ping', auth: auth({ type: 'none' }) }),
    req({ id: 'r5', name: 'Upload', method: 'POST', url: '{{baseUrl}}/files/:fileId', bodyType: 'formdata', multipart: [{ ...kv('file', ''), type: 'file' }, kv('note', 'hi')] }),
    req({ id: 'r6', name: 'Socket', kind: 'ws', url: 'wss://x.test/ws' }),
    req({ id: 'r7', name: 'Events', kind: 'sse', url: '{{baseUrl}}/events' }),
  ],
})

describe('splitUrl', () => {
  it('resolves a known leading variable, or exposes it as a server variable', () => {
    expect(splitUrl('{{baseUrl}}/a/b?x=1', vars)).toEqual({ server: 'https://api.example.com/v1', path: '/a/b' })
    expect(splitUrl('{{host}}/a', {})).toEqual({ server: '{host}', path: '/a' })
    expect(splitUrl('https://x.test:8080/a/{{id}}/c/', {})).toEqual({ server: 'https://x.test:8080', path: '/a/{id}/c' })
    expect(splitUrl('https://x.test/users/:id', {}).path).toBe('/users/{id}')
    expect(splitUrl('/relative', {})).toEqual({ server: '', path: '/relative' })
  })
})

describe('inferSchema', () => {
  it('infers types, formats and nesting', () => {
    expect(inferSchema({ a: 1, b: 1.5, c: 's', d: true, e: null, f: [{ x: 1 }], g: '2024-01-02T03:04:05Z', h: '123e4567-e89b-12d3-a456-426614174000' })).toEqual({
      type: 'object', required: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'],
      properties: { a: { type: 'integer' }, b: { type: 'number' }, c: { type: 'string' }, d: { type: 'boolean' }, e: { nullable: true }, f: { type: 'array', items: { type: 'object', properties: { x: { type: 'integer' } }, required: ['x'] } }, g: { type: 'string', format: 'date-time' }, h: { type: 'string', format: 'uuid' } },
    })
    expect(inferSchema([])).toEqual({ type: 'array', items: {} })
  })
})

describe('collectionToOpenApi', () => {
  const { spec, warnings } = collectionToOpenApi(col(), { vars })
  const paths = spec.paths as Record<string, Record<string, any>>

  it('builds info, servers, tags and paths', () => {
    expect(spec.openapi).toBe('3.0.3')
    expect((spec.info as any).title).toBe('Shop API')
    expect(spec.servers).toEqual([{ url: 'https://api.example.com/v1' }])
    expect((spec.tags as any[]).map((t) => t.name)).toEqual(['Users'])
    expect(Object.keys(paths).sort()).toEqual(['/events', '/files/{fileId}', '/ping', '/users', '/users/{userId}'])
  })

  it('maps params and headers, leaving auth/content headers to security and body', () => {
    const list = paths['/users'].get
    expect(list.operationId).toBe('listUsers')
    expect(list.tags).toEqual(['Users'])
    expect(list.parameters.map((p: any) => [p.in, p.name])).toEqual([['query', 'limit'], ['query', 'q'], ['header', 'X-Trace']])
    expect(list.parameters[0].example).toBe('10')
    expect(paths['/users/{userId}'].get.parameters).toEqual([{ name: 'userId', in: 'path', required: true, schema: { type: 'string' }, example: '42' }])
  })

  it('uses saved examples for responses and status assertions as fallback', () => {
    const ok = paths['/users'].get.responses['200']
    expect(ok.description).toBe('OK')
    expect(ok.content['application/json'].schema.properties.total).toEqual({ type: 'integer' })
    expect(ok.content['application/json'].example.total).toBe(1)
    expect(Object.keys(paths['/users'].post.responses)).toEqual(['201'])
    expect(Object.keys(paths['/ping'].get.responses)).toEqual(['200'])
  })

  it('infers request bodies', () => {
    const body = paths['/users'].post.requestBody.content['application/json']
    expect(body.schema.properties.age).toEqual({ type: 'integer' })
    expect(body.schema.properties.meta).toEqual({ nullable: true })
    const mp = paths['/files/{fileId}'].post.requestBody.content['multipart/form-data'].schema.properties
    expect(mp.file).toEqual({ type: 'string', format: 'binary' })
    expect(mp.note.example).toBe('hi')
  })

  it('security: collection auth is global, “no auth” requests opt out, secrets never leak', () => {
    expect(spec.security).toEqual([{ bearerAuth: [] }])
    expect((spec.components as any).securitySchemes.bearerAuth).toEqual({ type: 'http', scheme: 'bearer' })
    expect(paths['/ping'].get.security).toEqual([])
    expect(paths['/users'].get.security).toBeUndefined()
    expect(toJson(spec)).not.toContain('SUPER-SECRET')
    expect(toYaml(spec)).not.toContain('SUPER-SECRET')
  })

  it('handles SSE, skips WebSocket, and reports it', () => {
    expect(paths['/events'].get.responses['200'].content['text/event-stream']).toBeDefined()
    expect(warnings.join('\n')).toMatch(/1 WebSocket request skipped/)
  })

  it('per-request auth overrides and oauth2/apikey schemes', () => {
    const c: Collection = { id: 'x', name: 'X', requests: [
      req({ name: 'A', url: 'https://x.test/a', auth: auth({ type: 'apikey', keyName: 'X-Key', keyValue: 'SECRET' }), headers: [kv('X-Key', 'SECRET')] }),
      req({ name: 'B', url: 'https://x.test/b', auth: { ...auth({ type: 'oauth2' }), oauth: { grant: 'client_credentials', tokenUrl: 'https://x.test/token', authUrl: '', clientId: 'id', clientSecret: 'SECRET', scope: 'read write', username: '', password: '', usePkce: false, clientAuth: 'header', headerPrefix: 'Bearer', accessToken: 'SECRET', refreshToken: '' } } }),
    ] }
    const { spec: s } = collectionToOpenApi(c)
    const p = s.paths as any
    expect(p['/a'].get.security).toEqual([{ 'apiKey_X-Key': [] }])
    expect(p['/a'].get.parameters).toBeUndefined()                       // the key header is covered by security
    expect(p['/b'].get.security).toEqual([{ oauth2_client_credentials: ['read', 'write'] }])
    expect((s.components as any).securitySchemes.oauth2_client_credentials.flows.clientCredentials).toEqual({ tokenUrl: 'https://x.test/token', scopes: { read: '', write: '' } })
    expect(JSON.stringify(s)).not.toContain('SECRET"')
  })

  it('reports duplicates and variable-laden bodies; dedupes operationIds', () => {
    const c: Collection = { id: 'x', name: 'X', requests: [
      req({ name: 'Get thing', url: 'https://x.test/t' }), req({ name: 'Get thing', url: 'https://x.test/t' }),
      req({ name: 'Get thing', method: 'DELETE', url: 'https://x.test/t' }),
      req({ name: 'Post', method: 'POST', url: 'https://x.test/p', bodyType: 'json', body: '{"a": {{n}}}' }),
    ] }
    const r = collectionToOpenApi(c)
    expect(r.warnings.join('\n')).toMatch(/same method and path/)
    expect(r.warnings.join('\n')).toMatch(/contains variables/)
    const ids = Object.values(r.spec.paths as any).flatMap((p: any) => Object.values(p).map((o: any) => o.operationId))
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('YAML equals JSON, and our own importer can read the result back', () => {
    expect(load(toYaml(spec))).toEqual(JSON.parse(toJson(spec)))
    const back = parseOpenApi(JSON.parse(toJson(spec)))
    expect(back.collection.requests.length).toBe(6)
    expect(back.collection.requests.map((r) => r.method).sort()).toEqual(['GET', 'GET', 'GET', 'GET', 'POST', 'POST'])
  })

  it('swagger page embeds the spec safely', () => {
    const html = toSwaggerHtml({ openapi: '3.0.3', info: { title: 'A </script><b>', version: '1' }, paths: {} })
    expect(html).toContain('swagger-ui-bundle.js')
    expect(html).not.toContain('</script><b>')
    expect(html).toContain('A &lt;/script&gt;&lt;b&gt; — API docs')
  })
})
