import type { Files } from './format'

/** Minimal slice of the File System Access API (Chromium). */
interface DirHandle {
  name: string
  getDirectoryHandle(name: string, o?: { create?: boolean }): Promise<DirHandle>
  getFileHandle(name: string, o?: { create?: boolean }): Promise<{ createWritable(): Promise<{ write(d: string): Promise<void>; close(): Promise<void> }>; getFile(): Promise<File> }>
  removeEntry(name: string, o?: { recursive?: boolean }): Promise<void>
  entries(): AsyncIterableIterator<[string, { kind: 'file' | 'directory' } & DirHandle]>
}

export const canPickDirectory = () => typeof window !== 'undefined' && 'showDirectoryPicker' in window

export class PickerCancelled extends Error {}

export async function pickDirectory(): Promise<DirHandle> {
  try {
    return await (window as unknown as { showDirectoryPicker(o: object): Promise<DirHandle> }).showDirectoryPicker({ mode: 'readwrite', id: 'inspectman-collection' })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw new PickerCancelled()
    throw e
  }
}

const SKIP_DIRS = new Set(['.git', 'node_modules', '.DS_Store'])
const WANTED = (n: string) => n.endsWith('.json')

/** Reads every `.json` file under a directory (skipping .git / node_modules) into a flat path → text map. */
export async function readFiles(dir: DirHandle, prefix = '', out: Files = {}, depth = 0): Promise<Files> {
  if (depth > 8) return out
  for await (const [name, h] of dir.entries()) {
    if (h.kind === 'directory') { if (!SKIP_DIRS.has(name)) await readFiles(h, prefix + name + '/', out, depth + 1) }
    else if (WANTED(name)) out[prefix + name] = await (await (h as unknown as Awaited<ReturnType<DirHandle['getFileHandle']>>).getFile()).text()
  }
  return out
}

async function dirFor(root: DirHandle, parts: string[]): Promise<DirHandle> {
  let d = root
  for (const p of parts) d = await d.getDirectoryHandle(p, { create: true })
  return d
}

export interface WriteResult { written: number; unchanged: number; removed: number }

/**
 * Writes files into `root`, touching only what changed (so Git sees minimal diffs), and removes stale
 * `*.request.json` / `*.env.json` files under `managed` prefixes that are no longer part of the collection.
 * Never deletes anything else (README, .git, other collections).
 */
export async function writeFiles(root: DirHandle, files: Files, managed: string[] = []): Promise<WriteResult> {
  const res: WriteResult = { written: 0, unchanged: 0, removed: 0 }
  for (const [path, text] of Object.entries(files)) {
    const parts = path.split('/'); const name = parts.pop()!
    const dir = await dirFor(root, parts)
    let same = false
    try { same = (await (await dir.getFileHandle(name)).getFile().then((f) => f.text())) === text } catch { /* new file */ }
    if (same) { res.unchanged++; continue }
    const w = await (await dir.getFileHandle(name, { create: true })).createWritable()
    await w.write(text); await w.close(); res.written++
  }
  const existing = await readFiles(root)
  for (const path of Object.keys(existing)) {
    if (files[path] !== undefined) continue
    if (!/\.(request|env)\.json$/.test(path) && !path.endsWith('inspectman.collection.json')) continue
    if (!managed.some((m) => m === '' || path.startsWith(m + '/'))) continue
    const parts = path.split('/'); const name = parts.pop()!
    try { await (await dirFor(root, parts)).removeEntry(name); res.removed++ } catch { /* ignore */ }
  }
  return res
}

/** Fallback for browsers without the directory picker: files chosen via <input webkitdirectory>. */
export async function readFileList(list: FileList): Promise<Files> {
  const out: Files = {}
  for (const f of Array.from(list)) {
    const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name
    const parts = rel.split('/'); parts.shift() // drop the picked folder's own name
    const path = parts.join('/') || f.name
    if (!WANTED(f.name) || parts.some((p) => SKIP_DIRS.has(p))) continue
    out[path] = await f.text()
  }
  return out
}
