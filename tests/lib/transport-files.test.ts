import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { download } from '@/lib/export'
import { installExternalLinkHandler } from '@/lib/transport/links'
import { toast } from '@/stores/toast-store'

const invoke = vi.fn()
vi.mock('@tauri-apps/api/core', () => ({ invoke: (...a: unknown[]) => invoke(...a), Channel: class {} }))
const openUrl = vi.fn(async (_url: string) => undefined)
vi.mock('@tauri-apps/plugin-opener', () => ({ openUrl: (u: string) => openUrl(u) }))

const setDesktop = (on: boolean) => { if (on) (globalThis as Record<string, unknown>).__TAURI_INTERNALS__ = {}; else delete (globalThis as Record<string, unknown>).__TAURI_INTERNALS__ }

beforeEach(() => { invoke.mockReset(); openUrl.mockClear(); setDesktop(true) })
afterEach(() => { setDesktop(false); vi.restoreAllMocks() })

describe('download() on desktop', () => {
  it('opens the native Save dialog with only a suggested name and the text, and reports success', async () => {
    invoke.mockResolvedValue('/Users/me/Documents/api.openapi.yaml')
    const success = vi.spyOn(toast, 'success').mockImplementation(() => undefined as never)
    expect(await download('api.openapi.yaml', 'openapi: 3.0.3', 'application/yaml')).toBe(true)
    expect(invoke).toHaveBeenCalledWith('save_text_file', { defaultName: 'api.openapi.yaml', content: 'openapi: 3.0.3' })
    expect(success).toHaveBeenCalledWith('Saved to /Users/me/Documents/api.openapi.yaml')
  })

  it('cancelling the dialog is not an error and not a success', async () => {
    invoke.mockResolvedValue(null)
    const success = vi.spyOn(toast, 'success').mockImplementation(() => undefined as never)
    const error = vi.spyOn(toast, 'error').mockImplementation(() => undefined as never)
    expect(await download('a.json', '{}', 'application/json')).toBe(false)
    expect(success).not.toHaveBeenCalled()
    expect(error).not.toHaveBeenCalled()
  })

  it('a write failure is reported with the reason', async () => {
    invoke.mockRejectedValue('Could not write /x/a.json: Permission denied (os error 13)')
    const error = vi.spyOn(toast, 'error').mockImplementation(() => undefined as never)
    expect(await download('a.json', '{}', 'application/json')).toBe(false)
    expect(error.mock.calls[0][0]).toMatch(/Could not save a\.json: .*Permission denied/)
  })
})

describe('external links on desktop', () => {
  const setup = (origin = 'tauri://localhost') => {
    let handler: ((e: unknown) => void) | undefined
    const doc = (globalThis as unknown as { document: { addEventListener: unknown; removeEventListener: unknown } }).document
    doc.addEventListener = vi.fn((_t: string, fn: (e: unknown) => void) => { handler = fn })
    doc.removeEventListener = vi.fn()
    vi.stubGlobal('location', { href: `${origin}/`, origin })
    const off = installExternalLinkHandler()
    const click = (href: string | null, extra: Record<string, unknown> = {}) => {
      const preventDefault = vi.fn()
      const a = href === null ? null : { getAttribute: () => href }
      handler!({ defaultPrevented: false, button: 0, preventDefault, target: { closest: () => a }, ...extra })
      return preventDefault
    }
    return { click, off }
  }

  it('opens links to other sites in the default browser and keeps the app in place', async () => {
    const { click } = setup()
    const prevented = click('https://github.com/balitax/inspectman')
    expect(prevented).toHaveBeenCalled()
    await new Promise((r) => setTimeout(r, 0))
    expect(openUrl).toHaveBeenCalledWith('https://github.com/balitax/inspectman')
  })

  it('leaves in-app links, anchors, other buttons and handled clicks alone', () => {
    const { click } = setup()
    expect(click('#section')).not.toHaveBeenCalled()
    expect(click('/relative/path')).not.toHaveBeenCalled()
    expect(click('tauri://localhost/page')).not.toHaveBeenCalled()
    expect(click(null)).not.toHaveBeenCalled()
    expect(click('https://example.com', { button: 1 })).not.toHaveBeenCalled()
    expect(click('https://example.com', { defaultPrevented: true })).not.toHaveBeenCalled()
    expect(openUrl).not.toHaveBeenCalled()
  })

  it('does nothing outside the desktop app', () => {
    setDesktop(false)
    const doc = (globalThis as unknown as { document: { addEventListener: ReturnType<typeof vi.fn> } }).document
    doc.addEventListener = vi.fn()
    installExternalLinkHandler()
    expect(doc.addEventListener).not.toHaveBeenCalled()
  })
})
