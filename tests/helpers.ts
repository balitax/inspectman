import { kv, newDraft } from '@/lib/client/build'
import { useMockStore } from '@/stores/mock-store'
import { useRequestStore } from '@/stores/request-store'
import { useWorkspaceStore } from '@/stores/workspace-store'
import type { Auth, Collection, Environment, RequestDraft } from '@/types/workspace'

/** Puts the workspace into a known state: one collection holding `requests`, one active environment. */
export function setupWorkspace(requests: RequestDraft[], opts: { vars?: Record<string, string>; collection?: Partial<Collection>; environments?: Environment[] } = {}) {
  const env: Environment = { id: 'e1', name: 'Test', vars: Object.entries(opts.vars ?? {}).map(([k, v]) => kv(k, v)) }
  useWorkspaceStore.setState({
    collections: [{ id: 'c1', name: 'Col', requests, ...opts.collection }],
    environments: opts.environments ?? [env],
    activeEnvId: (opts.environments ?? [env])[0]?.id ?? null,
    globals: [],
    tabs: requests.map((d) => ({ draft: d, collectionId: 'c1', dirty: false })),
    activeTabId: requests[0]?.id ?? null,
    responses: {},
    lastResponses: {},
  })
  useMockStore.setState({ rules: [] })
  useRequestStore.setState({ requests: [] })
}

export const draft = newDraft
export const auth = (p: Partial<Auth>): Auth => ({ type: 'none', token: '', username: '', password: '', keyName: '', keyValue: '', ...p })

/** Installs a fake fetch that records calls and answers from `handler`. Returns the call log. */
export interface Call { method: string; url: string; headers: Headers; body: unknown }
export function stubFetch(handler: (c: Call) => Response | Promise<Response>) {
  const calls: Call[] = []
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const c: Call = { method: init?.method ?? 'GET', url: String(input), headers: new Headers(init?.headers), body: init?.body }
    calls.push(c)
    if (init?.signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    return handler(c)
  }) as typeof fetch
  return calls
}

export const json = (o: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', ...headers } })

export const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
