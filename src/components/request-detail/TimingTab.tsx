import { formatDuration } from '@/lib/formatting'
import type { HttpRequest, RequestTiming } from '@/types/request'

const PHASES: { key: keyof RequestTiming; label: string; hint: string; color: string }[] = [
  { key: 'dns', label: 'DNS lookup', hint: 'Resolving the hostname', color: 'bg-info' },
  { key: 'connect', label: 'Initial connection', hint: 'TCP handshake', color: 'bg-warning' },
  { key: 'ssl', label: 'SSL handshake', hint: 'TLS negotiation', color: 'bg-primary' },
  { key: 'send', label: 'Request sent', hint: 'Uploading request', color: 'bg-success/70' },
  { key: 'wait', label: 'Waiting for server', hint: 'Time to first byte', color: 'bg-success' },
  { key: 'receive', label: 'Content download', hint: 'Receiving response', color: 'bg-info/70' },
]

export function TimingTab({ r }: { r: HttpRequest }) {
  const total = PHASES.reduce((a, p) => a + r.timing[p.key], 0) || 1
  let offset = 0
  return (
    <div className="p-3">
      <div className="rounded-lg border border-border bg-surface">
        <ul>
          {PHASES.map((p) => {
            const v = r.timing[p.key]
            const left = (offset / total) * 100
            offset += v
            return (
              <li key={p.key} className="grid grid-cols-[150px_1fr_64px] items-center gap-3 border-b border-border/60 px-3 py-2">
                <div>
                  <p className="text-xs">{p.label}</p>
                  <p className="text-2xs text-muted">{p.hint}</p>
                </div>
                <div className="relative h-2 rounded-full bg-elevated" role="img" aria-label={`${p.label}: ${formatDuration(v)}`}>
                  {v > 0 && <div className={`absolute top-0 h-2 rounded-full ${p.color}`} style={{ left: `${left}%`, width: `${Math.max((v / total) * 100, 1.2)}%` }} />}
                </div>
                <span className="mono text-right tabular-nums">{v === 0 ? '—' : formatDuration(v)}</span>
              </li>
            )
          })}
        </ul>
        <div className="grid grid-cols-[150px_1fr_64px] items-center gap-3 px-3 py-2.5">
          <span className="text-xs font-semibold">Total duration</span>
          <span className="text-2xs text-muted">{r.timing.dns + r.timing.connect + r.timing.ssl === 0 ? 'Connection reused — no DNS/TLS cost' : 'New connection established'}</span>
          <span className="mono text-right font-semibold tabular-nums">{formatDuration(r.duration)}</span>
        </div>
      </div>
    </div>
  )
}
