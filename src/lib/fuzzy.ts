/** Subsequence fuzzy score: 0 = no match. Rewards consecutive characters and word starts. */
export function fuzzyScore(query: string, text: string): number {
  const q = query.toLowerCase().replace(/\s+/g, '')
  if (!q) return 1
  const t = text.toLowerCase()
  let ti = 0, score = 0, streak = 0
  for (const ch of q) {
    const found = t.indexOf(ch, ti)
    if (found < 0) return 0
    const wordStart = found === 0 || /[\s/_\-.:→]/.test(t[found - 1])
    streak = found === ti ? streak + 1 : 0
    score += 1 + streak * 2 + (wordStart ? 4 : 0) - Math.min(found - ti, 6) * 0.2
    ti = found + 1
  }
  if (t.startsWith(q)) score += 8
  if (t.includes(q)) score += 6
  return Math.max(score, 0.1)
}
