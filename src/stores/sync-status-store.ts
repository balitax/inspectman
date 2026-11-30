import { create } from 'zustand'

/** In-memory results of background remote checks (not persisted). */
interface SyncStatusState {
  /** collection id → the remote branch has commits we haven't seen */
  ahead: Record<string, boolean>
  checkedAt: number | null
  setAhead: (id: string, ahead: boolean) => void
  touch: () => void
}

export const useSyncStatusStore = create<SyncStatusState>((set) => ({
  ahead: {},
  checkedAt: null,
  setAhead: (id, ahead) => set((s) => (s.ahead[id] === ahead ? s : { ahead: { ...s.ahead, [id]: ahead } })),
  touch: () => set({ checkedAt: Date.now() }),
}))
