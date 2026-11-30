import { useEffect, useState } from 'react'
import { useSettingsStore } from '@/stores/settings-store'

const query = () => window.matchMedia('(prefers-color-scheme: dark)')

/** Resolves the theme preference ("system" → OS) and keeps <html> classes in sync. */
export function useResolvedTheme(): 'dark' | 'light' {
  const pref = useSettingsStore((s) => s.theme)
  const [systemDark, setSystemDark] = useState(() => query().matches)
  useEffect(() => {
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
