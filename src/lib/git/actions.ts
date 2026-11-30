import { useWorkspaceStore } from '@/stores/workspace-store'
import type { Collection } from '@/types/workspace'
import { canPickDirectory, pickDirectory, readFileList, readFiles, writeFiles, type WriteResult } from './disk'
import { collectionToFiles, environmentsToFiles, filesToCollection, filesToEnvironments, findCollectionDirs, mergeLocalEnvValues, mergeLocalSecrets, slug, type Files } from './format'

export { canPickDirectory }

export interface ExportSummary extends WriteResult { folder: string; dir: string; requests: number }

/** Writes the collection (and optionally all environments, names only) into a folder the user picks — normally a Git repo. */
export async function exportCollectionToFolder(c: Collection, opts: { environments?: boolean } = {}): Promise<ExportSummary> {
  const root = await pickDirectory()
  const dir = slug(c.name)
  const files: Files = collectionToFiles(c, { dir })
  const managed = [dir]
  if (opts.environments) {
    Object.assign(files, environmentsToFiles(useWorkspaceStore.getState().environments))
    managed.push('environments')
  }
  const r = await writeFiles(root, files, managed)
  return { ...r, folder: root.name, dir, requests: c.requests.length }
}

export interface ImportSummary { collections: { name: string; requests: number; updated: boolean }[]; environments: number }

/** Applies files read from disk. A collection with a known id is updated in place (local secrets kept); otherwise it is added. */
export function applyFiles(files: Files): ImportSummary {
  const dirs = findCollectionDirs(files)
  const envs = filesToEnvironments(files)
  if (!dirs.length && !envs.length) throw new Error('No Inspectman collection found in that folder (looking for inspectman.collection.json).')
  const st = useWorkspaceStore.getState()
  const out: ImportSummary = { collections: [], environments: 0 }
  for (const d of dirs) {
    const incoming = filesToCollection(files, d)
    const local = st.collections.find((c) => c.id === incoming.id)
    if (local) st.replaceCollection(mergeLocalSecrets(incoming, local))
    else st.addCollection(incoming)
    out.collections.push({ name: incoming.name, requests: incoming.requests.length, updated: !!local })
  }
  for (const e of envs) {
    const local = useWorkspaceStore.getState().environments.find((x) => x.id === e.id)
    useWorkspaceStore.getState().upsertEnvironment(mergeLocalEnvValues(e, local))
    out.environments++
  }
  return out
}

export async function importFromFolder(): Promise<ImportSummary> {
  const root = await pickDirectory()
  return applyFiles(await readFiles(root))
}

export async function importFromFileList(list: FileList): Promise<ImportSummary> {
  return applyFiles(await readFileList(list))
}
