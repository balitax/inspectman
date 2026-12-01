import { Tag, MethodBadge, StatusBadge } from '@/components/ui/Badges'
import { CopyButton } from '@/components/ui/CopyButton'
import { formatBytes, formatDateTime, formatDuration } from '@/lib/formatting'
import type { HttpRequest } from '@/types/request'

const TYPE_LABEL = { fetch: 'Fetch', xhr: 'XHR', other: 'Other' } as const

function Row({ label, children, mono }: { label: string; children: React.ReactNode; mono?: boolean }) {
  return (
    <div className="grid grid-cols-[120px_1fr] items-baseline gap-3 border-b border-border/60 px-3 py-2 last:border-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={mono ? 'mono break-all' : 'text-sm'}>{children}</dd>
    </div>
  )
}

export function OverviewTab({ r }: { r: HttpRequest }) {
  return (
    <div className="p-3">
      {(r.replayOf || r.mockedBy) && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-xs">
          <Tag tone="primary">Simulated</Tag>
          {r.replayOf && <span>Replay of <span className="mono">{r.replayOf}</span>. No real network request was made.</span>}
          {r.mockedBy && <span>Response served by mock rule <strong>{r.mockedBy}</strong>.</span>}
        </div>
      )}
      <div className="mb-3 flex items-start gap-2 rounded-lg border border-border bg-surface p-3">
        <p className="mono min-w-0 flex-1 break-all leading-5">{r.url}</p>
        <CopyButton text={r.url} label="Copy URL" toast="URL copied" />
      </div>
      <dl className="rounded-lg border border-border bg-surface">
        <Row label="Method"><MethodBadge method={r.method} /></Row>
        <Row label="Status"><StatusBadge status={r.status} text={r.statusText} /></Row>
        <Row label="Duration">{formatDuration(r.duration)}</Row>
        <Row label="Response size">{formatBytes(r.size)} <span className="text-xs text-muted">({r.size.toLocaleString()} bytes)</span></Row>
        <Row label="Started">{formatDateTime(r.startedAt)}</Row>
        <Row label="Resource type">{TYPE_LABEL[r.resourceType]}</Row>
        <Row label="Host" mono>{r.host}</Row>
        <Row label="Remote address" mono>{r.remoteAddress}</Row>
        <Row label="Protocol" mono>{r.protocol}</Row>
        {r.contentType && <Row label="Content type" mono>{r.contentType}</Row>}
        {r.redirects && r.redirects.length > 0 && (
          <Row label="Redirects">
            <ol className="space-y-0.5 font-mono text-xs">
              {r.redirects.map((h, i) => <li key={i} className="break-all"><span className="text-muted">{h.status}</span> → {h.url}</li>)}
            </ol>
          </Row>
        )}
      </dl>
    </div>
  )
}
