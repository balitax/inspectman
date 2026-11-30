import { AppShell } from '@/components/layout/AppShell'
import { AssistantPage } from '@/features/assistant/AssistantPage'
import { MocksPage } from '@/features/mocks/MocksPage'
import { WorkspacePage } from '@/features/workspace/WorkspacePage'
import { RequestsPage } from '@/features/requests/RequestsPage'
import { SettingsPage } from '@/features/settings/SettingsPage'
import { StatisticsPage } from '@/features/statistics/StatisticsPage'
import { useApplyAppearance } from '@/hooks/use-theme'
import { useUiStore } from '@/stores/ui-store'

export default function App() {
  useApplyAppearance()
  const page = useUiStore((s) => s.page)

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
