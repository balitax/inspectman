import { BarChart3, History, Send, Settings, Shuffle, Sparkles } from 'lucide-react'
import { Tabs, type TabDef } from '@/components/ui/Tabs'
import { isDevtools } from '@/lib/env'
import { useCapturedRequests } from '@/hooks/use-requests'
import { useMockStore } from '@/stores/mock-store'
import { useUiStore, type Page } from '@/stores/ui-store'

export function NavTabs() {
  const page = useUiStore((s) => s.page)
  const go = useUiStore((s) => s.go)
  const count = useCapturedRequests().length
  const activeMocks = useMockStore((s) => s.rules.filter((r) => r.enabled).length)
  const pill = (n: number) => n > 0 && <span className="rounded bg-elevated px-1 text-2xs tabular-nums text-muted">{n}</span>
  const tabs: TabDef<Page>[] = [
    ...(isDevtools ? [] : [{ id: 'workspace' as const, label: 'Workspace', icon: <Send className="h-3.5 w-3.5" /> }]),
    { id: 'requests', label: isDevtools ? 'Requests' : 'History', icon: <History className="h-3.5 w-3.5" />, badge: pill(count) },
    { id: 'statistics', label: 'Statistics', icon: <BarChart3 className="h-3.5 w-3.5" /> },
    { id: 'mocks', label: 'Mocks', icon: <Shuffle className="h-3.5 w-3.5" />, badge: pill(activeMocks) },
    { id: 'assistant', label: 'Assistant', icon: <Sparkles className="h-3.5 w-3.5" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="h-3.5 w-3.5" /> },
  ]
  return <Tabs variant="nav" tabs={tabs} value={page} onChange={go} label="Primary navigation" idPrefix="nav" />
}
