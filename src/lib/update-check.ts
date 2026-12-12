import { APP_VERSION, RELEASES_URL } from '@/lib/constants'
import { isDevtools, platform } from '@/lib/env'
import { httpFetch } from '@/lib/transport/http'
import { openExternal } from '@/lib/transport/links'
import { useSettingsStore } from '@/stores/settings-store'
import { useToastStore } from '@/stores/toast-store'

export interface UpdateInfo {
  /** Latest release version without the leading "v", for example "0.4.0". */
  version: string
  /** Release page URL. */
  url: string
  /** Release title, for example "Inspectman v0.4.0". */
  name: string
}

/** Persisted between checks so we don't hit GitHub on every launch. */
export interface CheckState {
  /** Epoch ms of the last successful check. */
  at?: number
  /** Version we already told the user about, so each release is announced once. */
  notified?: string | null
}

const LATEST_URL = 'https://api.github.com/repos/balitax/inspectman/releases/latest'
const STATE_KEY = 'inspectly:update-check'
/** Check at most once a day; a manual "Check now" bypasses this. */
export const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000

/** "v1.2.3", "1.2.3" and "1.2.3-rc.1" all become [1, 2, 3]. */
export function parseVersion(raw: string): number[] {
  const out: number[] = []
  for (const part of raw.trim().replace(/^v/i, '').split(/[.-]/)) {
    const n = Number(part)
    if (!Number.isInteger(n)) break
    out.push(n)
  }
  return out.length ? out : [0]
}

/** -1, 0 or 1 — compares two dotted versions numerically (missing parts count as 0). */
export function compareVersions(a: string, b: string): number {
  const x = parseVersion(a)
  const y = parseVersion(b)
  const len = Math.max(x.length, y.length)
  for (let i = 0; i < len; i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0)
    if (d !== 0) return d > 0 ? 1 : -1
  }
  return 0
}

/** True when `candidate` is a strictly newer release than `current`. */
export function isNewer(candidate: string, current: string): boolean {
  return compareVersions(candidate, current) > 0
}

export interface CheckOptions {
  /** Version to compare against; defaults to the running app version. */
  current?: string
  now?: () => number
  fetchJson?: (url: string) => Promise<unknown>
  readState?: () => CheckState | null
  writeState?: (s: CheckState) => void
  platform?: () => 'desktop' | 'extension' | 'web'
  /** Ignore the daily throttle and the "already announced" marker (manual check). */
  force?: boolean
}

const defaultRead = (): CheckState | null => {
  try {
    const raw = localStorage.getItem(STATE_KEY)
    return raw ? (JSON.parse(raw) as CheckState) : null
  } catch {
    return null
  }
}

const defaultWrite = (s: CheckState): void => {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(s))
  } catch {
    /* private mode / storage full — the next check simply runs again */
  }
}

const defaultFetch = async (url: string): Promise<unknown> => {
  const res = await httpFetch(url, { headers: { Accept: 'application/vnd.github+json' } })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

/**
 * Asks GitHub for the latest release and returns it when it is newer than the running version.
 *
 * - Only runs in the installed apps (desktop and extension), never in the web app or the DevTools panel.
 * - Throttled to one check per day and announces each version at most once.
 * - Network failures reject so callers can decide between "stay quiet" and "report an error".
 */
export async function checkForUpdate(opts: CheckOptions = {}): Promise<UpdateInfo | null> {
  if ((opts.platform ?? platform)() === 'web' || isDevtools) return null
  const now = (opts.now ?? Date.now)()
  const read = opts.readState ?? defaultRead
  const write = opts.writeState ?? defaultWrite
  const state = read() ?? {}
  if (!opts.force && state.at && now - state.at < CHECK_INTERVAL_MS) return null

  const latest = (await (opts.fetchJson ?? defaultFetch)(LATEST_URL)) as { tag_name?: unknown; html_url?: unknown; name?: unknown }
  const tag = typeof latest.tag_name === 'string' ? latest.tag_name.trim() : ''
  if (!tag) return null

  const info: UpdateInfo = {
    version: tag.replace(/^v/i, ''),
    url: typeof latest.html_url === 'string' && latest.html_url ? latest.html_url : RELEASES_URL,
    name: typeof latest.name === 'string' && latest.name ? latest.name : `Inspectman ${tag}`,
  }
  const current = opts.current ?? APP_VERSION
  const newer = isNewer(info.version, current)
  const alreadySaid = state.notified === info.version
  write({ at: now, notified: newer ? info.version : state.notified ?? null })
  if (!newer || (alreadySaid && !opts.force)) return null
  return info
}

/** Shows the "new version" toast with a button that opens the release page. */
export function showUpdateToast(info: UpdateInfo): void {
  useToastStore.getState().push(
    {
      kind: 'info',
      message: `${info.name} is available — you have v${APP_VERSION}.`,
      action: { label: 'View release', onClick: () => void openExternal(info.url) },
    },
    20000,
  )
}

/** Quiet startup check: announces a new release once, stays silent offline or when throttled. */
export async function notifyIfUpdate(opts: CheckOptions = {}): Promise<void> {
  if (!useSettingsStore.getState().notifyUpdates) return
  try {
    const info = await checkForUpdate(opts)
    if (info) showUpdateToast(info)
  } catch {
    /* offline or rate-limited — try again next launch */
  }
}

/** Settings → About: check right now and always report the outcome. */
export async function checkNow(): Promise<'update' | 'current' | 'failed'> {
  try {
    const info = await checkForUpdate({ force: true })
    if (info) {
      showUpdateToast(info)
      return 'update'
    }
    return 'current'
  } catch {
    return 'failed'
  }
}
