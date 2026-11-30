import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'

type Json = unknown

const isContainer = (v: Json): v is Record<string, Json> | Json[] => typeof v === 'object' && v !== null

function Primitive({ value }: { value: Json }) {
  if (typeof value === 'string') return <span className="break-all text-success">"{value}"</span>
  if (typeof value === 'number') return <span className="text-warning">{String(value)}</span>
  if (typeof value === 'boolean') return <span className="text-info">{String(value)}</span>
  return <span className="text-info">null</span>
}

function Node({ name, value, depth, openDepth, isLast }: { name?: string; value: Json; depth: number; openDepth: number; isLast: boolean }) {
  const [open, setOpen] = useState(depth < openDepth)
  const comma = isLast ? '' : ','
  const key = name !== undefined && <span className="text-violet">"{name}"<span className="text-muted">: </span></span>

  if (!isContainer(value)) {
    return <div className="pl-4">{key}<Primitive value={value} /><span className="text-muted">{comma}</span></div>
  }
  const isArr = Array.isArray(value)
  const entries = isArr ? value.map((v, i) => [String(i), v] as const) : Object.entries(value)
  const [o, c] = isArr ? ['[', ']'] : ['{', '}']

  return (
    <div className={depth === 0 ? '' : 'pl-4'}>
      <div className="flex items-start">
        <button onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`${open ? 'Collapse' : 'Expand'} ${name ?? 'root'}`}
          className="-ml-4 mr-0 flex h-[18px] w-4 shrink-0 items-center justify-center text-muted hover:text-fg">
          <ChevronRight className={cn('h-3 w-3 transition-transform', open && 'rotate-90')} />
        </button>
        <span>
          {key}<span className="text-muted">{o}</span>
          {!open && (<>
            <button onClick={() => setOpen(true)} className="mx-1 rounded bg-elevated px-1 text-2xs text-muted hover:text-fg">
              {entries.length} {isArr ? (entries.length === 1 ? 'item' : 'items') : (entries.length === 1 ? 'key' : 'keys')}
            </button>
            <span className="text-muted">{c}{comma}</span>
          </>)}
        </span>
      </div>
      {open && (<>
        {entries.map(([k, v], i) => (
          <Node key={k} name={isArr ? undefined : k} value={v} depth={depth + 1} openDepth={openDepth} isLast={i === entries.length - 1} />
        ))}
        <div className="pl-0"><span className="text-muted">{c}{comma}</span></div>
      </>)}
    </div>
  )
}

/** Collapsible JSON tree. Change `epoch` to remount with a new `openDepth` (expand/collapse all). */
export function JsonTree({ value, openDepth = 2 }: { value: Json; openDepth?: number }) {
  return <div className="pl-4 font-mono text-xs leading-[18px]" role="tree" aria-label="JSON tree"><Node value={value} depth={0} openDepth={openDepth} isLast /></div>
}
