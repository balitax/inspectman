import type { QuickJSContext, QuickJSDeferredPromise, QuickJSWASMModule } from 'quickjs-emscripten-core'
import { libSource, libsFor } from './libs'
import { PRELUDE } from './prelude'
import { SCRIPT_LIMITS, type ScriptBackend, type ScriptContext, type ScriptHost, type ScriptResult } from './types'

/**
 * Runs Postman-style scripts inside QuickJS (WebAssembly, or an asm.js build when the CSP forbids WebAssembly).
 * The VM has NO network, DOM, timers or extension APIs. The only things crossing the boundary are the JSON context
 * going in, the JSON result coming out, and — for pm.sendRequest — one host function that asks the outside to make a request.
 *
 * This module runs wherever the VM lives: inside the Web Worker normally, or in-process as a fallback (tests, no Worker).
 */
let modulePromise: Promise<QuickJSWASMModule> | undefined
let backend: ScriptBackend | undefined
let preferred: 'auto' | ScriptBackend = 'auto'

export const getCoreBackend = () => backend
/** Test hook / escape hatch: force a specific engine. */
export function setCoreBackend(b: 'auto' | ScriptBackend) { preferred = b; modulePromise = undefined; backend = undefined }

/** Extension pages block WebAssembly unless the manifest CSP has 'wasm-unsafe-eval'; probe instead of failing mid-load. */
function wasmAllowed(): boolean {
  try { return typeof WebAssembly !== 'undefined' && new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])) instanceof WebAssembly.Module } catch { return false }
}

function loadModule(): Promise<QuickJSWASMModule> {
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
const isForced = (msg?: string) => /interrupted|out of memory/i.test(msg ?? '')

export const emptyResult = (ctx: ScriptContext, error: string): ScriptResult => ({
  environment: ctx.environment, collectionVariables: ctx.collectionVariables, globals: ctx.globals, local: {},
  request: { method: ctx.request.method, url: ctx.request.url, headers: ctx.request.headers.map((h) => ({ ...h, disabled: !!h.disabled })), headersChanged: false, bodyRaw: ctx.request.body.raw, bodyChanged: false },
  tests: [], logs: [], nextSet: false, next: null, error, backend,
})

/** Runs `blocks` in order (e.g. collection script, then request script) in one fresh VM. */
export async function runScriptsCore(blocks: string[], ctx: ScriptContext, host?: ScriptHost): Promise<ScriptResult> {
  const code = blocks.filter((b) => b.trim())
  if (!code.length) return emptyResult(ctx, '')
  let QuickJS: QuickJSWASMModule
  try { QuickJS = await loadModule() } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    // Extension pages need `wasm-unsafe-eval` in the manifest CSP; Chrome only re-reads the manifest when the extension is reloaded.
    if (/content security policy|wasm-eval|unsafe-eval/i.test(msg))
      return emptyResult(ctx, 'The script engine is blocked by the Content Security Policy. Run `npm run build` and reload the extension at chrome://extensions so the new manifest is applied.')
    return emptyResult(ctx, `Could not start the script engine: ${msg}`)
  }

  try { await preloadLibs(code.join('\n')) } catch (e) { return emptyResult(ctx, `Could not load a script library: ${e instanceof Error ? e.message : String(e)}`) }

  const vm: QuickJSContext = QuickJS.newContext()
  // After a forced stop (timeout / out of memory) QuickJS leaves half-built objects behind, and disposing the VM then
  // trips an assertion that aborts the whole WASM module. So such a VM is abandoned and the next script gets a fresh module.
  let abandoned = false
  let alive = true
  const abandon = () => { abandoned = true; modulePromise = undefined }
  const deferreds: QuickJSDeferredPromise[] = []
  const pending = new Set<QuickJSDeferredPromise>()

  // CPU budget: only time spent *executing* script code counts, not time spent waiting for pm.sendRequest.
  let cpuLeft = SCRIPT_LIMITS.timeoutMs
  let deadline = Infinity
  const slice = <T,>(fn: () => T): T => {
    const t0 = Date.now()
    deadline = t0 + cpuLeft
    try { return fn() } finally { cpuLeft -= Date.now() - t0; deadline = Infinity }
  }
  const unmetered = <T,>(fn: () => T): T => { deadline = Date.now() + 20_000; try { return fn() } finally { deadline = Infinity } }

  try {
    // The JS fallback is ~20x slower at allocating, so a runaway script must hit its (smaller) limit sooner.
    vm.runtime.setMemoryLimit(backend === 'asmjs' ? Math.min(SCRIPT_LIMITS.memoryBytes, 8 * 1024 * 1024) : SCRIPT_LIMITS.memoryBytes)
    vm.runtime.setInterruptHandler(() => Date.now() > deadline)

    // pm.sendRequest: the one door to the outside.
    const hostFn = vm.newFunction('__hostRequest', (arg) => {
      const d = vm.newPromise()
      deferreds.push(d)
      pending.add(d)
      let req: Parameters<ScriptHost['sendRequest']>[0]
      try { req = JSON.parse(vm.getString(arg)) } catch { req = { method: 'GET', url: '', headers: [] } }
      const settle = (ok: boolean, payload: string) => {
        pending.delete(d)
        if (!alive) return
        const h = vm.newString(payload)
        try { if (ok) d.resolve(h); else d.reject(h) } finally { h.dispose() }
      }
      if (!host) settle(false, 'pm.sendRequest is not available here')
      else host.sendRequest(req).then((res) => settle(true, JSON.stringify(res)), (err) => settle(false, err instanceof Error ? err.message : String(err)))
      return d.handle
    })
    vm.setProp(vm.global, '__hostRequest', hostFn)
    hostFn.dispose()

    // Libraries (lodash, CryptoJS, moment) are injected only when the script mentions them.
    for (const lib of libsFor(code.join('\n'))) {
      const r = unmetered(() => vm.evalCode(cachedLib(lib), `${lib}.js`))
      if (r.error) { const e = vm.dump(r.error) as { message?: string }; r.error.dispose(); return emptyResult(ctx, `Could not load ${lib}: ${e.message ?? 'unknown error'}`) }
      r.value.dispose()
    }

    const source = `var __CTX_JSON = ${JSON.stringify(JSON.stringify(ctx))};\n${PRELUDE}\n` +
      code.map((b) => `__blocks.push(async function () {\n${b}\n});`).join('\n') + '\n__runBlocks();'

    const first = slice(() => vm.evalCode(source, 'script.js'))
    if (first.error) {
      const e = vm.dump(first.error) as { name?: string; message?: string }
      first.error.dispose()
      if (isForced(e.message)) abandon()
      return emptyResult(ctx, e.message === 'interrupted' ? forced('interrupted') : `${e.name ?? 'Error'}: ${e.message ?? 'script failed to start'}`)
    }
    first.value.dispose()

    // Event loop: run promise jobs; when only host requests are outstanding, wait for one to settle, then continue.
    const wallEnd = Date.now() + SCRIPT_LIMITS.wallMs
    for (let i = 0; i < 100_000; i++) {
      const jobs = slice(() => vm.runtime.executePendingJobs())
      if (jobs.error) {
        const je = vm.dump(jobs.error) as { message?: string }
        jobs.error.dispose()
        if (isForced(je.message)) { abandon(); return emptyResult(ctx, forced(je.message ?? '')) }
        break
      }
      if (jobs.value > 0) continue
      if (pending.size === 0) break
      const left = wallEnd - Date.now()
      if (left <= 0) { abandon(); return emptyResult(ctx, `Script timed out after ${SCRIPT_LIMITS.wallMs / 1000}s waiting for pm.sendRequest`) }
      let timer: ReturnType<typeof setTimeout> | undefined
      await Promise.race([...[...pending].map((p) => p.settled), new Promise<void>((r) => { timer = setTimeout(r, left) })])
      clearTimeout(timer)
    }

    const out = slice(() => vm.evalCode('__result()', 'result.js'))
    if (out.error) {
      const e = vm.dump(out.error) as { message?: string }
      out.error.dispose()
      if (isForced(e.message)) abandon()
      return emptyResult(ctx, e.message === 'interrupted' ? forced('interrupted') : `Script failed: ${e.message ?? 'unknown error'}`)
    }
    const text = vm.dump(out.value) as string
    out.value.dispose()
    const parsed = JSON.parse(text) as ScriptResult
    // A forced stop inside an async function is caught by the script's own promise chain and surfaces here.
    if (parsed.error && isForced(parsed.error)) { abandon(); parsed.error = forced(parsed.error) }
    parsed.backend = backend
    return parsed
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    abandon()
    return emptyResult(ctx, /out of memory/i.test(msg) ? 'Script ran out of memory' : `Script engine error: ${msg}`)
  } finally {
    alive = false
    if (!abandoned) {
      // A script that pushed the VM to its limits can make QuickJS abort() while freeing it. That must never replace the
      // script's result (a throw in `finally` would), and the aborted module can't be trusted any more.
      try {
        for (const d of deferreds) { try { d.dispose() } catch { /* already disposed */ } }
        vm.dispose()
      } catch { modulePromise = undefined }
    }
  }
}

/** Library sources are fetched once per process and then kept. */
const libCache = new Map<string, string>()
function cachedLib(lib: string): string { const v = libCache.get(lib); if (v === undefined) throw new Error(`library ${lib} not preloaded`); return v }
export async function preloadLibs(source: string): Promise<void> {
  for (const lib of libsFor(source)) if (!libCache.has(lib)) libCache.set(lib, await libSource(lib))
}
