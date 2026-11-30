import { isExtension } from './env'

/** chrome.cookies wrappers (extension only). Browsers don't expose cookies to normal web pages. */
export const cookiesAvailable = isExtension && typeof chrome !== 'undefined' && !!chrome.cookies

export type BrowserCookie = chrome.cookies.Cookie

const urlFor = (c: { domain: string; path: string; secure: boolean }) => `${c.secure ? 'https' : 'http'}://${c.domain.replace(/^\./, '')}${c.path}`

export const listCookies = (domain: string): Promise<BrowserCookie[]> => chrome.cookies.getAll({ domain: domain.replace(/^\./, '') })

export async function saveCookie(c: { name: string; value: string; domain: string; path: string; secure: boolean; httpOnly: boolean; expirationDate?: number; hostOnly?: boolean }) {
  const saved = await chrome.cookies.set({
    url: urlFor(c), name: c.name, value: c.value, path: c.path, secure: c.secure, httpOnly: c.httpOnly,
    ...(c.hostOnly === false ? { domain: c.domain } : {}),
    ...(c.expirationDate ? { expirationDate: c.expirationDate } : {}),
  })
  if (!saved) throw new Error(chrome.runtime.lastError?.message ?? 'Chrome rejected this cookie')
  return saved
}

export const removeCookie = (c: BrowserCookie) => chrome.cookies.remove({ url: urlFor(c), name: c.name, storeId: c.storeId })
