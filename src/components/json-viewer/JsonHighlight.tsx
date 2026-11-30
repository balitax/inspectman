import { useMemo } from 'react'
import { markText, type MatchCounter } from './mark'

const TOKEN = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g

function highlightLine(line: string, keyBase: number, q: string, counter: MatchCounter, active: number) {
  const out: React.ReactNode[] = []
  let last = 0
  for (const m of line.matchAll(TOKEN)) {
    const i = m.index ?? 0
    if (i > last) out.push(markText(line.slice(last, i), q, counter, active, `${keyBase}-${i}p`))
    const cls = m[1] ? (m[2] ? 'text-violet' : 'text-success') : m[3] ? 'text-info' : 'text-warning'
    out.push(<span key={`${keyBase}-${i}`} className={cls}>{markText(m[1] ?? m[3] ?? m[4], q, counter, active, `${keyBase}-${i}t`)}</span>)
    if (m[2]) out.push(<span key={`${keyBase}-${i}c`} className="text-muted">{m[2]}</span>)
    last = i + m[0].length
  }
  if (last < line.length) out.push(markText(line.slice(last), q, counter, active, `${keyBase}-end`))
  return out
}

/** Syntax-highlighted, line-numbered code block. `json` enables token colouring; `query` highlights search matches. */
export function CodeBlock({ text, json = true, query = '', active = 0 }: { text: string; json?: boolean; query?: string; active?: number }) {
  const lines = useMemo(() => text.split('\n'), [text])
  const counter: MatchCounter = { n: 0 }
  const rendered = lines.map((l, i) => (json ? highlightLine(l, i, query, counter, active) : [markText(l, query, counter, active, i)]))
  return (
    <pre className="flex min-w-max font-mono text-xs leading-[18px]">
      <code aria-hidden className="select-none border-r border-border pr-3 text-right text-muted/60">
        {lines.map((_, i) => <span key={i} className="block">{i + 1}</span>)}
      </code>
      <code className="pl-3 pr-4">
        {rendered.map((l, i) => <span key={i} className="block whitespace-pre">{l.length ? l : ' '}</span>)}
      </code>
    </pre>
  )
}
