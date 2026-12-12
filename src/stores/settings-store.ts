import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { DEFAULT_SETTINGS, type Settings } from '@/types/settings'

interface SettingsState extends Settings {
  set: <K extends keyof Settings>(key: K, value: Settings[K]) => void
  reset: () => void
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      set: (key, value) => set({ [key]: value } as Partial<Settings>),
      reset: () => set({ ...DEFAULT_SETTINGS }),
    }),
    {
      name: 'inspectly:settings',
      version: 2,
      // v2: theme is a palette; "system" became followSystem + a concrete palette.
      migrate: (persisted, version) => {
        const s = persisted as Partial<Settings> & { theme?: string }
        if (version < 2) {
          const old = s.theme as string | undefined
          s.theme = old === 'light' || old === 'midnight' || old === 'nord' || old === 'solarized' ? old : 'dark'
          s.followSystem = old === 'system'
        }
        s.followSystem ??= false
        return s as never
      },
      partialize: (s) => Object.fromEntries(Object.keys(DEFAULT_SETTINGS).map((k) => [k, s[k as keyof Settings]])),
    },
  ),
)
