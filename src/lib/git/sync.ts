import type { Collection, Environment } from '@/types/workspace'
import type { GitProvider, Head } from './providers/types'
import { collectionToFiles, environmentsToFiles, filesToCollection, filesToEnvironments, mergeLocalEnvValues, mergeLocalSecrets, slug, type Files } from './format'

export interface SyncConfig { base: string; includeEnvironments: boolean }

export interface FileDiff { added: string[]; modified: string[]; removed: string[]; same: number }

/** `local` vs `remote` (both repo-relative maps). added = only local, removed = only remote. */
export function diffFiles(local: Files, remote: Files): FileDiff {
  const d: FileDiff = { added: [], modified: [], removed: [], same: 0 }
  for (const [p, t] of Object.entries(local)) { if (remote[p] === undefined) d.added.push(p); else if (remote[p] !== t) d.modified.push(p); else d.same++ }
  for (const p of Object.keys(remote)) if (local[p] === undefined) d.removed.push(p)
  d.added.sort(); d.modified.sort(); d.removed.sort()
  return d
}
export const isEmptyDiff = (d: FileDiff) => !d.added.length && !d.modified.length && !d.removed.length

const prefixOf = (base: string) => (base ? base.replace(/^\/+|\/+$/g, '') + '/' : '')
const collectionDir = (c: Collection) => slug(c.name)

/** Files this collection owns on the remote: its folder, plus environments when enabled. Keys are repo paths. */
export function localFiles(c: Collection, envs: Environment[], cfg: SyncConfig): Files {
  const p = prefixOf(cfg.base)
  const f = collectionToFiles(c, { dir: p + collectionDir(c) })
  if (cfg.includeEnvironments) Object.assign(f, environmentsToFiles(envs, { dir: p + 'environments' }))
  return f
}

const ownedByCollection = (path: string, c: Collection, cfg: SyncConfig) => {
  const p = prefixOf(cfg.base)
  return path.startsWith(p + collectionDir(c) + '/') || (cfg.includeEnvironments && path.startsWith(p + 'environments/'))
}

export interface Remote { head: Head; files: Files; refs: Record<string, string> }

/** Reads the remote files relevant to `c` (its folder and optionally environments). */
export async function fetchRemote(t: GitProvider, c: Collection, cfg: SyncConfig): Promise<Remote> {
  const head = await t.getHead()
  const all = await t.listJson(head, prefixOf(cfg.base))
  const refs = Object.fromEntries(Object.entries(all).filter(([p]) => ownedByCollection(p, c, cfg)))
  return { head, refs, files: await t.readFiles(head, refs) }
}

export interface Preview { head: Head; local: Files; remote: Files; refs: Record<string, string>; diff: FileDiff; remoteExists: boolean }

export async function preview(t: GitProvider, c: Collection, envs: Environment[], cfg: SyncConfig): Promise<Preview> {
  const remote = await fetchRemote(t, c, cfg)
  const local = localFiles(c, envs, cfg)
  return { head: remote.head, local, remote: remote.files, refs: remote.refs, diff: diffFiles(local, remote.files), remoteExists: Object.keys(remote.files).some((p) => p.endsWith('inspectman.collection.json')) }
}

/** Pushes the local state as ONE commit on top of `head`. Only files under this collection's folder (and environments) are touched. */
export async function push(t: GitProvider, pv: Preview, message: string): Promise<{ sha: string; changed: number }> {
  const put: Files = {}
  for (const p of [...pv.diff.added, ...pv.diff.modified]) put[p] = pv.local[p]
  const changed = Object.keys(put).length + pv.diff.removed.length
  const sha = await t.commit(pv.head, { put, remove: pv.diff.removed, message, existing: pv.refs })
  return { sha, changed }
}

export interface PullResult { collection: Collection; environments: Environment[] }

/** Builds the collection (and environments) from remote files, keeping this machine's secrets. */
export function pull(pv: Preview, c: Collection, envs: Environment[], cfg: SyncConfig): PullResult {
  const p = prefixOf(cfg.base)
  const dir = p + collectionDir(c)
  if (!pv.remoteExists) throw new Error(`“${c.name}” isn't on the remote yet (expected ${dir}/inspectman.collection.json). Push it first.`)
  const collection = mergeLocalSecrets(filesToCollection(pv.remote, dir), c)
  const environments = cfg.includeEnvironments ? filesToEnvironments(Object.fromEntries(Object.entries(pv.remote).filter(([k]) => k.startsWith(p + 'environments/')))).map((e) => mergeLocalEnvValues(e, envs.find((x) => x.id === e.id))) : []
  return { collection: { ...collection, id: c.id }, environments }
}
