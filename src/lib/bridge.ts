import type { RequestDraft } from '@/types/workspace'

/**
 * DevTools panel → full app hand-off. The panel and the app tab are separate JS contexts, so drafts are passed
 * through localStorage (an "inbox") and the service worker is asked to open/focus the app tab.
 */
const KEY = 'inspectly:inbox'

const read = (): RequestDraft[] => {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') as RequestDraft[] } catch { return [] }
}

export function openApp() {
  try { void chrome.runtime.sendMessage({ type: 'open-app' }) } catch { /* not in an extension */ }
}

export function sendDraftToApp(draft: RequestDraft) {
  localStorage.setItem(KEY, JSON.stringify([...read(), draft]))
  openApp()
}

/** Returns and clears any drafts waiting for the app. */
export function drainInbox(): RequestDraft[] {
  const list = read()
  if (list.length) localStorage.removeItem(KEY)
  return list
}

export const INBOX_KEY = KEY
