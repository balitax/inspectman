import { useRef, type InputHTMLAttributes } from 'react'
import { isDynamic } from '@/lib/client/vars'
import { cn } from '@/lib/utils'

const TOKEN = /(\{\{[^}]+\}\})/

/**
 * Text input that colours {{variables}}: violet when defined (or dynamic), amber when unresolved.
 * A transparent <input> sits over a mirrored, coloured copy of its text.
 */
/** `box` = geometry shared by input and mirror (height/padding); `className` = visuals for the input only. */
export function VarInput({ value, vars, box, className, onScroll, ...rest }: { value: string; vars: Record<string, string>; box: string } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value'>) {
  const mirror = useRef<HTMLDivElement>(null)
  const sync = (el: HTMLInputElement) => { if (mirror.current) mirror.current.scrollLeft = el.scrollLeft }
  return (
    <div className="relative min-w-0 flex-1">
      <input {...rest} value={value} onScroll={(e) => { sync(e.currentTarget); onScroll?.(e) }} onInput={(e) => sync(e.currentTarget)}
        className={cn('w-full border font-mono text-xs text-transparent caret-[rgb(var(--fg))] selection:bg-primary/30', box, className)} />
      <div ref={mirror} aria-hidden className={cn('pointer-events-none absolute inset-0 flex items-center overflow-hidden whitespace-pre border border-transparent font-mono text-xs', box)}>
        <span>
          {value.split(TOKEN).map((p, i) => {
            const m = /^\{\{\s*(\$?[\w.-]+)\s*\}\}$/.exec(p)
            if (!m) return <span key={i}>{p}</span>
            const ok = m[1] in vars || isDynamic(m[1])
            return <span key={i} className={ok ? 'rounded-sm bg-violet/15 text-violet' : 'rounded-sm bg-warning/15 text-warning'}>{p}</span>
          })}
        </span>
      </div>
    </div>
  )
}
