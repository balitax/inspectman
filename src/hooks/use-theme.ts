import { useEffect, useState } from 'react'
import { devtoolsThemeIsDark } from '@/adapters/chrome-source'
import { isDevtools } from '@/lib/env'
import { themeMeta } from '@/lib/themes'
import { useSettingsStore } from '@/stores/settings-store'
import type { ThemeName } from '@/types/settings'

const query = () => window.matchMedia('(prefers-color-scheme: dark)')

/** The effective palette: the user's choice, or Light/Dark when following the OS (or DevTools). */
export function useResolvedThemeName(): ThemeName {
  const pref = useSettingsStore((s) => s.theme)
  const followSystem = useSettingsStore((s) => s.followSystem)
  // In the DevTools panel, "system" means: follow DevTools' own theme.
  const [systemDark, setSystemDark] = useState(() => (isDevtools ? devtoolsThemeIsDark() : query().matches))
  useEffect(() => {
    if (isDevtools) {
      chrome.devtools.panels.setThemeChangeHandler?.((name) => setSystemDark(name === 'dark'))
      return
    }
    const mq = query()
    const on = (e: MediaQueryListEvent) => setSystemDark(e.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  if (!followSystem) return pref
  return systemDark ? 'dark' : 'light'
}

/** "dark" or "light" — for icons, labels and anything that only needs the mode. */
export function useResolvedTheme(): 'dark' | 'light' {
  return themeMeta(useResolvedThemeName()).mode
}

export function useApplyAppearance() {
  const name = useResolvedThemeName()
  const compact = useSettingsStore((s) => s.compactMode)
  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('dark', themeMeta(name).mode === 'dark')
    root.dataset.theme = name
  }, [name])
  useEffect(() => {
    document.documentElement.classList.toggle('compact', compact)
  }, [compact])
}
