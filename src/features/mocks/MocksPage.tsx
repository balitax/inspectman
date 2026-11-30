import { useEffect, useMemo, useState } from 'react'
import { Pencil, Plus, Search, Shuffle, Trash2 } from 'lucide-react'
import { MockRuleDialog } from '@/components/dialogs/MockRuleDialog'
import { MethodBadge, StatusBadge } from '@/components/ui/Badges'
import { Button, IconButton } from '@/components/ui/Button'
import { Switch } from '@/components/ui/Controls'
import { EmptyState } from '@/components/ui/States'
import { useMockStore } from '@/stores/mock-store'
import { toast } from '@/stores/toast-store'
import { useUiStore } from '@/stores/ui-store'
import type { MockRule, MockRuleInput } from '@/types/mock'

const ago = (ts: number) => {
  const m = Math.round((Date.now() - ts) / 60_000)
  return m < 1 ? 'just now' : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`
}

export function MocksPage() {
  const { rules, add, update, remove, restore, toggle } = useMockStore()
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<MockRule | 'new' | null>(null)
  const mockDraft = useUiStore((s) => s.mockDraft)
  const startMockFrom = useUiStore((s) => s.startMockFrom)
  const [initial, setInitial] = useState<MockRuleInput | undefined>()

  // Arrived from “Mock this response”: open the dialog prefilled.
  useEffect(() => {
    if (!mockDraft) return
    setInitial(mockDraft)
    setEditing('new')
    startMockFrom(null)
  }, [mockDraft, startMockFrom])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? rules.filter((r) => [r.name, r.urlPattern, r.method, String(r.status)].some((f) => f.toLowerCase().includes(q))) : rules
  }, [rules, query])

  const save = (input: MockRuleInput) => {
    if (editing === 'new') { add(input); toast.success(`Created rule “${input.name}”`) }
    else if (editing) { update(editing.id, input); toast.success(`Saved “${input.name}”`) }
    setEditing(null)
  }
  const del = (rule: MockRule) => {
    const removed = remove(rule.id)
    toast.info(`Deleted “${rule.name}”`, removed ? { label: 'Undo', onClick: () => restore(removed) } : undefined)
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface px-3 py-2">
        <div className="relative min-w-[180px] flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" aria-hidden />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search rules by name, pattern or status" aria-label="Search mock rules"
            className="h-8 w-full rounded-lg border border-border bg-bg pl-8 pr-2 text-sm placeholder:text-muted/70 hover:border-muted/40 focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30" />
        </div>
        <span className="text-xs text-muted">{rules.filter((r) => r.enabled).length} of {rules.length} enabled</span>
        <Button variant="primary" className="ml-auto" onClick={() => { setInitial(undefined); setEditing('new') }}><Plus className="h-3.5 w-3.5" />New rule</Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        <p className="mb-3 rounded-lg border border-border bg-surface px-3 py-2 text-xs text-muted">
          Enabled rules answer matching requests sent from the <span className="text-fg">Workspace</span> with your canned response — the request never leaves your browser. Disable a rule to hit the real server again.
        </p>
        {rules.length === 0 ? (
          <EmptyState icon={<Shuffle className="h-5 w-5" />} title="No mock rules yet" description="The easiest way: send or capture a request, then choose “Mock this response” on it. Or create a rule by hand."
            action={<Button variant="primary" onClick={() => setEditing('new')}><Plus className="h-3.5 w-3.5" />Create your first rule</Button>} />
        ) : filtered.length === 0 ? (
          <EmptyState icon={<Search className="h-5 w-5" />} title="No rules match your search" action={<Button onClick={() => setQuery('')}>Clear search</Button>} />
        ) : (
          <ul className="space-y-2">
            {filtered.map((r) => (
              <li key={r.id} className={`flex items-center gap-3 rounded-xl border border-border bg-surface px-3 py-2.5 transition-opacity ${r.enabled ? '' : 'opacity-70'}`}>
                <Switch label={`${r.enabled ? 'Disable' : 'Enable'} ${r.name}`} checked={r.enabled} onChange={() => { toggle(r.id); toast.info(`${r.enabled ? 'Disabled' : 'Enabled'} “${r.name}”`) }} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{r.name}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <MethodBadge method={r.method} />
                    <span className="mono truncate text-muted">{r.urlPattern}</span>
                  </p>
                </div>
                <StatusBadge status={r.status} />
                <span className="hidden w-16 text-right text-2xs text-muted md:block">{ago(r.updatedAt)}</span>
                <div className="flex">
                  <IconButton label={`Edit ${r.name}`} onClick={() => setEditing(r)}><Pencil className="h-3.5 w-3.5" /></IconButton>
                  <IconButton label={`Delete ${r.name}`} tipSide="left" onClick={() => del(r)} className="hover:text-danger"><Trash2 className="h-3.5 w-3.5" /></IconButton>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <MockRuleDialog open={editing !== null} rule={editing && editing !== 'new' ? editing : undefined} initial={editing === 'new' ? initial : undefined} onClose={() => { setEditing(null); setInitial(undefined) }} onSave={(v) => { save(v); setInitial(undefined) }} />
    </div>
  )
}
