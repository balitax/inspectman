import { SCRIPT_LIMITS, diffVars, type ScriptBackend, type ScriptContext, type ScriptHost, type ScriptResult } from './types'

export { SCRIPT_LIMITS, diffVars }
export type { ScriptContext, ScriptHost, ScriptResult, ScriptBackend }
export * from './types'

/**
 * Public entry point for running scripts.
 *
 * Scripts run in a Web Worker (the UI never blocks and a runaway script is killed with `terminate()`).
 * Where no Worker exists, or it can't start (restrictive CSP), they run in-process instead — same engine, same limits,
 * but a pathological script could then briefly block the page.
 */
let worker: Worker | undefined
let workerBroken = false
let forceInProcess = false
let lastBackend: ScriptBackend | undefined
let queue: Promise<unknown> = Promise.resolve()
let seq = 0

const emptyResult = (ctx: ScriptContext, error: string): ScriptResult => ({
  environment: ctx.environment, collectionVariables: ctx.collectionVariables, globals: ctx.globals, local: {},
  request: { method: ctx.request.method, url: ctx.request.url, headers: ctx.request.headers.map((h) => ({ ...h, disabled: !!h.disabled })), headersChanged: false, bodyRaw: ctx.request.body.raw, bodyChanged: false },
  tests: [], logs: [], nextSet: false, next: null, error, backend: lastBackend,
})
/** The in-process engine is loaded on demand, so the main bundle doesn't carry it unless the Worker is unavailable. */
const inProcess = async (blocks: string[], ctx: ScriptContext, host?: ScriptHost) => (await import('./engine-core')).runScriptsCore(blocks, ctx, host)

export const getScriptBackend = () => lastBackend
/** Test hook / escape hatch. */
export function setScriptBackend(b: 'auto' | ScriptBackend) {
  void import('./engine-core').then((c) => c.setCoreBackend(b))
  lastBackend = undefined
  worker?.postMessage({ type: 'config', backend: b })
}
/** Run scripts in this thread instead of the Worker (used by tests). */
export function setScriptWorker(enabled: boolean) { forceInProcess = !enabled; if (!enabled) killWorker() }

function killWorker() { worker?.terminate(); worker = undefined }
function getWorker(): Worker {
  worker ??= new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  return worker
}

/** Runs `blocks` in order (e.g. collection script, then request script) in one fresh VM. Runs are serialized. */
export function runScripts(blocks: string[], ctx: ScriptContext, host?: ScriptHost): Promise<ScriptResult> {
  const run = () => runOne(blocks, ctx, host).then((r) => { if (r.backend) lastBackend = r.backend; return r })
  const p = queue.then(run, run)
  queue = p.catch(() => undefined)
  return p
}

async function runOne(blocks: string[], ctx: ScriptContext, host?: ScriptHost): Promise<ScriptResult> {
  if (blocks.every((b) => !b.trim())) return emptyResult(ctx, '')
  if (typeof Worker === 'undefined' || workerBroken || forceInProcess) return inProcess(blocks, ctx, host)

  return new Promise<ScriptResult>((resolve) => {
    let w: Worker
    try { w = getWorker() } catch { workerBroken = true; resolve(inProcess(blocks, ctx, host)); return }
    const id = ++seq
    const start = Date.now()
    let last = start
    let outstanding = 0
    let finished = false

    const cleanup = () => { clearInterval(watchdog); w.removeEventListener('message', onMessage); w.removeEventListener('error', onError) }
    const finish = (r: ScriptResult) => { if (finished) return; finished = true; cleanup(); resolve(r) }

    const onMessage = (e: MessageEvent) => {
      const m = e.data as { type: string; id: number; reqId?: number; req?: Parameters<ScriptHost['sendRequest']>[0]; result?: ScriptResult }
      if (m.id !== id) return
      last = Date.now()
      if (m.type === 'request') {
        outstanding++
        const call = host ? host.sendRequest(m.req!) : Promise.reject(new Error('pm.sendRequest is not available here'))
        call.then((result) => w.postMessage({ type: 'response', id, reqId: m.reqId, result }), (err) => w.postMessage({ type: 'response', id, reqId: m.reqId, error: err instanceof Error ? err.message : String(err) }))
          .finally(() => { outstanding--; last = Date.now() })
      } else if (m.type === 'done') finish(m.result as ScriptResult)
    }
    // The worker script itself failed to load or start (CSP, bad build): use the in-process engine from now on.
    const onError = () => { workerBroken = true; killWorker(); if (!finished) { finished = true; cleanup(); resolve(inProcess(blocks, ctx, host)) } }

    // Hard stop: if the worker goes silent for longer than the CPU budget allows, or the run exceeds the wall-clock cap, kill it.
    const watchdog = setInterval(() => {
      const silent = Date.now() - last
      if ((outstanding === 0 && silent > SCRIPT_LIMITS.timeoutMs + 2500) || Date.now() - start > SCRIPT_LIMITS.wallMs + 5000) {
        killWorker()
        finish(emptyResult(ctx, `Script timed out after ${SCRIPT_LIMITS.timeoutMs / 1000}s`))
      }
    }, 250)

    w.addEventListener('message', onMessage)
    w.addEventListener('error', onError)
    w.postMessage({ type: 'run', id, blocks, ctx })
  })
}
