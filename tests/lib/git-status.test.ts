import { beforeEach, describe, expect, it } from 'vitest'
import { kv } from '@/lib/client/build'
import { createProvider, type ProviderKind } from '@/lib/git/providers'
import { hasLocalChanges, remoteHead } from '@/lib/git/status'
import { makePlan, preview, runSync, type SyncConfig } from '@/lib/git/sync'
import { syncKey, useGitStore, type SyncLink } from '@/stores/git-store'
import { useSyncStatusStore } from '@/stores/sync-status-store'
import { draft } from '../helpers'
import { installFake } from './git-fakes'
import type { Collection, Environment } from '@/types/workspace'

const cfg: SyncConfig = { base: 'api', includeEnvironments: true }
const col = (): Collection => ({ id: 'c1', name: 'My API', requests: [{ ...draft(), id: 'r1', name: 'A', url: 'http://a' }, { ...draft(), id: 'r2', name: 'B', url: 'http://b' }] })
const env = (): Environment => ({ id: 'e1', name: 'Prod', vars: [kv('host', 'x')] })
const linkFor = (kind: ProviderKind, repo: string): SyncLink => ({ provider: kind, baseUrl: '', username: '', repo, branch: 'main', base: 'api', includeEnvironments: true })

describe.each(['github', 'gitlab', 'gitea', 'bitbucket'] as const)('sync status via %s', (kind) => {
  beforeEach(() => { useGitStore.setState({ synced: {}, links: {} }); useSyncStatusStore.setState({ ahead: {} }) })

  it('local badge follows edits; remote badge follows the branch head; a sync clears both', async () => {
    const f = installFake(kind, { 'README.json': '{}' })
    const t = createProvider(f.cfg)
    const link = linkFor(kind, f.cfg.repo)
    const key = syncKey('c1', link)
    let c = col(); const envs = [env()]

    // before the first sync there is nothing to compare against → no badges
    expect(hasLocalChanges(c, envs, link, useGitStore.getState().synced)).toBe(false)
    expect(await remoteHead(link, 'tok123')).not.toBeNull()

    const pv = await preview(t, c, envs, cfg)
    const out = await runSync(t, pv, makePlan(pv), {}, c, envs, cfg, 'init')
    useGitStore.getState().markSynced('c1', link, key, out.sha, out.hashes)
    const synced = () => useGitStore.getState().synced

    // invariant the badge relies on: the sha we store IS the branch head afterwards
    expect(await remoteHead(link, 'tok123')).toBe(out.sha)
    expect(hasLocalChanges(c, envs, link, synced())).toBe(false)

    c = { ...c, requests: c.requests.map((r) => (r.id === 'r1' ? { ...r, url: 'http://edited' } : r)) }
    expect(hasLocalChanges(c, envs, link, synced())).toBe(true)                           // ↑
    expect(hasLocalChanges({ ...c, requests: c.requests.slice(0, 1) }, envs, link, synced())).toBe(true)
    expect(hasLocalChanges(c, [{ ...env(), name: 'Renamed' }], link, synced())).toBe(true)   // environment names are synced too

    // teammate pushes → remote head moves (↓)
    f.advance({ ...f.files(), 'zz.json': '{}' })
    expect((await remoteHead(link, 'tok123')) !== synced()[key].sha).toBe(true)

    // we sync (pull + push) → both badges clear
    const pv2 = await preview(t, c, envs, cfg)
    const out2 = await runSync(t, pv2, makePlan(pv2, synced()[key].hashes), {}, c, envs, cfg, 'edit')
    useGitStore.getState().markSynced('c1', link, key, out2.sha, out2.hashes)
    expect(await remoteHead(link, 'tok123')).toBe(out2.sha)
    expect(hasLocalChanges(c, envs, link, synced())).toBe(false)
  })

  it('environment values are local-only, so changing them is not a “change to push”', async () => {
    const f = installFake(kind, {})
    const t = createProvider(f.cfg); const link = linkFor(kind, f.cfg.repo); const key = syncKey('c1', link)
    const c = col(); const envs = [env()]
    const pv = await preview(t, c, envs, cfg)
    const out = await runSync(t, pv, makePlan(pv), {}, c, envs, cfg, 'init')
    useGitStore.getState().markSynced('c1', link, key, out.sha, out.hashes)
    expect(hasLocalChanges(c, [{ ...env(), vars: [kv('host', 'a totally different value')] }], link, useGitStore.getState().synced)).toBe(false)
  })

  it('remoteHead is null (not an error) when the token is missing or the server is unreachable', async () => {
    const f = installFake(kind, {})
    expect(await remoteHead(linkFor(kind, f.cfg.repo), '')).toBeNull()
    globalThis.fetch = (async () => { throw new TypeError('offline') }) as typeof fetch
    expect(await remoteHead(linkFor(kind, f.cfg.repo), 'tok')).toBeNull()
  })

  it('a changed repo/branch/folder has its own snapshot (no false badges)', () => {
    const link = linkFor(kind, 'o/r')
    useGitStore.getState().markSynced('c1', link, syncKey('c1', link), 'sha1', {})
    expect(hasLocalChanges(col(), [], { ...link, branch: 'other' }, useGitStore.getState().synced)).toBe(false)
  })
})
