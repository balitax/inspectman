import type { MockRuleInput } from '@/types/mock'
import type { HttpRequest } from '@/types/request'
import { prettyJson, tryParseJson } from './formatting'

// Response headers worth replaying. Dates, cookies, server banners, lengths etc. would only be wrong or misleading.
const KEEP = /^(content-type|cache-control|etag|location|retry-after|link|www-authenticate|access-control-.*)$/i

/** Builds a mock rule that reproduces a captured/sent request's response. */
export function ruleFromRequest(r: HttpRequest): MockRuleInput {
  const pathname = r.path.split('?')[0]
  const body = r.responseBody ?? ''
  return {
    name: `${r.method} ${pathname} → ${r.status}`,
    method: r.method,
    // Keep the query when there is one so the mock only answers that exact call; otherwise match the path.
    urlPattern: r.path.includes('?') ? r.path : pathname,
    status: r.status,
    headers: r.responseHeaders.filter((h) => KEEP.test(h.name)),
    body: tryParseJson(body).ok ? prettyJson(body) : body,
    enabled: true,
  }
}
