import { tryParseJson } from '@/lib/formatting'
import type { HttpMethod } from '@/types/request'
import type { BodyType, RequestDraft } from '@/types/workspace'
import { emptyAuth, kv, newDraft, parseQuery } from './build'

/** Splits a shell command line into tokens, honouring '…', "…", $'…', backslash escapes and line continuations. */
export function shellSplit(input: string): string[] {
  const src = input.replace(/\\\r?\n/g, ' ').replace(/\^\r?\n/g, ' ')
  const out: string[] = []
  let cur = '', has = false, i = 0
  while (i < src.length) {
    const c = src[i]
    if (/\s/.test(c)) { if (has) { out.push(cur); cur = ''; has = false } i++; continue }
    has = true
    if (c === "'") { const j = src.indexOf("'", i + 1); cur += src.slice(i + 1, j < 0 ? undefined : j); i = j < 0 ? src.length : j + 1; continue }
    if (c === '$' && src[i + 1] === "'") {
      i += 2
      while (i < src.length && src[i] !== "'") {
        if (src[i] === '\\' && i + 1 < src.length) { const n = src[i + 1]; cur += n === 'n' ? '\n' : n === 't' ? '\t' : n === 'r' ? '\r' : n; i += 2 } else cur += src[i++]
      }
      i++; continue
    }
    if (c === '"') {
      i++
      while (i < src.length && src[i] !== '"') { if (src[i] === '\\' && /["\\$`]/.test(src[i + 1] ?? '')) { cur += src[i + 1]; i += 2 } else cur += src[i++] }
      i++; continue
    }
    if (c === '\\' && i + 1 < src.length) { cur += src[i + 1]; i += 2; continue }
    cur += c; i++
  }
  if (has) out.push(cur)
  return out
}

export const looksLikeCurl = (text: string) => /^\s*curl(\s|$)/i.test(text)

const METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'])
const FLAGS_WITH_VALUE = new Set(['-X', '--request', '-H', '--header', '-d', '--data', '--data-raw', '--data-binary', '--data-ascii', '--data-urlencode', '-F', '--form', '-u', '--user', '-A', '--user-agent', '-b', '--cookie', '-e', '--referer', '--url', '-o', '--output', '-m', '--max-time', '--connect-timeout', '-x', '--proxy', '--cacert', '--cert', '--key', '-w', '--write-out', '--retry', '-T', '--upload-file'])

/** Parses a `curl …` command (Chrome “Copy as cURL”, docs snippets, etc.) into an editable request. Throws on invalid input. */
export function parseCurl(text: string): RequestDraft {
  if (!looksLikeCurl(text)) throw new Error('That does not look like a cURL command — it should start with “curl”.')
  const tokens = shellSplit(text.trim()).slice(1)
  let method: string | undefined, url = '', getMode = false, head = false
  const headers: { k: string; v: string }[] = []
  const data: string[] = []
  const form: string[] = []
  let user: string | undefined

  for (let i = 0; i < tokens.length; i++) {
    let t = tokens[i], inline: string | undefined
    if (t.startsWith('--') && t.includes('=')) { inline = t.slice(t.indexOf('=') + 1); t = t.slice(0, t.indexOf('=')) }
    else if (/^-[A-Za-z]./.test(t) && FLAGS_WITH_VALUE.has(t.slice(0, 2)) && !t.startsWith('--')) { inline = t.slice(2); t = t.slice(0, 2) }
    const val = () => inline ?? tokens[++i] ?? ''
    if (!t.startsWith('-')) { if (!url) url = t; continue }
    switch (t) {
      case '-X': case '--request': method = val().toUpperCase(); break
      case '-H': case '--header': { const h = val(); const k = h.indexOf(':'); if (k > 0) headers.push({ k: h.slice(0, k).trim(), v: h.slice(k + 1).trim() }); break }
      case '-d': case '--data': case '--data-raw': case '--data-binary': case '--data-ascii': data.push(val()); break
      case '--data-urlencode': { const v = val(); const e = v.indexOf('='); data.push(e >= 0 ? `${v.slice(0, e)}=${encodeURIComponent(v.slice(e + 1))}` : encodeURIComponent(v)); break }
      case '-F': case '--form': form.push(val()); break
      case '-u': case '--user': user = val(); break
      case '-A': case '--user-agent': headers.push({ k: 'User-Agent', v: val() }); break
      case '-b': case '--cookie': headers.push({ k: 'Cookie', v: val() }); break
      case '-e': case '--referer': headers.push({ k: 'Referer', v: val() }); break
      case '--url': url = val(); break
      case '-G': case '--get': getMode = true; break
      case '-I': case '--head': head = true; break
      default: if (FLAGS_WITH_VALUE.has(t)) val() // flag we ignore but must consume its value
    }
  }
  if (!url) throw new Error('No URL found in the cURL command.')

  const hasBody = data.length > 0 || form.length > 0
  const finalMethod = (method ?? (head ? 'HEAD' : getMode ? 'GET' : hasBody ? 'POST' : 'GET')) as HttpMethod
  const d = newDraft({ method: METHODS.has(finalMethod) ? finalMethod : 'GET' })

  if (getMode && data.length) url += (url.includes('?') ? '&' : '?') + data.join('&')
  d.url = url
  d.params = parseQuery(url)

  const ct = headers.find((h) => h.k.toLowerCase() === 'content-type')?.v.toLowerCase() ?? ''
  let rest = headers.filter((h) => h.k.toLowerCase() !== 'content-type' || !(ct.includes('json') || ct.includes('xml') || ct.includes('html') || ct.includes('x-www-form-urlencoded') || ct.includes('multipart')))

  const authHeader = rest.find((h) => h.k.toLowerCase() === 'authorization')
  if (user !== undefined) { const c = user.indexOf(':'); d.auth = { ...emptyAuth(), type: 'basic', username: c < 0 ? user : user.slice(0, c), password: c < 0 ? '' : user.slice(c + 1) } }
  else if (authHeader && /^bearer\s+/i.test(authHeader.v)) { d.auth = { ...emptyAuth(), type: 'bearer', token: authHeader.v.replace(/^bearer\s+/i, '') }; rest = rest.filter((h) => h !== authHeader) }

  d.headers = rest.map((h) => kv(h.k, h.v))

  if (!getMode && form.length) {
    d.bodyType = 'formdata'
    d.multipart = form.map((f) => { const e = f.indexOf('='); const k = e < 0 ? f : f.slice(0, e), v = e < 0 ? '' : f.slice(e + 1); return v.startsWith('@') ? { ...kv(k, ''), type: 'file' as const, fileName: v.slice(1).split(';')[0].split('/').pop() } : { ...kv(k, v), type: 'text' as const } })
  } else if (!getMode && data.length) {
    const body = data.join('&')
    let type: BodyType = 'text'
    if (ct.includes('json') || (!ct && tryParseJson(body).ok)) type = 'json'
    else if (ct.includes('xml')) type = 'xml'
    else if (ct.includes('html')) type = 'html'
    else if (ct.includes('x-www-form-urlencoded') || (!ct && /^[^=&\s]+=[^&]*(&[^=&\s]+=[^&]*)*$/.test(body))) type = 'urlencoded'
    d.bodyType = type
    if (type === 'urlencoded') d.form = parseQuery(`?${body}`)
    else d.body = type === 'json' && tryParseJson(body).ok ? JSON.stringify(JSON.parse(body), null, 2) : body
  }
  try { d.name = `${d.method} ${new URL(url.replace(/\{\{[^}]+\}\}/g, 'x')).pathname}` } catch { d.name = `${d.method} ${url}` }
  return d
}
