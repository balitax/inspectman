import { download } from '@/lib/export'
import { uid } from '@/lib/utils'
import { APP_VERSION } from '@/lib/constants'
import { useAiStore } from '@/stores/ai-store'
import { useMockStore } from '@/stores/mock-store'
import { useRequestStore } from '@/stores/request-store'
import { useSettingsStore } from '@/stores/settings-store'
import { useWorkspaceStore } from '@/stores/workspace-store'
import type { MockRule } from '@/types/mock'
import type { HttpRequest } from '@/types/request'
import { DEFAULT_SETTINGS, type Settings } from '@/types/settings'
import type { Auth, Collection, Environment, KV, RequestDraft } from '@/types/workspace'

export const BACKUP_VERSION = 1

export interface BackupData {
  collections: Collection[]
  environments: Environment[]
  globals: KV[]
  mockRules: MockRule[]
  settings?: Partial<Settings>
  ai?: { provider: string; models: Record<string, { model: string; baseUrl?: string }> }
  history?: HttpRequest[]
}
export interface Backup { app: 'inspectman'; version: number; exportedAt: string; appVersion: string; credentialsIncluded: boolean; data: BackupData }

/* ---------- redaction ---------- */
const SECRET_NAME = /secret|token|passw|passwd|credential|api[-_]?key|private/i
const SECRET_HEADER = /^(authorization|proxy-authorization|cookie|x-api-key)$/i
const redactVars = (rows: KV[] = []): KV[] => rows.map((v) => (SECRET_NAME.test(v.key) ? { ...v, value: '' } : v))
function redactAuth(a: Auth): Auth {
  return {
    ...a, token: '', password: '', keyValue: '',
    aws: a.aws ? { ...a.aws, secretKey: '', sessionToken: '' } : a.aws,
    oauth: a.oauth ? { ...a.oauth, clientSecret: '', password: '', accessToken: '', refreshToken: '', expiresAt: undefined } : a.oauth,
  }
}
const redactRequest = (r: RequestDraft): RequestDraft => ({
  ...r, auth: redactAuth(r.auth), headers: r.headers.map((h) => (SECRET_HEADER.test(h.key) ? { ...h, value: '' } : h)),
  multipart: r.multipart?.map((m) => ({ ...m, fileId: undefined })),
})

/* ---------- export ---------- */
export function buildBackup(opts: { includeHistory?: boolean; includeCredentials?: boolean } = {}): Backup {
  const ws = useWorkspaceStore.getState()
  const keep = !!opts.includeCredentials
  const ai = useAiStore.getState()
  return {
    app: 'inspectman', version: BACKUP_VERSION, exportedAt: new Date().toISOString(), appVersion: APP_VERSION, credentialsIncluded: keep,
    data: {
      collections: ws.collections.map((c) => keep ? c : ({ ...c, auth: c.auth ? redactAuth(c.auth) : undefined, variables: c.variables ? redactVars(c.variables) : undefined, requests: c.requests.map(redactRequest) })),
      environments: ws.environments.map((e) => (keep ? e : { ...e, vars: redactVars(e.vars) })),
      globals: keep ? ws.globals : redactVars(ws.globals),
      mockRules: useMockStore.getState().rules,
      settings: pickSettings(useSettingsStore.getState()),
      // API keys are never exported.
      ai: { provider: ai.provider, models: Object.fromEntries(Object.entries(ai.configs).map(([k, c]) => [k, { model: c.model, baseUrl: c.baseUrl }])) },
      ...(opts.includeHistory ? { history: useRequestStore.getState().requests.filter((r) => !r.id.startsWith('cap_')) } : {}),
    },
  }
}

const pickSettings = (s: Settings): Partial<Settings> => Object.fromEntries(Object.keys(DEFAULT_SETTINGS).map((k) => [k, s[k as keyof Settings]]))

/** Builds the backup and saves it. Resolves to the backup, or `null` if the user cancelled the Save dialog. */
export async function downloadBackup(opts: Parameters<typeof buildBackup>[0]): Promise<Backup | null> {
  const b = buildBackup(opts)
  const saved = await download(`inspectman-backup-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.json`, JSON.stringify(b, null, 2), 'application/json')
  return saved ? b : null
}

/* ---------- import ---------- */
export function parseBackup(text: string): Backup {
  let j: Backup
  try { j = JSON.parse(text) } catch { throw new Error('That file is not valid JSON.') }
  if (!j || j.app !== 'inspectman' || typeof j.data !== 'object') throw new Error('This is not an Inspectman backup file.')
  if (typeof j.version !== 'number' || j.version > BACKUP_VERSION) throw new Error(`This backup was made by a newer version of Inspectman (format v${j.version}). Update the app and try again.`)
  const d = j.data
  if (!Array.isArray(d.collections) || !Array.isArray(d.environments)) throw new Error('The backup is missing collections or environments.')
  d.globals ??= []; d.mockRules ??= []
  return j
}

export const summarize = (b: Backup) => ({
  collections: b.data.collections.length,
  requests: b.data.collections.reduce((n, c) => n + c.requests.length, 0),
  environments: b.data.environments.length,
  mocks: b.data.mockRules.length,
  history: b.data.history?.length ?? 0,
})

const fresh = <T extends { id: string }>(items: T[], taken: Set<string>, remap: (x: T, id: string) => T): T[] =>
  items.map((x) => { if (!taken.has(x.id)) { taken.add(x.id); return x } const id = uid(x.id.split('_')[0] || 'id'); taken.add(id); return remap(x, id) })

/** Applies a backup. `merge` keeps what you have and adds the backup's content; `replace` makes the app match the backup. */
export function applyBackup(b: Backup, mode: 'merge' | 'replace') {
  const ws = useWorkspaceStore.getState()
  const d = b.data
  if (mode === 'replace') {
    useWorkspaceStore.setState({
      collections: d.collections, environments: d.environments, globals: d.globals,
      activeEnvId: d.environments[0]?.id ?? null, tabs: [], activeTabId: null, responses: {}, lastResponses: {},
    })
    useMockStore.setState({ rules: d.mockRules })
    if (d.settings) useSettingsStore.setState(Object.fromEntries(Object.entries(d.settings).filter(([k]) => k in DEFAULT_SETTINGS)) as Partial<Settings>)
    if (d.ai) {
      const cur = useAiStore.getState()
      useAiStore.setState({ provider: (d.ai.provider as never) ?? cur.provider, configs: Object.fromEntries(Object.entries(cur.configs).map(([k, c]) => [k, { ...c, ...(d.ai!.models[k] ?? {}) }])) as typeof cur.configs })
    }
    if (d.history) useRequestStore.setState({ requests: d.history })
    return summarize(b)
  }
  // merge
  const colIds = new Set(ws.collections.map((c) => c.id))
  const reqIds = new Set(ws.collections.flatMap((c) => c.requests.map((r) => r.id)))
  const cols = fresh(d.collections, colIds, (c, id) => ({ ...c, id })).map((c) => ({ ...c, requests: fresh(c.requests, reqIds, (r, id) => ({ ...r, id })) }))
  const envIds = new Set(ws.environments.map((e) => e.id))
  const envs = fresh(d.environments, envIds, (e, id) => ({ ...e, id }))
  const haveGlobals = new Set(ws.globals.map((g) => g.key))
  useWorkspaceStore.setState({
    collections: [...ws.collections, ...cols],
    environments: [...ws.environments, ...envs],
    activeEnvId: ws.activeEnvId ?? envs[0]?.id ?? null,
    globals: [...ws.globals, ...d.globals.filter((g) => !haveGlobals.has(g.key))],
  })
  const mockIds = new Set(useMockStore.getState().rules.map((r) => r.id))
  useMockStore.setState((s) => ({ rules: [...s.rules, ...fresh(d.mockRules, mockIds, (r, id) => ({ ...r, id }))] }))
  if (d.history?.length) useRequestStore.setState((s) => ({ requests: [...s.requests, ...d.history!] }))
  return summarize(b)
}

/** Wipes every Inspectman store, then reloads. */
export async function resetAllData() {
  try { Object.keys(localStorage).filter((k) => k.startsWith('inspectly:')).forEach((k) => localStorage.removeItem(k)) } catch { /* ignore */ }
  try { await new Promise<void>((res) => { const r = indexedDB.deleteDatabase('inspectly'); r.onsuccess = r.onerror = r.onblocked = () => res() }) } catch { /* ignore */ }
  location.reload()
}
