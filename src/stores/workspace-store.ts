import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { defaultCollections, defaultEnvironments } from '@/data/default-workspace'
import { evaluateAssertions, extractValue } from '@/lib/client/assertions'
import { buildResolved, kv, newDraft } from '@/lib/client/build'
import { executeRequest, SendError } from '@/lib/client/send'
import { explainUrlVariables, unresolvedVars } from '@/lib/client/vars'
import { folderOf, isInFolder, titleOf } from '@/lib/client/folders'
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
  newTab: () => string
  closeTab: (id: string) => void
  setActiveTab: (id: string) => void
  updateDraft: (id: string, patch: Partial<RequestDraft>) => void
  // collections
  saveTab: (id: string, collectionId: string, name?: string) => void
  createCollection: (name: string) => Collection
  addCollection: (c: Collection) => void
  addEnvironmentFull: (e: Environment) => void
  renameCollection: (id: string, name: string) => void
  deleteCollection: (id: string) => void
  addRequestTo: (collectionId: string, folder?: string[]) => void
  updateCollection: (id: string, patch: Partial<Pick<Collection, 'name' | 'auth' | 'variables'>>) => void
  duplicateRequest: (collectionId: string, requestId: string) => void
  moveRequest: (fromCollectionId: string, requestId: string, toCollectionId: string, folder: string[]) => void
  renameFolder: (collectionId: string, path: string[], name: string) => void
  importRequests: (collectionId: string, rs: RequestDraft[]) => void
  deleteFolder: (collectionId: string, path: string[]) => void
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
export function requestContext(s: Pick<WorkspaceState, 'environments' | 'activeEnvId' | 'collections'>, collectionId?: string): { vars: Record<string, string>; auth?: Auth } {
  const col = s.collections.find((c) => c.id === collectionId)
  return { vars: { ...collectionVars(col), ...activeVars(s) }, auth: col?.auth }
}

export interface RunOutcome {
  request?: HttpRequest
  error?: string
  errorKind?: 'variables'
  tests: TestResult[]
  extracted: Extracted[]
  warnings: string[]
}

/**
 * The single place a request is actually executed: resolves variables/auth, sends (or mocks), logs to History and
 * the Console, evaluates assertions and saves extracted variables. Used by Send and by the Collection Runner.
 */
export async function runDraft(d: RequestDraft, collectionId: string | undefined, opts: { signal?: AbortSignal; extraVars?: Record<string, string> } = {}): Promise<RunOutcome> {
  const st = useWorkspaceStore.getState()
  const ctx = requestContext(st, collectionId)
  const vars = { ...ctx.vars, ...opts.extraVars }
  const envName = st.environments.find((e) => e.id === st.activeEnvId)?.name
  const label = `${d.method} ${d.url || '(no URL)'}`

  const urlProblem = explainUrlVariables(d.url, vars, envName)
  if (urlProblem) {
    consoleLog({ level: 'error', title: `${label} — not sent`, detail: urlProblem })
    return { error: urlProblem, errorKind: 'variables', tests: [], extracted: [], warnings: [] }
  }
  const texts = [d.url, d.body, ...(d.multipart ?? []).map((m) => m.key + m.value), ...d.form.map((f) => f.key + f.value), ...d.headers.filter((h) => h.enabled).map((h) => h.key + h.value), d.auth.token, d.auth.keyValue, d.auth.username, d.auth.password]
  const missing = unresolvedVars(texts.join('\n'), vars)
  const warnings = missing.length ? [`Unresolved variable${missing.length > 1 ? 's' : ''}: ${missing.map((m) => `{{${m}}}`).join(', ')} — select an environment that defines ${missing.length > 1 ? 'them' : 'it'}`] : []
  if (warnings.length) consoleLog({ level: 'warn', title: warnings[0] })

  try {
    const request = await executeRequest(buildResolved(d, vars, ctx.auth), useMockStore.getState().rules, opts.signal, { sendCookies: useSettingsStore.getState().sendCookies })
    useRequestStore.getState().addMany([request])
    const tests = evaluateAssertions(d.tests ?? [], request, vars)
    const extracted = applyExtractions(d.extract ?? [], request, collectionId)
    consoleLog({ level: 'request', title: `${request.method} ${request.url}`, request, tests, extracted })
    return { request, tests, extracted, warnings }
  } catch (e) {
    const cancelled = e instanceof DOMException && e.name === 'AbortError'
    const error = cancelled ? 'Request cancelled.' : e instanceof SendError ? e.message : 'Unexpected error while sending the request.'
    consoleLog({ level: cancelled ? 'info' : 'error', title: `${label} — ${cancelled ? 'cancelled' : 'failed'}`, detail: error })
    return { error, tests: [], extracted: [], warnings }
  }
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
      newTab: () => get().openDraft(newDraft()),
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
      addRequestTo: (collectionId, folder) => {
        const d = newDraft({ name: 'New request', folder })
        set((s) => ({ collections: s.collections.map((c) => (c.id === collectionId ? { ...c, requests: [...c.requests, d] } : c)) }))
        get().openDraft(d, collectionId)
      },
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
        set((s) => ({
          collections: s.collections.map((c) => (c.id === collectionId ? { ...c, requests: c.requests.map(rename) } : c)),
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
          collections: s.collections.map((c) => (c.id === collectionId ? { ...c, requests: c.requests.filter((r) => !ids.has(r.id)) } : c)),
          tabs: s.tabs.map((t) => (ids.has(t.draft.id) ? { ...t, collectionId: undefined, dirty: true } : t)),
        }))
        toast.info(`Deleted folder “${path[path.length - 1]}” (${removed.length} request${removed.length === 1 ? '' : 's'})`, { label: 'Undo', onClick: () => get().restoreRequests(collectionId, removed) })
      },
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
      partialize: (s) => ({ collections: s.collections, environments: s.environments, activeEnvId: s.activeEnvId, tabs: s.tabs, activeTabId: s.activeTabId, lastResponses: s.lastResponses }),
    },
  ),
)
