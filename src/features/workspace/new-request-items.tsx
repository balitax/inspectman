import { Cable, Plus, Radio } from 'lucide-react'
import type { MenuItem } from '@/components/ui/Menu'
import type { RequestDraft } from '@/types/workspace'

/** The three kinds of request you can create. Shared by the tab bar “+” and the empty state. */
export const newRequestItems = (newTab: (kind?: RequestDraft['kind']) => unknown): MenuItem[] => [
  { label: 'HTTP request', icon: <Plus className="h-3.5 w-3.5" />, onSelect: () => newTab() },
  { label: 'WebSocket', icon: <Cable className="h-3.5 w-3.5" />, onSelect: () => newTab('ws') },
  { label: 'Server-Sent Events', icon: <Radio className="h-3.5 w-3.5" />, onSelect: () => newTab('sse') },
]
