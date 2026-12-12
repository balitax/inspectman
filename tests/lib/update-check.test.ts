import { describe, expect, it, vi } from 'vitest'
import { checkForUpdate, CHECK_INTERVAL_MS, compareVersions, isNewer, notifyIfUpdate, parseVersion } from '@/lib/update-check'

const release = (tag: string, url = `https://github.com/balitax/inspectman/releases/tag/${tag}`) => ({
  tag_name: tag,
  html_url: url,
  name: `Inspectman ${tag}`,
})

/** In-memory stand-in for the persisted check state. */
function memState(initial: Record<string, unknown> | null = null) {
  let state = initial
  return {
    read: () => state,
    write: (s: Record<string, unknown>) => { state = s },
    get value() { return state as Record<string, unknown> | null },
  }
}

const base = (over: Record<string, unknown> = {}) => ({
  platform: () => 'desktop' as const,
  current: '0.3.0',
  ...over,
})

describe('version comparison', () => {
  it('parses versions with or without a v prefix', () => {
    expect(parseVersion('v1.2.3')).toEqual([1, 2, 3])
    expect(parseVersion('0.4')).toEqual([0, 4])
    expect(parseVersion('1.2.3-rc.1')).toEqual([1, 2, 3])
    expect(parseVersion('nonsense')).toEqual([0])
  })

  it('compares numerically, not as strings', () => {
    expect(compareVersions('0.10.0', '0.9.0')).toBe(1)
    expect(compareVersions('v0.3.0', '0.3.0')).toBe(0)
    expect(isNewer('0.4.0', '0.3.0')).toBe(true)
    expect(isNewer('0.3.0', '0.3.0')).toBe(false)
    expect(isNewer('0.2.9', '0.3.0')).toBe(false)
  })
})

describe('checkForUpdate', () => {
  it('announces a newer release once and remembers it', async () => {
    const state = memState()
    const fetchJson = vi.fn(async () => release('v0.4.0'))
    const now = vi.fn(() => 1_000_000)

    const info = await checkForUpdate(base({ fetchJson, readState: state.read, writeState: state.write, now }))
    expect(info).toMatchObject({ version: '0.4.0', url: 'https://github.com/balitax/inspectman/releases/tag/v0.4.0' })
    expect(state.value).toEqual({ at: 1_000_000, notified: '0.4.0' })

    // A day later the same release is not announced a second time.
    now.mockReturnValue(1_000_000 + CHECK_INTERVAL_MS + 1)
    expect(await checkForUpdate(base({ fetchJson, readState: state.read, writeState: state.write, now }))).toBeNull()
    expect(fetchJson).toHaveBeenCalledTimes(2)
  })

  it('throttles to one check per day', async () => {
    const state = memState({ at: 1_000_000, notified: null })
    const fetchJson = vi.fn(async () => release('v0.4.0'))

    expect(await checkForUpdate(base({ fetchJson, readState: state.read, writeState: state.write, now: () => 1_500_000 }))).toBeNull()
    expect(fetchJson).not.toHaveBeenCalled()
  })

  it('stays quiet when the app is already up to date', async () => {
    const state = memState()
    const fetchJson = vi.fn(async () => release('v0.3.0'))
    expect(await checkForUpdate(base({ fetchJson, readState: state.read, writeState: state.write, now: () => 1 }))).toBeNull()
    expect(state.value?.notified).toBeNull()
  })

  it('a manual check bypasses the throttle and the once-per-version rule', async () => {
    const state = memState({ at: 1_000_000, notified: '0.4.0' })
    const fetchJson = vi.fn(async () => release('v0.4.0'))
    const info = await checkForUpdate(base({ fetchJson, readState: state.read, writeState: state.write, force: true }))
    expect(info?.version).toBe('0.4.0')
    expect(fetchJson).toHaveBeenCalledTimes(1)
  })

  it('never runs in the web app', async () => {
    const fetchJson = vi.fn(async () => release('v0.4.0'))
    expect(await checkForUpdate(base({ platform: () => 'web', fetchJson }))).toBeNull()
    expect(fetchJson).not.toHaveBeenCalled()
  })

  it('rejects when GitHub cannot be reached so callers can report it', async () => {
    const state = memState()
    const fetchJson = vi.fn(async () => { throw new Error('HTTP 403') })
    await expect(checkForUpdate(base({ fetchJson, readState: state.read, writeState: state.write }))).rejects.toThrow('HTTP 403')
    // A failed check must not consume the daily throttle.
    expect(state.value).toBeNull()
  })

  it('ignores a response without a tag name', async () => {
    const state = memState()
    expect(await checkForUpdate(base({ fetchJson: async () => ({}), readState: state.read, writeState: state.write }))).toBeNull()
    expect(state.value).toBeNull()
  })
})

describe('notifyIfUpdate', () => {
  it('shows a toast with a release link when a newer version exists', async () => {
    const { useToastStore } = await import('@/stores/toast-store')
    useToastStore.getState().toasts.forEach((t) => useToastStore.getState().dismiss(t.id))
    await notifyIfUpdate({ ...base(), fetchJson: async () => release('v0.9.0'), readState: () => null, writeState: () => {}, now: () => 1 })
    const t = useToastStore.getState().toasts.at(-1)
    expect(t?.message).toContain('v0.9.0')
    expect(t?.action?.label).toBe('View release')
    useToastStore.getState().dismiss(t!.id)
  })

  it('does nothing when the setting is off or the app is up to date', async () => {
    const { useSettingsStore } = await import('@/stores/settings-store')
    const { useToastStore } = await import('@/stores/toast-store')
    const fetchJson = vi.fn(async () => release('v0.9.0'))
    const before = useToastStore.getState().toasts.length

    useSettingsStore.getState().set('notifyUpdates', false)
    await notifyIfUpdate({ ...base(), fetchJson, readState: () => null, writeState: () => {} })
    expect(fetchJson).not.toHaveBeenCalled()

    useSettingsStore.getState().set('notifyUpdates', true)
    await notifyIfUpdate({ ...base(), current: '9.9.9', fetchJson, readState: () => null, writeState: () => {} })
    expect(fetchJson).toHaveBeenCalledTimes(1)
    expect(useToastStore.getState().toasts.length).toBe(before)
  })

  it('stays silent when GitHub is unreachable', async () => {
    await expect(notifyIfUpdate({ ...base(), fetchJson: async () => { throw new Error('offline') }, readState: () => null, writeState: () => {} })).resolves.toBeUndefined()
  })
})
