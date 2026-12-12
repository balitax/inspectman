import { useResolvedThemeName } from '@/hooks/use-theme'
import { themeMeta } from '@/lib/themes'

/** Recharts needs concrete colours, so resolve the palette per theme here. */
export function useChartTheme() {
  return themeMeta(useResolvedThemeName()).chart
}

export type ChartTheme = ReturnType<typeof useChartTheme>

export const tooltipStyle = (t: ChartTheme) => ({
  contentStyle: { background: t.tooltipBg, border: `1px solid ${t.tooltipBorder}`, borderRadius: 8, fontSize: 12, color: t.text, padding: '6px 10px' },
  itemStyle: { color: t.text, padding: 0 },
  labelStyle: { color: t.axis, marginBottom: 2 },
  cursor: { fill: t.grid, opacity: 0.4 },
})
