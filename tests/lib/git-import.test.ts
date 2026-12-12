import { describe, expect, it } from 'vitest'
import { kv } from '@/lib/client/build'
import { collectionToFiles, environmentsToFiles, type Files } from '@/lib/git/format'
import { filterImportFiles, importedHashes, parseGitUrl, pickCollections, readRemote, syncLinkFor, type GitUrlInfo } from '@/lib/git/import'
import { localFiles, makePlan } from '@/lib/git/sync'
import type { GitProvider } from '@/lib/git/providers'
import { draft } from '../helpers'
import type { Collection, Environment } from '@/types/workspace'

const collection = (name = 'Shop API', id = 'c1'): Collection => ({
  id, name, variables: [kv('baseUrl', 'https://api.x.test')],
  requests: [
    { ...draft(), id: 'r1', name: 'List users', url: '{{baseUrl}}/users' },
    { ...draft(), id: 'r2', name: 'Create user', method: 'POST', url: '{{baseUrl}}/users', bodyType: 'json', body: '{"name":"x"}' },
  ],
})

const environments = (): Environment[] => [{ id: 'e1', name: 'Dev', vars: [kv('baseUrl', 'https://dev.x.test')] }]

function fakeProvider(files: Files): GitProvider {
  return {
    kind: 'github', label: 'GitHub',
    whoAmI: async () => 'me',
    getHead: async () => ({ sha: 'head1' }),
    listJson: async () => Object.fromEntries(Object.keys(files).map((p) => [p, p])),
    readFiles: async (_head, refs) => Object.fromEntries(Object.keys(refs).map((p) => [p, files[p]])),
    commit: async () => 'sha',
  }
}

const info = (patch: Partial<GitUrlInfo> = {}): GitUrlInfo => ({ input: 'https://github.com/acme/api.git', transport: 'https', provider: 'github', repo: 'acme/api', ...patch })

describe('parseGitUrl', () => {
  it('parses HTTPS and SSH repository URLs', () => {
    expect(parseGitUrl('https://github.com/acme/api.git')).toMatchObject({ transport: 'https', provider: 'github', repo: 'acme/api', baseUrl: undefined })
    expect(parseGitUrl('git@github.com:acme/api.git')).toMatchObject({ transport: 'ssh', provider: 'github', repo: 'acme/api', input: 'ssh://git@github.com/acme/api' })
    expect(parseGitUrl('ssh://git@gitlab.example.com/group/sub/api.git')).toMatchObject({ provider: 'gitlab', baseUrl: 'https://gitlab.example.com', repo: 'group/sub/api' })
    expect(parseGitUrl('https://codeberg.org/acme/api.git')).toMatchObject({ provider: 'gitea', baseUrl: 'https://codeberg.org', repo: 'acme/api' })
    expect(parseGitUrl('https://bitbucket.org/ws/repo.git')).toMatchObject({ provider: 'bitbucket', repo: 'ws/repo' })
    expect(parseGitUrl('https://git.example.com/acme/api.git')).toMatchObject({ provider: 'generic', repo: 'acme/api', input: 'https://git.example.com/acme/api' })
    expect(parseGitUrl('https://git.example.com/group/sub/repo/tree/main')).toMatchObject({ provider: 'generic', repo: 'group/sub', branch: 'main', input: 'https://git.example.com/group/sub/repo' })
  })

  it('reads the branch from the URL', () => {
    expect(parseGitUrl('https://github.com/acme/api.git#dev').branch).toBe('dev')
    expect(parseGitUrl('git@github.com:acme/api.git#dev').branch).toBe('dev')
    expect(parseGitUrl('https://github.com/acme/api?ref=dev').branch).toBe('dev')
    expect(parseGitUrl('https://github.com/acme/api/tree/develop')).toMatchObject({ repo: 'acme/api', branch: 'develop' })
    expect(parseGitUrl('https://gitlab.com/group/sub/api/-/tree/develop')).toMatchObject({ repo: 'group/sub/api', branch: 'develop' })
    expect(parseGitUrl('https://bitbucket.org/ws/repo/src/main')).toMatchObject({ repo: 'ws/repo', branch: 'main' })
  })

  it('keeps credentials out of the request and uses them as token/username', () => {
    expect(parseGitUrl('https://ghp_secret@github.com/acme/api.git')).toMatchObject({ token: 'ghp_secret' })
    expect(parseGitUrl('https://token@bitbucket.org/ws/repo.git')).toMatchObject({ token: 'token', username: undefined })
    expect(parseGitUrl('https://user:app-pass@bitbucket.org/ws/repo.git')).toMatchObject({ username: 'user', token: 'app-pass' })
  })

  it('supports an explicit provider override and rejects invalid URLs', () => {
    expect(parseGitUrl('https://git.example.com/acme/api.git', 'gitlab')).toMatchObject({ provider: 'gitlab', baseUrl: 'https://git.example.com' })
    expect(() => parseGitUrl('')).toThrow(/Git URL/)
    expect(() => parseGitUrl('https://github.com/onlyone')).toThrow(/repository/)
    expect(() => parseGitUrl('--upload-pack=evil')).toThrow(/not valid/)
  })
})

describe('import from a remote', () => {
  const files = (dir = '', envDir = dir ? `${dir.split('/')[0]}/environments` : 'environments'): Files => ({
    ...collectionToFiles(collection(), { dir }),
    ...environmentsToFiles(environments(), { dir: envDir }),
    'package.json': '{}',
    'notes/readme.json': '[]',
  })

  it('reads only collection format files and finds every collection', async () => {
    const all = {
      ...collectionToFiles(collection(), { dir: 'api/shop' }),
      ...collectionToFiles(collection('Other', 'c2'), { dir: 'other' }),
      ...environmentsToFiles(environments(), { dir: 'api/environments' }),
      'package.json': '{}',
    }
    expect(Object.keys(filterImportFiles(Object.fromEntries(Object.keys(all).map((p) => [p, p]))))).not.toContain('package.json')
    const remote = await readRemote(fakeProvider(all), info(), 'main')
    expect(remote.headSha).toBe('head1')
    expect(remote.collections.map((c) => [c.dir, c.collection.name, c.collection.requests.length])).toEqual([
      ['api/shop', 'Shop API', 2],
      ['other', 'Other', 2],
    ])
    expect(remote.collections[0].environments).toHaveLength(1)
  })

  it('pins the imported folder so sync keeps using the same remote directory', async () => {
    const remote = await readRemote(fakeProvider(files('api/shop')), info(), 'main')
    const link = syncLinkFor(remote, 'api/shop')!
    expect(link).toMatchObject({ provider: 'github', repo: 'acme/api', branch: 'main', base: 'api', dir: 'api/shop', includeEnvironments: false })
    expect(Object.keys(importedHashes(remote, 'api/shop', link.base, link.includeEnvironments)).sort()).toEqual([
      'api/shop/create-user.request.json',
      'api/shop/inspectman.collection.json',
      'api/shop/list-users.request.json',
    ])
    const hashes = importedHashes(remote, 'api/shop', link.base)
    expect(Object.keys(hashes).sort()).toEqual([
      'api/environments/dev.env.json',
      'api/shop/create-user.request.json',
      'api/shop/inspectman.collection.json',
      'api/shop/list-users.request.json',
    ])
    expect(pickCollections(remote, ['api/shop'])).toHaveLength(1)
    expect(pickCollections(remote, [])).toHaveLength(0)
  })

  it('hashes a collection at the repository root', async () => {
    const remote = await readRemote(fakeProvider(files()), info(), 'main')
    const link = syncLinkFor(remote, '')!
    expect(link).toMatchObject({ base: '', dir: '' })
    expect(Object.keys(importedHashes(remote, '', '')).sort()).toEqual([
      'create-user.request.json',
      'environments/dev.env.json',
      'inspectman.collection.json',
      'list-users.request.json',
    ])
  })

  it('does not report an unrelated local environment as a change after import', async () => {
    const remote = await readRemote(fakeProvider(files('api/shop')), info(), 'main')
    const link = syncLinkFor(remote, 'api/shop')!
    const local = localFiles(remote.collections[0].collection, [{ id: 'env_other', name: 'Example', vars: [] }], {
      base: link.base, includeEnvironments: link.includeEnvironments, dir: link.dir,
    })
    const remoteOwned = Object.fromEntries(Object.entries(remote.files).filter(([p]) => p.startsWith('api/shop/')))
    const plan = makePlan({ local, remote: remoteOwned }, importedHashes(remote, 'api/shop', link.base, link.includeEnvironments))
    expect(plan.push).toHaveLength(0)
    expect(plan.pull).toHaveLength(0)
    expect(plan.conflicts).toHaveLength(0)
  })

  it('pushes requests added after the import', async () => {
    const remote = await readRemote(fakeProvider(files('api/shop')), info(), 'main')
    const link = syncLinkFor(remote, 'api/shop')!
    const imported = remote.collections[0].collection
    const collection = {
      ...imported,
      requests: [...imported.requests, draft({ id: 'r3', name: 'New request', url: 'https://x.test/new' })],
    }
    const local = localFiles(collection, [{ id: 'env_other', name: 'Example', vars: [] }], {
      base: link.base, includeEnvironments: link.includeEnvironments, dir: link.dir,
    })
    const remoteOwned = Object.fromEntries(Object.entries(remote.files).filter(([p]) => p.startsWith('api/shop/')))
    const plan = makePlan({ local, remote: remoteOwned }, importedHashes(remote, 'api/shop', link.base, link.includeEnvironments))
    expect(plan.push.map((i) => i.path)).toContain('api/shop/new-request.request.json')
    expect(plan.pull).toHaveLength(0)
    expect(plan.conflicts).toHaveLength(0)
  })

  it('refuses a repository without a collection file', async () => {
    await expect(readRemote(fakeProvider({ 'package.json': '{}' }), info(), 'main')).rejects.toThrow(/No Inspectman collection/)
  })
})
