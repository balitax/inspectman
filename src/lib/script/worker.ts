import { runScriptsCore, setCoreBackend } from './engine-core'
import type { HostRequest, HostResponse, ScriptBackend, ScriptContext, ScriptHost } from './types'

/**
 * Web Worker that hosts the QuickJS VM, so a runaway script can never freeze the UI and can be killed outright
 * (`worker.terminate()`). pm.sendRequest calls are forwarded to the main thread, which owns the network.
 */
type Incoming =
  | { type: 'run'; id: number; blocks: string[]; ctx: ScriptContext }
  | { type: 'response'; id: number; reqId: number; result?: HostResponse; error?: string }
  | { type: 'config'; backend: 'auto' | ScriptBackend }

const scope = self as unknown as { postMessage(m: unknown): void; onmessage: ((e: MessageEvent<Incoming>) => void) | null }
const waiting = new Map<number, { resolve: (r: HostResponse) => void; reject: (e: Error) => void }>()
let seq = 0

scope.onmessage = async (e) => {
  const m = e.data
  if (m.type === 'config') { setCoreBackend(m.backend); return }
  if (m.type === 'response') {
    const w = waiting.get(m.reqId)
    waiting.delete(m.reqId)
    if (m.error !== undefined) w?.reject(new Error(m.error))
    else w?.resolve(m.result as HostResponse)
    return
  }
  const host: ScriptHost = {
    sendRequest: (req: HostRequest) => new Promise<HostResponse>((resolve, reject) => {
      const reqId = ++seq
      waiting.set(reqId, { resolve, reject })
      scope.postMessage({ type: 'request', id: m.id, reqId, req })
    }),
  }
  const result = await runScriptsCore(m.blocks, m.ctx, host)
  scope.postMessage({ type: 'done', id: m.id, result })
}
