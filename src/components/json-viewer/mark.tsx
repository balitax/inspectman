import type { ReactNode } from 'react'

/** Counter shared across a whole render pass so matches get consecutive indexes. */
export interface MatchCounter { n: number }

/** Wraps case-insensitive occurrences of `query` in <mark>. The `active` match gets a stronger style and a data attribute. */
export function markText(text: string, query: string, counter: MatchCounter, active: number, key: string | number): ReactNode {
  if (!query) return text
  const out: ReactNode[] = []
  const hay = text.toLowerCase(), q = query.toLowerCase()
  let from = 0
  for (let i = hay.indexOf(q, from); i >= 0; i = hay.indexOf(q, from)) {
    if (i > from) out.push(text.slice(from, i))
    const idx = counter.n++
    out.push(<mark key={`${key}-${i}`} data-match={idx} className={idx === active ? 'rounded-sm bg-warning text-black' : 'rounded-sm bg-warning/35 text-fg'}>{text.slice(i, i + q.length)}</mark>)
    from = i + q.length
  }
  if (from === 0) return text
  if (from < text.length) out.push(text.slice(from))
  return out
}

export const countMatches = (text: string, query: string): number => {
  if (!query) return 0
  const hay = text.toLowerCase(), q = query.toLowerCase()
  let n = 0
  for (let i = hay.indexOf(q); i >= 0; i = hay.indexOf(q, i + q.length)) n++
  return n
}
