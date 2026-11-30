import { PanelBottom, PanelLeft, PanelRight, Plus, SquareTerminal, X } from 'lucide-react'
import { METHOD_TEXT, requestLabel } from '@/components/ui/Badges'
import { Menu } from '@/components/ui/Menu'
import { IconButton } from '@/components/ui/Button'
import { titleOf } from '@/lib/client/folders'
import { cn } from '@/lib/utils'
import { useConsoleStore } from '@/stores/console-store'
import { useSettingsStore } from '@/stores/settings-store'
import { useWorkspaceStore } from '@/stores/workspace-store'
import type { Tab } from '@/types/workspace'
import { newRequestItems } from './new-request-items'

export const tabTitle = (t: Tab) => {
  if (t.draft.name) return titleOf(t.draft)
  if (t.draft.kind === 'ws' || t.draft.kind === 'sse') {
    try { const u = new URL(t.draft.url.replace(/\{\{[^}]+\}\}/g, 'x')); return u.host + (u.pathname !== '/' ? u.pathname : '') } catch { return t.draft.kind === 'ws' ? 'New WebSocket' : 'New stream' }
  }
  try { return new URL(t.draft.url.replace(/\{\{[^}]+\}\}/g, 'x')).pathname || 'Untitled request' } catch { return t.draft.url || 'Untitled request' }
}

export function TabsBar({ onToggleSidebar, sidebarOpen, onRequestClose }: { onToggleSidebar: () => void; sidebarOpen: boolean; onRequestClose: (id: string) => void }) {
  const { tabs, activeTabId, setActiveTab, newTab } = useWorkspaceStore()
  const layout = useSettingsStore((s) => s.responseLayout)
  const consoleOpen = useConsoleStore((s) => s.open)
  const setConsoleOpen = useConsoleStore((s) => s.setOpen)
  const consoleErrors = useConsoleStore((s) => s.entries.filter((e) => e.level === 'error').length)
  const setSetting = useSettingsStore((s) => s.set)
  return (
    <div className="flex shrink-0 items-center border-b border-border bg-surface">
      <IconButton label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'} className="mx-1" onClick={onToggleSidebar} active={sidebarOpen}><PanelLeft className="h-4 w-4" /></IconButton>
      <div role="tablist" aria-label="Open requests" className="flex min-w-0 flex-1 items-stretch overflow-x-auto">
        {tabs.map((t) => {
          const active = t.draft.id === activeTabId
          return (
            <div key={t.draft.id} className={cn('group relative flex h-9 max-w-[200px] shrink-0 items-center border-r border-border', active ? 'bg-bg' : 'hover:bg-elevated/60')}>
              {active && <span className="absolute inset-x-0 top-0 h-0.5 bg-primary" />}
              <button role="tab" aria-selected={active} onClick={() => setActiveTab(t.draft.id)} className="flex min-w-0 items-center gap-1.5 pl-3 pr-1 text-xs">
                <span className={cn('font-mono text-[10px] font-semibold', METHOD_TEXT[requestLabel(t.draft)])}>{requestLabel(t.draft)}</span>
                <span className={cn('truncate', active ? 'text-fg' : 'text-muted')}>{tabTitle(t)}</span>
              </button>
              <span className="relative mx-1 flex h-5 w-5 shrink-0 items-center justify-center">
                {t.dirty && <span className="absolute h-1.5 w-1.5 rounded-full bg-warning group-hover:hidden" aria-label="Unsaved changes" />}
                <button onClick={() => onRequestClose(t.draft.id)} aria-label={`Close ${tabTitle(t)}`} className={cn('flex h-5 w-5 items-center justify-center rounded text-muted hover:bg-border hover:text-fg', t.dirty ? 'invisible group-hover:visible' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100')}><X className="h-3 w-3" /></button>
              </span>
            </div>
          )
        })}
      </div>
      <Menu label="New request" items={newRequestItems(newTab)} trigger={({ toggle, ref, ...aria }) => <IconButton ref={ref} label="New request" tipSide="left" className="mx-1" onClick={toggle} {...aria}><Plus className="h-4 w-4" /></IconButton>} />
      <span className="relative">
        <IconButton label="Console" tipSide="left" className="mr-1" active={consoleOpen} onClick={() => setConsoleOpen(!consoleOpen)}><SquareTerminal className="h-4 w-4" /></IconButton>
        {consoleErrors > 0 && <span className="pointer-events-none absolute -right-0.5 -top-0.5 min-w-[14px] rounded-full bg-danger px-1 text-center text-[9px] font-semibold leading-[14px] text-white">{consoleErrors > 9 ? '9+' : consoleErrors}</span>}
      </span>
      <IconButton label={layout === 'bottom' ? 'Show response on the right' : 'Show response below'} tipSide="left" className="mr-1" onClick={() => setSetting('responseLayout', layout === 'bottom' ? 'right' : 'bottom')}>
        {layout === 'bottom' ? <PanelRight className="h-4 w-4" /> : <PanelBottom className="h-4 w-4" />}
      </IconButton>
    </div>
  )
}
