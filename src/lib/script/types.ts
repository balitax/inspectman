/** Shared by the main thread, the Web Worker and the in-VM runtime. Keep this file free of imports from the app. */

export interface ScriptRequest { method: string; url: string; headers: { key: string; value: string; disabled?: boolean }[]; body: { mode: string; raw: string }; name: string; id: string }
export interface ScriptResponse { code: number; status: string; headers: { key: string; value: string }[]; body: string; responseTime: number; size: number }

export interface ScriptContext {
  event: 'prerequest' | 'test'
  environment: Record<string, string>
  collectionVariables: Record<string, string>
  globals: Record<string, string>
  iterationData: Record<string, string>
  request: ScriptRequest
  response?: ScriptResponse
  info: { iteration: number; iterationCount: number }
}

export interface ScriptTest { name: string; passed: boolean; error: string | null; skipped: boolean }
export type ScriptBackend = 'wasm' | 'asmjs'

export interface ScriptResult {
  environment: Record<string, string>
  collectionVariables: Record<string, string>
  globals: Record<string, string>
  local: Record<string, string>
  request: { method: string; url: string; headers: { key: string; value: string; disabled: boolean }[]; headersChanged: boolean; bodyRaw: string; bodyChanged: boolean }
  tests: ScriptTest[]
  logs: { level: 'log' | 'info' | 'warn' | 'error'; text: string }[]
  nextSet: boolean
  next: string | null
  /** Set when a script threw (or timed out). Variable changes made before the error are still reported. */
  error: string | null
  /** Which engine ran the script */
  backend?: ScriptBackend
}

/** A request made by a script with pm.sendRequest, already normalized by the guest runtime. */
export interface HostRequest { method: string; url: string; headers: { name: string; value: string }[]; body?: string; timeoutMs?: number }
export interface HostResponse { code: number; status: string; headers: { key: string; value: string }[]; body: string; responseTime: number; size: number }

/** What the sandbox may ask of the outside world. The VM itself has no network. */
export interface ScriptHost { sendRequest(req: HostRequest): Promise<HostResponse> }

export const SCRIPT_LIMITS = {
  /** CPU time a script may use in total (waiting for pm.sendRequest does not count) */
  timeoutMs: 3000,
  memoryBytes: 32 * 1024 * 1024,
  /** Total wall-clock time, including waiting for pm.sendRequest */
  wallMs: 60_000,
}

/** Added/changed and removed keys between two variable maps. */
export function diffVars(before: Record<string, string>, after: Record<string, string>) {
  const set: Record<string, string> = {}
  const unset: string[] = []
  for (const [k, v] of Object.entries(after)) if (before[k] !== v) set[k] = v
  for (const k of Object.keys(before)) if (!(k in after)) unset.push(k)
  return { set, unset, changed: Object.keys(set).length + unset.length > 0 }
}
