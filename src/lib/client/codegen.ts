import type { Resolved } from './build'
import { tryParseJson } from '@/lib/formatting'

export type CodeLang = 'curl' | 'fetch' | 'axios' | 'python' | 'go' | 'php' | 'swift' | 'kotlin'

export const CODE_LANGS: { id: CodeLang; label: string; ext: string }[] = [
  { id: 'curl', label: 'cURL', ext: 'sh' },
  { id: 'fetch', label: 'JavaScript — fetch', ext: 'js' },
  { id: 'axios', label: 'JavaScript — axios', ext: 'js' },
  { id: 'python', label: 'Python — requests', ext: 'py' },
  { id: 'go', label: 'Go — net/http', ext: 'go' },
  { id: 'php', label: 'PHP — cURL', ext: 'php' },
  { id: 'swift', label: 'Swift — URLSession', ext: 'swift' },
  { id: 'kotlin', label: 'Kotlin — OkHttp', ext: 'kt' },
]

const s = (v: string) => JSON.stringify(v) // double-quoted, escaped literal
const sq = (v: string) => `'${v.replace(/'/g, `'\\''`)}'`
const isJsonBody = (r: Resolved) => r.body !== undefined && /json/i.test(r.headers.find((h) => h.name.toLowerCase() === 'content-type')?.value ?? '') && tryParseJson(r.body).ok
const pretty = (body: string, indent: number) => JSON.stringify(JSON.parse(body), null, 2).replace(/\n/g, `\n${' '.repeat(indent)}`)
const hdrs = (r: Resolved) => r.headers.filter((h) => !/^(content-length|host)$/i.test(h.name))
const fileName = (f: { fileName?: string }) => f.fileName ?? 'file'

export function curlCommand(r: Resolved): string {
  const parts = [`curl ${sq(r.url)}`]
  if (r.method !== 'GET') parts.push(`-X ${r.method}`)
  if (r.signing?.type === 'digest') parts.push('--digest', `-u ${sq(`${r.signing.username}:${r.signing.password}`)}`)
  if (r.signing?.type === 'aws') parts.push(`--aws-sigv4 ${sq(`aws:amz:${r.signing.region}:${r.signing.service}`)}`, `--user ${sq(`${r.signing.accessKey}:${r.signing.secretKey}`)}`, ...(r.signing.sessionToken ? [`-H ${sq(`x-amz-security-token: ${r.signing.sessionToken}`)}`] : []))
  for (const h of hdrs(r)) parts.push(`-H ${sq(`${h.name}: ${h.value}`)}`)
  if (r.multipart) for (const f of r.multipart) parts.push(`-F ${sq(f.kind === 'file' ? `${f.key}=@${fileName(f)}` : `${f.key}=${f.value}`)}`)
  else if (r.body) parts.push(`--data-raw ${sq(isJsonBody(r) ? JSON.stringify(JSON.parse(r.body)) : r.body)}`)
  return parts.join(' \\\n  ')
}

function jsHeaders(r: Resolved, indent: string) {
  const h = hdrs(r)
  return h.length ? `{\n${h.map((x) => `${indent}  ${s(x.name)}: ${s(x.value)}`).join(',\n')}\n${indent}}` : '{}'
}

function fetchCode(r: Resolved): string {
  const out: string[] = []
  let body = ''
  if (r.multipart) {
    out.push('const form = new FormData();')
    for (const f of r.multipart) out.push(f.kind === 'file' ? `form.append(${s(f.key)}, fileInput.files[0] /* ${fileName(f)} */);` : `form.append(${s(f.key)}, ${s(f.value)});`)
    out.push('')
    body = '  body: form,\n'
  } else if (r.body) body = `  body: ${isJsonBody(r) ? `JSON.stringify(${pretty(r.body, 2)})` : s(r.body)},\n`
  out.push(`const response = await fetch(${s(r.url)}, {\n  method: ${s(r.method)},\n  headers: ${jsHeaders(r, '  ')},\n${body}});`, 'console.log(response.status, await response.text());')
  return out.join('\n')
}

function axiosCode(r: Resolved): string {
  const out = ["import axios from 'axios';", '']
  let data = ''
  if (r.multipart) {
    out.push('const form = new FormData();')
    for (const f of r.multipart) out.push(f.kind === 'file' ? `form.append(${s(f.key)}, fileInput.files[0] /* ${fileName(f)} */);` : `form.append(${s(f.key)}, ${s(f.value)});`)
    out.push('')
    data = '  data: form,\n'
  } else if (r.body) data = `  data: ${isJsonBody(r) ? pretty(r.body, 2) : s(r.body)},\n`
  out.push(`const response = await axios.request({\n  method: ${s(r.method.toLowerCase())},\n  url: ${s(r.url)},\n  headers: ${jsHeaders(r, '  ')},\n${data}});`, 'console.log(response.status, response.data);')
  return out.join('\n')
}

/** JSON value → Python literal (True/False/None), without touching string contents. */
function pyLiteral(v: unknown, depth: number): string {
  const pad = '    '.repeat(depth + 1), end = '    '.repeat(depth)
  if (v === null) return 'None'
  if (typeof v === 'boolean') return v ? 'True' : 'False'
  if (typeof v === 'number') return String(v)
  if (typeof v === 'string') return JSON.stringify(v)
  if (Array.isArray(v)) return v.length ? `[\n${v.map((x) => `${pad}${pyLiteral(x, depth + 1)}`).join(',\n')}\n${end}]` : '[]'
  const e = Object.entries(v as Record<string, unknown>)
  return e.length ? `{\n${e.map(([k, x]) => `${pad}${JSON.stringify(k)}: ${pyLiteral(x, depth + 1)}`).join(',\n')}\n${end}}` : '{}'
}

function pythonCode(r: Resolved): string {
  const h = hdrs(r)
  const out = ['import requests', '', `url = ${s(r.url)}`, `headers = {${h.length ? `\n${h.map((x) => `    ${s(x.name)}: ${s(x.value)},`).join('\n')}\n` : ''}}`]
  const args = ['headers=headers']
  if (r.multipart) {
    const text = r.multipart.filter((f) => f.kind === 'text'), files = r.multipart.filter((f) => f.kind === 'file')
    if (text.length) { out.push(`data = {\n${text.map((f) => `    ${s(f.key)}: ${s(f.value)},`).join('\n')}\n}`); args.push('data=data') }
    if (files.length) { out.push(`files = [\n${files.map((f) => `    (${s(f.key)}, (${s(fileName(f))}, open(${s(fileName(f))}, "rb"))),`).join('\n')}\n]`); args.push('files=files') }
  } else if (r.body) {
    if (isJsonBody(r)) { out.push(`payload = ${pyLiteral(JSON.parse(r.body), 0)}`); args.push('json=payload') }
    else { out.push(`payload = ${s(r.body)}`); args.push('data=payload') }
  }
  out.push('', `response = requests.request(${s(r.method)}, url, ${args.join(', ')})`, 'print(response.status_code, response.text)')
  return out.join('\n')
}

function goCode(r: Resolved): string {
  const out = ['package main', '', 'import (', '\t"fmt"', '\t"io"', '\t"net/http"']
  if (r.body) out.push('\t"strings"')
  out.push(')', '', 'func main() {')
  if (r.multipart) out.push('\t// multipart/form-data: build the body with mime/multipart (omitted here)', '\tvar body io.Reader = nil')
  else out.push(r.body ? `\tbody := strings.NewReader(${'`'}${r.body.replace(/`/g, '` + "`" + `')}${'`'})` : '\tvar body io.Reader = nil')
  out.push(`\treq, _ := http.NewRequest(${s(r.method)}, ${s(r.url)}, body)`)
  for (const h of hdrs(r)) out.push(`\treq.Header.Set(${s(h.name)}, ${s(h.value)})`)
  out.push('\tres, err := http.DefaultClient.Do(req)', '\tif err != nil {', '\t\tpanic(err)', '\t}', '\tdefer res.Body.Close()', '\tdata, _ := io.ReadAll(res.Body)', '\tfmt.Println(res.Status, string(data))', '}')
  return out.join('\n')
}

function phpCode(r: Resolved): string {
  const h = hdrs(r)
  const out = ['<?php', '$ch = curl_init();', `curl_setopt($ch, CURLOPT_URL, ${s(r.url)});`, 'curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);', `curl_setopt($ch, CURLOPT_CUSTOMREQUEST, ${s(r.method)});`]
  if (h.length) out.push(`curl_setopt($ch, CURLOPT_HTTPHEADER, [\n${h.map((x) => `    ${s(`${x.name}: ${x.value}`)},`).join('\n')}\n]);`)
  if (r.multipart) out.push(`curl_setopt($ch, CURLOPT_POSTFIELDS, [\n${r.multipart.map((f) => `    ${s(f.key)} => ${f.kind === 'file' ? `new CURLFile(${s(fileName(f))})` : s(f.value)},`).join('\n')}\n]);`)
  else if (r.body) out.push(`curl_setopt($ch, CURLOPT_POSTFIELDS, ${s(r.body).replace(/\$/g, '\\$')});`)
  out.push('$response = curl_exec($ch);', 'echo curl_getinfo($ch, CURLINFO_HTTP_CODE), " ", $response;', 'curl_close($ch);')
  return out.join('\n')
}

function swiftCode(r: Resolved): string {
  const out = ['import Foundation', '', `var request = URLRequest(url: URL(string: ${s(r.url)})!)`, `request.httpMethod = ${s(r.method)}`]
  for (const h of hdrs(r)) out.push(`request.setValue(${s(h.value)}, forHTTPHeaderField: ${s(h.name)})`)
  if (r.multipart) out.push('// multipart/form-data: build the body with a boundary (omitted here)')
  else if (r.body) out.push(`request.httpBody = ${s(r.body)}.data(using: .utf8)`)
  out.push('', 'let task = URLSession.shared.dataTask(with: request) { data, response, error in', '    if let data = data, let text = String(data: data, encoding: .utf8) {', '        print((response as? HTTPURLResponse)?.statusCode ?? 0, text)', '    }', '}', 'task.resume()')
  return out.join('\n')
}

function kotlinCode(r: Resolved): string {
  const out = ['import okhttp3.*', 'import okhttp3.MediaType.Companion.toMediaType', 'import okhttp3.RequestBody.Companion.toRequestBody', '', 'val client = OkHttpClient()']
  const ct = r.headers.find((h) => h.name.toLowerCase() === 'content-type')?.value ?? 'text/plain'
  if (r.multipart) {
    out.push('val body = MultipartBody.Builder().setType(MultipartBody.FORM)')
    for (const f of r.multipart) out.push(f.kind === 'file' ? `    .addFormDataPart(${s(f.key)}, ${s(fileName(f))}, java.io.File(${s(fileName(f))}).asRequestBody())` : `    .addFormDataPart(${s(f.key)}, ${s(f.value)})`)
    out.push('    .build()')
  } else if (r.body) out.push(`val body = ${s(r.body).replace(/\$/g, '\\$')}.toRequestBody(${s(ct)}.toMediaType())`)
  out.push('val request = Request.Builder()', `    .url(${s(r.url)})`)
  for (const h of hdrs(r)) if (!(r.multipart && h.name.toLowerCase() === 'content-type')) out.push(`    .addHeader(${s(h.name)}, ${s(h.value)})`)
  out.push(`    .method(${s(r.method)}, ${r.body || r.multipart ? 'body' : r.method === 'GET' || r.method === 'HEAD' ? 'null' : '"".toRequestBody(null)'})`, '    .build()', '', 'client.newCall(request).execute().use { println("${it.code} ${it.body?.string()}") }')
  return out.join('\n')
}

export function generateCode(lang: CodeLang, r: Resolved): string {
  switch (lang) {
    case 'curl': return curlCommand(r)
    case 'fetch': return fetchCode(r)
    case 'axios': return axiosCode(r)
    case 'python': return pythonCode(r)
    case 'go': return goCode(r)
    case 'php': return phpCode(r)
    case 'swift': return swiftCode(r)
    case 'kotlin': return kotlinCode(r)
  }
}
