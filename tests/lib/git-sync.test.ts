import { describe, expect, it } from 'vitest'
import { createProvider } from '@/lib/git/providers'
import { hashText, makePlan, planIsEmpty, preview, runSync, type Choice, type SyncConfig } from '@/lib/git/sync'
import { auth, draft } from '../helpers'
import { installFake } from './git-fakes'
import type { Collection } from '@/types/workspace'

const cfg: SyncConfig = { base: 'api', includeEnvironments: false }
const col = (): Collection => ({ id: 'c1', name: 'My API', requests: [
  { ...draft(), id: 'r1', name: 'A', url: 'http://a', auth: auth({ type: 'bearer', token: 'MINE' }) },
  { ...draft(), id: 'r2', name: 'B', url: 'http://b' },
] })
const A = 'api/my-api/a.request.json', B = 'api/my-api/b.request.json'

/** A person's machine: their local collection + the snapshot from their last sync. */
function person(f: ReturnType<typeof installFake>, c: Collection) {
  const t = createProvider(f.cfg)
  let base: Record<string, string> | undefined
  let col = c
  return {
    get col() { return col }, set col(v) { col = v },
    sync: async (choices: Record<string, Choice> = {}, message = 'sync') => {
      const pv = await preview(t, col, [], cfg)
      const plan = makePlan(pv, base)
      const out = await runSync(t, pv, plan, choices, col, [], cfg, message)
      if (out.collection) col = out.collection
      base = out.hashes
      return { plan, out }
    },
    plan: async () => makePlan(await preview(t, col, [], cfg), base),
  }
}
const edit = (c: Collection, id: string, url: string): Collection => ({ ...c, requests: c.requests.map((r) => (r.id === id ? { ...r, url } : r)) })

describe('makePlan', () => {
  const h = hashText
  it('classifies by who changed what since the last sync', () => {
    const base = { a: h('1'), b: h('2'), c: h('3'), d: h('4'), e: h('5') }
    const plan = makePlan({
      local:  { a: '1', b: '2x', c: '3x', d: '4', f: 'new-local' },
      remote: { a: '1', b: '2',  c: '3y', d: '4x', e: '5', g: 'new-remote' },
    }, base)
    expect(plan.push.map((i) => [i.path, i.change])).toEqual([['b', 'modified'], ['e', 'deleted'], ['f', 'added']])
    expect(plan.pull.map((i) => [i.path, i.change])).toEqual([['d', 'modified'], ['g', 'added']])
    expect(plan.conflicts.map((i) => i.path)).toEqual(['c'])
    expect(plan.unchanged).toBe(1)
  })
  it('both sides making the same change is not a conflict', () => {
    expect(planIsEmpty(makePlan({ local: { a: 'x' }, remote: { a: 'x' } }, { a: hashText('old') }))).toBe(true)
  })
  it('without a snapshot: one-sided files move, differing files conflict', () => {
    const plan = makePlan({ local: { a: '1', b: 'L' }, remote: { b: 'R', c: '3' } })
    expect(plan.push.map((i) => i.path)).toEqual(['a'])
    expect(plan.pull.map((i) => i.path)).toEqual(['c'])
    expect(plan.conflicts.map((i) => i.path)).toEqual(['b'])
  })
  it('labels items with the request name', () => {
    const plan = makePlan({ local: { 'x/a.request.json': '{"name":"Get user"}' }, remote: {} })
    expect(plan.push[0].label).toBe('Get user')
  })
})

describe.each(['github', 'gitlab', 'gitea', 'bitbucket'] as const)('two people syncing via %s', (kind) => {
  it('first sync pushes, a repeat is a no-op, then edits flow both ways and merge without conflicts', async () => {
    const f = installFake(kind, { 'README.json': '{}' })
    const ann = person(f, col())
    const first = await ann.sync()
    expect(first.out.pushed).toBe(3)
    expect(JSON.stringify(f.files())).not.toContain('MINE')
    expect(f.seen.commits).toBe(1)
    expect((await ann.sync()).out.pushed).toBe(0)
    expect(f.seen.commits).toBe(1)                               // nothing to commit → no empty commit

    // Bob joins from the same collection (his own local copy, different secret)
    const bobCol = { ...col(), requests: col().requests.map((r) => (r.id === 'r1' ? { ...r, auth: auth({ type: 'bearer', token: 'BOBS' }) } : r)) }
    const bob = person(f, bobCol)
    const join = await bob.sync()                                // no snapshot, files identical → nothing differs
    expect(join.plan.conflicts).toHaveLength(0)

    // Ann edits A, Bob edits B — different requests
    ann.col = edit(ann.col, 'r1', 'http://a-by-ann')
    bob.col = edit(bob.col, 'r2', 'http://b-by-bob')
    await ann.sync({}, 'Ann edits A')
    const b = await bob.sync({}, 'Bob edits B')
    expect(b.plan.pull.map((i) => i.path)).toEqual([A])
    expect(b.plan.push.map((i) => i.path)).toEqual([B])
    expect(b.plan.conflicts).toEqual([])
    expect(bob.col.requests.find((r) => r.id === 'r1')?.url).toBe('http://a-by-ann')    // pulled
    expect(bob.col.requests.find((r) => r.id === 'r2')?.url).toBe('http://b-by-bob')    // kept
    expect(bob.col.requests[0].auth.token).toBe('BOBS')                                 // own secret preserved
    expect(f.files()[A]).toContain('a-by-ann'); expect(f.files()[B]).toContain('b-by-bob')

    await ann.sync()                                             // Ann picks up Bob's change
    expect(ann.col.requests.find((r) => r.id === 'r2')?.url).toBe('http://b-by-bob')
    expect(ann.col.requests[0].auth.token).toBe('MINE')
    expect(planIsEmpty(await ann.plan())).toBe(true)
  })

  it('same request edited by both → conflict; “mine” overwrites remote, “theirs” takes remote', async () => {
    const f = installFake(kind, {})
    const ann = person(f, col()); await ann.sync()
    const bob = person(f, col()); await bob.sync()
    ann.col = edit(ann.col, 'r1', 'http://ann'); bob.col = edit(bob.col, 'r1', 'http://bob')
    await ann.sync()

    const plan = await bob.plan()
    expect(plan.conflicts.map((i) => i.path)).toEqual([A])
    await expect(bob.sync({})).rejects.toThrow(/Choose “mine” or “theirs”/)
    expect(bob.col.requests[0].url).toBe('http://bob')           // nothing changed by the failed attempt
    expect(f.files()[A]).toContain('http://ann')

    await bob.sync({ [A]: 'theirs' })
    expect(bob.col.requests[0].url).toBe('http://ann')

    bob.col = edit(bob.col, 'r1', 'http://bob2'); ann.col = edit(ann.col, 'r1', 'http://ann2')
    await ann.sync()
    await bob.sync({ [A]: 'mine' })
    expect(f.files()[A]).toContain('http://bob2')
    expect(planIsEmpty(await bob.plan())).toBe(true)
  })

  it('deletions propagate in both directions', async () => {
    const f = installFake(kind, {})
    const ann = person(f, col()); await ann.sync()
    const bob = person(f, col()); await bob.sync()
    ann.col = { ...ann.col, requests: ann.col.requests.filter((r) => r.id !== 'r2') }
    await ann.sync()
    expect(f.files()[B]).toBeUndefined()
    await bob.sync()
    expect(bob.col.requests.map((r) => r.id)).toEqual(['r1'])
  })
})
