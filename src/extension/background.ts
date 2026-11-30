// MV3 service worker: opens (or focuses) the full Inspectman app when the toolbar icon is clicked.
const APP_URL = chrome.runtime.getURL('index.html')

async function openApp() {
  const [existing] = await chrome.tabs.query({ url: APP_URL })
  if (existing?.id !== undefined) {
    await chrome.tabs.update(existing.id, { active: true })
    if (existing.windowId !== undefined) await chrome.windows.update(existing.windowId, { focused: true })
  } else {
    await chrome.tabs.create({ url: APP_URL })
  }
}

chrome.runtime.onMessage.addListener((msg) => { if (msg?.type === 'open-app') void openApp() })
chrome.action.onClicked.addListener(() => void openApp())
chrome.runtime.onInstalled.addListener((d) => { if (d.reason === 'install') void openApp() })
