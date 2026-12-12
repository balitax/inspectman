import type { ThemeName } from '@/types/settings'

export interface ThemeChartColors {
  grid: string
  axis: string
  primary: string
  violet: string
  success: string
  warning: string
  danger: string
  info: string
  tooltipBg: string
  tooltipBorder: string
  text: string
}

export interface ThemeMeta {
  id: ThemeName
  label: string
  mode: 'light' | 'dark'
  description: string
  /** [background, surface, primary] used by the settings swatch. */
  colors: [string, string, string]
  chart: ThemeChartColors
}

/** The five palettes offered in Settings. */
export const THEMES: ThemeMeta[] = [
  {
    id: 'light', label: 'Light', mode: 'light', description: 'Clean and bright',
    colors: ['#ffffff', '#f8f9fc', '#e11348'],
    chart: { grid: '#E5E7EF', axis: '#737B8C', primary: '#E11348', violet: '#7C3AED', success: '#16A34A', warning: '#D97706', danger: '#DC2626', info: '#0284C7', tooltipBg: '#FFFFFF', tooltipBorder: '#E5E7EF', text: '#171923' },
  },
  {
    id: 'dark', label: 'Dark', mode: 'dark', description: 'The original dark',
    colors: ['#0d0f14', '#151922', '#fd2455'],
    chart: { grid: '#272D3A', axis: '#9299A8', primary: '#FD2455', violet: '#A78BFA', success: '#22C55E', warning: '#F59E0B', danger: '#EF4444', info: '#38BDF8', tooltipBg: '#1C2230', tooltipBorder: '#272D3A', text: '#F1F3F9' },
  },
  {
    id: 'midnight', label: 'Midnight', mode: 'dark', description: 'Deep navy blue',
    colors: ['#070b16', '#0d1323', '#4f8cff'],
    chart: { grid: '#1E2A46', axis: '#8A98B2', primary: '#4F8CFF', violet: '#A78BFA', success: '#22C55E', warning: '#F59E0B', danger: '#F87171', info: '#38BDF8', tooltipBg: '#141D32', tooltipBorder: '#1E2A46', text: '#E2EAF8' },
  },
  {
    id: 'nord', label: 'Nord', mode: 'dark', description: 'Arctic blue-gray',
    colors: ['#242933', '#2e3440', '#88c0d0'],
    chart: { grid: '#434C5E', axis: '#A3AEC2', primary: '#88C0D0', violet: '#B48EAD', success: '#A3BE8C', warning: '#EBCB8B', danger: '#BF616A', info: '#81A1C1', tooltipBg: '#3B4252', tooltipBorder: '#434C5E', text: '#ECEFF4' },
  },
  {
    id: 'solarized', label: 'Solarized', mode: 'light', description: 'Warm, low contrast',
    colors: ['#fdf6e3', '#eee8d5', '#268bd2'],
    chart: { grid: '#D8D0B8', axis: '#657B83', primary: '#268BD2', violet: '#6C71C4', success: '#859900', warning: '#B58900', danger: '#DC322F', info: '#2AA198', tooltipBg: '#EEE8D5', tooltipBorder: '#D8D0B8', text: '#073642' },
  },
]

export const THEME_META = Object.fromEntries(THEMES.map((t) => [t.id, t])) as Record<ThemeName, ThemeMeta>

/** Fallback for an unknown persisted value. */
export const themeMeta = (id: ThemeName): ThemeMeta => THEME_META[id] ?? THEME_META.dark
