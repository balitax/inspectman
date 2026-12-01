import { isDesktop, isExtension } from './env'
import { listJar, removeJarCookie, setJarCookie, type JarCookie } from './cookie-jar'

/**
 * Cookie access for the Cookies dialog.
 * - Extension: the browser's real cookies (chrome.cookies).
 * - Desktop app: Inspectman's own cookie jar (src/lib/cookie-jar.ts).
 * - Web app: browsers don't expose cookies to normal pages, so there is nothing to manage.
 */
const extensionCookies = isExtension && typeof chrome !== 'undefined' && !!chrome.cookies
export const cookiesAvailable = isDesktop() || extensionCookies

export interface BrowserCookie {
  name: string
  value: string
  domain: string
  hostOnly: boolean
  path: string
  secure: boolean
  httpOnly: boolean
  sameSite?: string
  session: boolean
  /** seconds since the epoch */
  expirationDate?: number
  storeId: string
}

const urlFor = (c: { domain: string; path: string; secure: boolean }) => `${c.secure ? 'https' : 'http'}://${c.domain.replace(/^\./, '')}${c.path}`
const fromJar = (c: JarCookie): BrowserCookie => ({
  name: c.name, value: c.value, domain: c.hostOnly ? c.domain : `.${c.domain}`, hostOnly: c.hostOnly, path: c.path, secure: c.secure, httpOnly: c.httpOnly,
  sameSite: c.sameSite ?? 'unspecified', session: c.expiresAt === undefined, expirationDate: c.expiresAt === undefined ? undefined : c.expiresAt / 1000, storeId: 'jar',
})

export async function listCookies(domain: string): Promise<BrowserCookie[]> {
  if (isDesktop()) return listJar(domain).map(fromJar)
  return (await chrome.cookies.getAll({ domain: domain.replace(/^\./, '') })) as BrowserCookie[]
}

export async function saveCookie(c: { name: string; value: string; domain: string; path: string; secure: boolean; httpOnly: boolean; expirationDate?: number; hostOnly?: boolean }): Promise<BrowserCookie> {
  if (isDesktop()) {
    const jarCookie = { name: c.name, value: c.value, domain: c.domain.replace(/^\./, '').toLowerCase(), hostOnly: c.hostOnly !== false, path: c.path || '/', secure: c.secure, httpOnly: c.httpOnly, expiresAt: c.expirationDate ? c.expirationDate * 1000 : undefined }
    setJarCookie(jarCookie)
    return fromJar({ ...jarCookie, createdAt: Date.now() })
  }
  const saved = await chrome.cookies.set({
    url: urlFor(c), name: c.name, value: c.value, path: c.path, secure: c.secure, httpOnly: c.httpOnly,
    ...(c.hostOnly === false ? { domain: c.domain } : {}),
    ...(c.expirationDate ? { expirationDate: c.expirationDate } : {}),
  })
  if (!saved) throw new Error(chrome.runtime.lastError?.message ?? 'Chrome rejected this cookie')
  return saved as BrowserCookie
}

export async function removeCookie(c: BrowserCookie): Promise<unknown> {
  if (isDesktop()) { removeJarCookie({ name: c.name, domain: c.domain.replace(/^\./, '').toLowerCase(), path: c.path }); return }
  return chrome.cookies.remove({ url: urlFor(c), name: c.name, storeId: c.storeId })
}

/** What the Cookies dialog should tell the user about where these cookies live. */
export const cookieStoreNote = () => isDesktop()
  ? 'These are the cookies in Inspectman’s own jar, kept on this computer. Turn on Settings → Send cookies with requests to store cookies from responses and send them with later requests.'
  : 'These are your real browser cookies for the domain. Turn on Settings → Send browser cookies with requests to include them when Inspectman sends a request.'
