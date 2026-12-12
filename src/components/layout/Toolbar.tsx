import { Command, Cookie, Moon, Search, Settings, Sun, Trash2 } from 'lucide-react'
import { IconButton } from '@/components/ui/Button'
import { EnvironmentSelect } from '@/features/workspace/EnvironmentSelect'
import { useResolvedTheme } from '@/hooks/use-theme'
import { useCapturedRequests } from '@/hooks/use-requests'
import { cookiesAvailable } from '@/lib/cookies'
import { useRequestStore } from '@/stores/request-store'
import { useSettingsStore } from '@/stores/settings-store'
import { useUiStore } from '@/stores/ui-store'
import { SEARCH_INPUT_ID } from '@/components/request-list/RequestFilters'
import { ExportMenu } from './ExportMenu'
import { Logo } from './Logo'

/** Toolbar of the full app (API client). The DevTools panel uses DevtoolsToolbar instead. */
export function Toolbar() {
  const go = useUiStore((s) => s.go)
  const clear = useRequestStore((s) => s.clear)
  const captured = useCapturedRequests()
  const theme = useResolvedTheme()
  const setSetting = useSettingsStore((s) => s.set)

  const focusSearch = () => {
    go('requests')
    setTimeout(() => document.getElementById(SEARCH_INPUT_ID)?.focus(), 30)
  }

  return (
    <header className="flex h-11 shrink-0 items-center gap-3 border-b border-border bg-surface px-3">
      <div className="flex items-center gap-2">
        <Logo />
        <span className="text-[13px] font-semibold tracking-tight">Inspectman</span>
      </div>
      <div className="ml-auto flex items-center gap-0.5">
        <EnvironmentSelect />
        <div className="mx-1 hidden h-4 w-px bg-border sm:block" />
        <IconButton label="Command palette (Ctrl/⌘ K)" onClick={() => useUiStore.getState().setPalette(true)}><Command className="h-4 w-4" /></IconButton>
        {cookiesAvailable && <IconButton label="Cookies" onClick={() => useUiStore.getState().setCookiesDialog(true)}><Cookie className="h-4 w-4" /></IconButton>}
        <IconButton label="Search history (/)" onClick={focusSearch}><Search className="h-4 w-4" /></IconButton>
        <IconButton label="Clear history" onClick={clear} disabled={captured.length === 0}><Trash2 className="h-4 w-4" /></IconButton>
        <ExportMenu />
        <IconButton label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} onClick={() => { setSetting('followSystem', false); setSetting('theme', theme === 'dark' ? 'light' : 'dark') }}>
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </IconButton>
        <IconButton label="Settings" tipSide="left" onClick={() => go('settings')}><Settings className="h-4 w-4" /></IconButton>
      </div>
    </header>
  )
}
