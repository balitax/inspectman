import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatDuration } from '@/lib/formatting'
import type { Statistics } from '@/data/mock-statistics'
import { tooltipStyle, useChartTheme } from './chart-theme'

const axisProps = (color: string) => ({ tick: { fill: color, fontSize: 11 }, stroke: 'transparent', tickLine: false })

export function RequestsOverTimeChart({ data }: { data: Statistics['overTime'] }) {
  const t = useChartTheme()
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
        <CartesianGrid stroke={t.grid} strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="label" {...axisProps(t.axis)} minTickGap={24} />
        <YAxis allowDecimals={false} {...axisProps(t.axis)} />
        <Tooltip {...tooltipStyle(t)} cursor={{ stroke: t.grid }} />
        <Legend iconType="circle" iconSize={7} wrapperStyle={{ fontSize: 11, color: t.axis }} />
        <Line type="monotone" dataKey="total" name="Requests" stroke={t.primary} strokeWidth={2} dot={{ r: 2.5 }} activeDot={{ r: 4 }} />
        <Line type="monotone" dataKey="failed" name="Failed" stroke={t.danger} strokeWidth={2} dot={{ r: 2.5 }} activeDot={{ r: 4 }} />
      </LineChart>
    </ResponsiveContainer>
  )
}

export function StatusDonut({ data, total }: { data: Statistics['byStatus']; total: number }) {
  const t = useChartTheme()
  const colors = { '2xx': t.success, '3xx': t.warning, '4xx': t.danger, '5xx': '#B91C1C' }
  return (
    <div className="relative h-full">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius="58%" outerRadius="82%" paddingAngle={2} stroke="none">
            {data.map((d) => <Cell key={d.name} fill={colors[d.name]} />)}
          </Pie>
          <Tooltip {...tooltipStyle(t)} />
          <Legend iconType="circle" iconSize={7} wrapperStyle={{ fontSize: 11, color: t.axis }} />
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-x-0 top-[38%] -translate-y-1/2 text-center">
        <p className="text-xl font-semibold tabular-nums">{total}</p>
        <p className="text-2xs text-muted">requests</p>
      </div>
    </div>
  )
}

export function MethodBarChart({ data }: { data: Statistics['byMethod'] }) {
  const t = useChartTheme()
  const color: Record<string, string> = { GET: t.info, POST: t.success, PUT: t.warning, PATCH: t.violet, DELETE: t.danger }
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
        <CartesianGrid stroke={t.grid} strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="method" {...axisProps(t.axis)} />
        <YAxis allowDecimals={false} {...axisProps(t.axis)} />
        <Tooltip {...tooltipStyle(t)} />
        <Bar dataKey="count" name="Requests" radius={[4, 4, 0, 0]} maxBarSize={44}>
          {data.map((d) => <Cell key={d.method} fill={color[d.method] ?? t.primary} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}

export function SlowestEndpointsChart({ data }: { data: Statistics['slowest'] }) {
  const t = useChartTheme()
  const rows = data.map((d) => ({ ...d, label: `${d.method} ${d.endpoint}` }))
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 0 }}>
        <CartesianGrid stroke={t.grid} strokeDasharray="3 3" horizontal={false} />
        <XAxis type="number" {...axisProps(t.axis)} tickFormatter={(v: number) => formatDuration(v)} />
        <YAxis type="category" dataKey="label" width={150} {...axisProps(t.axis)} tick={{ fill: t.axis, fontSize: 10.5, fontFamily: 'JetBrains Mono Variable, monospace' }}
          tickFormatter={(v: string) => (v.length > 24 ? `${v.slice(0, 23)}…` : v)} />
        <Tooltip {...tooltipStyle(t)} formatter={(v) => formatDuration(Number(v))} />
        <Bar dataKey="avgDuration" name="Avg duration" fill={t.primary} radius={[0, 4, 4, 0]} maxBarSize={18} />
      </BarChart>
    </ResponsiveContainer>
  )
}
