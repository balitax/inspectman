import { fromHar } from '@/lib/har'
import { uid } from '@/lib/utils'
import type { HttpRequest } from '@/types/request'
import type { RequestSource } from './request-source'

type Entry = chrome.devtools.network.Request

/** Convert a DevTools HAR entry (plus its response body, when textual) into the normalized model. */
function toRequest(entry: Entry): Promise<HttpRequest | null> {
  let req: HttpRequest
  try { [req] = fromHar({ log: { entries: [entry] } }) } catch { return Promise.resolve(null) }
  req.id = uid('cap')
  return new Promise((resolve) => {
    try {
      entry.getContent((content, encoding) => {
        if (content && !encoding) req.responseBody = content
        resolve(req)
      })
    } catch { resolve(req) }
  })
}

/** Live traffic of the inspected tab, via chrome.devtools.network. Only usable inside the DevTools panel. */
export const chromeRequestSource: RequestSource = {
  load: () =>
    new Promise((resolve) => {
      chrome.devtools.network.getHAR(async (log) => {
        const all = await Promise.all((log.entries as unknown as Entry[]).map(toRequest))
        resolve(all.filter((r): r is HttpRequest => r !== null))
      })
    }),
  subscribe: (onRequest) => {
    const listener = (entry: Entry) => { void toRequest(entry).then((r) => r && onRequest(r)) }
    chrome.devtools.network.onRequestFinished.addListener(listener)
    return () => chrome.devtools.network.onRequestFinished.removeListener(listener)
  },
}

/** Host of the page being inspected, kept up to date across navigations. */
export function watchInspectedHost(cb: (host: string) => void): () => void {
  const read = () => chrome.devtools.inspectedWindow.eval('location.host', ((res: unknown) => { if (typeof res === 'string') cb(res) }) as never)
  read()
  chrome.devtools.network.onNavigated.addListener(read)
  return () => chrome.devtools.network.onNavigated.removeListener(read)
}

/** Calls `cb` whenever the inspected tab navigates to a new page. */
export function watchNavigation(cb: () => void): () => void {
  chrome.devtools.network.onNavigated.addListener(cb)
  return () => chrome.devtools.network.onNavigated.removeListener(cb)
}

export const reloadInspectedPage = () => chrome.devtools.inspectedWindow.reload({})

/** DevTools' own theme, so the panel blends in. */
export const devtoolsThemeIsDark = () => chrome.devtools.panels.themeName === 'dark'
