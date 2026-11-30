import { forwardRef, type ButtonHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
type Size = 'sm' | 'md'

const variants: Record<Variant, string> = {
  primary: 'bg-primary text-primary-fg hover:bg-primary-hover border-transparent font-medium',
  secondary: 'bg-elevated hover:bg-border/60 border-border text-fg',
  ghost: 'bg-transparent hover:bg-elevated border-transparent text-muted hover:text-fg',
  danger: 'bg-danger/10 hover:bg-danger/20 border-danger/30 text-danger',
}
const sizes: Record<Size, string> = { sm: 'h-7 px-2.5 text-xs gap-1.5', md: 'h-8 px-3 text-sm gap-2' }

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> { variant?: Variant; size?: Size }

export const Button = forwardRef<HTMLButtonElement, Props>(function Button({ variant = 'secondary', size = 'md', className, type = 'button', ...rest }, ref) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn('inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-lg border transition-colors disabled:opacity-50', variants[variant], sizes[size], className)}
      {...rest}
    />
  )
})

interface IconProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string
  tipSide?: 'bottom' | 'left' | 'top'
  active?: boolean
}

/** Icon-only button. `label` doubles as the accessible name and the tooltip. */
export const IconButton = forwardRef<HTMLButtonElement, IconProps>(function IconButton({ label, tipSide = 'bottom', active, className, type = 'button', ...rest }, ref) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      data-tip={label}
      className={cn(
        'tooltip inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-elevated hover:text-fg disabled:opacity-40',
        tipSide === 'left' && 'tip-left', tipSide === 'top' && 'tip-top',
        active && 'bg-elevated text-fg',
        className,
      )}
      {...rest}
    />
  )
})
