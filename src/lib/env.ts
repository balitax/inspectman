/** True when running as an installed Chrome extension page. */
export const isExtension = typeof chrome !== 'undefined' && !!chrome.runtime?.id
/** True inside the DevTools panel (index.html?mode=devtools), where chrome.devtools is available. */
export const isDevtools = isExtension && !!chrome.devtools && new URLSearchParams(location.search).get('mode') === 'devtools'
