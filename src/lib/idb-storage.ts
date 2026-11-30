import type { StateStorage } from 'zustand/middleware'

/**
 * Async key-value storage on IndexedDB for data that is too big for localStorage (request history with bodies).
 * Writes are debounced and flushed when the page is hidden/unloaded, so a quick ⌘R doesn't lose the last request.
 * Falls back to localStorage where IndexedDB is unavailable.
 */
const DB = 'inspectly'
const STORE = 'kv'
let dbPromise: Promise<IDBDatabase> | undefined

function open(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return dbPromise
}

const wrap = <T,>(r: IDBRequest<T>): Promise<T> => new Promise<T>((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) })

async function write(name: string, value: string | null) {
  try {
    const db = await open()
    const store = db.transaction(STORE, 'readwrite').objectStore(STORE)
    if (value === null) await wrap(store.delete(name))
    else await wrap(store.put(value, name))
  } catch {
    try { if (value === null) localStorage.removeItem(name); else localStorage.setItem(name, value) } catch { /* quota: give up quietly */ }
  }
}

const pending = new Map<string, { value: string | null; timer: ReturnType<typeof setTimeout> }>()
const last = new Map<string, string | null>()

const flush = () => { for (const [name, p] of pending) { clearTimeout(p.timer); void write(name, p.value) } pending.clear() }
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flush)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush() })
}

function schedule(name: string, value: string | null) {
  if (last.get(name) === value) return // nothing actually changed (e.g. only selection moved)
  last.set(name, value)
  const prev = pending.get(name)
  if (prev) clearTimeout(prev.timer)
  pending.set(name, { value, timer: setTimeout(() => { pending.delete(name); void write(name, value) }, 150) })
}

export const idbStorage: StateStorage = {
  getItem: async (name) => {
    try {
      const db = await open()
      const v = (await wrap(db.transaction(STORE).objectStore(STORE).get(name))) as string | undefined
      if (v !== undefined) { last.set(name, v); return v }
    } catch { /* fall through */ }
    try { return localStorage.getItem(name) } catch { return null }
  },
  setItem: (name, value) => schedule(name, value),
  removeItem: (name) => schedule(name, null),
}
