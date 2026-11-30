import { create } from 'zustand'
import { uid } from '@/lib/utils'

export type ToastKind = 'success' | 'error' | 'info'
export interface Toast { id: string; kind: ToastKind; message: string; action?: { label: string; onClick: () => void } }

interface ToastState {
  toasts: Toast[]
  push: (t: Omit<Toast, 'id'>, ttl?: number) => void
  dismiss: (id: string) => void
}

export const useToastStore = create<ToastState>((set, get) => ({
  toasts: [],
  push: (t, ttl = 3200) => {
    const id = uid('toast')
    set((s) => ({ toasts: [...s.toasts.slice(-3), { ...t, id }] }))
    setTimeout(() => get().dismiss(id), t.action ? Math.max(ttl, 6000) : ttl)
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
}))

export const toast = {
  success: (message: string, action?: Toast['action']) => useToastStore.getState().push({ kind: 'success', message, action }),
  error: (message: string) => useToastStore.getState().push({ kind: 'error', message }, 5000),
  info: (message: string, action?: Toast['action']) => useToastStore.getState().push({ kind: 'info', message, action }),
}
