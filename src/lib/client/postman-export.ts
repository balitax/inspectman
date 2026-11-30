import { uid } from '@/lib/utils'
import type { Auth, Collection, Environment, KV, RequestDraft } from '@/types/workspace'
import { stripQuery } from './build'
import { buildTree, titleOf, type FolderNode } from './folders'

/* eslint-disable @typescript-eslint/no-explicit-any */
type J = any

const SCHEMA = 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'
const kvOut = (rows: KV[]) => rows.filter((r) => r.key).map((r) => ({ key: r.key, value: r.value, ...(r.enabled ? {} : { disabled: true }) }))

function authOut(a: Auth): J {
  switch (a.type) {
    case 'none': return { type: 'noauth' }
    case 'bearer': return { type: 'bearer', bearer: [{ key: 'token', value: a.token, type: 'string' }] }
    case 'basic': return { type: 'basic', basic: [{ key: 'username', value: a.username, type: 'string' }, { key: 'password', value: a.password, type: 'string' }] }
    case 'apikey': return { type: 'apikey', apikey: [{ key: 'key', value: a.keyName, type: 'string' }, { key: 'value', value: a.keyValue, type: 'string' }, { key: 'in', value: 'header', type: 'string' }] }
    default: return undefined // inherit → omit
  }
}

function urlOut(d: RequestDraft): J {
  const raw = d.url
  const m = stripQuery(raw).match(/^(?:([a-z][a-z0-9+.-]*):\/\/)?([^/]*)(\/.*)?$/i)
  return {
    raw,
    ...(m?.[1] ? { protocol: m[1] } : {}),
    host: (m?.[2] ?? '').split('.'),
    path: (m?.[3] ?? '').split('/').filter(Boolean),
    query: kvOut(d.params),
  }
}

function bodyOut(d: RequestDraft): J {
  switch (d.bodyType) {
    case 'json': case 'text': case 'xml': case 'html':
      return { mode: 'raw', raw: d.body, options: { raw: { language: d.bodyType } } }
    case 'urlencoded': return { mode: 'urlencoded', urlencoded: kvOut(d.form) }
    case 'formdata': return { mode: 'formdata', formdata: (d.multipart ?? []).filter((r) => r.key).map((r) => (r.type === 'file' ? { key: r.key, type: 'file', src: r.fileName ?? '' } : { key: r.key, value: r.value, type: 'text' })).map((x, i) => ({ ...x, ...((d.multipart ?? []).filter((r) => r.key)[i].enabled ? {} : { disabled: true }) })) }
    default: return undefined
  }
}

const eventsOut = (pre?: string, test?: string): J[] => [
  ...(pre?.trim() ? [{ listen: 'prerequest', script: { type: 'text/javascript', exec: pre.split('\n') } }] : []),
  ...(test?.trim() ? [{ listen: 'test', script: { type: 'text/javascript', exec: test.split('\n') } }] : []),
]

function itemOut(d: RequestDraft): J {
  const auth = authOut(d.auth)
  return {
    name: titleOf(d) || d.url || 'Untitled',
    ...(d.preScript?.trim() || d.testScript?.trim() ? { event: eventsOut(d.preScript, d.testScript) } : {}),
    request: { method: d.method, header: kvOut(d.headers), body: bodyOut(d), url: urlOut(d), ...(auth ? { auth } : {}) },
    response: (d.examples ?? []).map((e) => ({ name: e.name, status: e.statusText, code: e.status, header: e.headers.map((h) => ({ key: h.name, value: h.value })), body: e.body, originalRequest: undefined })),
  }
}

function tree(node: FolderNode): J[] {
  return [...node.folders.map((f) => ({ name: f.name, item: tree(f) })), ...node.requests.map(itemOut)]
}

/** Collection → Postman Collection v2.1 JSON (re-importable in Postman). */
export function toPostmanCollection(c: Collection): J {
  const auth = c.auth ? authOut(c.auth) : undefined
  return {
    info: { _postman_id: uid('pm'), name: c.name, schema: SCHEMA },
    item: tree(buildTree(c.requests)),
    ...(auth ? { auth } : {}),
    ...(c.preScript?.trim() || c.testScript?.trim() ? { event: eventsOut(c.preScript, c.testScript) } : {}),
    ...(c.variables?.length ? { variable: c.variables.filter((v) => v.key).map((v) => ({ key: v.key, value: v.value, ...(v.enabled ? {} : { disabled: true }) })) } : {}),
  }
}

export const toPostmanEnvironment = (e: Environment): J => ({
  id: uid('pm'), name: e.name, _postman_variable_scope: 'environment', _postman_exported_using: 'Inspectman',
  values: e.vars.filter((v) => v.key).map((v) => ({ key: v.key, value: v.value, type: 'default', enabled: v.enabled })),
})
