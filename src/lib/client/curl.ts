import type { Auth, RequestDraft } from '@/types/workspace'
import { buildResolved } from './build'
import { curlCommand } from './codegen'

/** cURL for a draft, with {{variables}} and auth already resolved. Returns undefined when there's no URL yet. */
export function draftToCurl(draft: RequestDraft, vars: Record<string, string>, inheritedAuth?: Auth): string | undefined {
  if (!draft.url.trim()) return undefined
  return curlCommand(buildResolved(draft, vars, inheritedAuth))
}
