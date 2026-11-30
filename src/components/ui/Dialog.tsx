import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { IconButton } from './Button'

/** Accessible modal built on the native <dialog> element (focus trap, Esc, inert background for free). */
export function Dialog({ open, onClose, title, description, children, footer, className }: {
  open: boolean; onClose: () => void; title: string; description?: string; children: ReactNode; footer?: ReactNode; className?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      onMouseDown={(e) => { if (e.target === ref.current) onClose() }}
      className={cn('m-auto w-[min(640px,calc(100vw-24px))] rounded-xl border border-border bg-surface p-0 text-fg shadow-2xl backdrop:backdrop-blur-[2px]', className)}
    >
      {open && (
        <div className="flex max-h-[calc(100vh-48px)] flex-col">
          <header className="flex items-start justify-between gap-4 border-b border-border px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold">{title}</h2>
              {description && <p className="mt-0.5 text-xs text-muted">{description}</p>}
            </div>
            <IconButton label="Close dialog" onClick={onClose} tipSide="left"><X className="h-4 w-4" /></IconButton>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">{children}</div>
          {footer && <footer className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">{footer}</footer>}
        </div>
      )}
    </dialog>
  )
}
