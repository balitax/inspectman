import { tryParseJson } from '@/lib/formatting'
import { queryJsonPath } from '@/lib/jsonpath'
import { uid } from '@/lib/utils'
import type { HttpRequest } from '@/types/request'
import type { AssertOp, AssertSource, Assertion, Extraction, TestResult } from '@/types/workspace'
import { resolveVars } from './vars'

export const newAssertion = (patch: Partial<Assertion> = {}): Assertion => ({ id: uid('as'), enabled: true, source: 'status', target: '', op: 'equals', value: '200', ...patch })
export const newExtraction = (patch: Partial<Extraction> = {}): Extraction => ({ id: uid('ex'), enabled: true, source: 'jsonpath', target: '', variable: '', scope: 'environment', ...patch })

export const SOURCE_LABEL: Record<AssertSource, string> = { status: 'Status code', time: 'Response time (ms)', size: 'Size (bytes)', header: 'Header', body: 'Body', jsonpath: 'JSON value' }
export const OP_LABEL: Record<AssertOp, string> = {
  equals: 'equals', notEquals: 'does not equal', contains: 'contains', notContains: 'does not contain', exists: 'exists', notExists: 'does not exist',
  lt: 'is less than', lte: 'is at most', gt: 'is greater than', gte: 'is at least', matches: 'matches regex',
}
export const OPS_FOR: Record<AssertSource, AssertOp[]> = {
  status: ['equals', 'notEquals', 'lt', 'lte', 'gt', 'gte'],
  time: ['lt', 'lte', 'gt', 'gte'],
  size: ['lt', 'lte', 'gt', 'gte'],
  header: ['exists', 'notExists', 'equals', 'contains', 'matches'],
  body: ['contains', 'notContains', 'equals', 'matches'],
  jsonpath: ['exists', 'notExists', 'equals', 'notEquals', 'contains', 'matches', 'lt', 'lte', 'gt', 'gte'],
}
const NO_VALUE: AssertOp[] = ['exists', 'notExists']
export const needsValue = (op: AssertOp) => !NO_VALUE.includes(op)

const str = (v: unknown) => (typeof v === 'string' ? v : v === undefined ? 'undefined' : JSON.stringify(v))
const header = (r: HttpRequest, name: string) => r.responseHeaders.find((h) => h.name.toLowerCase() === name.trim().toLowerCase())?.value

/** The value a source/target points at in the response, or undefined if absent. */
export function actualValue(source: AssertSource | Extraction['source'], target: string, r: HttpRequest): unknown {
  switch (source) {
    case 'status': return r.status
    case 'time': return r.duration
    case 'size': return r.size
    case 'header': return header(r, target)
    case 'body': return r.responseBody ?? ''
    case 'jsonpath': {
      const j = tryParseJson(r.responseBody)
      if (!j.ok) return undefined
      try { return queryJsonPath(j.value, target)[0] } catch { return undefined }
    }
  }
}

function compare(op: AssertOp, actual: unknown, expected: string): { passed: boolean; error?: string } {
  const exists = actual !== undefined
  switch (op) {
    case 'exists': return { passed: exists }
    case 'notExists': return { passed: !exists }
  }
  if (!exists) return { passed: op === 'notEquals' || op === 'notContains' }
  const a = typeof actual === 'string' ? actual : str(actual)
  switch (op) {
    case 'equals': return { passed: /^[1-5]xx$/i.test(expected) && typeof actual === 'number' ? Math.floor(actual / 100) === Number(expected[0]) : a === expected }
    case 'notEquals': return { passed: a !== expected }
    case 'contains': return { passed: a.includes(expected) }
    case 'notContains': return { passed: !a.includes(expected) }
    case 'matches': try { return { passed: new RegExp(expected).test(a) } } catch { return { passed: false, error: 'Invalid regular expression' } }
    default: {
      const x = Number(a), y = Number(expected)
      if (Number.isNaN(x) || Number.isNaN(y)) return { passed: false, error: 'Not a number' }
      return { passed: op === 'lt' ? x < y : op === 'lte' ? x <= y : op === 'gt' ? x > y : x >= y }
    }
  }
}

export function describeAssertion(a: Assertion, expected = a.value): string {
  const what = a.source === 'header' || a.source === 'jsonpath' ? `${SOURCE_LABEL[a.source]} ${a.target || '…'}` : SOURCE_LABEL[a.source]
  return `${what} ${OP_LABEL[a.op]}${needsValue(a.op) ? ` ${expected}` : ''}`
}

const short = (v: unknown) => { const s = v === undefined ? 'not found' : str(v); return s.length > 80 ? `${s.slice(0, 80)}…` : s }

export function evaluateAssertions(list: Assertion[], r: HttpRequest, vars: Record<string, string>): TestResult[] {
  return list.filter((a) => a.enabled).map((a) => {
    const expected = resolveVars(a.value, vars)
    const actual = actualValue(a.source, a.target, r)
    const { passed, error } = compare(a.op, actual, expected)
    return { id: a.id, label: describeAssertion(a, expected), passed, detail: error ?? (passed ? '' : `got ${a.source === 'body' ? `${(r.responseBody ?? '').length} chars` : short(actual)}`) }
  })
}

/** Value to store for an extraction, or undefined if the response doesn't contain it. */
export function extractValue(x: Extraction, r: HttpRequest): string | undefined {
  const v = actualValue(x.source, x.target, r)
  return v === undefined ? undefined : typeof v === 'string' ? v : str(v)
}
