import { useMemo } from 'react'

const TOKEN = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g

function highlightLine(line: string, keyBase: number) {
  const out: React.ReactNode[] = []
  let last = 0
  for (const m of line.matchAll(TOKEN)) {
    const i = m.index ?? 0
    if (i > last) out.push(line.slice(last, i))
    const cls = m[1] ? (m[2] ? 'text-violet' : 'text-success') : m[3] ? 'text-info' : 'text-warning'
    out.push(<span key={`${keyBase}-${i}`} className={cls}>{m[1] ?? m[3] ?? m[4]}{m[2] ? '' : ''}</span>)
    if (m[2]) out.push(<span key={`${keyBase}-${i}c`} className="text-muted">{m[2]}</span>)
    last = i + m[0].length
  }
  if (last < line.length) out.push(line.slice(last))
  return out
}

/** Syntax-highlighted, line-numbered code block. `json` enables token colouring; otherwise plain text. */
export function CodeBlock({ text, json = true }: { text: string; json?: boolean }) {
  const lines = useMemo(() => text.split('\n'), [text])
  const rendered = useMemo(() => (json ? lines.map((l, i) => highlightLine(l, i)) : lines), [lines, json])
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
