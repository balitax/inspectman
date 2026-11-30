import { uid } from '@/lib/utils'
import type { HttpMethod } from '@/types/request'
import type { Auth, Collection, KV, RequestDraft } from '@/types/workspace'
import { emptyAuth, kv, newDraft, withParams } from './build'

/* eslint-disable @typescript-eslint/no-explicit-any */
type J = any

const METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'] as const

/** Follows local $refs (#/components/…, #/definitions/…). Unknown/remote refs resolve to {}. */
function deref(doc: J, node: J, depth = 0): J {
  if (!node || typeof node !== 'object' || depth > 8) return node
  if (typeof node.$ref === 'string') {
    const target = node.$ref.replace(/^#\//, '').split('/').reduce((o: J, k: string) => o?.[k.replace(/~1/g, '/').replace(/~0/g, '~')], doc)
    return deref(doc, target ?? {}, depth + 1)
  }
  return node
}

/** Builds an example value from a JSON schema (uses example/default/enum first). */
export function sampleFromSchema(doc: J, schemaIn: J, depth = 0, seen: string[] = []): unknown {
  const schema = deref(doc, schemaIn)
  if (!schema || typeof schema !== 'object' || depth > 6) return null
  if (schema.example !== undefined) return schema.example
  if (schema.default !== undefined) return schema.default
  if (Array.isArray(schema.enum) && schema.enum.length) return schema.enum[0]
  if (schemaIn?.$ref) { if (seen.includes(schemaIn.$ref)) return null; seen = [...seen, schemaIn.$ref] }
  if (Array.isArray(schema.allOf)) return Object.assign({}, ...schema.allOf.map((s: J) => { const v = sampleFromSchema(doc, s, depth + 1, seen); return v && typeof v === 'object' && !Array.isArray(v) ? v : {} }))
  if (Array.isArray(schema.oneOf) && schema.oneOf.length) return sampleFromSchema(doc, schema.oneOf[0], depth + 1, seen)
  if (Array.isArray(schema.anyOf) && schema.anyOf.length) return sampleFromSchema(doc, schema.anyOf[0], depth + 1, seen)
  const type = schema.type ?? (schema.properties ? 'object' : undefined)
  switch (type) {
    case 'object': return Object.fromEntries(Object.entries(schema.properties ?? {}).map(([k, v]) => [k, sampleFromSchema(doc, v, depth + 1, seen)]))
    case 'array': return [sampleFromSchema(doc, schema.items, depth + 1, seen)]
    case 'integer': return 0
    case 'number': return 0
    case 'boolean': return false
    case 'string':
      return schema.format === 'date-time' ? '2024-01-01T00:00:00Z' : schema.format === 'date' ? '2024-01-01' : schema.format === 'email' ? 'user@example.com' : schema.format === 'uuid' ? '00000000-0000-4000-8000-000000000000' : 'string'
    default: return null
  }
}

const scalar = (v: unknown) => (v === undefined || v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v))

function authFromSecurity(doc: J, warnings: string[]): { auth?: Auth; vars: KV[] } {
  const reqs: J[] = Array.isArray(doc.security) ? doc.security : []
  const name = reqs.length ? Object.keys(reqs[0])[0] : undefined
  if (!name) return { vars: [] }
  const s = deref(doc, (doc.components?.securitySchemes ?? doc.securityDefinitions ?? {})[name])
  if (!s) return { vars: [] }
  if ((s.type === 'http' && s.scheme === 'bearer') || (s.type === 'oauth2') || s.type === 'openIdConnect') {
    if (s.type !== 'http') warnings.push(`${s.type} security — set up as a Bearer token (${'{{token}}'})`)
    return { auth: { ...emptyAuth(), type: 'bearer', token: '{{token}}' }, vars: [kv('token', '')] }
  }
  if (s.type === 'http' && s.scheme === 'basic') return { auth: { ...emptyAuth(), type: 'basic', username: '{{username}}', password: '{{password}}' }, vars: [kv('username', ''), kv('password', '')] }
  if (s.type === 'basic') return { auth: { ...emptyAuth(), type: 'basic', username: '{{username}}', password: '{{password}}' }, vars: [kv('username', ''), kv('password', '')] }
  if (s.type === 'apiKey' && s.in === 'header') return { auth: { ...emptyAuth(), type: 'apikey', keyName: s.name, keyValue: '{{apiKey}}' }, vars: [kv('apiKey', '')] }
  warnings.push(`Security scheme “${name}” (${s.type}${s.in ? ` in ${s.in}` : ''}) not supported`)
  return { vars: [] }
}

/** OpenAPI 3.x / Swagger 2.0 → collection (one folder per tag, one request per operation). */
export function parseOpenApi(doc: J): { collection: Collection; warnings: string[] } {
  const warnings: string[] = []
  const v2 = !!doc.swagger
  if (!doc.paths || typeof doc.paths !== 'object') throw new Error('This OpenAPI document has no paths.')

  let baseUrl = ''
  if (v2) baseUrl = `${(doc.schemes ?? ['https'])[0]}://${doc.host ?? 'localhost'}${doc.basePath ?? ''}`
  else if (doc.servers?.[0]?.url) {
    baseUrl = String(doc.servers[0].url).replace(/\{(\w+)\}/g, (_, k) => scalar(doc.servers[0].variables?.[k]?.default ?? `{${k}}`))
    if (baseUrl.startsWith('/')) warnings.push('Server URL is relative — set the baseUrl variable to a full URL')
  } else { baseUrl = 'http://localhost'; warnings.push('No servers defined — baseUrl defaults to http://localhost') }

  const variables: KV[] = [kv('baseUrl', baseUrl.replace(/\/$/, ''))]
  const addVar = (k: string, v = '') => { if (!variables.some((x) => x.key === k)) variables.push(kv(k, v)) }
  const sec = authFromSecurity(doc, warnings)
  for (const v of sec.vars) addVar(v.key, v.value)

  const requests: RequestDraft[] = []
  for (const [path, itemIn] of Object.entries<J>(doc.paths)) {
    const item = deref(doc, itemIn)
    for (const m of METHODS) {
      const op = deref(doc, item?.[m])
      if (!op) continue
      const params: J[] = [...(item.parameters ?? []), ...(op.parameters ?? [])].map((p) => deref(doc, p))
      const pathParams = params.filter((p) => p.in === 'path')
      for (const p of pathParams) addVar(p.name, scalar(p.example ?? p.default ?? p.schema?.example ?? ''))

      const query: KV[] = params.filter((p) => p.in === 'query').map((p) => kv(p.name, scalar(p.example ?? p.default ?? p.schema?.example ?? p.schema?.default ?? ''), !!p.required))
      const headers: KV[] = params.filter((p) => p.in === 'header').map((p) => kv(p.name, scalar(p.example ?? p.default ?? p.schema?.example ?? ''), !!p.required))

      const d = newDraft({
        name: op.summary || op.operationId || `${m.toUpperCase()} ${path}`,
        ...(typeof op.description === 'string' && op.description.trim() ? { description: op.description.trim() } : {}),
        method: m.toUpperCase() as HttpMethod,
        params: query,
        headers,
        folder: op.tags?.[0] ? [String(op.tags[0])] : [],
        auth: { ...emptyAuth(), type: 'inherit' },
      })
      d.url = withParams(`{{baseUrl}}${path.replace(/\{(\w+)\}/g, '{{$1}}')}`, query)

      // request body
      const content: J = v2 ? undefined : deref(doc, op.requestBody)?.content
      if (content) {
        const pick = (re: RegExp) => Object.entries<J>(content).find(([ct]) => re.test(ct))
        const json = pick(/json/i), form = pick(/x-www-form-urlencoded/i), multi = pick(/multipart/i), xml = pick(/xml/i), text = pick(/text\//i)
        if (json) { d.bodyType = 'json'; d.body = JSON.stringify(json[1].example ?? sampleFromSchema(doc, json[1].schema), null, 2) }
        else if (form || multi) {
          const schema = deref(doc, (form ?? multi)![1].schema)
          const props = Object.entries<J>(schema?.properties ?? {})
          if (form) { d.bodyType = 'urlencoded'; d.form = props.map(([k, v]) => kv(k, scalar(sampleFromSchema(doc, v)))) }
          else { d.bodyType = 'formdata'; d.multipart = props.map(([k, v]) => (deref(doc, v)?.format === 'binary' ? { ...kv(k, ''), type: 'file' as const } : { ...kv(k, scalar(sampleFromSchema(doc, v))), type: 'text' as const })) }
        } else if (xml) { d.bodyType = 'xml'; d.body = scalar(xml[1].example ?? '') }
        else if (text) { d.bodyType = 'text'; d.body = scalar(text[1].example ?? '') }
      } else if (v2) {
        const bodyParam = params.find((p) => p.in === 'body')
        const formParams = params.filter((p) => p.in === 'formData')
        if (bodyParam) { d.bodyType = 'json'; d.body = JSON.stringify(sampleFromSchema(doc, bodyParam.schema), null, 2) }
        else if (formParams.length) { d.bodyType = 'formdata'; d.multipart = formParams.map((p) => (p.type === 'file' ? { ...kv(p.name, ''), type: 'file' as const } : { ...kv(p.name, scalar(p.default ?? '')), type: 'text' as const })) }
      }
      requests.push(d)
    }
  }
  if (!requests.length) throw new Error('No operations found in this OpenAPI document.')
  return {
    collection: { id: uid('col'), name: doc.info?.title || 'Imported API', requests, ...(typeof doc.info?.description === 'string' && doc.info.description.trim() ? { description: doc.info.description.trim() } : {}), ...(Object.keys(Object.fromEntries((Array.isArray(doc.tags) ? doc.tags : []).filter((t: J) => t?.name && typeof t.description === 'string' && t.description.trim()).map((t: J) => [String(t.name), { description: t.description.trim() }]))).length ? { folders: Object.fromEntries((Array.isArray(doc.tags) ? doc.tags : []).filter((t: J) => t?.name && typeof t.description === 'string' && t.description.trim()).map((t: J) => [String(t.name), { description: t.description.trim() }])) } : {}), auth: sec.auth, variables },
    warnings,
  }
}
