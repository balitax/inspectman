/** True when running as an installed Chrome extension page. */
export const isExtension = typeof chrome !== 'undefined' && !!chrome.runtime?.id
/** True inside the DevTools panel (index.html?mode=devtools), where chrome.devtools is available. */
export const isDevtools = isExtension && !!chrome.devtools && new URLSearchParams(location.search).get('mode') === 'devtools'

/** True inside the Tauri desktop app (macOS / Windows). Checked at call time so tests can stub it. */
export const isDesktop = (): boolean => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
/** Where the app is running. */
export const platform = (): 'desktop' | 'extension' | 'web' => (isDesktop() ? 'desktop' : isExtension ? 'extension' : 'web')
