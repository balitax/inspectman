import { useAiStore } from '@/stores/ai-store'
import { useMockStore } from '@/stores/mock-store'
import { useSettingsStore } from '@/stores/settings-store'

/**
 * The app tab and the DevTools panel are separate JS contexts sharing one localStorage.
 * Re-read persisted settings/mocks/AI config when the other context changes them.
 */
export function startCrossContextSync() {
  window.addEventListener('storage', (e) => {
    if (e.key === 'inspectly:settings') void useSettingsStore.persist.rehydrate()
    else if (e.key === 'inspectly:mock-rules') void useMockStore.persist.rehydrate()
    else if (e.key === 'inspectly:ai') void useAiStore.persist.rehydrate()
  })
}
