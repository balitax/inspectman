import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Plus, Send } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Menu } from '@/components/ui/Menu'
import { EmptyState } from '@/components/ui/States'
import { useElementWidth } from '@/hooks/use-element-width'
import { useResizable } from '@/hooks/use-resizable'
import { cn } from '@/lib/utils'
import { useSettingsStore } from '@/stores/settings-store'
import { useConsoleStore } from '@/stores/console-store'
import { useRealtimeStore } from '@/stores/realtime-store'
import { useWorkspaceStore } from '@/stores/workspace-store'
import { newRequestItems } from './new-request-items'
import { RealtimePanel } from './RealtimePanel'
import { RequestBuilder } from './RequestBuilder'
import { ResponsePanel } from './ResponsePanel'
import { SaveDialog } from './SaveDialog'
import { Sidebar } from './Sidebar'
import { ConsolePanel } from './ConsolePanel'
import { TabsBar, tabTitle } from './TabsBar'
import { UnsavedDialog } from './UnsavedDialog'

export function WorkspacePage() {
  const { tabs, activeTabId, responses, send, newTab, saveTab, closeTab } = useWorkspaceStore()
  const tab = tabs.find((t) => t.draft.id === activeTabId)
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth >= 900)
  const [saveFor, setSaveFor] = useState<string | null>(null)
  const [closing, setClosing] = useState<string | null>(null)
  const closeAfterSave = useRef<string | null>(null)
  const [areaRef, width] = useElementWidth<HTMLDivElement>()
  // The user's choice, not the window width. Too narrow to split sideways → fall back to stacking.
  const layout = useSettingsStore((s) => s.responseLayout)
  const sideBySide = layout === 'right' && width >= 700
  const consoleOpen = useConsoleStore((s) => s.open)
  const setConsoleOpen = useConsoleStore((s) => s.setOpen)
  const drawer = useResizable(240, 120, 600, 'y')
  const split = useResizable(340, 140, 800, sideBySide ? 'x' : 'y')

  const save = (id: string) => {
    const t = useWorkspaceStore.getState().tabs.find((x) => x.draft.id === id)
    if (t?.collectionId && useWorkspaceStore.getState().collections.some((c) => c.id === t.collectionId)) saveTab(id, t.collectionId)
    else setSaveFor(id)
  }

  // Closing a tab with unsaved edits asks first (Save / Don't save / Cancel), like Postman.
  const requestClose = (id: string) => {
    if (useWorkspaceStore.getState().tabs.find((t) => t.draft.id === id)?.dirty) setClosing(id)
    else closeTab(id)
  }
  const closingTab = tabs.find((t) => t.draft.id === closing)
  const saveAndClose = () => {
    const id = closing
    setClosing(null)
    if (!id) return
    const t = useWorkspaceStore.getState().tabs.find((x) => x.draft.id === id)
    if (t?.collectionId && useWorkspaceStore.getState().collections.some((c) => c.id === t.collectionId)) { saveTab(id, t.collectionId); closeTab(id) }
    else { closeAfterSave.current = id; setSaveFor(id) } // not in a collection yet: pick one, then close
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      const id = useWorkspaceStore.getState().activeTabId
      if (!mod || !id) return
      if (e.key === 'Enter') {
        e.preventDefault()
        const kind = useWorkspaceStore.getState().tabs.find((t) => t.draft.id === id)?.draft.kind
        if (kind === 'ws' || kind === 'sse') void useRealtimeStore.getState().connect(id)
        else void send(id)
      }
      else if (e.key.toLowerCase() === 's') { e.preventDefault(); save(id) }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [send])

  return (
    <div className="flex h-full min-h-0">
      {sidebarOpen && <aside aria-label="Collections and history" className="w-[250px] shrink-0 border-r border-border"><Sidebar /></aside>}
      <div className="flex min-w-0 flex-1 flex-col">
        <TabsBar sidebarOpen={sidebarOpen} onToggleSidebar={() => setSidebarOpen((o) => !o)} onRequestClose={requestClose} />
        {tab && (tab.draft.kind === 'ws' || tab.draft.kind === 'sse') ? (
          <div className="min-h-0 flex-1 overflow-hidden"><RealtimePanel key={tab.draft.id} tab={tab} onSave={() => save(tab.draft.id)} /></div>
        ) : tab ? (
          <div ref={areaRef} className={cn('flex min-h-0 flex-1', sideBySide ? 'flex-row' : 'flex-col')}>
            <section aria-label="Request" className="min-h-0 min-w-0 flex-1 overflow-hidden">
              <RequestBuilder key={tab.draft.id} tab={tab} sending={!!responses[tab.draft.id]?.sending} onSend={() => void send(tab.draft.id)} onSave={() => save(tab.draft.id)} />
            </section>
            <div role="separator" aria-orientation={sideBySide ? 'vertical' : 'horizontal'} aria-label="Resize response panel" tabIndex={0} {...split.handleProps}
              className={cn('relative z-10 shrink-0 bg-border transition-colors hover:bg-primary focus-visible:bg-primary', sideBySide ? 'w-px cursor-col-resize' : 'h-px cursor-row-resize')}>
              <span className={cn('absolute', sideBySide ? 'inset-y-0 -left-1.5 w-3' : 'inset-x-0 -top-1.5 h-3')} />
            </div>
            <section aria-label="Response" className="min-h-0 shrink-0 overflow-hidden bg-bg" style={sideBySide ? { width: split.size + 160 } : { height: split.size }}>
              <ResponsePanel tabId={tab.draft.id} state={responses[tab.draft.id]} />
            </section>
          </div>
        ) : (
          <EmptyState icon={<Send className="h-5 w-5" />} title="No request open" description="Create a request or open one from a collection to get started."
            action={<Menu label="New request" align="left" items={newRequestItems(newTab)} trigger={({ toggle, ref, ...aria }) => <Button ref={ref} variant="primary" onClick={toggle} {...aria}><Plus className="h-3.5 w-3.5" />New request<ChevronDown className="h-3.5 w-3.5" /></Button>} />} />
        )}
        {consoleOpen && (
          <>
            <div role="separator" aria-orientation="horizontal" aria-label="Resize console" tabIndex={0} {...drawer.handleProps} className="relative z-10 h-px shrink-0 cursor-row-resize bg-border transition-colors hover:bg-primary focus-visible:bg-primary"><span className="absolute inset-x-0 -top-1.5 h-3" /></div>
            <div className="shrink-0" style={{ height: drawer.size }}><ConsolePanel onClose={() => setConsoleOpen(false)} /></div>
          </>
        )}
      </div>
      <SaveDialog tabId={saveFor} onClose={() => { setSaveFor(null); closeAfterSave.current = null }}
        onSaved={() => { if (closeAfterSave.current) closeTab(closeAfterSave.current) }} />
      <UnsavedDialog title={closingTab ? tabTitle(closingTab) : null} onSave={saveAndClose}
        onDiscard={() => { if (closing) closeTab(closing); setClosing(null) }} onCancel={() => setClosing(null)} />
    </div>
  )
}
