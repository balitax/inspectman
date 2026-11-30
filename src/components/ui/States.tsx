import type { ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'
import { cn } from '@/lib/utils'

export function EmptyState({ icon, title, description, action, className }: { icon: ReactNode; title: string; description?: string; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex h-full min-h-[200px] flex-col items-center justify-center gap-3 p-6 text-center', className)}>
      <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-elevated text-muted">{icon}</div>
      <div>
        <p className="text-sm font-medium">{title}</p>
        {description && <p className="mx-auto mt-1 max-w-sm text-xs text-muted">{description}</p>}
      </div>
      {action}
    </div>
  )
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry: () => void }) {
  return (
    <EmptyState
      icon={<AlertTriangle className="h-5 w-5 text-danger" />}
      title="Couldn't load requests"
      description={message ?? 'Something went wrong while reading captured traffic.'}
      action={<button onClick={onRetry} className="rounded-lg border border-border bg-elevated px-3 py-1.5 text-xs hover:bg-border/60">Try again</button>}
    />
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton rounded', className)} aria-hidden />
}
