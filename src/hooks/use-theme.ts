import { useEffect, useState } from 'react'
import { devtoolsThemeIsDark } from '@/adapters/chrome-source'
import { isDevtools } from '@/lib/env'
import { useSettingsStore } from '@/stores/settings-store'

const query = () => window.matchMedia('(prefers-color-scheme: dark)')

/** Resolves the theme preference ("system" → OS) and keeps <html> classes in sync. */
export function useResolvedTheme(): 'dark' | 'light' {
  const pref = useSettingsStore((s) => s.theme)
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
  return pref === 'system' ? (systemDark ? 'dark' : 'light') : pref
}

export function useApplyAppearance() {
  const theme = useResolvedTheme()
  const compact = useSettingsStore((s) => s.compactMode)
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
  }, [theme])
  useEffect(() => {
    document.documentElement.classList.toggle('compact', compact)
  }, [compact])
}
