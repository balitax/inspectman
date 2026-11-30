import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export interface TabDef<T extends string> { id: T; label: string; icon?: ReactNode; badge?: ReactNode }

/** WAI-ARIA tabs with arrow-key navigation. Panels are rendered by the caller with `role="tabpanel"`. */
export function Tabs<T extends string>({ tabs, value, onChange, label, idPrefix, variant = 'underline' }: {
  tabs: TabDef<T>[]; value: T; onChange: (v: T) => void; label: string; idPrefix: string; variant?: 'underline' | 'nav'
}) {
  const onKey = (e: React.KeyboardEvent) => {
    const i = tabs.findIndex((t) => t.id === value)
    let n = -1
    if (e.key === 'ArrowRight') n = (i + 1) % tabs.length
    else if (e.key === 'ArrowLeft') n = (i - 1 + tabs.length) % tabs.length
    else if (e.key === 'Home') n = 0
    else if (e.key === 'End') n = tabs.length - 1
    if (n < 0) return
    e.preventDefault()
    onChange(tabs[n].id)
    document.getElementById(`${idPrefix}-tab-${tabs[n].id}`)?.focus()
  }
  return (
    <div role="tablist" aria-label={label} onKeyDown={onKey} className={cn('flex items-stretch', variant === 'underline' ? 'gap-0.5 overflow-x-auto' : 'gap-1')}>
      {tabs.map((t) => {
        const active = t.id === value
        return (
          <button
            key={t.id} id={`${idPrefix}-tab-${t.id}`} role="tab" aria-selected={active} aria-controls={`${idPrefix}-panel-${t.id}`}
            tabIndex={active ? 0 : -1} onClick={() => onChange(t.id)}
            className={cn('relative flex shrink-0 items-center gap-1.5 whitespace-nowrap px-2.5 text-xs transition-colors',
              variant === 'underline' ? 'h-8' : 'h-8 rounded-lg',
              active ? 'font-medium text-fg' : 'text-muted hover:text-fg',
              variant === 'nav' && active && 'bg-elevated',
              variant === 'nav' && !active && 'hover:bg-elevated/60')}
          >
            {t.icon}{t.label}{t.badge}
            {variant === 'underline' && active && <span className="absolute inset-x-1.5 bottom-0 h-0.5 rounded-full bg-primary" />}
          </button>
        )
      })}
    </div>
  )
}
