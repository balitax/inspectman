import type { RequestDraft } from '@/types/workspace'

const SEP = ' / '

/** Folder path of a request. Requests imported before folders existed encode it in the name ("Folder / Sub / Request"). */
export const folderOf = (r: RequestDraft): string[] =>
  r.folder ?? (r.name.includes(SEP) ? r.name.split(SEP).slice(0, -1).map((s) => s.trim()).filter(Boolean) : [])

/** Display name without the folder prefix. */
export const titleOf = (r: RequestDraft): string =>
  r.folder !== undefined ? r.name : r.name.includes(SEP) ? r.name.split(SEP).slice(-1)[0].trim() : r.name

export interface FolderNode { name: string; path: string[]; folders: FolderNode[]; requests: RequestDraft[]; total: number }

/** Nested folder tree, preserving the order in which folders first appear. */
export function buildTree(requests: RequestDraft[]): FolderNode {
  const root: FolderNode = { name: '', path: [], folders: [], requests: [], total: 0 }
  for (const r of requests) {
    let node = root
    root.total++
    for (const part of folderOf(r)) {
      let next = node.folders.find((f) => f.name === part)
      if (!next) { next = { name: part, path: [...node.path, part], folders: [], requests: [], total: 0 }; node.folders.push(next) }
      next.total++
      node = next
    }
    node.requests.push(r)
  }
  return root
}

export const isInFolder = (r: RequestDraft, path: string[]) => {
  const f = folderOf(r)
  return path.every((p, i) => f[i] === p)
}

/** Key under which a folder's documentation is stored in `Collection.folders`. */
export const folderKey = (path: string[]) => path.join('/')
export const folderDescription = (c: { folders?: Record<string, { description?: string }> }, path: string[]) => c.folders?.[folderKey(path)]?.description?.trim() ?? ''
