// Browser globals the app expects. Kept deliberately tiny: the code under test only needs storage and a window.
const mem = new Map<string, string>()
const storage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, String(v)),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
  key: (i: number) => [...mem.keys()][i] ?? null,
  get length() { return mem.size },
}
Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true })
Object.defineProperty(globalThis, 'window', { value: globalThis, configurable: true })
Object.defineProperty(globalThis, 'document', { value: { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' }, configurable: true })
;(globalThis as { addEventListener?: unknown }).addEventListener ??= () => {}
