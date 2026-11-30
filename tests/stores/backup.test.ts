import { beforeEach, describe, expect, it } from 'vitest'
import { kv, newDraft } from '@/lib/client/build'
import { emptyOAuth } from '@/lib/auth/oauth'
import { applyBackup, buildBackup, parseBackup, summarize } from '@/lib/backup'
import { useAiStore } from '@/stores/ai-store'
import { useMockStore } from '@/stores/mock-store'
import { useWorkspaceStore } from '@/stores/workspace-store'
import { auth, setupWorkspace } from '../helpers'

const SECRETS = ['literal-secret', 'collection-pass', 'oauth-secret', 'live-token', 'env-secret', 'g-secret', 'sk-ant-SECRET', 'AK-123']

beforeEach(() => {
  const login = newDraft({ id: 'r1', name: 'Login', url: 'x', headers: [kv('Authorization', 'Bearer literal-secret'), kv('X-Trace', 'on')], auth: auth({ type: 'bearer', token: 'literal-secret-token' }) })
  const me = newDraft({ id: 'r2', name: 'Me', url: 'y', auth: auth({ type: 'oauth2', oauth: { ...emptyOAuth(), clientSecret: 'oauth-secret', accessToken: 'live-token', refreshToken: 'rt' } }) })
  setupWorkspace([login, me], { collection: { auth: auth({ type: 'basic', username: 'u', password: 'collection-pass' }), variables: [kv('base', 'https://x.io'), kv('apiKey', 'AK-123')] },
    environments: [{ id: 'e1', name: 'Dev', vars: [kv('token', 'env-secret'), kv('host', 'dev.x.io')] }] })
  useWorkspaceStore.setState({ globals: [kv('gToken', 'g-secret'), kv('region', 'eu')] })
  useMockStore.setState({ rules: [{ id: 'm1', name: 'M', method: 'GET', urlPattern: '/x', status: 200, headers: [], body: '{}', enabled: true, updatedAt: 1 }] })
  useAiStore.setState({ configs: { ...useAiStore.getState().configs, anthropic: { apiKey: 'sk-ant-SECRET', model: 'claude-x' } } })
})

describe('buildBackup', () => {
  it('redacts every credential by default but keeps non-secret data', () => {
    const text = JSON.stringify(buildBackup())
    for (const s of SECRETS) expect(text, s).not.toContain(s)
    expect(text).toContain('dev.x.io')
    expect(text).toContain('"eu"')
    expect(buildBackup().credentialsIncluded).toBe(false)
  })
  it('includes credentials only on request — and never AI API keys', () => {
    const text = JSON.stringify(buildBackup({ includeCredentials: true }))
    for (const s of SECRETS.filter((x) => x !== 'sk-ant-SECRET')) expect(text, s).toContain(s)
    expect(text).not.toContain('sk-ant-SECRET')
  })
})

describe('parseBackup / applyBackup', () => {
  it.each([
    ['nope', /not valid JSON/],
    ['{"app":"x"}', /not an Inspectman backup/],
    ['{"app":"inspectman","version":99,"data":{}}', /newer version/],
    ['{"app":"inspectman","version":1,"data":{"collections":[]}}', /missing collections or environments/],
  ])('rejects %s', (text, re) => expect(() => parseBackup(text)).toThrow(re))

  it('merge keeps existing data and gives colliding ids fresh ones', () => {
    const b = parseBackup(JSON.stringify(buildBackup({ includeCredentials: true })))
    expect(summarize(b)).toEqual({ collections: 1, requests: 2, environments: 1, mocks: 1, history: 0 })
    applyBackup(b, 'merge')
    const s = useWorkspaceStore.getState()
    expect(s.collections).toHaveLength(2)
    expect(new Set(s.collections.map((c) => c.id)).size).toBe(2)
    expect(new Set(s.collections.flatMap((c) => c.requests.map((r) => r.id))).size).toBe(4)
    expect(s.environments).toHaveLength(2)
    expect(s.globals).toHaveLength(2) // deduplicated by key
    expect(useMockStore.getState().rules).toHaveLength(2)
  })
  it('replace makes the app match the backup', () => {
    const b = parseBackup(JSON.stringify(buildBackup({ includeCredentials: true })))
    useWorkspaceStore.setState({ collections: [], environments: [], globals: [] })
    applyBackup(b, 'replace')
    const s = useWorkspaceStore.getState()
    expect(s.collections[0].requests).toHaveLength(2)
    expect(s.activeEnvId).toBe('e1')
    expect(s.tabs).toEqual([])
  })
})
