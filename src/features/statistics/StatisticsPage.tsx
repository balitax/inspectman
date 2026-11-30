import { useMemo } from 'react'
import { Activity, BarChart3, CheckCircle2, Database, Timer, XCircle } from 'lucide-react'
import { MethodBarChart, RequestsOverTimeChart, SlowestEndpointsChart, StatusDonut } from '@/components/charts/Charts'
import { MethodBadge } from '@/components/ui/Badges'
import { EmptyState } from '@/components/ui/States'
import { computeStatistics } from '@/data/mock-statistics'
import { useCapturedRequests } from '@/hooks/use-requests'
import { formatBytes, formatDuration, formatNumber, formatPercent } from '@/lib/formatting'
import { cn } from '@/lib/utils'
import { useRequestStore } from '@/stores/request-store'

function StatCard({ label, value, sub, icon, tone }: { label: string; value: string; sub?: string; icon: React.ReactNode; tone?: 'success' | 'danger' }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-3">
      <div className="flex items-center justify-between text-xs text-muted">{label}<span className={cn(tone === 'success' && 'text-success', tone === 'danger' && 'text-danger')}>{icon}</span></div>
      <p className="mt-1.5 text-2xl font-semibold tabular-nums tracking-tight">{value}</p>
      {sub && <p className="mt-0.5 text-2xs text-muted">{sub}</p>}
    </div>
  )
}

function Panel({ title, sub, className, children }: { title: string; sub?: string; className?: string; children: React.ReactNode }) {
  return (
    <section className={cn('rounded-xl border border-border bg-surface', className)}>
      <header className="px-3 pt-3"><h3 className="text-xs font-semibold">{title}</h3>{sub && <p className="text-2xs text-muted">{sub}</p>}</header>
      <div className="h-56 p-2">{children}</div>
    </section>
  )
}

export function StatisticsPage() {
  const requests = useCapturedRequests()
  const loadState = useRequestStore((s) => s.loadState)
  const stats = useMemo(() => computeStatistics(requests), [requests])

  if (loadState === 'loading') return <div className="p-4 text-xs text-muted" aria-busy>Computing statistics…</div>
  if (!requests.length)
    return <EmptyState icon={<BarChart3 className="h-5 w-5" />} title="No data to analyze" description="Statistics are derived from your request history. Send a request from the Workspace first." />

  const failRate = stats.total ? stats.failed / stats.total : 0
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1400px] space-y-3 p-3">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          <StatCard label="Total requests" value={formatNumber(stats.total)} sub={`${stats.redirects} redirect${stats.redirects === 1 ? '' : 's'}`} icon={<Activity className="h-4 w-4" />} />
          <StatCard label="Successful" value={formatNumber(stats.successful)} sub={`${formatPercent(stats.successful / stats.total)} of traffic (2xx)`} icon={<CheckCircle2 className="h-4 w-4" />} tone="success" />
          <StatCard label="Failed" value={formatNumber(stats.failed)} sub={`${formatPercent(failRate)} error rate (4xx/5xx)`} icon={<XCircle className="h-4 w-4" />} tone="danger" />
          <StatCard label="Avg response time" value={formatDuration(stats.avgDuration)} sub={`p95 ${formatDuration(stats.p95Duration)}`} icon={<Timer className="h-4 w-4" />} />
          <StatCard label="Data transferred" value={formatBytes(stats.totalBytes)} sub="Response bodies" icon={<Database className="h-4 w-4" />} />
        </div>

        <div className="grid gap-3 lg:grid-cols-3">
          <Panel title="Requests over time" sub="Bucket size adapts to the time range" className="lg:col-span-2"><RequestsOverTimeChart data={stats.overTime} /></Panel>
          <Panel title="Status distribution" sub="By status class"><StatusDonut data={stats.byStatus} total={stats.total} /></Panel>
          <Panel title="Requests by method"><MethodBarChart data={stats.byMethod} /></Panel>
          <Panel title="Slowest endpoints" sub="Average duration, ids normalized" className="lg:col-span-2"><SlowestEndpointsChart data={stats.slowest} /></Panel>
        </div>

        <section className="overflow-hidden rounded-xl border border-border bg-surface">
          <header className="px-3 py-3"><h3 className="text-xs font-semibold">Top endpoints</h3></header>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-xs">
              <thead>
                <tr className="border-y border-border text-left text-2xs uppercase tracking-wide text-muted">
                  <th className="px-3 py-1.5 font-medium">Endpoint</th>
                  <th className="px-3 py-1.5 text-right font-medium">Requests</th>
                  <th className="px-3 py-1.5 text-right font-medium">Avg duration</th>
                  <th className="px-3 py-1.5 text-right font-medium">Error rate</th>
                </tr>
              </thead>
              <tbody>
                {stats.endpoints.slice(0, 10).map((e) => (
                  <tr key={`${e.method}${e.endpoint}`} className="border-b border-border/50 last:border-0 hover:bg-elevated/50">
                    <td className="px-3 py-1.5"><span className="flex items-center gap-2"><MethodBadge method={e.method!} /><span className="mono">{e.endpoint}</span></span></td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{e.count}</td>
                    <td className={cn('mono px-3 py-1.5 text-right tabular-nums', e.avgDuration > 1000 && 'text-warning')}>{formatDuration(e.avgDuration)}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">
                      <span className={cn('rounded px-1.5 py-0.5', e.errorRate === 0 ? 'text-muted' : e.errorRate < 0.5 ? 'bg-warning/10 text-warning' : 'bg-danger/10 text-danger')}>{formatPercent(e.errorRate)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  )
}
