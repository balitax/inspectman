import { create } from 'zustand'
import { isDevtools } from '@/lib/env'
import { useSettingsStore } from './settings-store'
import type { LandingPage } from '@/types/settings'

export type Page = LandingPage

interface UiState { page: Page; go: (p: Page) => void; envDialog: boolean; setEnvDialog: (v: boolean) => void }

export const useUiStore = create<UiState>((set) => ({
  // In the DevTools panel, live traffic is the point — start on History.
  page: isDevtools ? 'requests' : useSettingsStore.getState().landingPage,
  go: (page) => set({ page }),
  envDialog: false,
  setEnvDialog: (envDialog) => set({ envDialog }),
}))
