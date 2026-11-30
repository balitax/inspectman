import { useRef } from 'react'
import { Download, FileJson, FileUp, Globe, Moon, Search, Settings, Sun, Trash2 } from 'lucide-react'
import { Button, IconButton } from '@/components/ui/Button'
import { Menu } from '@/components/ui/Menu'
import { EnvironmentSelect } from '@/features/workspace/EnvironmentSelect'
import { useInspectedHost } from '@/hooks/use-inspected-host'
import { useResolvedTheme } from '@/hooks/use-theme'
import { useCapturedRequests, useVisibleRequests } from '@/hooks/use-requests'
import { exportHar, exportJson } from '@/lib/export'
import { fromHar } from '@/lib/har'
import { useRequestStore } from '@/stores/request-store'
import { useSettingsStore } from '@/stores/settings-store'
import { toast } from '@/stores/toast-store'
import { useUiStore } from '@/stores/ui-store'
import { SEARCH_INPUT_ID } from '@/components/request-list/RequestFilters'
import { Logo } from './Logo'

export function Toolbar() {
  const go = useUiStore((s) => s.go)
  const { clear, addMany } = useRequestStore()
  const captured = useCapturedRequests()
  const visible = useVisibleRequests()
  const theme = useResolvedTheme()
  const setSetting = useSettingsStore((s) => s.set)
  const fileInput = useRef<HTMLInputElement>(null)
  const inspectedHost = useInspectedHost()

  const focusSearch = () => {
    go('requests')
    setTimeout(() => document.getElementById(SEARCH_INPUT_ID)?.focus(), 30)
  }

  const doExport = (kind: 'json' | 'har') => {
    if (!visible.length) return toast.error('Nothing to export — your history is empty')
    ;(kind === 'json' ? exportJson : exportHar)(visible)
    toast.success(`Exported ${visible.length} request${visible.length === 1 ? '' : 's'} as ${kind === 'json' ? 'JSON' : 'HAR'}`)
  }

  const onImport = async (file?: File) => {
    if (!file) return
    try {
      const reqs = fromHar(JSON.parse(await file.text()))
      addMany(reqs)
      go('requests')
      toast.success(`Imported ${reqs.length} request${reqs.length === 1 ? '' : 's'} from ${file.name}`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not read HAR file')
    }
    if (fileInput.current) fileInput.current.value = ''
  }

  return (
    <header className="flex h-11 shrink-0 items-center gap-3 border-b border-border bg-surface px-3">
      <div className="flex items-center gap-2">
        <Logo />
        <span className="text-[13px] font-semibold tracking-tight">Inspectly</span>
      </div>
      {inspectedHost && (
        <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted" title={`Capturing traffic from ${inspectedHost}`}>
          <Globe className="h-3.5 w-3.5 shrink-0" /><span className="mono truncate text-fg">{inspectedHost}</span><span className="rec-dot h-1.5 w-1.5 shrink-0 rounded-full bg-danger" aria-label="Capturing" />
        </div>
      )}
      <div className="ml-auto flex items-center gap-0.5">
        <EnvironmentSelect />
        <div className="mx-1 hidden h-4 w-px bg-border sm:block" />
        <IconButton label="Search history (Ctrl/⌘ K)" onClick={focusSearch}><Search className="h-4 w-4" /></IconButton>
        <IconButton label="Clear history" onClick={clear} disabled={captured.length === 0}><Trash2 className="h-4 w-4" /></IconButton>
        <Menu label="Export and import" trigger={({ toggle, ref, ...aria }) => (
          <Button ref={ref} size="sm" variant="ghost" onClick={toggle} {...aria}><Download className="h-3.5 w-3.5" /><span className="hidden md:inline">Export</span></Button>
        )} items={[
          { label: 'Export history as JSON', icon: <FileJson className="h-3.5 w-3.5" />, hint: `${visible.length}`, onSelect: () => doExport('json') },
          { label: 'Export history as HAR', icon: <FileJson className="h-3.5 w-3.5" />, hint: `${visible.length}`, onSelect: () => doExport('har') },
          { label: 'Import HAR file…', icon: <FileUp className="h-3.5 w-3.5" />, onSelect: () => fileInput.current?.click() },
        ]} />
        <input ref={fileInput} type="file" accept=".har,.json,application/json" hidden onChange={(e) => onImport(e.target.files?.[0])} aria-label="Import HAR file" />
        <IconButton label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} onClick={() => setSetting('theme', theme === 'dark' ? 'light' : 'dark')}>
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </IconButton>
        <IconButton label="Settings" tipSide="left" onClick={() => go('settings')}><Settings className="h-4 w-4" /></IconButton>
      </div>
    </header>
  )
}
