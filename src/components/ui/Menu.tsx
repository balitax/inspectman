import { useEffect, useRef, useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

export interface MenuItem { label: string; icon?: ReactNode; hint?: string; onSelect: () => void; disabled?: boolean }

export function Menu({ trigger, items, align = 'right', label }: {
  trigger: (props: { open: boolean; toggle: () => void; ref: React.RefObject<HTMLButtonElement | null>; 'aria-haspopup': 'menu'; 'aria-expanded': boolean }) => ReactNode
  items: MenuItem[]; align?: 'left' | 'right'; label: string
}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const btn = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus() } }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    root.current?.querySelector<HTMLElement>('[role=menuitem]:not(:disabled)')?.focus()
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  const onMenuKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const els = [...root.current!.querySelectorAll<HTMLElement>('[role=menuitem]:not(:disabled)')]
    const i = els.indexOf(document.activeElement as HTMLElement)
    els[(i + (e.key === 'ArrowDown' ? 1 : -1) + els.length) % els.length]?.focus()
  }

  return (
    <div ref={root} className="relative">
      {trigger({ open, toggle: () => setOpen((o) => !o), ref: btn, 'aria-haspopup': 'menu', 'aria-expanded': open })}
      {open && (
        <div role="menu" aria-label={label} onKeyDown={onMenuKey}
          className={cn('absolute top-full z-50 mt-1.5 min-w-[210px] rounded-lg border border-border bg-elevated p-1 shadow-xl', align === 'right' ? 'right-0' : 'left-0')}>
          {items.map((it) => (
            <button key={it.label} role="menuitem" disabled={it.disabled}
              onClick={() => { setOpen(false); it.onSelect() }}
              className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-fg hover:bg-border/60 focus-visible:bg-border/60 disabled:opacity-40">
              <span className="text-muted">{it.icon}</span>
              <span className="flex-1">{it.label}</span>
              {it.hint && <span className="text-2xs text-muted">{it.hint}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
