import { uid } from '@/lib/utils'
import type { Assertion, Auth, Collection, Environment, Example, Extraction, KV, RequestDraft } from '@/types/workspace'
import { newDraft } from '@/lib/client/build'

/**
 * "Collection as files": a Git-friendly on-disk layout.
 *
 *   <collection>/
 *     inspectman.collection.json        collection metadata, auth, variables, scripts
 *     <folder>/<request>.request.json   one request per file
 *   environments/<name>.env.json        environment variable names (values omitted by default)
 *
 * Output is deterministic (sorted keys, no random ids, 2-space JSON + trailing newline) so diffs only show real changes.
 */

export const FORMAT_VERSION = 1
export const COLLECTION_FILE = 'inspectman.collection.json'
export const REQUEST_SUFFIX = '.request.json'
export const ENV_SUFFIX = '.env.json'

export type Files = Record<string, string>

type Json = null | boolean | number | string | Json[] | { [k: string]: Json }

/** Recursively sorts keys and drops `undefined`, so equal data always serializes to equal text. */
function canonical(v: unknown): Json {
  if (Array.isArray(v)) return v.map(canonical)
  if (v && typeof v === 'object') {
    const out: Record<string, Json> = {}
    for (const k of Object.keys(v as object).sort()) {
      const val = (v as Record<string, unknown>)[k]
      if (val !== undefined) out[k] = canonical(val)
    }
    return out
  }
  return (v ?? null) as Json
}
export const stable = (v: unknown) => JSON.stringify(canonical(v), null, 2) + '\n'

/** Filesystem-safe slug; never empty. */
export function slug(name: string): string {
  const s = name.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60)
  return s || 'untitled'
}

// ---- secrets ----------------------------------------------------------------

/** Auth with every secret blanked. Structure (type, key names, URLs, scopes) is kept so teammates see how auth is set up. */
export function redactAuth(a: Auth): Auth {
  const out: Auth = { ...a, token: '', password: '', keyValue: '' }
  if (a.aws) out.aws = { ...a.aws, accessKey: '', secretKey: '', sessionToken: '' }
  if (a.oauth) out.oauth = { ...a.oauth, clientSecret: '', password: '', accessToken: '', refreshToken: '', expiresAt: undefined }
  return out
}

const SECRET_KEYS = ['token', 'password', 'keyValue'] as const
/** Fills blanked secrets in `incoming` from `local` (same request/collection), so a pull never wipes your tokens. */
export function restoreAuthSecrets(incoming: Auth, local?: Auth): Auth {
  if (!local) return incoming
  const out: Auth = { ...incoming }
  for (const k of SECRET_KEYS) if (!out[k] && local[k] && local.type === out.type) out[k] = local[k]
  if (out.aws && local.aws) {
    const aws = { ...out.aws }
    for (const k of ['accessKey', 'secretKey', 'sessionToken'] as const) if (!aws[k]) aws[k] = local.aws[k]
    out.aws = aws
  }
  if (out.oauth && local.oauth) {
    const o = { ...out.oauth }
    for (const k of ['clientSecret', 'password', 'accessToken', 'refreshToken'] as const) if (!o[k]) o[k] = local.oauth[k]
    if (o.expiresAt === undefined) o.expiresAt = local.oauth.expiresAt
    out.oauth = o
  }
  return out
}

// ---- ids and rows -----------------------------------------------------------

const stripKv = (rows?: KV[]) => rows?.map(({ id: _id, fileId: _f, ...r }) => r)
const stripId = <T extends { id: string }>(rows?: T[]) => rows?.map(({ id: _id, ...r }) => r)
const withKv = (rows?: Omit<KV, 'id'>[]): KV[] => (rows ?? []).map((r) => ({ ...r, id: uid('kv') }))

// ---- write ------------------------------------------------------------------

export interface ToFilesOptions {
  /** Directory prefix, e.g. "api" -> "api/inspectman.collection.json". Default: none. */
  dir?: string
  /** Keep auth secrets (default false). */
  includeSecrets?: boolean
}

const join = (...p: string[]) => p.filter(Boolean).join('/')

export function collectionToFiles(c: Collection, opts: ToFilesOptions = {}): Files {
  const files: Files = {}
  const secret = (a: Auth) => (opts.includeSecrets ? a : redactAuth(a))
  const dir = opts.dir ?? ''

  files[join(dir, COLLECTION_FILE)] = stable({
    format: FORMAT_VERSION,
    id: c.id,
    name: c.name,
    description: c.description || undefined,
    folders: c.folders && Object.keys(c.folders).length ? c.folders : undefined,
    auth: c.auth ? secret(c.auth) : undefined,
    variables: stripKv(c.variables),
    preScript: c.preScript || undefined,
    testScript: c.testScript || undefined,
    scriptsEnabled: c.scriptsEnabled,
  })

  const used = new Set<string>()
  c.requests.forEach((r, i) => {
    const folder = r.folder ?? []
    const base = join(dir, ...folder.map(slug), slug(r.name))
    let path = base + REQUEST_SUFFIX
    for (let n = 2; used.has(path); n++) path = `${base}-${n}${REQUEST_SUFFIX}`
    used.add(path)
    const { id, name, folder: _folder, auth, params, headers, form, multipart, tests, extract, examples, ...rest } = r
    files[path] = stable({
      ...rest,
      id, name,
      folder: folder.length ? folder : undefined,
      seq: i,
      auth: secret(auth),
      params: stripKv(params),
      headers: stripKv(headers),
      form: stripKv(form),
      multipart: stripKv(multipart),
      tests: stripId(tests),
      extract: stripId(extract),
      examples: stripId(examples),
    })
  })
  return files
}

export interface EnvFilesOptions { dir?: string; includeValues?: boolean }

export function environmentsToFiles(envs: Environment[], opts: EnvFilesOptions = {}): Files {
  const files: Files = {}
  const used = new Set<string>()
  for (const e of envs) {
    const base = join(opts.dir ?? 'environments', slug(e.name))
    let path = base + ENV_SUFFIX
    for (let n = 2; used.has(path); n++) path = `${base}-${n}${ENV_SUFFIX}`
    used.add(path)
    files[path] = stable({
      format: FORMAT_VERSION,
      id: e.id,
      name: e.name,
      vars: e.vars.map(({ id: _id, fileId: _f, ...v }) => (opts.includeValues ? v : { ...v, value: '' })),
    })
  }
  return files
}

// ---- read -------------------------------------------------------------------

export class FormatError extends Error {}

function parse(path: string, text: string): Record<string, unknown> {
  try {
    const v = JSON.parse(text)
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('not an object')
    return v as Record<string, unknown>
  } catch (e) {
    throw new FormatError(`${path}: invalid JSON${e instanceof Error ? ` (${e.message})` : ''}`)
  }
}

function checkVersion(path: string, o: Record<string, unknown>) {
  if (typeof o.format === 'number' && o.format > FORMAT_VERSION) throw new FormatError(`${path}: written by a newer Inspectman (format ${o.format}). Update the app first.`)
}

/** Collection roots (directories holding a collection file) found in a flat file map. */
export function findCollectionDirs(files: Files): string[] {
  return Object.keys(files).filter((p) => p === COLLECTION_FILE || p.endsWith('/' + COLLECTION_FILE)).map((p) => p.slice(0, -COLLECTION_FILE.length).replace(/\/$/, '')).sort()
}

export function filesToCollection(files: Files, dir = ''): Collection {
  const prefix = dir ? dir.replace(/\/$/, '') + '/' : ''
  const metaPath = prefix + COLLECTION_FILE
  if (files[metaPath] === undefined) throw new FormatError(`No ${COLLECTION_FILE} found${dir ? ` in “${dir}”` : ''}.`)
  const meta = parse(metaPath, files[metaPath])
  checkVersion(metaPath, meta)

  const nested = findCollectionDirs(files).filter((d) => d && d !== dir && d.startsWith(prefix))
  const reqs: { seq: number; path: string; draft: RequestDraft }[] = []
  for (const path of Object.keys(files).sort()) {
    if (!path.startsWith(prefix) || !path.endsWith(REQUEST_SUFFIX)) continue
    // Don't swallow a nested collection's requests.
    const rel = path.slice(prefix.length)
    if (nested.some((d) => path.startsWith(d + '/'))) continue
    const o = parse(path, files[path])
    checkVersion(path, o)
    const base = newDraft()
    const { seq, folder, params, headers, form, multipart, tests, extract, examples, auth, ...rest } = o as Record<string, unknown>
    const draft: RequestDraft = {
      ...base,
      ...(rest as Partial<RequestDraft>),
      id: typeof rest.id === 'string' ? rest.id : uid('req'),
      name: typeof rest.name === 'string' ? rest.name : rel.replace(REQUEST_SUFFIX, ''),
      auth: { ...base.auth, ...(auth as Partial<Auth>) },
      params: withKv(params as KV[]), headers: withKv(headers as KV[]), form: withKv(form as KV[]),
      folder: Array.isArray(folder) ? (folder as string[]) : undefined,
    }
    if (multipart) draft.multipart = withKv(multipart as KV[])
    if (tests) draft.tests = (tests as Omit<Assertion, 'id'>[]).map((t) => ({ ...t, id: uid('as') }))
    if (extract) draft.extract = (extract as Omit<Extraction, 'id'>[]).map((t) => ({ ...t, id: uid('ex') }))
    if (examples) draft.examples = (examples as Omit<Example, 'id'>[]).map((t) => ({ ...t, id: uid('exm') }))
    reqs.push({ seq: typeof seq === 'number' ? seq : Number.MAX_SAFE_INTEGER, path, draft })
  }
  reqs.sort((a, b) => a.seq - b.seq || a.path.localeCompare(b.path))

  const c: Collection = {
    id: typeof meta.id === 'string' ? meta.id : uid('col'),
    name: typeof meta.name === 'string' ? meta.name : (dir.split('/').pop() || 'Collection'),
    requests: reqs.map((r) => r.draft),
  }
  if (meta.auth) c.auth = { ...newDraft().auth, ...(meta.auth as Partial<Auth>) }
  if (typeof meta.description === 'string') c.description = meta.description
  if (meta.folders && typeof meta.folders === 'object') c.folders = meta.folders as Collection['folders']
  if (meta.variables) c.variables = withKv(meta.variables as KV[])
  if (typeof meta.preScript === 'string') c.preScript = meta.preScript
  if (typeof meta.testScript === 'string') c.testScript = meta.testScript
  if (typeof meta.scriptsEnabled === 'boolean') c.scriptsEnabled = meta.scriptsEnabled
  return c
}

export function filesToEnvironments(files: Files): Environment[] {
  return Object.keys(files).sort().filter((p) => p.endsWith(ENV_SUFFIX)).map((path) => {
    const o = parse(path, files[path])
    checkVersion(path, o)
    return { id: typeof o.id === 'string' ? o.id : uid('env'), name: typeof o.name === 'string' ? o.name : path.split('/').pop()!.replace(ENV_SUFFIX, ''), vars: withKv(o.vars as KV[]) }
  })
}

// ---- pull: merge with local state --------------------------------------------

/** Re-applies local secrets (auth, env values) onto a freshly read collection, matched by id. */
export function mergeLocalSecrets(incoming: Collection, local?: Collection): Collection {
  if (!local) return incoming
  const byId = new Map(local.requests.map((r) => [r.id, r]))
  return {
    ...incoming,
    auth: incoming.auth ? restoreAuthSecrets(incoming.auth, local.auth) : incoming.auth,
    requests: incoming.requests.map((r) => ({ ...r, auth: restoreAuthSecrets(r.auth, byId.get(r.id)?.auth) })),
  }
}

/** Fills blank values of an incoming environment from the local one, matched by variable name. */
export function mergeLocalEnvValues(incoming: Environment, local?: Environment): Environment {
  if (!local) return incoming
  const vals = new Map(local.vars.map((v) => [v.key, v.value]))
  return { ...incoming, vars: incoming.vars.map((v) => (v.value === '' && vals.has(v.key) ? { ...v, value: vals.get(v.key)! } : v)) }
}
