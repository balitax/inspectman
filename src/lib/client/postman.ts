import { uid } from '@/lib/utils'
import { tryParseJson } from '@/lib/formatting'
import type { HttpMethod } from '@/types/request'
import type { Auth, Collection, Environment, KV, RequestDraft } from '@/types/workspace'
import { emptyOAuth } from '@/lib/auth/oauth'
import { emptyAuth, kv, newDraft } from './build'

/* eslint-disable @typescript-eslint/no-explicit-any */
type J = any

export type PostmanImport =
  | { kind: 'collection'; collection: Collection; warnings: string[] }
  | { kind: 'environment'; environment: Environment }

const METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'])
/** Postman descriptions are a string or `{ content, type }`. */
const descOf = (v: unknown): string => (typeof v === 'string' ? v : v && typeof v === 'object' ? String((v as J).content ?? '') : '').trim()
const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v))

/** Postman stores many things as [{key, value}] lists (auth params, variables). */
const param = (list: J, key: string): string => str((Array.isArray(list) ? list : []).find((p: J) => p?.key === key)?.value)
const toKV = (list: J): KV[] => (Array.isArray(list) ? list : []).filter((x: J) => x && (x.key ?? '') !== '').map((x: J) => kv(str(x.key), str(x.value), !x.disabled))

function parseAuth(a: J): { auth: Auth; queryParam?: KV } | undefined {
  if (!a || !a.type) return undefined
  const auth = emptyAuth()
  switch (a.type) {
    case 'noauth': return { auth }
    case 'bearer': return { auth: { ...auth, type: 'bearer', token: param(a.bearer, 'token') } }
    case 'basic': return { auth: { ...auth, type: 'basic', username: param(a.basic, 'username'), password: param(a.basic, 'password') } }
    case 'apikey': {
      const name = param(a.apikey, 'key'), value = param(a.apikey, 'value')
      if (param(a.apikey, 'in') === 'query') return { auth, queryParam: kv(name, value) }
      return { auth: { ...auth, type: 'apikey', keyName: name, keyValue: value } }
    }
    case 'digest': return { auth: { ...auth, type: 'digest', username: param(a.digest, 'username'), password: param(a.digest, 'password') } }
    case 'awsv4': return { auth: { ...auth, type: 'awsv4', aws: { accessKey: param(a.awsv4, 'accessKey'), secretKey: param(a.awsv4, 'secretKey'), sessionToken: param(a.awsv4, 'sessionToken'), region: param(a.awsv4, 'region') || 'us-east-1', service: param(a.awsv4, 'service') || 'execute-api' } } }
    case 'oauth2': {
      const g = param(a.oauth2, 'grant_type') || 'authorization_code'
      const grant = g === 'client_credentials' ? 'client_credentials' : g === 'password_credentials' ? 'password' : g.startsWith('authorization_code') ? 'authorization_code' : undefined
      if (!grant) return undefined // implicit etc.
      return { auth: { ...auth, type: 'oauth2', oauth: {
        ...emptyOAuth(), grant, usePkce: g === 'authorization_code_with_pkce', tokenUrl: param(a.oauth2, 'accessTokenUrl'), authUrl: param(a.oauth2, 'authUrl'),
        clientId: param(a.oauth2, 'clientId'), clientSecret: param(a.oauth2, 'clientSecret'), scope: param(a.oauth2, 'scope'), username: param(a.oauth2, 'username'), password: param(a.oauth2, 'password'),
        clientAuth: param(a.oauth2, 'client_authentication') === 'body' ? 'body' : 'header', headerPrefix: param(a.oauth2, 'headerPrefix') || 'Bearer', accessToken: param(a.oauth2, 'accessToken'),
      } } }
    }
    default: return undefined // hawk, ntlm… not supported
  }
}

function buildUrl(url: J): { url: string; params: KV[] } {
  if (typeof url === 'string') return { url, params: [] }
  if (!url) return { url: '', params: [] }
  const params = toKV(url.query)
  if (typeof url.raw === 'string') return { url: url.raw, params }
  const host = Array.isArray(url.host) ? url.host.join('.') : str(url.host)
  const path = Array.isArray(url.path) ? url.path.join('/') : str(url.path)
  const port = url.port ? `:${url.port}` : ''
  const q = params.filter((p) => p.enabled).map((p) => `${p.key}=${p.value}`).join('&')
  return { url: `${url.protocol ? `${url.protocol}://` : ''}${host}${port}${path ? `/${path}` : ''}${q ? `?${q}` : ''}`, params }
}

function convertRequest(name: string, folder: string[], item: J, inherited: Auth | undefined, warn: (m: string) => void, fs: FolderScripts, found: { n: number }): RequestDraft {
  const req = typeof item.request === 'string' ? { url: item.request, method: 'GET' } : item.request ?? {}
  const method = str(req.method || 'GET').toUpperCase()
  const { url, params } = buildUrl(req.url)
  const description = descOf(item.request?.description) || descOf(item.description)
  const draft = newDraft({
    name, folder, ...(description ? { description } : {}), method: (METHODS.has(method) ? method : 'GET') as HttpMethod, url, params,
    headers: toKV(Array.isArray(req.header) ? req.header : []),
  })

  const body = req.body
  if (body?.mode === 'raw') {
    const raw = str(body.raw)
    const lang = body.options?.raw?.language
    draft.bodyType = lang === 'xml' ? 'xml' : lang === 'html' ? 'html' : lang === 'json' || tryParseJson(raw).ok ? 'json' : 'text'
    draft.body = raw
  } else if (body?.mode === 'urlencoded') {
    draft.bodyType = 'urlencoded'
    draft.form = toKV(body.urlencoded)
  } else if (body?.mode === 'formdata') {
    const rows: J[] = Array.isArray(body.formdata) ? body.formdata : []
    draft.bodyType = 'formdata'
    draft.multipart = rows.filter((f) => f?.key).map((f) => f.type === 'file'
      ? { ...kv(str(f.key), '', !f.disabled), type: 'file' as const, fileName: str(Array.isArray(f.src) ? f.src[0] : f.src).split(/[\\/]/).pop() || undefined }
      : { ...kv(str(f.key), str(f.value), !f.disabled), type: 'text' as const })
    if (rows.some((f) => f?.type === 'file')) warn(`“${name}”: file fields need to be re-selected in the Body tab`)
  } else if (body?.mode === 'graphql') {
    let variables: unknown = {}
    const v = tryParseJson(str(body.graphql?.variables)); if (v.ok) variables = v.value
    draft.bodyType = 'json'
    draft.body = JSON.stringify({ query: str(body.graphql?.query), variables }, null, 2)
  } else if (body?.mode === 'file') warn(`“${name}”: file body not supported`)

  const own = parseAuth(req.auth)
  if (req.auth?.type && !own) warn(`“${name}”: ${req.auth.type} auth not supported`)
  if (own) {
    draft.auth = own.auth
    if (own.queryParam) draft.params = [...draft.params, own.queryParam]
  } else if (req.auth?.type === undefined) {
    // No auth of its own: use the folder's if any, otherwise inherit from the collection.
    draft.auth = inherited ?? { ...emptyAuth(), type: 'inherit' }
  }
  const pre = mergeScripts([...fs.pre, scriptOf(item.event, 'prerequest')])
  const test = mergeScripts([...fs.test, scriptOf(item.event, 'test')])
  if (pre) { draft.preScript = pre; found.n++ }
  if (test) { draft.testScript = test; found.n++ }
  return draft
}

function walk(items: J[], path: string[], inherited: Auth | undefined, out: RequestDraft[], warn: (m: string) => void, fs: FolderScripts, found: { n: number }, folders: Record<string, { description?: string }> = {}) {
  for (const it of items) {
    if (!it || typeof it !== 'object') continue
    const name = str(it.name) || 'Untitled'
    if (Array.isArray(it.item)) {
      const pre = scriptOf(it.event, 'prerequest'), test = scriptOf(it.event, 'test')
      const fd = descOf(it.description)
      if (fd) folders[[...path, name].join('/')] = { description: fd }
      walk(it.item, [...path, name], parseAuth(it.auth)?.auth ?? inherited, out, warn, { pre: pre ? [...fs.pre, pre] : fs.pre, test: test ? [...fs.test, test] : fs.test }, found, folders)
    } else out.push(convertRequest(name, path, it, inherited, warn, fs, found))
  }
}

/** Postman stores scripts as `event: [{ listen, script: { exec: string[] } }]`. */
function scriptOf(events: J, listen: 'prerequest' | 'test'): string {
  const e = (Array.isArray(events) ? events : []).find((x: J) => x?.listen === listen && !x?.disabled)
  const exec = e?.script?.exec
  return (Array.isArray(exec) ? exec.join('\n') : str(exec)).trim()
}
/** Several scripts (folder scripts + the request's own) become separate `{ }` blocks so their `const`s don't collide. */
const mergeScripts = (parts: string[]) => { const p = parts.filter(Boolean); return p.length > 1 ? p.map((x) => `{\n${x}\n}`).join('\n') : p[0] ?? '' }

interface FolderScripts { pre: string[]; test: string[] }

const dedupe = (list: string[]) => [...new Set(list)]

/** Parses a Postman Collection v2.x or Postman Environment export. Throws a readable Error on anything else. */
export function parsePostman(json: unknown): PostmanImport {
  const j = json as J
  if (!j || typeof j !== 'object') throw new Error('Not a Postman file: expected a JSON object')

  if (Array.isArray(j.values) && (j._postman_variable_scope || j.name)) {
    return { kind: 'environment', environment: { id: uid('env'), name: str(j.name) || 'Imported environment', vars: (j.values as J[]).filter((v) => v?.key).map((v) => kv(str(v.key), str(v.value), v.enabled !== false)) } }
  }

  if (!j.info || !Array.isArray(j.item)) throw new Error('Unsupported file. Import a Postman Collection (v2.0/v2.1) or Environment, or an OpenAPI 3 / Swagger 2 spec (JSON or YAML).')
  const schema = str(j.info.schema)
  if (schema && !/v2\.[01]/.test(schema)) throw new Error(`Unsupported collection schema (${schema}). Please export as Collection v2.1.`)

  const warnings: string[] = []
  const requests: RequestDraft[] = []
  const found = { n: 0 }
  const folderDocs: Record<string, { description?: string }> = {}
  walk(j.item, [], undefined, requests, (m) => warnings.push(m), { pre: [], test: [] }, found, folderDocs)
  if (!requests.length) throw new Error('This collection contains no requests.')

  const name = str(j.info.name) || 'Imported collection'
  const variables = Array.isArray(j.variable) ? j.variable.filter((v: J) => v?.key).map((v: J) => kv(str(v.key), str(v.value ?? v.initial ?? ''), !v.disabled)) : []
  const colAuth = parseAuth(j.auth)
  if (j.auth?.type && !colAuth) warnings.push(`Collection auth (${j.auth.type}) not supported`)
  const preScript = scriptOf(j.event, 'prerequest'), testScript = scriptOf(j.event, 'test')
  const hasScripts = found.n > 0 || !!preScript || !!testScript
  if (hasScripts) warnings.unshift('Scripts were imported but are OFF — read them, then enable in the collection’s Settings (folder scripts are merged into each request)')
  return {
    kind: 'collection',
    collection: { id: uid('col'), name, requests, ...(descOf(j.info.description) ? { description: descOf(j.info.description) } : {}), ...(Object.keys(folderDocs).length ? { folders: folderDocs } : {}), auth: colAuth?.auth, variables: variables.length ? variables : undefined, preScript: preScript || undefined, testScript: testScript || undefined, scriptsEnabled: hasScripts ? false : undefined },
    warnings: dedupe(warnings),
  }
}
