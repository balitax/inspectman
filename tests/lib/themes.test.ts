import { describe, expect, it } from 'vitest'
import { THEMES, THEME_META } from '@/lib/themes'
import { DEFAULT_SETTINGS } from '@/types/settings'

describe('themes', () => {
  it('offers five unique palettes with a valid mode and chart colours', () => {
    expect(THEMES).toHaveLength(5)
    expect(new Set(THEMES.map((t) => t.id)).size).toBe(5)
    for (const t of THEMES) {
      expect(['light', 'dark']).toContain(t.mode)
      expect(THEME_META[t.id]).toBe(t)
      expect(t.colors).toHaveLength(3)
      expect(t.chart.text).toMatch(/^#/)
    }
  })

  it('starts with a concrete palette and does not follow the system', () => {
    expect(THEME_META[DEFAULT_SETTINGS.theme]).toBeDefined()
    expect(DEFAULT_SETTINGS.followSystem).toBe(false)
  })
})
