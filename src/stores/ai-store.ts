import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { AiError, complete, PROVIDERS, providerMeta } from '@/lib/ai/providers'
import { uid } from '@/lib/utils'
import type { ChatMessage, ContextKind, ProviderConfig, ProviderId } from '@/types/ai'

const emptyConfigs = (): Record<ProviderId, ProviderConfig> =>
  Object.fromEntries(PROVIDERS.map((p) => [p.id, { apiKey: '', model: p.defaultModel, baseUrl: p.id === 'custom' ? 'http://localhost:11434/v1' : undefined }])) as Record<ProviderId, ProviderConfig>

interface AiState {
  provider: ProviderId
  configs: Record<ProviderId, ProviderConfig>
  /** When false, API keys live in memory only and vanish on reload. */
  rememberKeys: boolean
  contextKind: ContextKind
  messages: ChatMessage[]
  sending: boolean
  abort?: AbortController

  setProvider: (p: ProviderId) => void
  setConfig: (p: ProviderId, patch: Partial<ProviderConfig>) => void
  setRememberKeys: (v: boolean) => void
  setContextKind: (k: ContextKind) => void
  isConfigured: () => boolean
  send: (text: string, system: string) => Promise<void>
  stop: () => void
  reset: () => void
  testConnection: () => Promise<string>
}

export const useAiStore = create<AiState>()(
  persist(
    (set, get) => ({
      provider: 'anthropic',
      configs: emptyConfigs(),
      rememberKeys: true,
      contextKind: 'request',
      messages: [],
      sending: false,

      setProvider: (provider) => set({ provider }),
      setConfig: (p, patch) => set((s) => ({ configs: { ...s.configs, [p]: { ...s.configs[p], ...patch } } })),
      setRememberKeys: (rememberKeys) => set({ rememberKeys }),
      setContextKind: (contextKind) => set({ contextKind }),
      isConfigured: () => {
        const { provider, configs } = get()
        return !providerMeta(provider).needsKey || configs[provider].apiKey.trim().length > 0
      },

      send: async (text, system) => {
        const { provider, configs } = get()
        const cfg = configs[provider]
        const ac = new AbortController()
        const userMsg: ChatMessage = { id: uid('m'), role: 'user', content: text }
        set((s) => ({ messages: [...s.messages, userMsg], sending: true, abort: ac }))
        const history = get().messages.filter((m) => !m.error).map((m) => ({ role: m.role, content: m.content }))
        try {
          const out = await complete(provider, cfg, system, history, ac.signal)
          set((s) => ({ messages: [...s.messages, { id: uid('m'), role: 'assistant', content: out, via: `${providerMeta(provider).label} · ${cfg.model || providerMeta(provider).defaultModel}` }] }))
        } catch (e) {
          if (e instanceof DOMException && e.name === 'AbortError') return
          set((s) => ({ messages: [...s.messages, { id: uid('m'), role: 'assistant', error: true, content: e instanceof AiError ? e.message : 'Unexpected error while contacting the provider.' }] }))
        } finally {
          set({ sending: false, abort: undefined })
        }
      },
      stop: () => { get().abort?.abort(); set({ sending: false, abort: undefined }) },
      reset: () => { get().abort?.abort(); set({ messages: [], sending: false, abort: undefined }) },

      testConnection: async () => {
        const { provider, configs } = get()
        const out = await complete(provider, configs[provider], 'Reply with the single word OK.', [{ role: 'user', content: 'ping' }])
        return out.slice(0, 40)
      },
    }),
    {
      name: 'inspectly:ai',
      version: 1,
      partialize: (s) => ({
        provider: s.provider,
        rememberKeys: s.rememberKeys,
        contextKind: s.contextKind,
        configs: Object.fromEntries(Object.entries(s.configs).map(([k, c]) => [k, s.rememberKeys ? c : { ...c, apiKey: '' }])),
      }),
      merge: (persisted, current) => {
        const p = persisted as Partial<AiState> | undefined
        return { ...current, ...p, configs: { ...current.configs, ...(p?.configs ?? {}) } }
      },
    },
  ),
)
