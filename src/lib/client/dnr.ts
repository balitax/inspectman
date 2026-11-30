import { isExtension } from '@/lib/env'
import type { Header } from '@/types/request'

/**
 * Sets request headers that page-level APIs can't, by installing a temporary `declarativeNetRequest` session rule
 * scoped to this extension's own requests to one URL. Extension only. Used for forbidden fetch() headers (Cookie, Origin…)
 * and for WebSocket handshakes (Authorization, custom headers), which the browser WebSocket API can't set at all.
 */
let ruleSeq = 1000

export const dnrAvailable = () => isExtension && typeof chrome !== 'undefined' && !!chrome.declarativeNetRequest?.updateSessionRules

export async function applyHeaderRule(url: string, headers: Header[], resourceType: 'xmlhttprequest' | 'websocket'): Promise<{ applied: boolean; cleanup: () => Promise<void> }> {
  const none = { applied: false, cleanup: async () => {} }
  if (!dnrAvailable() || !headers.length) return none
  const id = ++ruleSeq
  try {
    await chrome.declarativeNetRequest.updateSessionRules({
      addRules: [{
        id, priority: 1,
        action: { type: 'modifyHeaders', requestHeaders: headers.map((h) => ({ header: h.name, operation: 'set', value: h.value })) },
        condition: { urlFilter: `|${url}|`, resourceTypes: [resourceType], initiatorDomains: [chrome.runtime.id] },
      }],
    } as unknown as chrome.declarativeNetRequest.UpdateRuleOptions)
  } catch { return none }
  let done = false
  return { applied: true, cleanup: async () => { if (done) return; done = true; try { await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [id] }) } catch { /* ignore */ } } }
}

/** Headers the WebSocket protocol itself controls; they can never be overridden. */
export const WS_RESERVED = /^(host|upgrade|connection|content-length|sec-websocket-[\w-]+)$/i
