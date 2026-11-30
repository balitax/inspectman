import { describe, expect, it } from 'vitest'
import { JsonPathError, queryJsonPath } from '@/lib/jsonpath'

const doc = { data: [{ id: 1, name: 'a', tags: ['x', 'y'], owner: { email: 'a@x.io' } }, { id: 2, name: 'b', tags: [], owner: { email: 'b@x.io' } }], meta: { total: 2, 'odd key': 7 } }
const q = (p: string) => queryJsonPath(doc, p)

describe('queryJsonPath', () => {
  it.each([
    ['$.meta.total', [2]],
    ['$.data[0].id', [1]],
    ['$.data[-1].name', ['b']],
    ['$.data[*].id', [1, 2]],
    ['$..email', ['a@x.io', 'b@x.io']],
    ['$.data[0:1].name', ['a']],
    ["$.meta['odd key']", [7]],
    ['$.data[0,1].id', [1, 2]],
    ['$.data[*].tags[0]', ['x']],
    ['$..id', [1, 2]],
    ['$.nope', []],
  ])('%s', (path, expected) => expect(q(path as string)).toEqual(expected))

  it('returns the root for $', () => expect(q('$')).toEqual([doc]))
  it('rejects paths that do not start with $ and unsupported filters', () => {
    expect(() => q('x')).toThrow(JsonPathError)
    expect(() => q('$.data[?(@.id==1)]')).toThrow(/Filter/)
  })
})
