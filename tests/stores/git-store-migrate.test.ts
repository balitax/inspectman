import { describe, expect, it } from 'vitest'
import { migrateGitState } from '@/stores/git-store'

describe('git store migration', () => {
  it('keeps existing per-provider tokens when upgrading from v2 (regression: tokens were wiped)', () => {
    const v2 = { repo: 'a/b', tokens: { github: 'gh', gitlab: 'glpat-keep', gitea: '', bitbucket: '' }, synced: { k: { sha: 's', at: 1 } } }
    expect(migrateGitState(v2, 2)).toEqual(v2)
  })
  it('converts the single token of v1 into the GitHub token', () => {
    const out = migrateGitState({ repo: 'a/b', token: 'ghp_old' }, 1)
    expect(out.tokens).toEqual({ github: 'ghp_old', gitlab: '', gitea: '', bitbucket: '' })
    expect(out).not.toHaveProperty('token')
  })
  it('tolerates empty or missing state', () => {
    expect(migrateGitState(undefined, 1).tokens).toEqual({ github: '', gitlab: '', gitea: '', bitbucket: '' })
    expect(migrateGitState(null, 2)).toEqual({})
  })
})
