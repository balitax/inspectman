import { beforeEach, describe, expect, it } from 'vitest'
import { kv, newDraft } from '@/lib/client/build'
import { folderOf, titleOf } from '@/lib/client/folders'
import { useWorkspaceStore } from '@/stores/workspace-store'
import { setupWorkspace } from '../helpers'

const reqs = () => useWorkspaceStore.getState().collections[0].requests
const st = () => useWorkspaceStore.getState()
const sample = () => [
  newDraft({ id: 'r1', name: 'Login', folder: ['Auth'] }),
  newDraft({ id: 'r2', name: 'Token', folder: ['Auth', 'OAuth'] }),
  newDraft({ id: 'r3', name: 'Ping', folder: [] }),
]
beforeEach(() => setupWorkspace(sample()))

describe('collection structure', () => {
  it('renames a folder, including nested ones, in saved requests and open tabs', () => {
    st().renameFolder('c1', ['Auth'], 'Authentication')
    expect(reqs().map(folderOf)).toEqual([['Authentication'], ['Authentication', 'OAuth'], []])
    expect(st().tabs[0].draft.folder).toEqual(['Authentication'])
  })
  it('moves a request between folders and collections', () => {
    st().moveRequest('c1', 'r3', 'c1', ['Auth'])
    expect(reqs().find((r) => r.id === 'r3')?.folder).toEqual(['Auth'])
    st().createCollection('Other')
    const other = st().collections[1].id
    st().moveRequest('c1', 'r1', other, [])
    expect(st().collections[0].requests.map((r) => r.id)).toEqual(['r2', 'r3'])
    expect(st().collections[1].requests.map((r) => r.id)).toEqual(['r1'])
    expect(st().tabs.find((t) => t.draft.id === 'r1')?.collectionId).toBe(other)
  })
  it('duplicates a request next to the original and opens it', () => {
    st().duplicateRequest('c1', 'r1')
    expect(reqs().map((r) => r.name)).toEqual(['Login', 'Login copy', 'Token', 'Ping'])
    const copy = reqs()[1]
    expect(copy.id).not.toBe('r1')
    expect(st().activeTabId).toBe(copy.id)
  })
  it('deletes a folder (with undo) and a request', () => {
    st().deleteFolder('c1', ['Auth'])
    expect(reqs().map((r) => r.id)).toEqual(['r3'])
    st().restoreRequests('c1', [newDraft({ id: 'r1', folder: ['Auth'] })])
    expect(reqs()).toHaveLength(2)
    st().deleteRequest('c1', 'r3')
    expect(reqs().map((r) => r.id)).toEqual(['r1'])
  })
  it('saves a tab into a collection and clears its dirty flag', () => {
    st().updateDraft('r3', { url: 'https://x.io' })
    expect(st().tabs[2].dirty).toBe(true)
    st().saveTab('r3', 'c1', 'Ping v2')
    expect(reqs().find((r) => r.id === 'r3')).toMatchObject({ name: 'Ping v2', url: 'https://x.io' })
    expect(st().tabs[2].dirty).toBe(false)
  })
  it('closing a tab drops its response', () => {
    useWorkspaceStore.setState({ responses: { r1: { sending: false } } })
    st().closeTab('r1')
    expect(st().responses.r1).toBeUndefined()
    expect(st().tabs.map((t) => t.draft.id)).toEqual(['r2', 'r3'])
  })
  it('creates WebSocket / SSE requests', () => {
    st().addRequestTo('c1', ['Auth'], 'ws')
    expect(reqs().at(-1)).toMatchObject({ kind: 'ws', url: 'wss://', folder: ['Auth'] })
    st().newTab('sse')
    expect(st().tabs.at(-1)?.draft).toMatchObject({ kind: 'sse', url: '' })
  })
  it('titleOf strips a legacy folder prefix', () => {
    expect(titleOf(newDraft({ name: 'Auth / Login' }))).toBe('Login')
    expect(titleOf(newDraft({ name: 'Auth / Login', folder: [] }))).toBe('Auth / Login')
  })
})

describe('environments', () => {
  it('adds, updates, deletes and falls back to another active environment', () => {
    const id = st().addEnvironment()
    st().updateEnvironment(id, { name: 'Prod', vars: [kv('a', '1')] })
    expect(st().environments.find((e) => e.id === id)?.name).toBe('Prod')
    st().setActiveEnv(id)
    st().deleteEnvironment(id)
    expect(st().activeEnvId).toBe('e1')
  })
})
