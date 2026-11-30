import { dump } from 'js-yaml'
import type { Auth, Collection, Example, RequestDraft } from '@/types/workspace'
import { stripQuery } from './build'
import { buildTree, folderDescription, folderOf, titleOf } from './folders'

/**
 * Collection → OpenAPI 3.0 document (and a Swagger UI page).
 * Derived entirely from what the collection already knows: URLs, params, headers, bodies, auth, saved example
 * responses and status assertions. Secret values (tokens, passwords, keys) are never included.
 */

type J = Record<string, unknown>
export interface OpenApiResult { spec: J; warnings: string[] }
export interface OpenApiOptions { /** Variables used to resolve a leading {{baseUrl}} etc. (collection vars + active environment). */ vars?: Record<string, string>; version?: string; description?: string }

const SKIP_HEADERS = new Set(['authorization', 'content-type', 'accept', 'content-length', 'host', 'user-agent'])
const VAR = /\{\{\s*([\w.-]+)\s*\}\}/g
const HAS_VAR = (s: string) => s.includes('{{')

// ---- schema inference ---------------------------------------------------------------------------------------

export function inferSchema(v: unknown, depth = 0): J {
  if (v === null) return { nullable: true }
  if (Array.isArray(v)) return { type: 'array', items: v.length && depth < 8 ? inferSchema(v[0], depth + 1) : {} }
  switch (typeof v) {
    case 'string': return /^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:?\d{2})?$/.test(v) ? { type: 'string', format: 'date-time' }
      : /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? { type: 'string', format: 'uuid' } : { type: 'string' }
    case 'number': return { type: Number.isInteger(v) ? 'integer' : 'number' }
    case 'boolean': return { type: 'boolean' }
    case 'object': {
      if (depth >= 8) return { type: 'object' }
      const props: J = {}
      for (const [k, x] of Object.entries(v as J)) props[k] = inferSchema(x, depth + 1)
      const keys = Object.keys(props)
      return keys.length ? { type: 'object', properties: props, required: keys } : { type: 'object' }
    }
    default: return {}
  }
}

const tryJson = (s: string): { ok: true; value: unknown } | { ok: false } => { try { return { ok: true, value: JSON.parse(s) } } catch { return { ok: false } } }
const identName = (s: string) => s.replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '') || 'param'

// ---- servers and paths ---------------------------------------------------------------------------------------

interface Split { server: string; path: string }

/** Splits a request URL into server + path. `{{var}}` is resolved when known, otherwise exposed as a server variable. */
export function splitUrl(rawUrl: string, vars: Record<string, string>): Split {
  const url = stripQuery(rawUrl.trim())
  const lead = url.match(/^\{\{\s*([\w.-]+)\s*\}\}/)
  let server = '', rest = url
  if (lead) {
    const val = vars[lead[1]]
    rest = url.slice(lead[0].length)
    server = val && /^https?:\/\//i.test(val) ? val.replace(/\/+$/, '') : `{${identName(lead[1])}}`
  } else {
    const m = url.match(/^(https?:\/\/[^/?#]+)(.*)$/i)
    if (m) { server = m[1]; rest = m[2] }
  }
  server = server.replace(VAR, (_, n: string) => (vars[n] ? vars[n] : `{${identName(n)}}`))
  // a server taken from a variable may itself carry a path prefix (https://x.test/v1): keep it on the server
  const path = ('/' + rest.replace(/^\/+/, '')).replace(VAR, (_, n: string) => `{${identName(n)}}`).replace(/\/:([A-Za-z_][\w-]*)/g, (_, n: string) => `/{${n}}`)
  return { server, path: path === '/' ? '/' : path.replace(/\/+$/, '') }
}

const serverVars = (url: string): J | undefined => {
  const names = [...url.matchAll(/\{(\w[\w.-]*)\}/g)].map((m) => m[1])
  if (!names.length) return undefined
  return Object.fromEntries([...new Set(names)].map((n) => [n, { default: n.toLowerCase().includes('url') || n.toLowerCase().includes('host') ? 'https://api.example.com' : n }]))
}

// ---- security ------------------------------------------------------------------------------------------------

interface Scheme { name: string; def: J; scopes: string[] }

function schemeOf(a: Auth | undefined): Scheme | null {
  if (!a) return null
  switch (a.type) {
    case 'bearer': return { name: 'bearerAuth', def: { type: 'http', scheme: 'bearer' }, scopes: [] }
    case 'basic': return { name: 'basicAuth', def: { type: 'http', scheme: 'basic' }, scopes: [] }
    case 'digest': return { name: 'digestAuth', def: { type: 'http', scheme: 'digest' }, scopes: [] }
    case 'apikey': return a.keyName ? { name: `apiKey_${identName(a.keyName)}`, def: { type: 'apiKey', in: 'header', name: a.keyName }, scopes: [] } : null
    case 'awsv4': return { name: 'awsSigV4', def: { type: 'apiKey', in: 'header', name: 'Authorization', 'x-amazon-apigateway-authtype': 'awsSigv4', description: 'AWS Signature Version 4' }, scopes: [] }
    case 'oauth2': {
      const o = a.oauth; if (!o) return null
      const scopeList = o.scope.split(/\s+/).filter(Boolean)
      const scopes = Object.fromEntries(scopeList.map((s) => [s, '']))
      const flows: J = o.grant === 'client_credentials' ? { clientCredentials: { tokenUrl: o.tokenUrl, scopes } }
        : o.grant === 'password' ? { password: { tokenUrl: o.tokenUrl, scopes } }
        : { authorizationCode: { authorizationUrl: o.authUrl, tokenUrl: o.tokenUrl, scopes } }
      return { name: `oauth2_${o.grant}`, def: { type: 'oauth2', flows }, scopes: scopeList }
    }
    default: return null
  }
}

// ---- operations ----------------------------------------------------------------------------------------------

const METHODS = new Set(['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'])

function responsesOf(r: RequestDraft, sse: boolean): J {
  const out: J = {}
  const byStatus = new Map<number, Example[]>()
  for (const e of r.examples ?? []) byStatus.set(e.status, [...(byStatus.get(e.status) ?? []), e])
  for (const [status, list] of byStatus) {
    const e = list[0]
    const ct = (e.headers.find((h) => h.name.toLowerCase() === 'content-type')?.value ?? '').split(';')[0].trim()
    const parsed = tryJson(e.body)
    const mime = ct || (parsed.ok ? 'application/json' : 'text/plain')
    const entry: J = { description: e.statusText || `Status ${status}` }
    if (e.body) {
      entry.content = { [mime]: parsed.ok && mime.includes('json')
        ? { schema: inferSchema(parsed.value), example: parsed.value }
        : { schema: { type: 'string' }, example: e.body.length > 4000 ? e.body.slice(0, 4000) + '…' : e.body } }
    }
    out[String(status)] = entry
  }
  if (!Object.keys(out).length) {
    // no saved example: use status assertions ("status equals 201"), else a generic 200
    for (const t of r.tests ?? []) if (t.enabled && t.source === 'status' && t.op === 'equals' && /^[1-5]\d\d$/.test(t.value.trim())) out[t.value.trim()] = { description: `Expected status ${t.value.trim()}` }
  }
  if (!Object.keys(out).length) out['200'] = sse ? { description: 'Server-Sent Events stream', content: { 'text/event-stream': { schema: { type: 'string' } } } } : { description: 'Successful response' }
  return out
}

function bodyOf(r: RequestDraft, warn: (m: string) => void): J | undefined {
  switch (r.bodyType) {
    case 'json': {
      if (!r.body.trim()) return undefined
      const p = tryJson(r.body)
      if (p.ok) return { content: { 'application/json': { schema: inferSchema(p.value), example: p.value } } }
      warn(`“${titleOf(r)}”: JSON body contains variables, so no schema could be inferred.`)
      return { content: { 'application/json': { schema: { type: 'object' }, example: r.body } } }
    }
    case 'text': return r.body ? { content: { 'text/plain': { schema: { type: 'string' }, example: r.body } } } : undefined
    case 'xml': return r.body ? { content: { 'application/xml': { schema: { type: 'string' }, example: r.body } } } : undefined
    case 'html': return r.body ? { content: { 'text/html': { schema: { type: 'string' }, example: r.body } } } : undefined
    case 'urlencoded': {
      const rows = r.form.filter((f) => f.enabled && f.key)
      if (!rows.length) return undefined
      return { content: { 'application/x-www-form-urlencoded': { schema: { type: 'object', properties: Object.fromEntries(rows.map((f) => [f.key, { type: 'string', example: f.value }])) } } } }
    }
    case 'formdata': {
      const rows = (r.multipart ?? []).filter((f) => f.enabled && f.key)
      if (!rows.length) return undefined
      return { content: { 'multipart/form-data': { schema: { type: 'object', properties: Object.fromEntries(rows.map((f) => [f.key, f.type === 'file' ? { type: 'string', format: 'binary' } : { type: 'string', example: f.value }])) } } } }
    }
    default: return undefined
  }
}

export function collectionToOpenApi(c: Collection, opts: OpenApiOptions = {}): OpenApiResult {
  const vars = opts.vars ?? {}
  const warnings: string[] = []
  const warn = (m: string) => { if (!warnings.includes(m)) warnings.push(m) }
  const paths: Record<string, Record<string, J>> = {}
  const schemes = new Map<string, J>()
  const servers = new Map<string, number>()
  const tagOrder: string[] = []
  const tagDocs: Record<string, string> = {}
  const opIds = new Set<string>()
  let skipped = 0

  const rootScheme = c.auth && c.auth.type !== 'inherit' ? schemeOf(c.auth) : null
  if (rootScheme) schemes.set(rootScheme.name, rootScheme.def)

  // folder order, so the document follows the collection's own ordering
  const ordered: RequestDraft[] = []
  const walk = (n: ReturnType<typeof buildTree>) => { ordered.push(...n.requests); n.folders.forEach(walk) }
  walk(buildTree(c.requests))

  for (const r of ordered) {
    if (r.kind === 'ws') { skipped++; continue }
    const sse = r.kind === 'sse'
    const method = (sse ? 'get' : r.method).toLowerCase()
    if (!METHODS.has(method)) { warn(`“${titleOf(r)}”: method ${r.method} isn't part of OpenAPI and was skipped.`); continue }
    if (!r.url.trim()) { warn(`“${titleOf(r)}” has no URL and was skipped.`); continue }

    const { server, path } = splitUrl(r.url, vars)
    if (server) servers.set(server, (servers.get(server) ?? 0) + 1)
    const item = (paths[path] ??= {})
    if (item[method]) { warn(`“${titleOf(r)}” has the same method and path as “${(item[method] as { summary?: string }).summary}”; only the first is documented.`); continue }

    const params: J[] = []
    for (const m of path.matchAll(/\{([^}]+)\}/g)) params.push({ name: m[1], in: 'path', required: true, schema: { type: 'string' }, ...(vars[m[1]] ? { example: vars[m[1]] } : {}) })
    for (const p of r.params.filter((q) => q.enabled && q.key)) params.push({ name: p.key, in: 'query', required: false, schema: { type: 'string' }, ...(p.value && !HAS_VAR(p.value) ? { example: p.value } : {}) })
    const authHeader = r.auth.type === 'apikey' ? r.auth.keyName.toLowerCase() : ''
    for (const h of r.headers.filter((x) => x.enabled && x.key && !SKIP_HEADERS.has(x.key.toLowerCase()) && x.key.toLowerCase() !== authHeader)) {
      params.push({ name: h.key, in: 'header', required: false, schema: { type: 'string' }, ...(h.value && !HAS_VAR(h.value) ? { example: h.value } : {}) })
      }

    const tag = folderOf(r).join(' / ')
    if (tag && !tagOrder.includes(tag)) { tagOrder.push(tag); tagDocs[tag] = folderDescription(c, folderOf(r)) }
    const base = titleOf(r).replace(/[^A-Za-z0-9]+(.)?/g, (_, ch: string) => (ch ? ch.toUpperCase() : '')).replace(/^./, (x) => x.toLowerCase()) || method
    let opId = base, n = 2
    while (opIds.has(opId)) opId = `${base}${n++}`
    opIds.add(opId)

    const op: J = { operationId: opId, summary: titleOf(r), ...(r.description?.trim() ? { description: r.description.trim() } : {}) }
    if (tag) op.tags = [tag]
    if (params.length) op.parameters = params
    const body = method === 'get' || method === 'head' ? undefined : bodyOf(r, warn)
    if (body) op.requestBody = body

    const eff = r.auth.type === 'inherit' ? c.auth : r.auth
    const s = eff && eff.type !== 'inherit' ? schemeOf(eff) : null
    if (s) schemes.set(s.name, s.def)
    if (s && (!rootScheme || rootScheme.name !== s.name)) op.security = [{ [s.name]: s.scopes }]
    else if (!s && rootScheme && r.auth.type === 'none') op.security = []
    op.responses = responsesOf(r, sse)
    item[method] = op
  }

  if (skipped) warn(`${skipped} WebSocket request${skipped === 1 ? '' : 's'} skipped (OpenAPI 3.0 has no WebSocket support).`)
  if (Object.values(paths).every((p) => !Object.keys(p).length)) warn('No documentable HTTP requests were found in this collection.')

  const sorted = [...servers.entries()].sort((a, b) => b[1] - a[1]).map(([url]) => url)
  const spec: J = {
    openapi: '3.0.3',
    info: { title: c.name, version: opts.version ?? '1.0.0', ...((opts.description ?? c.description)?.trim() ? { description: (opts.description ?? c.description)!.trim() } : {}), 'x-generated-by': 'Inspectman' },
    ...(sorted.length ? { servers: sorted.map((url) => ({ url, ...(serverVars(url) ? { variables: serverVars(url) } : {}) })) } : {}),
    ...(tagOrder.length ? { tags: tagOrder.map((name) => ({ name, ...(tagDocs[name] ? { description: tagDocs[name] } : {}) })) } : {}),
    paths,
    ...(schemes.size ? { components: { securitySchemes: Object.fromEntries(schemes) } } : {}),
    ...(rootScheme ? { security: [{ [rootScheme.name]: rootScheme.scopes }] } : {}),
  }
  return { spec, warnings }
}

export const toJson = (spec: J) => JSON.stringify(spec, null, 2) + '\n'
export const toYaml = (spec: J) => dump(spec, { noRefs: true, lineWidth: -1, sortKeys: false })

export const SWAGGER_UI_VERSION = '5.17.14'

/** Standalone page that renders the spec with Swagger UI (assets from jsDelivr; needs internet when opened). */
export function toSwaggerHtml(spec: J): string {
  const title = String((spec.info as { title?: string })?.title ?? 'API').replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]!)
  const json = JSON.stringify(spec).replace(/</g, '\\u003c').replace(new RegExp(String.fromCharCode(0x2028), 'g'), '\\u2028').replace(new RegExp(String.fromCharCode(0x2029), 'g'), '\\u2029')
  const cdn = `https://cdn.jsdelivr.net/npm/swagger-ui-dist@${SWAGGER_UI_VERSION}`
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} — API docs</title>
<link rel="stylesheet" href="${cdn}/swagger-ui.css">
<style>body{margin:0}.topbar{display:none}</style>
</head>
<body>
<div id="ui"></div>
<script src="${cdn}/swagger-ui-bundle.js"></script>
<script>
  window.onload = function () {
    SwaggerUIBundle({ spec: ${json}, dom_id: '#ui', deepLinking: true, docExpansion: 'list', tryItOutEnabled: false })
  }
</script>
<noscript>Swagger UI needs JavaScript. The OpenAPI document is embedded in this page's source.</noscript>
</body>
</html>
`
}
