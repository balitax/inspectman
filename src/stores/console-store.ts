import { create } from 'zustand'
import { uid } from '@/lib/utils'
import type { HttpRequest } from '@/types/request'
import type { Extracted, TestResult } from '@/types/workspace'

export interface ConsoleEntry {
  id: string
  ts: number
  level: 'request' | 'info' | 'warn' | 'error'
  title: string
  request?: HttpRequest
  tests?: TestResult[]
  extracted?: Extracted[]
  /** resolved URL for failed sends (no response to show) */
  detail?: string
}

interface ConsoleState {
  entries: ConsoleEntry[]
  open: boolean
  log: (e: Omit<ConsoleEntry, 'id' | 'ts'>) => void
  clear: () => void
  setOpen: (v: boolean) => void
}

const MAX = 300

export const useConsoleStore = create<ConsoleState>((set) => ({
  entries: [],
  open: false,
  log: (e) => set((s) => ({ entries: [...s.entries.slice(-(MAX - 1)), { ...e, id: uid('log'), ts: Date.now() }] })),
  clear: () => set({ entries: [] }),
  setOpen: (open) => set({ open }),
}))

export const consoleLog = (e: Omit<ConsoleEntry, 'id' | 'ts'>) => useConsoleStore.getState().log(e)
