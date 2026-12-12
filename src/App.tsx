import { useEffect } from 'react'
import { AppShell } from '@/components/layout/AppShell'
import { AssistantPage } from '@/features/assistant/AssistantPage'
import { MocksPage } from '@/features/mocks/MocksPage'
import { WorkspacePage } from '@/features/workspace/WorkspacePage'
import { RequestsPage } from '@/features/requests/RequestsPage'
import { SettingsPage } from '@/features/settings/SettingsPage'
import { StatisticsPage } from '@/features/statistics/StatisticsPage'
import { chromeRequestSource, watchNavigation } from '@/adapters/chrome-source'
import { useApplyAppearance } from '@/hooks/use-theme'
import { drainInbox, INBOX_KEY } from '@/lib/bridge'
import { isDevtools, isExtension } from '@/lib/env'
import { notifyIfUpdate } from '@/lib/update-check'
import { uid } from '@/lib/utils'
import { useSettingsStore } from '@/stores/settings-store'
import { toast } from '@/stores/toast-store'
import { useWorkspaceStore } from '@/stores/workspace-store'
import { useRequestStore } from '@/stores/request-store'
import { useUiStore } from '@/stores/ui-store'

export default function App() {
  useApplyAppearance()
  const page = useUiStore((s) => s.page)
  const go = useUiStore((s) => s.go)

  // DevTools panel: capture the inspected tab's traffic, live.
  useEffect(() => {
    if (!isDevtools) return
    const { load, addMany } = useRequestStore.getState()
    let stop: (() => void) | undefined
    let cancelled = false
    void load(chromeRequestSource).then(() => {
      if (!cancelled) stop = chromeRequestSource.subscribe?.((r) => { if (useRequestStore.getState().capturing) addMany([r]) })
    })
    // Like the Network panel: a navigation starts a fresh log unless "Preserve log" is on.
    const stopNav = watchNavigation(() => {
      if (!useSettingsStore.getState().preserveLog) useRequestStore.setState({ requests: [], selectedId: null })
    })
    return () => { cancelled = true; stop?.(); stopNav() }
  }, [])

  // Full app: pick up requests the DevTools panel sent over ("Open in app").
  useEffect(() => {
    if (isDevtools || !isExtension) return
    const pickUp = () => {
      const drafts = drainInbox()
      if (!drafts.length) return
      const ws = useWorkspaceStore.getState()
      for (const d of drafts) ws.openDraft({ ...d, id: uid('req') })
      go('workspace')
      toast.info(`Opened ${drafts.length} request${drafts.length === 1 ? '' : 's'} from DevTools`)
    }
    pickUp()
    const onStorage = (e: StorageEvent) => { if (e.key === INBOX_KEY) pickUp() }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [go])

  // Installed apps: once a day, quietly offer a newer release from GitHub.
  useEffect(() => {
    if (isDevtools) return
    const t = setTimeout(() => { void notifyIfUpdate() }, 4000)
    return () => clearTimeout(t)
  }, [])

  return (
    <AppShell>
      {page === 'workspace' && <WorkspacePage />}
      {page === 'requests' && <RequestsPage />}
      {page === 'statistics' && <StatisticsPage />}
      {page === 'mocks' && <MocksPage />}
      {page === 'assistant' && <AssistantPage />}
      {page === 'settings' && <SettingsPage />}
    </AppShell>
  )
}
