import { tryParseJson } from '@/lib/formatting'
import type { HttpRequest } from '@/types/request'
import { kv, newDraft, parseQuery } from './build'

/** Turn a captured/history request back into an editable draft. */
export function draftFromHttpRequest(r: HttpRequest) {
  const bodyType = r.requestBody ? (tryParseJson(r.requestBody).ok ? 'json' : 'text') : 'none'
  return newDraft({
    name: `${r.method} ${r.path.split('?')[0]}`,
    method: r.method,
    url: r.url,
    params: parseQuery(r.url),
    headers: r.requestHeaders.filter((h) => !h.name.startsWith(':') && !/^(content-length|host|cookie|user-agent|origin|referer|accept-encoding|sec-.*)$/i.test(h.name)).map((h) => kv(h.name, h.value)),
    bodyType,
    body: r.requestBody ?? '',
  })
}
