import { describe, expect, it } from 'vitest'
import { evaluateAssertions, extractValue, newAssertion, newExtraction } from '@/lib/client/assertions'
import type { HttpRequest } from '@/types/request'
import type { Assertion } from '@/types/workspace'

const res = { status: 404, duration: 120, size: 50, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], responseBody: '{"a":{"b":[1,2,3]},"n":"x","t":true,"nul":null}' } as unknown as HttpRequest
const run = (a: Partial<Assertion>, vars: Record<string, string> = {}) => evaluateAssertions([newAssertion(a)], res, vars)[0]

describe('evaluateAssertions', () => {
  it('status: exact, class and variables', () => {
    expect(run({ source: 'status', op: 'equals', value: '404' }).passed).toBe(true)
    expect(run({ source: 'status', op: 'equals', value: '4xx' }).passed).toBe(true)
    expect(run({ source: 'status', op: 'equals', value: '2xx' }).passed).toBe(false)
    expect(run({ source: 'status', op: 'equals', value: '{{exp}}' }, { exp: '404' }).passed).toBe(true)
  })
  it('numeric comparisons and bad numbers', () => {
    expect(run({ source: 'time', op: 'lt', value: '500' }).passed).toBe(true)
    expect(run({ source: 'size', op: 'lte', value: '50' }).passed).toBe(true)
    const bad = run({ source: 'status', op: 'lt', value: 'abc' })
    expect(bad.passed).toBe(false)
    expect(bad.detail).toBe('Not a number')
  })
  it('headers are case-insensitive', () => {
    expect(run({ source: 'header', target: 'content-type', op: 'contains', value: 'json' }).passed).toBe(true)
    expect(run({ source: 'header', target: 'X-Nope', op: 'notExists' }).passed).toBe(true)
  })
  it('JSON values via JSONPath', () => {
    expect(run({ source: 'jsonpath', target: '$.a.b[1]', op: 'equals', value: '2' }).passed).toBe(true)
    expect(run({ source: 'jsonpath', target: '$.a.b', op: 'contains', value: '3' }).passed).toBe(true)
    expect(run({ source: 'jsonpath', target: '$.t', op: 'equals', value: 'true' }).passed).toBe(true)
    expect(run({ source: 'jsonpath', target: '$.nul', op: 'exists' }).passed).toBe(true)
    expect(run({ source: 'jsonpath', target: '$.missing', op: 'notExists' }).passed).toBe(true)
    expect(run({ source: 'jsonpath', target: '$.n', op: 'matches', value: '^[a-z]$' }).passed).toBe(true)
  })
  it('reports invalid regular expressions instead of throwing', () => {
    const r = run({ source: 'jsonpath', target: '$.n', op: 'matches', value: '(' })
    expect(r.passed).toBe(false)
    expect(r.detail).toBe('Invalid regular expression')
  })
  it('skips disabled assertions', () => {
    expect(evaluateAssertions([newAssertion({ enabled: false })], res, {})).toEqual([])
  })
})

describe('extractValue', () => {
  it('pulls JSON values, headers and status; undefined when absent', () => {
    expect(extractValue(newExtraction({ source: 'jsonpath', target: '$.n' }), res)).toBe('x')
    expect(extractValue(newExtraction({ source: 'jsonpath', target: '$.a.b' }), res)).toBe('[1,2,3]')
    expect(extractValue(newExtraction({ source: 'header', target: 'content-type' }), res)).toBe('application/json')
    expect(extractValue(newExtraction({ source: 'status' }), res)).toBe('404')
    expect(extractValue(newExtraction({ source: 'jsonpath', target: '$.nope' }), res)).toBeUndefined()
  })
})
