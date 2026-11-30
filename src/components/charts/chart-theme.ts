import { useResolvedTheme } from '@/hooks/use-theme'

/** Recharts needs concrete colours, so resolve the design tokens per theme here. */
export function useChartTheme() {
  const dark = useResolvedTheme() === 'dark'
  return {
    grid: dark ? '#272D3A' : '#E5E7EF',
    axis: dark ? '#9299A8' : '#737B8C',
    primary: dark ? '#FD2455' : '#E11348',
    violet: dark ? '#A78BFA' : '#7C3AED',
    success: dark ? '#22C55E' : '#16A34A',
    warning: dark ? '#F59E0B' : '#D97706',
    danger: dark ? '#EF4444' : '#DC2626',
    info: dark ? '#38BDF8' : '#0284C7',
    tooltipBg: dark ? '#1C2230' : '#FFFFFF',
    tooltipBorder: dark ? '#272D3A' : '#E5E7EF',
    text: dark ? '#F1F3F9' : '#171923',
  }
}

export type ChartTheme = ReturnType<typeof useChartTheme>

export const tooltipStyle = (t: ChartTheme) => ({
  contentStyle: { background: t.tooltipBg, border: `1px solid ${t.tooltipBorder}`, borderRadius: 8, fontSize: 12, color: t.text, padding: '6px 10px' },
  itemStyle: { color: t.text, padding: 0 },
  labelStyle: { color: t.axis, marginBottom: 2 },
  cursor: { fill: t.grid, opacity: 0.4 },
})
