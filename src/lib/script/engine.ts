import { PRELUDE } from './prelude'

/**
 * Runs Postman-style scripts inside QuickJS compiled to WebAssembly.
 * The VM has NO network, DOM, timers or extension APIs: the only things that cross the boundary are the JSON
 * context going in and the JSON result coming out. Time and memory are capped.
 */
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
}

export const SCRIPT_LIMITS = { timeoutMs: 3000, memoryBytes: 32 * 1024 * 1024 }

type QuickJSModule = import('quickjs-emscripten-core').QuickJSWASMModule
export type ScriptBackend = 'wasm' | 'asmjs'
let modulePromise: Promise<QuickJSModule> | undefined
let backend: ScriptBackend | undefined
let preferred: 'auto' | ScriptBackend = 'auto'

/** Which engine is running (undefined until the first script runs). */
export const getScriptBackend = () => backend
/** Test hook / escape hatch: force a specific engine. */
export function setScriptBackend(b: 'auto' | ScriptBackend) { preferred = b; modulePromise = undefined; backend = undefined }

/** Extension pages block WebAssembly unless the manifest CSP has 'wasm-unsafe-eval'; probe instead of failing mid-load. */
function wasmAllowed(): boolean {
  try { return typeof WebAssembly !== 'undefined' && new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])) instanceof WebAssembly.Module } catch { return false }
}

/**
 * Loaded lazily: the engine is only fetched the first time a script actually runs.
 * Prefers WebAssembly (fast, small). If the CSP forbids it, falls back to QuickJS compiled to plain JavaScript (asm.js),
 * which needs no special permission — slower, but scripts still work.
 */
function loadModule(): Promise<QuickJSModule> {
  modulePromise ??= (async () => {
    const core = await import('quickjs-emscripten-core')
    if (preferred !== 'asmjs' && wasmAllowed()) {
      try {
        const variant = await import('@jitl/quickjs-singlefile-browser-release-sync')
        const mod = await core.newQuickJSWASMModuleFromVariant(variant.default)
        backend = 'wasm'
        return mod
      } catch (e) {
        if (preferred === 'wasm') throw e
        // fall through to asm.js
      }
    } else if (preferred === 'wasm') throw new Error('WebAssembly is not allowed in this context')
    const variant = await import('@jitl/quickjs-asmjs-mjs-release-sync')
    const mod = await core.newQuickJSWASMModuleFromVariant(variant.default)
    backend = 'asmjs'
    return mod
  })()
  modulePromise.catch(() => { modulePromise = undefined })
  return modulePromise
}

const forced = (msg: string) => (/out of memory/i.test(msg) ? 'Script ran out of memory' : `Script timed out after ${SCRIPT_LIMITS.timeoutMs / 1000}s`)

const emptyResult = (ctx: ScriptContext, error: string): ScriptResult => ({
  environment: ctx.environment, collectionVariables: ctx.collectionVariables, globals: ctx.globals, local: {},
  request: { method: ctx.request.method, url: ctx.request.url, headers: ctx.request.headers.map((h) => ({ ...h, disabled: !!h.disabled })), headersChanged: false, bodyRaw: ctx.request.body.raw, bodyChanged: false },
  tests: [], logs: [], nextSet: false, next: null, error,
})

/** Runs `blocks` in order (e.g. collection script, then request script) in one fresh VM. */
export async function runScripts(blocks: string[], ctx: ScriptContext): Promise<ScriptResult> {
  const code = blocks.filter((b) => b.trim())
  if (!code.length) return emptyResult(ctx, '')
  let QuickJS: QuickJSModule
  try { QuickJS = await loadModule() } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    // Extension pages need `wasm-unsafe-eval` in the manifest CSP; Chrome only re-reads the manifest when the extension is reloaded.
    if (/content security policy|wasm-eval|unsafe-eval/i.test(msg))
      return emptyResult(ctx, 'The script engine is blocked by the Content Security Policy. Run `npm run build` and reload the extension at chrome://extensions so the new manifest is applied.')
    return emptyResult(ctx, `Could not start the script engine: ${msg}`)
  }

  const core = await import('quickjs-emscripten-core')
  const vm = QuickJS.newContext()
  // After a forced stop (timeout / out of memory) QuickJS leaves half-built objects behind, and disposing the VM then
  // trips an assertion that aborts the whole WASM module. So such a VM is abandoned (its heap is freed with the module)
  // and the next script gets a fresh module.
  let abandoned = false
  const abandon = () => { abandoned = true; modulePromise = undefined }
  try {
    // The JS fallback is ~20x slower at allocating, so a runaway script must hit its (smaller) limit sooner.
    vm.runtime.setMemoryLimit(backend === 'asmjs' ? Math.min(SCRIPT_LIMITS.memoryBytes, 8 * 1024 * 1024) : SCRIPT_LIMITS.memoryBytes)
    vm.runtime.setInterruptHandler(core.shouldInterruptAfterDeadline(Date.now() + SCRIPT_LIMITS.timeoutMs))

    const source = `var __CTX_JSON = ${JSON.stringify(JSON.stringify(ctx))};\n${PRELUDE}\n` +
      code.map((b) => `__blocks.push(async function () {\n${b}\n});`).join('\n') + '\n__runBlocks();'

    const first = vm.evalCode(source, 'script.js')
    if (first.error) {
      const e = vm.dump(first.error) as { name?: string; message?: string }
      first.error.dispose()
      if (e.message === 'interrupted' || /out of memory/i.test(e.message ?? '')) abandon()
      return emptyResult(ctx, e.message === 'interrupted' ? `Script timed out after ${SCRIPT_LIMITS.timeoutMs / 1000}s` : `${e.name ?? 'Error'}: ${e.message ?? 'script failed to start'}`)
    }
    first.value.dispose()

    // Flush promise jobs (async/await in scripts). Bounded so a promise loop can't spin forever.
    for (let i = 0; i < 10_000; i++) {
      const jobs = vm.runtime.executePendingJobs()
      if (jobs.error) {
        const je = vm.dump(jobs.error) as { message?: string }
        jobs.error.dispose()
        if (/interrupted|out of memory/i.test(je.message ?? '')) { abandon(); return emptyResult(ctx, forced(je.message ?? '')) }
        break
      }
      if (jobs.value === 0) break
    }

    const out = vm.evalCode('__result()', 'result.js')
    if (out.error) {
      const e = vm.dump(out.error) as { message?: string }
      out.error.dispose()
      if (e.message === 'interrupted' || /out of memory/i.test(e.message ?? '')) abandon()
      return emptyResult(ctx, e.message === 'interrupted' ? `Script timed out after ${SCRIPT_LIMITS.timeoutMs / 1000}s` : `Script failed: ${e.message ?? 'unknown error'}`)
    }
    const text = vm.dump(out.value) as string
    out.value.dispose()
    const parsed = JSON.parse(text) as ScriptResult
    // A forced stop inside an async function is caught by the script's own promise chain and surfaces here.
    if (parsed.error && /interrupted|out of memory/i.test(parsed.error)) { abandon(); parsed.error = forced(parsed.error) }
    return parsed
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    abandon()
    return emptyResult(ctx, /out of memory/i.test(msg) ? 'Script ran out of memory' : `Script engine error: ${msg}`)
  } finally {
    if (!abandoned) vm.dispose()
  }
}

/** Added/changed and removed keys between two variable maps. */
export function diffVars(before: Record<string, string>, after: Record<string, string>) {
  const set: Record<string, string> = {}
  const unset: string[] = []
  for (const [k, v] of Object.entries(after)) if (before[k] !== v) set[k] = v
  for (const k of Object.keys(before)) if (!(k in after)) unset.push(k)
  return { set, unset, changed: Object.keys(set).length + unset.length > 0 }
}
