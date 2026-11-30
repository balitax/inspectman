import { beforeEach, describe, expect, it } from 'vitest'
import { kv } from '@/lib/client/build'
import { useWorkspaceStore } from '@/stores/workspace-store'
import { draft, setupWorkspace } from '../helpers'

describe('replaceCollection / upsertEnvironment (used by Git sync)', () => {
  beforeEach(() => {
    const reqs = [{ ...draft(), id: 'r1', name: 'A', url: 'http://old' }, { ...draft(), id: 'r2', name: 'B' }]
    setupWorkspace(reqs, { collection: { id: 'c1', name: 'Col', requests: reqs } })
  })

  it('updates the collection in place; open unedited tabs follow, dirty tabs keep their edits', () => {
    useWorkspaceStore.setState((s) => ({ tabs: s.tabs.map((t) => (t.draft.id === 'r2' ? { ...t, dirty: true, draft: { ...t.draft, url: 'http://unsaved' } } : t)) }))
    const st = useWorkspaceStore.getState()
    st.replaceCollection({ ...st.collections[0], requests: st.collections[0].requests.map((r) => ({ ...r, url: 'http://new' })) })
    const after = useWorkspaceStore.getState()
    expect(after.collections).toHaveLength(1)
    expect(after.collections[0].requests.every((r) => r.url === 'http://new')).toBe(true)
    expect(after.tabs.find((t) => t.draft.id === 'r1')?.draft.url).toBe('http://new')
    expect(after.tabs.find((t) => t.draft.id === 'r2')?.draft.url).toBe('http://unsaved')
  })

  it('upsertEnvironment adds new environments and replaces existing ones by id', () => {
    const st = useWorkspaceStore.getState()
    st.upsertEnvironment({ id: 'e1', name: 'Renamed', vars: [kv('k', 'v')] })
    st.upsertEnvironment({ id: 'e2', name: 'Other', vars: [] })
    const envs = useWorkspaceStore.getState().environments
    expect(envs.map((e) => [e.id, e.name])).toEqual([['e1', 'Renamed'], ['e2', 'Other']])
  })
})
