import { Trash2 } from 'lucide-react'
import { IconButton } from '@/components/ui/Button'
import { kv } from '@/lib/client/build'
import type { KV } from '@/types/workspace'

const inputCls = 'h-7 w-full min-w-0 rounded-md border border-transparent bg-transparent px-2 font-mono text-xs placeholder:text-muted/60 hover:border-border focus-visible:border-primary focus-visible:bg-bg focus-visible:outline-none'

/** Postman-style key/value table with an always-present blank row at the end. */
export function KeyValueEditor({ rows, onChange, label, keyPlaceholder = 'Key', valuePlaceholder = 'Value', keyListId }: {
  rows: KV[]; onChange: (rows: KV[]) => void; label: string; keyPlaceholder?: string; valuePlaceholder?: string; keyListId?: string
}) {
  const patch = (id: string, p: Partial<KV>) => onChange(rows.map((r) => (r.id === id ? { ...r, ...p } : r)))
  return (
    <div role="group" aria-label={label} className="text-xs">
      <div className="grid grid-cols-[28px_1fr_1fr_28px] items-center border-b border-border px-1 text-2xs uppercase tracking-wide text-muted">
        <span /><span className="px-2 py-1">Key</span><span className="px-2 py-1">Value</span><span />
      </div>
      {rows.map((r, i) => (
        <div key={r.id} className="grid grid-cols-[28px_1fr_1fr_28px] items-center border-b border-border/50 px-1">
          <input type="checkbox" checked={r.enabled} onChange={(e) => patch(r.id, { enabled: e.target.checked })} aria-label={`Enable ${label} row ${i + 1}`} className="mx-auto h-3.5 w-3.5 accent-[rgb(var(--primary))]" />
          <input className={inputCls} list={keyListId} value={r.key} onChange={(e) => patch(r.id, { key: e.target.value })} placeholder={keyPlaceholder} aria-label={`${label} key ${i + 1}`} spellCheck={false} />
          <input className={inputCls} value={r.value} onChange={(e) => patch(r.id, { value: e.target.value })} placeholder={valuePlaceholder} aria-label={`${label} value ${i + 1}`} spellCheck={false} />
          <IconButton label="Remove row" tipSide="left" className="h-6 w-6" onClick={() => onChange(rows.filter((x) => x.id !== r.id))}><Trash2 className="h-3 w-3" /></IconButton>
        </div>
      ))}
      <div className="grid grid-cols-[28px_1fr_1fr_28px] items-center px-1">
        <span />
        <input className={inputCls} list={keyListId} value="" placeholder={keyPlaceholder} aria-label={`New ${label} key`} spellCheck={false} onChange={(e) => onChange([...rows, kv(e.target.value, '')])} />
        <input className={inputCls} value="" placeholder={valuePlaceholder} aria-label={`New ${label} value`} spellCheck={false} onChange={(e) => onChange([...rows, kv('', e.target.value)])} />
        <span />
      </div>
    </div>
  )
}
