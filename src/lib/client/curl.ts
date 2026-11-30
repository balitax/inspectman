import { toCurl } from '@/lib/curl'
import type { HttpRequest } from '@/types/request'
import type { RequestDraft } from '@/types/workspace'
import { buildResolved } from './build'

/** cURL for a draft, with {{variables}} and auth already resolved. Returns undefined when there's no URL yet. */
export function draftToCurl(draft: RequestDraft, vars: Record<string, string>): string | undefined {
  if (!draft.url.trim()) return undefined
  const r = buildResolved(draft, vars)
  return toCurl({ method: r.method, url: r.url, requestHeaders: r.headers, requestBody: r.body } as unknown as HttpRequest)
}
