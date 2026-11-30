import { create } from 'zustand'
import { isDevtools } from '@/lib/env'
import { useSettingsStore } from './settings-store'
import type { MockRuleInput } from '@/types/mock'
import type { LandingPage } from '@/types/settings'

export type Page = LandingPage

interface UiState { page: Page; go: (p: Page) => void; envDialog: boolean; setEnvDialog: (v: boolean) => void; cookiesDialog: boolean; setCookiesDialog: (v: boolean) => void; palette: boolean; setPalette: (v: boolean) => void; mockDraft: MockRuleInput | null; startMockFrom: (d: MockRuleInput | null) => void }

export const useUiStore = create<UiState>((set) => ({
  // In the DevTools panel, live traffic is the point — start on History.
  page: isDevtools ? 'requests' : useSettingsStore.getState().landingPage,
  go: (page) => set({ page }),
  envDialog: false,
  setEnvDialog: (envDialog) => set({ envDialog }),
  cookiesDialog: false,
  setCookiesDialog: (cookiesDialog) => set({ cookiesDialog }),
  palette: false,
  setPalette: (palette) => set({ palette }),
  mockDraft: null,
  /** Jump to Mocks with the “new rule” dialog prefilled (e.g. from a captured request). */
  startMockFrom: (mockDraft) => set(mockDraft ? { mockDraft, page: 'mocks' } : { mockDraft }),
}))
