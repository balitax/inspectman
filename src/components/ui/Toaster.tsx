import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'
import { useToastStore, type ToastKind } from '@/stores/toast-store'

const ICONS: Record<ToastKind, React.ReactNode> = {
  success: <CheckCircle2 className="h-4 w-4 text-success" />,
  error: <AlertCircle className="h-4 w-4 text-danger" />,
  info: <Info className="h-4 w-4 text-info" />,
}

export function Toaster() {
  const { toasts, dismiss } = useToastStore()
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-[min(360px,calc(100vw-32px))] flex-col gap-2">
      {toasts.map((t) => (
        <div key={t.id} className="pointer-events-auto flex items-center gap-2.5 rounded-lg border border-border bg-elevated px-3 py-2 text-xs shadow-xl">
          {ICONS[t.kind]}
          <span className="min-w-0 flex-1 break-words">{t.message}</span>
          {t.action && (
            <button onClick={() => { t.action!.onClick(); dismiss(t.id) }} className="rounded px-1.5 py-0.5 font-medium text-primary hover:bg-primary/10">{t.action.label}</button>
          )}
          <button onClick={() => dismiss(t.id)} aria-label="Dismiss notification" className="text-muted hover:text-fg"><X className="h-3.5 w-3.5" /></button>
        </div>
      ))}
    </div>
  )
}
