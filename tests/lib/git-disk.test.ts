import { beforeEach, describe, expect, it } from 'vitest'
import { kv } from '@/lib/client/build'
import { applyFiles } from '@/lib/git/actions'
import { readFiles, writeFiles } from '@/lib/git/disk'
import { collectionToFiles, environmentsToFiles } from '@/lib/git/format'
import { useWorkspaceStore } from '@/stores/workspace-store'
import { auth, draft, setupWorkspace } from '../helpers'

/** In-memory stand-in for a FileSystemDirectoryHandle. */
function fakeDir(name = 'root', tree: Record<string, any> = {}): any {
  const find = (n: string) => tree[n]
  return {
    name,
    async getDirectoryHandle(n: string, o?: { create?: boolean }) {
      if (!tree[n]) { if (!o?.create) throw new Error('nf'); tree[n] = {} }
      return fakeDir(n, tree[n])
    },
    async getFileHandle(n: string, o?: { create?: boolean }) {
      if (typeof find(n) !== 'string' && !o?.create) throw new Error('nf')
      return { getFile: async () => ({ text: async () => tree[n] }), createWritable: async () => ({ write: async (d: string) => { tree[n] = d }, close: async () => {} }) }
    },
    async removeEntry(n: string) { delete tree[n] },
    async *entries() {
      for (const [n, v] of Object.entries(tree)) yield [n, typeof v === 'string' ? { kind: 'file', getFile: async () => ({ text: async () => v }) } : { kind: 'directory', ...fakeDir(n, v) }]
    },
    tree,
  }
}

describe('git disk layer', () => {
  it('writes, reads back, only rewrites changes, and prunes stale managed files', async () => {
    const root = fakeDir()
    const c = { id: 'c1', name: 'Api', requests: [{ ...draft(), id: 'r1', name: 'A' }, { ...draft(), id: 'r2', name: 'B' }] }
    const files = collectionToFiles(c, { dir: 'api' })
    expect(await writeFiles(root, files, ['api'])).toMatchObject({ written: 3, unchanged: 0, removed: 0 })
    expect(await writeFiles(root, files, ['api'])).toMatchObject({ written: 0, unchanged: 3 })
    expect(await readFiles(root)).toEqual(files)

    root.tree['README.json'] = '{}'                       // unrelated file: never touched
    const fewer = collectionToFiles({ ...c, requests: [c.requests[0]] }, { dir: 'api' })
    const r = await writeFiles(root, fewer, ['api'])
    expect(r.removed).toBe(1)
    expect(Object.keys(await readFiles(root)).sort()).toEqual(['README.json', 'api/a.request.json', 'api/inspectman.collection.json'])
  })
})

describe('applyFiles', () => {
  beforeEach(() => setupWorkspace([]))

  it('adds a new collection and environments', () => {
    const files = { ...collectionToFiles({ id: 'n1', name: 'New', requests: [{ ...draft(), id: 'x', name: 'X' }] }, { dir: 'new' }), ...environmentsToFiles([{ id: 'e9', name: 'Stage', vars: [kv('h', 'v')] }]) }
    const r = applyFiles(files)
    expect(r).toEqual({ collections: [{ name: 'New', requests: 1, updated: false }], environments: 1 })
    expect(useWorkspaceStore.getState().collections.map((c) => c.id)).toContain('n1')
    expect(useWorkspaceStore.getState().environments.find((e) => e.id === 'e9')?.vars[0].value).toBe('')
  })

  it('updates in place by id, keeping local secrets, env values, and dirty tabs', () => {
    const local = { id: 'c1', name: 'Col', requests: [{ ...draft(), id: 'r1', name: 'A', url: 'http://old', auth: auth({ type: 'bearer', token: 'MINE' }) }, { ...draft(), id: 'r2', name: 'B' }] }
    setupWorkspace(local.requests, { collection: local, environments: [{ id: 'e1', name: 'Test', vars: [kv('k', 'localval')] }] })
    useWorkspaceStore.setState((s) => ({ tabs: s.tabs.map((t) => (t.draft.id === 'r2' ? { ...t, dirty: true, draft: { ...t.draft, url: 'http://unsaved' } } : t)) }))

    const upstream = { ...local, requests: local.requests.map((r) => ({ ...r, url: 'http://new' })) }
    const files = { ...collectionToFiles(upstream, { dir: 'col' }), ...environmentsToFiles([{ id: 'e1', name: 'Test', vars: [kv('k', 'x')] }]) }
    expect(applyFiles(files).collections[0].updated).toBe(true)

    const st = useWorkspaceStore.getState()
    expect(st.collections).toHaveLength(1)
    expect(st.collections[0].requests[0]).toMatchObject({ url: 'http://new', auth: { token: 'MINE' } })
    expect(st.tabs.find((t) => t.draft.id === 'r1')?.draft.url).toBe('http://new')
    expect(st.tabs.find((t) => t.draft.id === 'r2')?.draft.url).toBe('http://unsaved')
    expect(st.environments[0].vars[0].value).toBe('localval')
  })

  it('rejects folders without a collection', () => {
    expect(() => applyFiles({ 'x.json': '{}' })).toThrow(/No Inspectman collection/)
  })
})
