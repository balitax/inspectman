import type { Collection, Environment } from '@/types/workspace'
import type { GitProvider, Head } from './providers/types'
import { collectionToFiles, environmentsToFiles, filesToCollection, filesToEnvironments, mergeLocalEnvValues, mergeLocalSecrets, slug, type Files } from './format'

export interface SyncConfig {
  base: string
  includeEnvironments: boolean
  /** Exact repository-relative directory of this collection (set when it was imported from Git). */
  dir?: string
}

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

const trimSlashes = (s: string) => s.replace(/^\/+|\/+$/g, '')
const prefixOf = (base: string) => (base ? trimSlashes(base) + '/' : '')
const collectionDir = (c: Collection) => slug(c.name)

/** Remote directory of this collection. Imported collections pin the exact directory; others derive it from the name. */
const dirOf = (c: Collection, cfg: SyncConfig) => (cfg.dir?.trim() ? trimSlashes(cfg.dir) : prefixOf(cfg.base) + collectionDir(c))

/** Files this collection owns on the remote: its folder, plus environments when enabled. Keys are repo paths. */
export function localFiles(c: Collection, envs: Environment[], cfg: SyncConfig): Files {
  const p = prefixOf(cfg.base)
  const f = collectionToFiles(c, { dir: dirOf(c, cfg) })
  if (cfg.includeEnvironments) Object.assign(f, environmentsToFiles(envs, { dir: p + 'environments' }))
  return f
}

const ownedByCollection = (path: string, c: Collection, cfg: SyncConfig) => {
  const p = prefixOf(cfg.base)
  return path.startsWith(dirOf(c, cfg) + '/') || (cfg.includeEnvironments && path.startsWith(p + 'environments/'))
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
  const dir = dirOf(c, cfg)
  if (!pv.remoteExists) throw new Error(`“${c.name}” isn't on the remote yet (expected ${dir}/inspectman.collection.json). Push it first.`)
  const collection = mergeLocalSecrets(filesToCollection(pv.remote, dir), c)
  const environments = cfg.includeEnvironments ? filesToEnvironments(Object.fromEntries(Object.entries(pv.remote).filter(([k]) => k.startsWith(p + 'environments/')))).map((e) => mergeLocalEnvValues(e, envs.find((x) => x.id === e.id))) : []
  return { collection: { ...collection, id: c.id }, environments }
}

// ---- one-click sync (three-way, per file) ----------------------------------------

/** Small stable string hash (cyrb53). Only used to remember what a file looked like at the last sync. */
export function hashText(s: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677) }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

export type Change = 'added' | 'modified' | 'deleted'
export interface PlanItem { path: string; /** request/collection/environment name, for display */ label: string; change: Change; local?: string; remote?: string }
export interface Plan { push: PlanItem[]; pull: PlanItem[]; conflicts: PlanItem[]; unchanged: number }
export type Choice = 'mine' | 'theirs'

const labelOf = (path: string, ...texts: (string | undefined)[]): string => {
  for (const t of texts) if (t) { try { const n = (JSON.parse(t) as { name?: unknown }).name; if (typeof n === 'string' && n) return path.endsWith('inspectman.collection.json') ? `${n} (collection settings)` : n } catch { /* fall through */ } }
  return path.split('/').pop() ?? path
}

/**
 * Compares local, remote and the snapshot taken at the last sync (`base`, path → hash).
 * Only-local changes are pushed, only-remote changes are pulled, changes on both sides to the same file are conflicts.
 * Without a snapshot (first sync with an existing remote) any difference that exists on both sides is a conflict.
 */
export function makePlan(pv: Pick<Preview, 'local' | 'remote'>, base?: Record<string, string>): Plan {
  const plan: Plan = { push: [], pull: [], conflicts: [], unchanged: 0 }
  const paths = new Set([...Object.keys(pv.local), ...Object.keys(pv.remote)])
  for (const path of [...paths].sort()) {
    const L = pv.local[path], R = pv.remote[path]
    if (L === R) { plan.unchanged++; continue }
    const item = (change: Change): PlanItem => ({ path, label: labelOf(path, L, R), change, local: L, remote: R })
    const asPush = (): Change => (L === undefined ? 'deleted' : R === undefined ? 'added' : 'modified')
    const asPull = (): Change => (R === undefined ? 'deleted' : L === undefined ? 'added' : 'modified')
    if (!base) { // no baseline
      if (R === undefined) plan.push.push(item('added'))
      else if (L === undefined) plan.pull.push(item('added'))
      else plan.conflicts.push(item('modified'))
      continue
    }
    const B = base[path]
    const localChanged = (L === undefined ? undefined : hashText(L)) !== B
    const remoteChanged = (R === undefined ? undefined : hashText(R)) !== B
    if (localChanged && !remoteChanged) plan.push.push(item(asPush()))
    else if (!localChanged && remoteChanged) plan.pull.push(item(asPull()))
    else if (localChanged && remoteChanged) plan.conflicts.push(item('modified'))
    else plan.unchanged++
  }
  return plan
}

export const planIsEmpty = (p: Plan) => !p.push.length && !p.pull.length && !p.conflicts.length

export interface SyncOutcome { collection: Collection | null; environments: Environment[]; pushed: number; pulled: number; sha: string; hashes: Record<string, string> }

/** Applies a plan: merges pulled/“theirs” files into the local collection and pushes everything else in ONE commit. */
export async function runSync(t: GitProvider, pv: Preview, plan: Plan, choices: Record<string, Choice>, c: Collection, envs: Environment[], cfg: SyncConfig, message: string): Promise<SyncOutcome> {
  const merged: Files = { ...pv.local }
  let pulled = 0
  const takeRemote = (i: PlanItem) => { if (i.remote === undefined) delete merged[i.path]; else merged[i.path] = i.remote; pulled++ }
  plan.pull.forEach(takeRemote)
  for (const i of plan.conflicts) if (choices[i.path] === 'theirs') takeRemote(i)
  const unresolved = plan.conflicts.filter((i) => !choices[i.path])
  if (unresolved.length) throw new Error(`Choose “mine” or “theirs” for ${unresolved.length} conflicting file${unresolved.length === 1 ? '' : 's'} first.`)

  // Whatever differs between the merged result and the remote goes up in a single commit.
  const put: Files = {}, remove: string[] = []
  for (const [p, text] of Object.entries(merged)) if (pv.remote[p] !== text) put[p] = text
  for (const p of Object.keys(pv.remote)) if (merged[p] === undefined) remove.push(p)
  const pushed = Object.keys(put).length + remove.length
  const sha = pushed ? await t.commit(pv.head, { put, remove, message, existing: pv.refs }) : pv.head.sha

  const hashes = Object.fromEntries(Object.entries(merged).map(([p, text]) => [p, hashText(text)]))
  let collection: Collection | null = null
  let environments: Environment[] = []
  if (pulled) {
    const p = prefixOf(cfg.base)
    const dir = p + collectionDir(c)
    if (merged[dir + '/inspectman.collection.json'] === undefined) throw new Error('The collection settings file was removed on the remote. Pull aborted — nothing was changed locally.')
    collection = { ...mergeLocalSecrets(filesToCollection(merged, dir), c), id: c.id }
    if (cfg.includeEnvironments) environments = filesToEnvironments(Object.fromEntries(Object.entries(merged).filter(([k]) => k.startsWith(p + 'environments/')))).map((e) => mergeLocalEnvValues(e, envs.find((x) => x.id === e.id)))
  }
  return { collection, environments, pushed, pulled, sha, hashes }
}
