import { describe, expect, it } from 'vitest'
import { createMockRequests } from '@/data/mock-requests'
import { newAssertion } from '@/lib/client/assertions'
import { newDraft } from '@/lib/client/build'
import { restoreAfterReload } from '@/lib/restore'
import { persistable, useRequestStore } from '@/stores/request-store'
import { useSettingsStore } from '@/stores/settings-store'
import { useWorkspaceStore } from '@/stores/workspace-store'
import { json, setupWorkspace, stubFetch, wait } from '../helpers'

describe('history persistence', () => {
  it('keeps the newest 200 requests, truncates huge bodies, and never persists DevTools captures', () => {
    const many = Array.from({ length: 260 }, (_, i) => ({ ...createMockRequests()[0], id: `req_${i}`, responseBody: i === 259 ? 'x'.repeat(150_000) : 'ok' }))
    const kept = persistable([...many, { ...many[0], id: 'cap_live' }])
    expect(kept).toHaveLength(200)
    expect(kept.some((r) => r.id.startsWith('cap_'))).toBe(false)
    expect(kept.at(-1)?.responseBody?.endsWith('[truncated]')).toBe(true)
    expect(kept.at(-1)?.responseBody?.length).toBeLessThan(100_100)
  })

  it('survives a reload: History and each tab’s last response (with its test results) come back', async () => {
    stubFetch(() => json({ ok: true }, 201))
    const d = newDraft({ id: 't1', url: 'https://x.io/a', tests: [newAssertion({ source: 'status', value: '201' }), newAssertion({ source: 'body', op: 'contains', value: 'nope' })] })
    setupWorkspace([d])
    await useWorkspaceStore.getState().send('t1')
    await wait(400) // let the debounced write flush

    // ⌘R: memory is gone; only what was persisted remains
    useWorkspaceStore.setState({ responses: {} })
    await useWorkspaceStore.persist.rehydrate()
    await useRequestStore.persist.rehydrate()
    restoreAfterReload()

    const resp = useWorkspaceStore.getState().responses.t1
    expect(resp.request?.status).toBe(201)
    expect(resp.tests?.map((t) => t.passed)).toEqual([true, false])
    expect(useRequestStore.getState().requests).toHaveLength(1)
  })

  it('"clear on reload" wipes History and the saved response pointers', () => {
    useSettingsStore.setState({ clearOnClose: true })
    restoreAfterReload()
    expect(useRequestStore.getState().requests).toEqual([])
    expect(useWorkspaceStore.getState().lastResponses).toEqual({})
    useSettingsStore.setState({ clearOnClose: false })
  })
})
