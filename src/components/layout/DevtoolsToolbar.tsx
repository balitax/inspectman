import { Ban, Command, ExternalLink, Globe, Moon, RotateCw, Settings, Sun } from 'lucide-react'
import { reloadInspectedPage } from '@/adapters/chrome-source'
import { Button, IconButton } from '@/components/ui/Button'
import { useCapturedRequests } from '@/hooks/use-requests'
import { useInspectedHost } from '@/hooks/use-inspected-host'
import { useResolvedTheme } from '@/hooks/use-theme'
import { openApp } from '@/lib/bridge'
import { cn } from '@/lib/utils'
import { useRequestStore } from '@/stores/request-store'
import { useSettingsStore } from '@/stores/settings-store'
import { useUiStore } from '@/stores/ui-store'
import { ExportMenu } from './ExportMenu'
import { Logo } from './Logo'

/** Capture-focused toolbar for the DevTools panel, modelled on the Network panel: record, clear, preserve log. */
export function DevtoolsToolbar() {
  const { capturing, toggleCapturing, clear } = useRequestStore()
  const count = useCapturedRequests().length
  const host = useInspectedHost()
  const go = useUiStore((s) => s.go)
  const theme = useResolvedTheme()
  const preserveLog = useSettingsStore((s) => s.preserveLog)
  const setSetting = useSettingsStore((s) => s.set)

  return (
    <header className="flex h-9 shrink-0 items-center gap-1 border-b border-border bg-surface px-2">
      <Logo size={18} />
      <IconButton label={capturing ? 'Stop capturing' : 'Start capturing'} onClick={toggleCapturing} aria-pressed={capturing} className="ml-1">
        <span className={cn('h-3 w-3 rounded-full border-2', capturing ? 'rec-dot border-danger bg-danger' : 'border-muted')} />
      </IconButton>
      <IconButton label="Clear requests" onClick={clear} disabled={count === 0}><Ban className="h-4 w-4" /></IconButton>
      <IconButton label="Reload the page to capture its load requests" onClick={reloadInspectedPage}><RotateCw className="h-3.5 w-3.5" /></IconButton>
      <div className="mx-1 h-4 w-px bg-border" />
      <label className="flex cursor-pointer select-none items-center gap-1.5 px-1 text-xs text-muted hover:text-fg" title="Keep requests when the page navigates or reloads">
        <input type="checkbox" checked={preserveLog} onChange={(e) => setSetting('preserveLog', e.target.checked)} className="h-3.5 w-3.5 accent-[rgb(var(--primary))]" />
        Preserve log
      </label>
      {host && (
        <span className="ml-2 hidden min-w-0 items-center gap-1.5 text-xs text-muted md:flex" title={`Capturing traffic from ${host}`}>
          <Globe className="h-3.5 w-3.5 shrink-0" /><span className="mono truncate text-fg">{host}</span>
        </span>
      )}
      {!capturing && <span className="ml-2 rounded bg-warning/15 px-1.5 text-2xs font-medium text-warning">Paused</span>}
      <div className="ml-auto flex items-center gap-0.5">
        <IconButton label="Command palette (Ctrl/⌘ K)" onClick={() => useUiStore.getState().setPalette(true)}><Command className="h-4 w-4" /></IconButton>
        <ExportMenu />
        <Button size="sm" variant="ghost" onClick={openApp} title="Open the full Inspectman app (API client)"><ExternalLink className="h-3.5 w-3.5" /><span className="hidden lg:inline">Open app</span></Button>
        <IconButton label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} onClick={() => { setSetting('followSystem', false); setSetting('theme', theme === 'dark' ? 'light' : 'dark') }}>
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </IconButton>
        <IconButton label="Settings" tipSide="left" onClick={() => go('settings')}><Settings className="h-4 w-4" /></IconButton>
      </div>
    </header>
  )
}
