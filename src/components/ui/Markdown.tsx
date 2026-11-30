import { Fragment, type ReactNode } from 'react'
import { CopyButton } from './CopyButton'

/** Tiny, dependency-free Markdown subset: fenced code, headings, lists, **bold**, `code`. No HTML is ever injected. */
function inline(text: string): ReactNode[] {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((p, i) =>
    p.startsWith('`') && p.endsWith('`') && p.length > 2 ? <code key={i} className="rounded bg-elevated px-1 py-px font-mono text-[11.5px]">{p.slice(1, -1)}</code>
    : p.startsWith('**') && p.endsWith('**') && p.length > 4 ? <strong key={i}>{p.slice(2, -2)}</strong>
    : <Fragment key={i}>{p}</Fragment>)
}

export function Markdown({ text, codeExtra }: { text: string; codeExtra?: (code: string, lang: string) => ReactNode }) {
  const parts = text.split(/```(\w*)\n?([\s\S]*?)(?:```|$)/g)
  const out: ReactNode[] = []
  for (let i = 0; i < parts.length; i += 3) {
    const prose = parts[i]
    if (prose.trim()) out.push(<Prose key={`p${i}`} text={prose} />)
    if (i + 2 < parts.length) {
      const lang = parts[i + 1], code = parts[i + 2].replace(/\n$/, '')
      out.push(
        <div key={`c${i}`} className="my-2 overflow-hidden rounded-lg border border-border bg-bg">
          <div className="flex items-center justify-between border-b border-border bg-surface px-2 py-0.5">
            <span className="font-mono text-2xs text-muted">{lang || 'text'}</span>
            <div className="flex items-center gap-1">{codeExtra?.(code, lang)}<CopyButton text={code} label="Copy code" toast="Code copied" className="h-5 w-5" /></div>
          </div>
          <pre className="overflow-x-auto p-2.5 font-mono text-xs leading-[18px]"><code>{code}</code></pre>
        </div>,
      )
    }
  }
  return <div className="space-y-1.5 text-sm leading-6">{out}</div>
}

function Prose({ text }: { text: string }) {
  const lines = text.split('\n')
  const blocks: ReactNode[] = []
  let list: string[] = []
  let ordered = false
  const flush = () => {
    if (!list.length) return
    const items = list.map((l, i) => <li key={i}>{inline(l)}</li>)
    blocks.push(ordered ? <ol key={blocks.length} className="ml-5 list-decimal space-y-0.5">{items}</ol> : <ul key={blocks.length} className="ml-5 list-disc space-y-0.5">{items}</ul>)
    list = []
  }
  for (const line of lines) {
    const ul = line.match(/^\s*[-*]\s+(.*)/), ol = line.match(/^\s*\d+[.)]\s+(.*)/), h = line.match(/^#{1,4}\s+(.*)/)
    if (ul || ol) { if (list.length && ordered !== !!ol) flush(); ordered = !!ol; list.push((ul ?? ol)![1]); continue }
    flush()
    if (h) blocks.push(<h4 key={blocks.length} className="pt-1 text-sm font-semibold">{inline(h[1])}</h4>)
    else if (line.trim()) blocks.push(<p key={blocks.length}>{inline(line)}</p>)
  }
  flush()
  return <>{blocks}</>
}
