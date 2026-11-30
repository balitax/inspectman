import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { defaultCollections, defaultEnvironments } from '@/data/default-workspace'
import { evaluateAssertions, extractValue } from '@/lib/client/assertions'
import { acquireTokenSilently, canFetchSilently, tokenNeedsRefresh } from '@/lib/auth/oauth'
import { buildResolved, kv, newDraft, parseQuery } from '@/lib/client/build'
import { executeRequest, SendError } from '@/lib/client/send'
import { diffVars, getScriptBackend, runScripts, type ScriptContext, type ScriptHost, type ScriptResult } from '@/lib/script/engine'
import { tryParseJson } from '@/lib/formatting'
import { explainUrlVariables, resolveVars, unresolvedVars } from '@/lib/client/vars'
import { folderKey, folderOf, isInFolder, titleOf } from '@/lib/client/folders'
import { uid } from '@/lib/utils'
import type { HttpRequest } from '@/types/request'
import type { Auth, Collection, Environment, Extracted, Extraction, KV, RequestDraft, ResponseState, Tab, TestResult } from '@/types/workspace'
import { consoleLog } from './console-store'
import { useMockStore } from './mock-store'
import { useSettingsStore } from './settings-store'
import { useRequestStore } from './request-store'
import { toast } from './toast-store'

const controllers = new Map<string, AbortController>()

interface WorkspaceState {
  collections: Collection[]
  environments: Environment[]
  /** Global variables (lowest precedence). pm.globals reads/writes these. */
  globals: KV[]
  setGlobals: (vars: KV[]) => void
  activeEnvId: string | null
  tabs: Tab[]
  activeTabId: string | null
  /** Not persisted */
  responses: Record<string, ResponseState>
  /** Persisted pointer to each tab's last response, so it can be restored from History after a reload */
  lastResponses: Record<string, { requestId: string; tests: TestResult[]; extracted: Extracted[] }>

  // tabs
  openDraft: (draft: RequestDraft, collectionId?: string) => string
  openSaved: (collectionId: string, requestId: string) => void
  newTab: (kind?: RequestDraft['kind']) => string
  closeTab: (id: string) => void
  setActiveTab: (id: string) => void
  updateDraft: (id: string, patch: Partial<RequestDraft>) => void
  /** Update a request's auth without marking the tab as having unsaved changes (e.g. a refreshed OAuth token). */
  setDraftAuthSilently: (id: string, auth: Auth) => void
  // collections
  saveTab: (id: string, collectionId: string, name?: string) => void
  createCollection: (name: string) => Collection
  addCollection: (c: Collection) => void
  addEnvironmentFull: (e: Environment) => void
  /** Replaces a collection's content (e.g. after pulling from a folder); open, unedited tabs follow the new content. */
  replaceCollection: (c: Collection) => void
  /** Adds or updates an environment by id (names only are merged: existing values are kept when the incoming value is blank). */
  upsertEnvironment: (e: Environment) => void
  renameCollection: (id: string, name: string) => void
  deleteCollection: (id: string) => void
  addRequestTo: (collectionId: string, folder?: string[], kind?: RequestDraft['kind']) => void
  updateCollection: (id: string, patch: Partial<Pick<Collection, 'name' | 'auth' | 'variables' | 'preScript' | 'testScript' | 'scriptsEnabled' | 'description' | 'folders'>>) => void
  duplicateRequest: (collectionId: string, requestId: string) => void
  moveRequest: (fromCollectionId: string, requestId: string, toCollectionId: string, folder: string[]) => void
  renameFolder: (collectionId: string, path: string[], name: string) => void
  importRequests: (collectionId: string, rs: RequestDraft[]) => void
  deleteFolder: (collectionId: string, path: string[]) => void
  setFolderDescription: (collectionId: string, path: string[], description: string) => void
  restoreRequests: (collectionId: string, rs: RequestDraft[]) => void
  deleteRequest: (collectionId: string, requestId: string) => void
  restoreCollection: (c: Collection) => void
  restoreRequest: (collectionId: string, r: RequestDraft) => void
  // environments
  addEnvironment: () => string
  updateEnvironment: (id: string, patch: Partial<Environment>) => void
  deleteEnvironment: (id: string) => void
  setActiveEnv: (id: string | null) => void
  // sending
  send: (tabId: string) => Promise<void>
  cancel: (tabId: string) => void
}

export const activeVars = (s: Pick<WorkspaceState, 'environments' | 'activeEnvId'>): Record<string, string> => {
  const env = s.environments.find((e) => e.id === s.activeEnvId)
  return Object.fromEntries((env?.vars ?? []).filter((v) => v.enabled && v.key).map((v) => [v.key, v.value]))
}

export const collectionVars = (c?: Collection): Record<string, string> =>
  Object.fromEntries((c?.variables ?? []).filter((v: KV) => v.enabled && v.key).map((v: KV) => [v.key, v.value]))

/** Variables (environment wins over collection) and inherited auth for a request living in `collectionId`. */
export function requestContext(s: Pick<WorkspaceState, 'environments' | 'activeEnvId' | 'collections'> & { globals?: KV[] }, collectionId?: string): { vars: Record<string, string>; auth?: Auth } {
  const col = s.collections.find((c) => c.id === collectionId)
  return { vars: { ...kvRecord(s.globals), ...collectionVars(col), ...activeVars(s) }, auth: col?.auth }
}

export interface RunOutcome {
  request?: HttpRequest
  error?: string
  errorKind?: 'variables' | 'script'
  tests: TestResult[]
  extracted: Extracted[]
  warnings: string[]
  /** Set by pm.setNextRequest(): the name of the request to run next, or null to stop */
  nextRequest?: { name: string | null }
}

let warnedAsm = false
const noteBackend = () => {
  if (warnedAsm || getScriptBackend() !== 'asmjs') return
  warnedAsm = true
  consoleLog({ level: 'info', title: 'Scripts are running on the JavaScript fallback engine because WebAssembly is blocked here (slower). If this is the Chrome extension, run `npm run build` and reload it at chrome://extensions to use the WebAssembly engine.' })
}

const nonEmpty = (s?: string): s is string => !!s && s.trim().length > 0
const RAW = ['json', 'text', 'xml', 'html']
const METHODS_OK = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']

function envRecord(st: Pick<WorkspaceState, 'environments' | 'activeEnvId'>): Record<string, string> { return activeVars(st) }
const kvRecord = (rows?: KV[]) => Object.fromEntries((rows ?? []).filter((v) => v.enabled && v.key).map((v) => [v.key, v.value]))

/** Applies variable changes made by a script to the environment / collection / globals. */
function applyScriptVars(res: ScriptResult, before: { env: Record<string, string>; col: Record<string, string>; glb: Record<string, string> }, collectionId: string | undefined, log: (l: 'info' | 'warn', t: string) => void) {
  const apply = (rows: KV[] | undefined, d: ReturnType<typeof diffVars>): KV[] => {
    let out = (rows ?? []).filter((r) => !d.unset.includes(r.key))
    for (const [k, v] of Object.entries(d.set)) out = out.some((r) => r.key === k) ? out.map((r) => (r.key === k ? { ...r, value: v, enabled: true } : r)) : [...out, kv(k, v)]
    return out
  }
  const st = useWorkspaceStore.getState()
  const env = diffVars(before.env, res.environment)
  if (env.changed) {
    if (st.activeEnvId) st.updateEnvironment(st.activeEnvId, { vars: apply(st.environments.find((e) => e.id === st.activeEnvId)?.vars, env) })
    else log('warn', 'pm.environment changes were not saved — no environment is active')
  }
  const col = diffVars(before.col, res.collectionVariables)
  if (col.changed) {
    if (collectionId && st.collections.some((c) => c.id === collectionId)) st.updateCollection(collectionId, { variables: apply(st.collections.find((c) => c.id === collectionId)?.variables, col) })
    else log('warn', 'pm.collectionVariables changes were not saved — this request is not in a collection')
  }
  const glb = diffVars(before.glb, res.globals)
  if (glb.changed) st.setGlobals(apply(st.globals, glb))
}

/**
 * The single place a request is actually executed: pre-request script, variable/auth resolution, send (or mock),
 * History + Console logging, assertions, saved variables and the test script. Used by Send and the Collection Runner.
 */
export async function runDraft(d0: RequestDraft, collectionId: string | undefined, opts: { signal?: AbortSignal; extraVars?: Record<string, string>; iteration?: { index: number; count: number } } = {}): Promise<RunOutcome> {
  const stNow = useWorkspaceStore.getState()
  const col = stNow.collections.find((c) => c.id === collectionId)
  const title = titleOf(d0) || d0.url || 'request'
  const log = (level: 'info' | 'warn' | 'error', text: string) => consoleLog({ level, title: text })
  const scriptLog = (logs: ScriptResult['logs']) => logs.forEach((l) => log(l.level === 'error' ? 'error' : l.level === 'warn' ? 'warn' : 'info', `[${title}] ${l.text}`))

  const scriptsOn = col?.scriptsEnabled !== false
  const preBlocks = scriptsOn ? [col?.preScript, d0.preScript].filter(nonEmpty) : []
  const testBlocks = scriptsOn ? [col?.testScript, d0.testScript].filter(nonEmpty) : []
  if (!scriptsOn && [col?.preScript, col?.testScript, d0.preScript, d0.testScript].some(nonEmpty)) log('warn', `Scripts are disabled for the “${col?.name}” collection — review them and enable in Collection settings to run them`)

  const scriptCtx = (event: 'prerequest' | 'test', d: RequestDraft, response?: HttpRequest): { ctx: ScriptContext; before: { env: Record<string, string>; col: Record<string, string>; glb: Record<string, string> } } => {
    const s = useWorkspaceStore.getState()
    const before = { env: envRecord(s), col: kvRecord(s.collections.find((c) => c.id === collectionId)?.variables), glb: kvRecord(s.globals) }
    const isRaw = RAW.includes(d.bodyType)
    return {
      before,
      ctx: {
        event, environment: { ...before.env }, collectionVariables: { ...before.col }, globals: { ...before.glb }, iterationData: { ...(opts.extraVars ?? {}) },
        request: { method: d.method, url: d.url, name: title, id: d.id, headers: d.headers.filter((h) => h.enabled && h.key).map((h) => ({ key: h.key, value: h.value })), body: { mode: isRaw ? 'raw' : d.bodyType === 'none' ? 'none' : d.bodyType, raw: isRaw ? d.body : '' } },
        response: response ? { code: response.status, status: response.statusText, headers: response.responseHeaders.map((h) => ({ key: h.name, value: h.value })), body: response.responseBody ?? '', responseTime: response.duration, size: response.size } : undefined,
        info: { iteration: (opts.iteration?.index ?? 0) + 1, iterationCount: opts.iteration?.count ?? 1 },
      },
    }
  }

  // pm.sendRequest: the sandbox has no network of its own — requests go through here, so they are logged, capped and cancellable.
  let sendCount = 0
  const scriptHost: ScriptHost = {
    sendRequest: async (r) => {
      if (++sendCount > 20) throw new Error('pm.sendRequest limit reached (20 per script run)')
      const res = await executeRequest({ method: r.method as RequestDraft['method'], url: r.url, headers: r.headers, body: r.body, timeoutMs: r.timeoutMs ?? 15_000 }, useMockStore.getState().rules, opts.signal, { sendCookies: useSettingsStore.getState().sendCookies })
      useRequestStore.getState().addMany([res])
      consoleLog({ level: 'request', title: `[${title}] pm.sendRequest ${res.method} ${res.url}`, request: res })
      return { code: res.status, status: res.statusText, headers: res.responseHeaders.map((h) => ({ key: h.name, value: h.value })), body: res.responseBody ?? '', responseTime: res.duration, size: res.size }
    },
  }

  let d = d0
  let local: Record<string, string> = {}
  let nextRequest: RunOutcome['nextRequest']

  // ---- pre-request script
  if (preBlocks.length) {
    const { ctx, before } = scriptCtx('prerequest', d, undefined)
    const res = await runScripts(preBlocks, ctx, scriptHost)
    noteBackend()
    scriptLog(res.logs)
    applyScriptVars(res, before, collectionId, log)
    local = res.local
    if (res.nextSet) nextRequest = { name: res.next }
    if (res.error) {
      const msg = `Pre-request script error: ${res.error}`
      log('error', `[${title}] ${msg}`)
      return { error: msg, errorKind: 'script', tests: [], extracted: [], warnings: [], nextRequest }
    }
    // Apply request edits made by the script (to this send only; the saved request is untouched).
    const r = res.request
    d = { ...d }
    if (METHODS_OK.includes(r.method.toUpperCase()) && r.method.toUpperCase() !== d.method) d.method = r.method.toUpperCase() as RequestDraft['method']
    if (r.url !== ctx.request.url) { d.url = r.url; d.params = parseQuery(r.url) }
    if (r.headersChanged) d.headers = [...d.headers.filter((h) => !h.enabled || !h.key), ...r.headers.map((h) => kv(h.key, h.value, !h.disabled))]
    if (r.bodyChanged) {
      d.body = r.bodyRaw
      if (!RAW.includes(d.bodyType)) d.bodyType = tryParseJson(r.bodyRaw).ok ? 'json' : 'text'
    }
  }

  const st = useWorkspaceStore.getState()
  const ctx = requestContext(st, collectionId)
  const vars = { ...ctx.vars, ...opts.extraVars, ...local }
  const envName = st.environments.find((e) => e.id === st.activeEnvId)?.name
  const label = `${d.method} ${d.url || '(no URL)'}`

  const urlProblem = explainUrlVariables(d.url, vars, envName)
  if (urlProblem) {
    consoleLog({ level: 'error', title: `${label} — not sent`, detail: urlProblem })
    return { error: urlProblem, errorKind: 'variables', tests: [], extracted: [], warnings: [], nextRequest }
  }
  // OAuth 2.0: fetch or refresh the access token if it's missing/expired and we can do that without user interaction.
  let sendDraft = d
  let inheritedAuth = ctx.auth
  const effAuth = d.auth.type === 'inherit' ? ctx.auth : d.auth
  if (effAuth?.type === 'oauth2' && effAuth.oauth) {
    const o = effAuth.oauth
    if (tokenNeedsRefresh(o) && canFetchSilently(o)) {
      try {
        const t = await acquireTokenSilently(o, (x) => resolveVars(x, vars))
        const newAuth: Auth = { ...effAuth, oauth: { ...o, accessToken: t.accessToken, refreshToken: t.refreshToken ?? o.refreshToken, expiresAt: t.expiresAt } }
        if (d.auth.type === 'oauth2') { sendDraft = { ...d, auth: newAuth }; useWorkspaceStore.getState().setDraftAuthSilently(d.id, newAuth) }
        else if (collectionId) { inheritedAuth = newAuth; useWorkspaceStore.getState().updateCollection(collectionId, { auth: newAuth }) }
        log('info', `[${title}] OAuth 2.0 access token ${o.accessToken ? 'refreshed' : 'obtained'}`)
      } catch (e) {
        const msg = `OAuth 2.0: ${e instanceof Error ? e.message : 'could not get an access token'}`
        log('error', `[${title}] ${msg}`)
        return { error: msg, errorKind: 'script', tests: [], extracted: [], warnings: [], nextRequest }
      }
    } else if (!o.accessToken) log('warn', `[${title}] OAuth 2.0: no access token yet — use “Get New Access Token” in the Auth tab`)
  }

  const texts = [d.url, d.body, ...(d.multipart ?? []).map((m) => m.key + m.value), ...d.form.map((f) => f.key + f.value), ...d.headers.filter((h) => h.enabled).map((h) => h.key + h.value), d.auth.token, d.auth.keyValue, d.auth.username, d.auth.password]
  const missing = unresolvedVars(texts.join('\n'), vars)
  const warnings = missing.length ? [`Unresolved variable${missing.length > 1 ? 's' : ''}: ${missing.map((m) => `{{${m}}}`).join(', ')} — select an environment that defines ${missing.length > 1 ? 'them' : 'it'}`] : []
  if (warnings.length) consoleLog({ level: 'warn', title: warnings[0] })

  let request: HttpRequest
  try {
    const resolved = buildResolved(sendDraft, vars, inheritedAuth)
    if (!resolved.timeoutMs) resolved.timeoutMs = useSettingsStore.getState().defaultTimeoutMs || undefined
    request = await executeRequest(resolved, useMockStore.getState().rules, opts.signal, { sendCookies: useSettingsStore.getState().sendCookies })
  } catch (e) {
    const cancelled = e instanceof DOMException && e.name === 'AbortError'
    const error = cancelled ? 'Request cancelled.' : e instanceof SendError ? e.message : 'Unexpected error while sending the request.'
    consoleLog({ level: cancelled ? 'info' : 'error', title: `${label} — ${cancelled ? 'cancelled' : 'failed'}`, detail: error })
    return { error, tests: [], extracted: [], warnings, nextRequest }
  }
  useRequestStore.getState().addMany([request])

  const tests = evaluateAssertions(d.tests ?? [], request, vars)
  const extracted = applyExtractions(d.extract ?? [], request, collectionId)

  // ---- test script (sees values saved by the extractions above)
  if (testBlocks.length) {
    const { ctx: sctx, before } = scriptCtx('test', d, request)
    const res = await runScripts(testBlocks, sctx, scriptHost)
    noteBackend()
    scriptLog(res.logs)
    applyScriptVars(res, before, collectionId, log)
    if (res.nextSet) nextRequest = { name: res.next }
    for (const t of res.tests) tests.push({ id: uid('st'), label: t.skipped ? `${t.name} (skipped)` : t.name, passed: t.passed, detail: t.error ?? '' })
    if (res.error) { tests.push({ id: uid('st'), label: 'Script error', passed: false, detail: res.error }); log('error', `[${title}] Test script error: ${res.error}`) }
  }

  consoleLog({ level: 'request', title: `${request.method} ${request.url}`, request, tests, extracted })
  return { request, tests, extracted, warnings, nextRequest }
}

/** Writes extracted values into the active environment (or the collection's variables). */
function applyExtractions(list: Extraction[], r: HttpRequest, collectionId?: string): Extracted[] {
  const out: Extracted[] = []
  for (const x of list.filter((e) => e.enabled && e.variable.trim())) {
    const value = extractValue(x, r)
    if (value === undefined) { out.push({ variable: x.variable, value: '', scope: x.scope, saved: false }); continue }
    const st = useWorkspaceStore.getState()
    const upsert = (vars: KV[] | undefined) => {
      const rows = vars ?? []
      return rows.some((v) => v.key === x.variable) ? rows.map((v) => (v.key === x.variable ? { ...v, value, enabled: true } : v)) : [...rows, kv(x.variable, value)]
    }
    let saved = false
    if (x.scope === 'collection' && collectionId && st.collections.some((c) => c.id === collectionId)) {
      st.updateCollection(collectionId, { variables: upsert(st.collections.find((c) => c.id === collectionId)?.variables) })
      saved = true
    } else if (st.activeEnvId) {
      st.updateEnvironment(st.activeEnvId, { vars: upsert(st.environments.find((e) => e.id === st.activeEnvId)?.vars) })
      saved = true
    }
    out.push({ variable: x.variable, value, scope: x.scope, saved })
  }
  return out
}

const initialCollections = defaultCollections()
const initialEnvs = defaultEnvironments()
const firstDraft = initialCollections[0].requests[0]

export const useWorkspaceStore = create<WorkspaceState>()(
  persist(
    (set, get) => ({
      collections: initialCollections,
      environments: initialEnvs,
      globals: [],
      setGlobals: (globals) => set({ globals }),
      activeEnvId: initialEnvs[0].id,
      tabs: [{ draft: firstDraft, collectionId: initialCollections[0].id, dirty: false }],
      activeTabId: firstDraft.id,
      responses: {},
      lastResponses: {},

      openDraft: (draft, collectionId) => {
        const existing = get().tabs.find((t) => t.draft.id === draft.id)
        if (existing) { set({ activeTabId: draft.id }); return draft.id }
        set((s) => ({ tabs: [...s.tabs, { draft, collectionId, dirty: false }], activeTabId: draft.id }))
        return draft.id
      },
      openSaved: (collectionId, requestId) => {
        const r = get().collections.find((c) => c.id === collectionId)?.requests.find((x) => x.id === requestId)
        if (r) get().openDraft(r, collectionId)
      },
      newTab: (kind) => get().openDraft(newDraft(kind === 'ws' || kind === 'sse' ? { kind, url: kind === 'ws' ? 'wss://' : '' } : {})),
      closeTab: (id) => {
        controllers.get(id)?.abort()
        set((s) => {
          const i = s.tabs.findIndex((t) => t.draft.id === id)
          const tabs = s.tabs.filter((t) => t.draft.id !== id)
          const { [id]: _drop, ...responses } = s.responses
          const { [id]: _drop2, ...lastResponses } = s.lastResponses
          void _drop; void _drop2
          const activeTabId = s.activeTabId === id ? (tabs[Math.min(i, tabs.length - 1)]?.draft.id ?? null) : s.activeTabId
          return { tabs, activeTabId, responses, lastResponses }
        })
      },
      setActiveTab: (id) => set({ activeTabId: id }),
      updateDraft: (id, patch) => set((s) => ({ tabs: s.tabs.map((t) => (t.draft.id === id ? { ...t, draft: { ...t.draft, ...patch }, dirty: true } : t)) })),

      setDraftAuthSilently: (id, auth) => set((s) => ({
        tabs: s.tabs.map((t) => (t.draft.id === id ? { ...t, draft: { ...t.draft, auth } } : t)),
        collections: s.collections.map((c) => ({ ...c, requests: c.requests.map((r) => (r.id === id ? { ...r, auth } : r)) })),
      })),
      saveTab: (id, collectionId, name) => {
        const tab = get().tabs.find((t) => t.draft.id === id)
        if (!tab) return
        const draft = { ...tab.draft, name: name ?? tab.draft.name }
        set((s) => ({
          collections: s.collections.map((c) => {
            if (c.id !== collectionId) return tab.collectionId && c.id === tab.collectionId ? { ...c, requests: c.requests.filter((r) => r.id !== id) } : c
            const exists = c.requests.some((r) => r.id === id)
            return { ...c, requests: exists ? c.requests.map((r) => (r.id === id ? draft : r)) : [...c.requests, draft] }
          }),
          tabs: s.tabs.map((t) => (t.draft.id === id ? { draft, collectionId, dirty: false } : t)),
        }))
        toast.success(`Saved “${draft.name || 'request'}”`)
      },
      createCollection: (name) => {
        const c: Collection = { id: uid('col'), name, requests: [] }
        set((s) => ({ collections: [...s.collections, c] }))
        return c
      },
      addCollection: (c) => set((s) => ({ collections: [...s.collections, c] })),
      addEnvironmentFull: (e) => set((s) => ({ environments: [...s.environments, e], activeEnvId: s.activeEnvId ?? e.id })),
      renameCollection: (id, name) => set((s) => ({ collections: s.collections.map((c) => (c.id === id ? { ...c, name } : c)) })),
      deleteCollection: (id) => {
        const col = get().collections.find((c) => c.id === id)
        if (!col) return
        set((s) => ({
          collections: s.collections.filter((c) => c.id !== id),
          tabs: s.tabs.map((t) => (t.collectionId === id ? { ...t, collectionId: undefined, dirty: true } : t)),
        }))
        toast.info(`Deleted collection “${col.name}”`, { label: 'Undo', onClick: () => get().restoreCollection(col) })
      },
      restoreCollection: (c) => set((s) => ({ collections: [...s.collections, c] })),
      addRequestTo: (collectionId, folder, kind) => {
        const d = newDraft({ name: kind === 'ws' ? 'New WebSocket' : kind === 'sse' ? 'New stream' : 'New request', folder, ...(kind === 'ws' || kind === 'sse' ? { kind, url: kind === 'ws' ? 'wss://' : '' } : {}) })
        set((s) => ({ collections: s.collections.map((c) => (c.id === collectionId ? { ...c, requests: [...c.requests, d] } : c)) }))
        get().openDraft(d, collectionId)
      },
      replaceCollection: (c) => set((s) => ({
        collections: s.collections.map((x) => (x.id === c.id ? c : x)),
        tabs: s.tabs.map((t) => {
          if (t.collectionId !== c.id || t.dirty) return t
          const fresh = c.requests.find((r) => r.id === t.draft.id)
          return fresh ? { ...t, draft: fresh } : t
        }),
      })),
      upsertEnvironment: (e) => set((s) => (s.environments.some((x) => x.id === e.id)
        ? { environments: s.environments.map((x) => (x.id === e.id ? e : x)) }
        : { environments: [...s.environments, e], activeEnvId: s.activeEnvId ?? e.id })),
      updateCollection: (id, patch) => set((s) => ({ collections: s.collections.map((c) => (c.id === id ? { ...c, ...patch } : c)) })),
      duplicateRequest: (collectionId, requestId) => {
        const col = get().collections.find((c) => c.id === collectionId)
        const src = col?.requests.find((r) => r.id === requestId)
        if (!col || !src) return
        const copy: RequestDraft = { ...JSON.parse(JSON.stringify(src)), id: uid('req'), name: `${titleOf(src) || 'Request'} copy` }
        const i = col.requests.indexOf(src)
        set((s) => ({ collections: s.collections.map((c) => (c.id === collectionId ? { ...c, requests: [...c.requests.slice(0, i + 1), copy, ...c.requests.slice(i + 1)] } : c)) }))
        get().openDraft(copy, collectionId)
      },
      moveRequest: (fromId, requestId, toId, folder) => {
        const src = get().collections.find((c) => c.id === fromId)?.requests.find((r) => r.id === requestId)
        if (!src) return
        const moved: RequestDraft = { ...src, folder }
        set((s) => ({
          collections: s.collections.map((c) => {
            if (c.id === fromId && c.id === toId) return { ...c, requests: c.requests.map((r) => (r.id === requestId ? moved : r)) }
            if (c.id === fromId) return { ...c, requests: c.requests.filter((r) => r.id !== requestId) }
            if (c.id === toId) return { ...c, requests: [...c.requests, moved] }
            return c
          }),
          tabs: s.tabs.map((t) => (t.draft.id === requestId ? { ...t, draft: { ...t.draft, folder }, collectionId: toId } : t)),
        }))
      },
      renameFolder: (collectionId, path, name) => {
        const n = name.trim()
        if (!n || n === path[path.length - 1]) return
        const rename = (r: RequestDraft): RequestDraft => {
          if (!isInFolder(r, path)) return r
          const f = [...folderOf(r)]
          f[path.length - 1] = n
          return { ...r, folder: f }
        }
        const oldKey = folderKey(path), newKey = folderKey([...path.slice(0, -1), n])
        /** Folder documentation follows the rename (including sub-folders). */
        const moveDocs = (folders?: Collection['folders']) => {
          if (!folders) return folders
          const out: NonNullable<Collection['folders']> = {}
          for (const [k, v] of Object.entries(folders)) out[k === oldKey || k.startsWith(oldKey + '/') ? newKey + k.slice(oldKey.length) : k] = v
          return out
        }
        set((s) => ({
          collections: s.collections.map((c) => (c.id === collectionId ? { ...c, requests: c.requests.map(rename), folders: moveDocs(c.folders) } : c)),
          tabs: s.tabs.map((t) => (t.collectionId === collectionId ? { ...t, draft: rename(t.draft) } : t)),
        }))
      },
      importRequests: (collectionId, rs) => set((s) => ({ collections: s.collections.map((c) => (c.id === collectionId ? { ...c, requests: [...c.requests, ...rs] } : c)) })),
      deleteFolder: (collectionId, path) => {
        const col = get().collections.find((c) => c.id === collectionId)
        const removed = col?.requests.filter((r) => isInFolder(r, path)) ?? []
        if (!removed.length) return
        const ids = new Set(removed.map((r) => r.id))
        set((s) => ({
          collections: s.collections.map((c) => {
            if (c.id !== collectionId) return c
            const key = folderKey(path)
            const rest = c.folders ? Object.fromEntries(Object.entries(c.folders).filter(([k]) => k !== key && !k.startsWith(key + '/'))) : undefined
            return { ...c, requests: c.requests.filter((r) => !ids.has(r.id)), folders: rest && Object.keys(rest).length ? rest : undefined }
          }),
          tabs: s.tabs.map((t) => (ids.has(t.draft.id) ? { ...t, collectionId: undefined, dirty: true } : t)),
        }))
        toast.info(`Deleted folder “${path[path.length - 1]}” (${removed.length} request${removed.length === 1 ? '' : 's'})`, { label: 'Undo', onClick: () => get().restoreRequests(collectionId, removed) })
      },
      setFolderDescription: (collectionId, path, description) => set((s) => ({
        collections: s.collections.map((c) => {
          if (c.id !== collectionId) return c
          const folders = { ...(c.folders ?? {}) }
          if (description.trim()) folders[folderKey(path)] = { description }
          else delete folders[folderKey(path)]
          return { ...c, folders: Object.keys(folders).length ? folders : undefined }
        }),
      })),
      restoreRequests: (collectionId, rs) => set((s) => ({
        collections: s.collections.map((c) => (c.id === collectionId ? { ...c, requests: [...c.requests, ...rs] } : c)),
        tabs: s.tabs.map((t) => (rs.some((r) => r.id === t.draft.id) ? { ...t, collectionId } : t)),
      })),
      deleteRequest: (collectionId, requestId) => {
        const r = get().collections.find((c) => c.id === collectionId)?.requests.find((x) => x.id === requestId)
        if (!r) return
        set((s) => ({
          collections: s.collections.map((c) => (c.id === collectionId ? { ...c, requests: c.requests.filter((x) => x.id !== requestId) } : c)),
          tabs: s.tabs.map((t) => (t.draft.id === requestId ? { ...t, collectionId: undefined, dirty: true } : t)),
        }))
        toast.info(`Deleted “${r.name || 'request'}”`, { label: 'Undo', onClick: () => get().restoreRequest(collectionId, r) })
      },
      restoreRequest: (collectionId, r) => set((s) => ({
        collections: s.collections.map((c) => (c.id === collectionId ? { ...c, requests: [...c.requests, r] } : c)),
        tabs: s.tabs.map((t) => (t.draft.id === r.id ? { ...t, collectionId } : t)),
      })),

      addEnvironment: () => {
        const e: Environment = { id: uid('env'), name: 'New environment', vars: [] }
        set((s) => ({ environments: [...s.environments, e], activeEnvId: s.activeEnvId ?? e.id }))
        return e.id
      },
      updateEnvironment: (id, patch) => set((s) => ({ environments: s.environments.map((e) => (e.id === id ? { ...e, ...patch } : e)) })),
      deleteEnvironment: (id) => set((s) => {
        const environments = s.environments.filter((e) => e.id !== id)
        return { environments, activeEnvId: s.activeEnvId === id ? (environments[0]?.id ?? null) : s.activeEnvId }
      }),
      setActiveEnv: (activeEnvId) => set({ activeEnvId }),

      send: async (tabId) => {
        const tab = get().tabs.find((t) => t.draft.id === tabId)
        if (!tab || get().responses[tabId]?.sending) return
        if (!tab.draft.url.trim()) { toast.error('Enter a URL first'); return }
        const ac = new AbortController()
        controllers.set(tabId, ac)
        set((s) => ({ responses: { ...s.responses, [tabId]: { sending: true } } }))
        try {
          const out = await runDraft(tab.draft, tab.collectionId, { signal: ac.signal })
          if (out.warnings.length) toast.info(out.warnings[0])
          set((s) => ({
            responses: { ...s.responses, [tabId]: { sending: false, request: out.request, error: out.error, errorKind: out.errorKind, tests: out.tests, extracted: out.extracted } },
            lastResponses: out.request ? { ...s.lastResponses, [tabId]: { requestId: out.request.id, tests: out.tests, extracted: out.extracted } } : s.lastResponses,
          }))
        } finally {
          controllers.delete(tabId)
        }
      },
      cancel: (tabId) => controllers.get(tabId)?.abort(),
    }),
    {
      name: 'inspectly:workspace',
      version: 2,
      // v2: folders are stored explicitly; convert the old “Folder / Request” name encoding.
      migrate: (persisted) => {
        const st = persisted as { collections?: Collection[]; tabs?: Tab[] }
        const fix = (r: RequestDraft): RequestDraft => (r.folder !== undefined ? r : { ...r, folder: folderOf(r), name: titleOf(r) })
        st.collections = (st.collections ?? []).map((c) => ({ ...c, requests: c.requests.map(fix) }))
        st.tabs = (st.tabs ?? []).map((t) => ({ ...t, draft: fix(t.draft) }))
        return st as WorkspaceState
      },
      partialize: (s) => ({ collections: s.collections, environments: s.environments, globals: s.globals, activeEnvId: s.activeEnvId, tabs: s.tabs, activeTabId: s.activeTabId, lastResponses: s.lastResponses }),
    },
  ),
)
