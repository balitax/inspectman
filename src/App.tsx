import { useEffect } from 'react'
import { AppShell } from '@/components/layout/AppShell'
import { AssistantPage } from '@/features/assistant/AssistantPage'
import { MocksPage } from '@/features/mocks/MocksPage'
import { WorkspacePage } from '@/features/workspace/WorkspacePage'
import { RequestsPage } from '@/features/requests/RequestsPage'
import { SettingsPage } from '@/features/settings/SettingsPage'
import { StatisticsPage } from '@/features/statistics/StatisticsPage'
import { chromeRequestSource } from '@/adapters/chrome-source'
import { useApplyAppearance } from '@/hooks/use-theme'
import { isDevtools } from '@/lib/env'
import { useRequestStore } from '@/stores/request-store'
import { useUiStore } from '@/stores/ui-store'

export default function App() {
  useApplyAppearance()
  const page = useUiStore((s) => s.page)

  // DevTools panel: show the inspected tab's traffic, live.
  useEffect(() => {
    if (!isDevtools) return
    const { load, addMany } = useRequestStore.getState()
    let stop: (() => void) | undefined
    let cancelled = false
    void load(chromeRequestSource).then(() => { if (!cancelled) stop = chromeRequestSource.subscribe?.((r) => addMany([r])) })
    return () => { cancelled = true; stop?.() }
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
