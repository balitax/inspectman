import { computeStatistics } from '@/data/mock-statistics'
import { toCurl } from '@/lib/curl'
import { formatBytes, formatDuration, formatPercent } from '@/lib/formatting'
import { maskRequest } from '@/lib/mask'
import type { ContextKind } from '@/types/ai'
import type { Header, HttpRequest } from '@/types/request'

/** AI payloads are ALWAYS masked (auth, cookies, sensitive JSON), independent of the display settings. */
const FORCE = { maskAuthorization: true, maskCookies: true, maskSensitiveJson: true } as const

const clip = (s: string | undefined, n = 6000) => (!s ? '(none)' : s.length > n ? `${s.slice(0, n)}\n… [truncated ${s.length - n} chars]` : s)
const hdrs = (h: Header[]) => h.filter((x) => !x.name.startsWith(':')).map((x) => `${x.name}: ${x.value}`).join('\n')

export function describeRequest(raw: HttpRequest): string {
  const r = maskRequest(raw, FORCE)
  const t = r.timing
  return [
    `${r.method} ${r.url}`,
    `Status: ${r.status} ${r.statusText} · Duration: ${formatDuration(r.duration)} · Size: ${formatBytes(r.size)} · Type: ${r.resourceType} · Protocol: ${r.protocol}`,
    `Timing (ms): dns ${t.dns}, connect ${t.connect}, ssl ${t.ssl}, send ${t.send}, wait(TTFB) ${t.wait}, receive ${t.receive}`,
    `\n--- Request headers ---\n${hdrs(r.requestHeaders)}`,
    `\n--- Request body ---\n${clip(r.requestBody)}`,
    `\n--- Response headers ---\n${hdrs(r.responseHeaders)}`,
    `\n--- Response body ---\n${clip(r.responseBody)}`,
    `\n--- cURL ---\n${toCurl(r)}`,
  ].join('\n')
}

export function describeTraffic(requests: HttpRequest[]): string {
  const s = computeStatistics(requests)
  const lines = requests.slice(-60).map((r) => `${r.method} ${r.path.split('?')[0]} → ${r.status} ${formatDuration(r.duration)} ${formatBytes(r.size)}`)
  return [
    `Total ${s.total}, successful ${s.successful}, failed ${s.failed} (${formatPercent(s.total ? s.failed / s.total : 0)}), avg ${formatDuration(s.avgDuration)}, p95 ${formatDuration(s.p95Duration)}, transferred ${formatBytes(s.totalBytes)}`,
    `\n--- Endpoint aggregates ---`,
    ...s.endpoints.map((e) => `${e.method} ${e.endpoint}: ${e.count} calls, avg ${formatDuration(e.avgDuration)}, max ${formatDuration(e.maxDuration)}, error rate ${formatPercent(e.errorRate)}`),
    `\n--- Requests (most recent ${lines.length}) ---`,
    ...lines,
  ].join('\n')
}

const BASE = `You are Inspectman Assistant, an expert HTTP/API debugging aide embedded in a network inspector for web developers. Be concise, concrete and technical. Use Markdown with short sections and bullet points; put code in fenced blocks with a language tag. Never invent data that is not in the context; say what is missing. Sensitive values were masked (••••••••) before reaching you — do not ask for them.`

export function buildSystemPrompt(kind: ContextKind, ctx: { request?: HttpRequest; requests: HttpRequest[] }): string {
  if (kind === 'request' && ctx.request) return `${BASE}\n\nThe user is inspecting this captured request:\n\n${describeRequest(ctx.request)}`
  if (kind === 'traffic' && ctx.requests.length) return `${BASE}\n\nThe user is looking at this captured traffic summary:\n\n${describeTraffic(ctx.requests)}`
  return BASE
}

export interface QuickAction { id: string; label: string; kind: ContextKind; prompt: string; hint: string }

export const QUICK_ACTIONS: QuickAction[] = [
  { id: 'explain', label: 'Explain request', kind: 'request', hint: 'What it does, in plain words', prompt: 'Explain what this request does: its purpose, the meaning of the important headers and body fields, and what the status code and response tell me.' },
  { id: 'diagnose', label: 'Diagnose problem', kind: 'request', hint: 'Why it failed or is slow', prompt: 'Diagnose this request. If it failed, list the most likely causes ranked by probability, how to confirm each, and how to fix it. If it succeeded, point out anything suspicious (slow phases, odd headers, caching problems).' },
  { id: 'mock', label: 'Generate mock', kind: 'request', hint: 'Turn into a mock rule', prompt: 'Generate a realistic mock response body for this endpoint that matches the shape of the real response (new plausible values). Return exactly one ```json code block containing only the response body, followed by one sentence describing it.' },
  { id: 'types', label: 'TypeScript types', kind: 'request', hint: 'Interfaces for payload + response', prompt: 'Generate TypeScript interfaces for the request payload (if any) and the response body of this request. Mark fields optional where the data suggests it, and add a typed fetch wrapper function.' },
  { id: 'security', label: 'Security review', kind: 'request', hint: 'Headers, CORS, data exposure', prompt: 'Review this request/response for security and privacy issues: CORS, cookies flags, cache-control on sensitive data, missing security headers, secrets or PII in URLs/bodies, and error message leakage. Give a prioritized list with fixes.' },
  { id: 'traffic', label: 'Analyze traffic', kind: 'traffic', hint: 'Errors, slow calls, patterns', prompt: 'Analyze this traffic. Identify error patterns, the slowest endpoints and likely reasons, redundant or duplicated calls, and give 3–5 prioritized recommendations.' },
]
