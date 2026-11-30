import { createMockRequests } from '@/data/mock-requests'
import type { HttpRequest } from '@/types/request'

/**
 * The only seam between the UI and wherever requests come from.
 * Today: mock data. Later: a Chrome adapter backed by `chrome.devtools.network`
 * (see `lib/har.ts#fromHar`) implementing this same interface — no UI changes needed.
 */
export interface RequestSource {
  load(): Promise<HttpRequest[]>
  /** Subscribe to newly captured requests. Returns an unsubscribe function. */
  subscribe?(onRequest: (r: HttpRequest) => void): () => void
}

export const mockRequestSource: RequestSource = {
  load: () => new Promise((resolve) => setTimeout(() => resolve(createMockRequests()), 450)),
}
