import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { INITIAL_MOCK_RULES } from '@/data/mock-rules'
import { uid } from '@/lib/utils'
import type { MockRule, MockRuleInput } from '@/types/mock'

/** The old seed rules (id → name), used only to clean them out of existing installs. */
const SAMPLE_RULES: Record<string, string> = {
  mock_1: 'Dashboard summary — empty state',
  mock_2: 'Payments — simulate gateway timeout',
  mock_3: 'Users — rate limited',
  mock_4: 'Product 123 — out of stock',
}

interface MockState {
  rules: MockRule[]
  add: (input: MockRuleInput) => MockRule
  update: (id: string, input: MockRuleInput) => void
  remove: (id: string) => MockRule | undefined
  restore: (rule: MockRule) => void
  toggle: (id: string) => void
}

export const useMockStore = create<MockState>()(
  persist(
    (set, get) => ({
      rules: INITIAL_MOCK_RULES,
      add: (input) => {
        const rule: MockRule = { ...input, id: uid('mock'), updatedAt: Date.now() }
        set((s) => ({ rules: [rule, ...s.rules] }))
        return rule
      },
      update: (id, input) => set((s) => ({ rules: s.rules.map((r) => (r.id === id ? { ...r, ...input, updatedAt: Date.now() } : r)) })),
      remove: (id) => {
        const rule = get().rules.find((r) => r.id === id)
        set((s) => ({ rules: s.rules.filter((r) => r.id !== id) }))
        return rule
      },
      restore: (rule) => set((s) => ({ rules: [rule, ...s.rules] })),
      toggle: (id) => set((s) => ({ rules: s.rules.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)) })),
    }),
    {
      name: 'inspectly:mock-rules',
      version: 2,
      partialize: (s) => ({ rules: s.rules }),
      // v2: the four built-in sample rules were removed. Drop them from existing browsers (only if still untouched by name).
      migrate: (persisted, version) => {
        const state = persisted as { rules?: MockRule[] }
        if (version < 2 && Array.isArray(state.rules)) state.rules = state.rules.filter((r) => SAMPLE_RULES[r.id] !== r.name)
        return state as MockState
      },
    },
  ),
)
