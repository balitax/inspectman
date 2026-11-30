import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { StatusBadge } from '@/components/ui/Badges'
import { CopyButton } from '@/components/ui/CopyButton'
import { headersToText } from '@/lib/curl'
import { cn } from '@/lib/utils'
import type { Header, HttpRequest } from '@/types/request'

function Section({ title, count, copyAll, children, defaultOpen = true }: { title: string; count?: number; copyAll?: string; children: React.ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <section className="border-b border-border">
      <div className="flex items-center pr-2">
        <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex h-8 flex-1 items-center gap-1.5 px-3 text-left text-xs font-semibold hover:bg-elevated/50">
          <ChevronRight className={cn('h-3.5 w-3.5 text-muted transition-transform', open && 'rotate-90')} />
          {title}
          {count !== undefined && <span className="font-normal text-muted">({count})</span>}
        </button>
        {copyAll && <CopyButton text={copyAll} label={`Copy all ${title.toLowerCase()}`} toast={`${title} copied`} />}
      </div>
      {open && <div className="pb-2">{children}</div>}
    </section>
  )
}

function HeaderRow({ name, value, children }: { name: string; value?: string; children?: React.ReactNode }) {
  return (
    <div className="group grid grid-cols-[minmax(110px,32%)_1fr_28px] items-start gap-3 px-3 py-[3px] hover:bg-elevated/50 focus-within:bg-elevated/50">
      <span className="mono break-all font-medium text-muted">{name}</span>
      <span className="mono break-all text-fg">{children ?? value}</span>
      {value !== undefined && (
        <CopyButton text={value} label={`Copy ${name} value`} toast={`${name} copied`} className="h-5 w-5 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100" />
      )}
    </div>
  )
}

const HeaderList = ({ headers }: { headers: Header[] }) => (
  <>{headers.map((h, i) => <HeaderRow key={`${h.name}-${i}`} name={h.name} value={h.value} />)}</>
)

export function HeadersTab({ r }: { r: HttpRequest }) {
  return (
    <div>
      <Section title="General">
        <HeaderRow name="Request URL" value={r.url} />
        <HeaderRow name="Request Method" value={r.method} />
        <HeaderRow name="Status Code" value={`${r.status} ${r.statusText}`}>
          <span className="inline-flex items-center gap-2"><StatusBadge status={r.status} text={r.statusText} /></span>
        </HeaderRow>
        <HeaderRow name="Remote Address" value={r.remoteAddress} />
        <HeaderRow name="Protocol" value={r.protocol} />
      </Section>
      <Section title="Response Headers" count={r.responseHeaders.length} copyAll={headersToText(r.responseHeaders)}>
        <HeaderList headers={r.responseHeaders} />
      </Section>
      <Section title="Request Headers" count={r.requestHeaders.length} copyAll={headersToText(r.requestHeaders)}>
        <HeaderList headers={r.requestHeaders} />
      </Section>
    </div>
  )
}
