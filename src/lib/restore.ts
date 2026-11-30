import { isDevtools } from './env'
import { useRequestStore } from '@/stores/request-store'
import { useSettingsStore } from '@/stores/settings-store'
import { useWorkspaceStore } from '@/stores/workspace-store'

/**
 * After a reload: honour “Clear history on close”, then re-attach each tab's last response
 * (rebuilt from the persisted History) so the Response panel isn't empty.
 */
export function restoreAfterReload() {
  if (isDevtools) return
  const run = () => {
    if (useSettingsStore.getState().clearOnClose) {
      useRequestStore.setState({ requests: [] })
      useWorkspaceStore.setState({ lastResponses: {} })
      return
    }
    const { requests } = useRequestStore.getState()
    const ws = useWorkspaceStore.getState()
    const responses = { ...ws.responses }
    for (const [tabId, last] of Object.entries(ws.lastResponses)) {
      if (responses[tabId]) continue
      const request = requests.find((r) => r.id === last.requestId)
      if (request && ws.tabs.some((t) => t.draft.id === tabId)) responses[tabId] = { sending: false, request, tests: last.tests, extracted: last.extracted }
    }
    useWorkspaceStore.setState({ responses })
  }
  if (useRequestStore.persist.hasHydrated()) run()
  else useRequestStore.persist.onFinishHydration(run)
}
