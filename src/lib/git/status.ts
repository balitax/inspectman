import type { Collection, Environment } from '@/types/workspace'
import { createProvider } from './providers'
import { hashText, localFiles } from './sync'
import { syncKey, type SyncLink } from '@/stores/git-store'

type Synced = Record<string, { sha: string; at: number; hashes?: Record<string, string> }>

/** True when the collection (or its environments) differs from what was last synced. Pure and offline. */
export function hasLocalChanges(c: Collection, envs: Environment[], link: SyncLink, synced: Synced): boolean {
  const snap = synced[syncKey(c.id, link)]
  if (!snap?.hashes) return false // never synced with these settings → nothing to compare against
  const now = localFiles(c, envs, { base: link.base.trim(), includeEnvironments: link.includeEnvironments, dir: link.dir })
  const a = Object.keys(now), b = Object.keys(snap.hashes)
  if (a.length !== b.length) return true
  return a.some((p) => snap.hashes![p] !== hashText(now[p]))
}

/** Current head commit of the linked branch, or null when it can't be read (offline, bad token, …). */
export async function remoteHead(link: SyncLink, token: string): Promise<string | null> {
  if (!token.trim()) return null
  try {
    return (await createProvider({ kind: link.provider, repo: link.repo, branch: link.branch, token, baseUrl: link.baseUrl.trim() || undefined, username: link.username.trim() || undefined }).getHead()).sha
  } catch { return null }
}
