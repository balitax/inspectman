import { useRef } from 'react'
import { Paperclip, Trash2 } from 'lucide-react'
import { IconButton } from '@/components/ui/Button'
import { Select } from '@/components/ui/Controls'
import { kv } from '@/lib/client/build'
import { getFile, registerFile } from '@/lib/client/files'
import type { KV } from '@/types/workspace'

const inputCls = 'h-7 w-full min-w-0 rounded-md border border-transparent bg-transparent px-2 font-mono text-xs placeholder:text-muted/60 hover:border-border focus-visible:border-primary focus-visible:bg-bg focus-visible:outline-none'

function FileCell({ row, onPick }: { row: KV; onPick: (f: File) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  const missing = row.fileName && !getFile(row.fileId)
  return (
    <>
      <button type="button" onClick={() => ref.current?.click()} className={`${inputCls} flex items-center gap-1.5 text-left hover:text-fg ${missing ? 'text-warning' : row.fileName ? 'text-fg' : 'text-muted'}`} title={missing ? 'File not attached since reload — choose it again' : undefined}>
        <Paperclip className="h-3 w-3 shrink-0" /><span className="truncate">{row.fileName ? (missing ? `${row.fileName} (re-select)` : row.fileName) : 'Select file'}</span>
      </button>
      <input ref={ref} type="file" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(f); e.target.value = '' }} />
    </>
  )
}

/** multipart/form-data rows: key, text-or-file, value. */
export function FormDataEditor({ rows, onChange }: { rows: KV[]; onChange: (rows: KV[]) => void }) {
  const patch = (id: string, p: Partial<KV>) => onChange(rows.map((r) => (r.id === id ? { ...r, ...p } : r)))
  const grid = 'grid grid-cols-[28px_1fr_84px_1.4fr_28px] items-center px-1'
  return (
    <div role="group" aria-label="Form data" className="text-xs">
      <div className={`${grid} border-b border-border text-2xs uppercase tracking-wide text-muted`}><span /><span className="px-2 py-1">Key</span><span className="px-1 py-1">Type</span><span className="px-2 py-1">Value</span><span /></div>
      {rows.map((r, i) => (
        <div key={r.id} className={`${grid} border-b border-border/50`}>
          <input type="checkbox" checked={r.enabled} onChange={(e) => patch(r.id, { enabled: e.target.checked })} aria-label={`Enable form field ${i + 1}`} className="mx-auto h-3.5 w-3.5 accent-[rgb(var(--primary))]" />
          <input className={inputCls} value={r.key} onChange={(e) => patch(r.id, { key: e.target.value })} placeholder="Key" aria-label={`Form key ${i + 1}`} spellCheck={false} />
          <Select aria-label={`Form field ${i + 1} type`} value={r.type ?? 'text'} className="h-7 w-full text-xs" onChange={(e) => patch(r.id, { type: e.target.value as 'text' | 'file' })}>
            <option value="text">Text</option><option value="file">File</option>
          </Select>
          {r.type === 'file'
            ? <FileCell row={r} onPick={(f) => patch(r.id, { fileName: f.name, fileId: registerFile(f), value: '' })} />
            : <input className={inputCls} value={r.value} onChange={(e) => patch(r.id, { value: e.target.value })} placeholder="Value" aria-label={`Form value ${i + 1}`} spellCheck={false} />}
          <IconButton label="Remove row" tipSide="left" className="h-6 w-6" onClick={() => onChange(rows.filter((x) => x.id !== r.id))}><Trash2 className="h-3 w-3" /></IconButton>
        </div>
      ))}
      <div className={grid}>
        <span />
        <input className={inputCls} value="" placeholder="Key" aria-label="New form key" spellCheck={false} onChange={(e) => onChange([...rows, { ...kv(e.target.value, ''), type: 'text' }])} />
        <span /><span /><span />
      </div>
    </div>
  )
}
