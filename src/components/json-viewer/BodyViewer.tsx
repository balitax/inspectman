import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronsDownUp, ChevronsUpDown, ChevronUp, Copy, Download, FileJson, Filter, Search, X } from 'lucide-react'
import { Button, IconButton } from '@/components/ui/Button'
import { Segmented } from '@/components/ui/Controls'
import { EmptyState } from '@/components/ui/States'
import { useCopy } from '@/hooks/use-copy'
import { download } from '@/lib/export'
import { formatBytes, prettyJson, tryParseJson } from '@/lib/formatting'
import { queryJsonPath } from '@/lib/jsonpath'
import { JsonTree } from './JsonTree'
import { CodeBlock } from './JsonHighlight'
import { countMatches, markText } from './mark'

type Mode = 'tree' | 'pretty' | 'raw'

export function BodyViewer({ text, kind, emptyTitle, emptyHint }: { text?: string; kind: 'payload' | 'response'; emptyTitle: string; emptyHint: string }) {
  const parsed = useMemo(() => tryParseJson(text), [text])
  const isJson = parsed.ok
  const modes: Mode[] = kind === 'response' ? ['tree', 'pretty', 'raw'] : ['pretty', 'raw']
  const [mode, setMode] = useState<Mode>(modes[0])
  const [tree, setTree] = useState({ epoch: 0, depth: 2 })
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [pathOpen, setPathOpen] = useState(false)
  const [path, setPath] = useState('')
  const copy = useCopy()
  const box = useRef<HTMLDivElement>(null)

  // JSONPath: replace the shown value with the matches.
  const filtered = useMemo(() => {
    if (!isJson || !path.trim()) return null
    try { return { ok: true as const, values: queryJsonPath(parsed.value, path) } } catch (e) { return { ok: false as const, error: e instanceof Error ? e.message : 'Invalid path' } }
  }, [isJson, parsed, path])

  const shownValue = filtered?.ok ? filtered.values : isJson ? parsed.value : undefined
  const pretty = filtered?.ok ? JSON.stringify(filtered.values, null, 2) : isJson ? prettyJson(text ?? '') : text ?? ''
  const raw = filtered?.ok ? JSON.stringify(filtered.values) : isJson ? JSON.stringify(parsed.value) : text ?? ''
  const effective: Mode = !isJson && mode !== 'raw' ? 'pretty' : mode
  const searchable = effective !== 'tree'
  const searchText = effective === 'raw' ? raw : pretty
  const total = searchable ? countMatches(searchText, query) : 0

  useEffect(() => { setActive(0) }, [query, mode, path])
  useEffect(() => {
    if (total) box.current?.querySelector(`mark[data-match="${Math.min(active, total - 1)}"]`)?.scrollIntoView({ block: 'center', inline: 'nearest' })
  }, [active, total, query, effective])

  if (!text) return <EmptyState icon={<FileJson className="h-5 w-5" />} title={emptyTitle} description={emptyHint} />

  const step = (d: number) => total && setActive((a) => (a + d + total) % total)
  const label: Record<Mode, string> = { tree: 'Tree', pretty: 'Pretty', raw: 'Raw' }
  const onSearch = (v: string) => { setQuery(v); if (v && mode === 'tree') setMode('pretty') }
  const save = () => { const ext = isJson ? 'json' : 'txt'; download(`${kind}.${ext}`, effective === 'raw' ? raw : pretty, isJson ? 'application/json' : 'text/plain'); }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        <Segmented size="sm" label={`${kind} view`} value={mode} onChange={setMode} options={modes.map((m) => ({ value: m, label: label[m] }))} />
        {effective === 'tree' && (
          <>
            <Button size="sm" variant="ghost" onClick={() => setTree((t) => ({ epoch: t.epoch + 1, depth: 99 }))}><ChevronsUpDown className="h-3.5 w-3.5" />Expand all</Button>
            <Button size="sm" variant="ghost" onClick={() => setTree((t) => ({ epoch: t.epoch + 1, depth: 1 }))}><ChevronsDownUp className="h-3.5 w-3.5" />Collapse all</Button>
          </>
        )}
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-muted" aria-hidden />
          <input value={query} onChange={(e) => onSearch(e.target.value)} placeholder="Search" aria-label={`Search ${kind}`} spellCheck={false}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1) } else if (e.key === 'Escape' && query) { e.stopPropagation(); setQuery('') } }}
            className="h-7 w-36 rounded-md border border-border bg-bg pl-6 pr-2 text-xs placeholder:text-muted/70 focus-visible:border-primary focus-visible:outline-none" />
        </div>
        {query && (
          <span className="flex items-center gap-0.5 text-2xs tabular-nums text-muted" aria-live="polite">
            {total ? `${Math.min(active, total - 1) + 1}/${total}` : 'No matches'}
            <IconButton label="Previous match (Shift+Enter)" className="h-6 w-6" onClick={() => step(-1)} disabled={!total}><ChevronUp className="h-3.5 w-3.5" /></IconButton>
            <IconButton label="Next match (Enter)" className="h-6 w-6" onClick={() => step(1)} disabled={!total}><ChevronDown className="h-3.5 w-3.5" /></IconButton>
          </span>
        )}
        {isJson && <Button size="sm" variant="ghost" onClick={() => setPathOpen((o) => !o)} aria-pressed={pathOpen}><Filter className="h-3.5 w-3.5" />JSONPath</Button>}
        {!isJson && <span className="text-2xs text-muted">Not JSON — showing as text</span>}
        <span className="ml-auto text-2xs text-muted">{formatBytes(new TextEncoder().encode(raw).length)}</span>
        <IconButton label={`Download ${kind}`} onClick={save}><Download className="h-3.5 w-3.5" /></IconButton>
        <Button size="sm" onClick={() => copy(effective === 'raw' ? raw : pretty, kind === 'payload' ? 'Payload copied' : filtered?.ok ? 'Matches copied' : 'Response copied')}>
          <Copy className="h-3.5 w-3.5" />Copy {filtered?.ok ? 'matches' : kind === 'payload' ? 'JSON' : 'response'}
        </Button>
      </div>
      {pathOpen && isJson && (
        <div className="flex shrink-0 items-center gap-2 border-b border-border bg-surface px-3 py-1.5">
          <input value={path} onChange={(e) => setPath(e.target.value)} placeholder="$.data[0].id   $..email   $.items[*].name" aria-label="JSONPath expression" spellCheck={false} autoFocus
            className="h-7 min-w-0 flex-1 rounded-md border border-border bg-bg px-2 font-mono text-xs placeholder:text-muted/60 focus-visible:border-primary focus-visible:outline-none" />
          <span className={`text-2xs ${filtered && !filtered.ok ? 'text-danger' : 'text-muted'}`} role={filtered && !filtered.ok ? 'alert' : undefined}>
            {filtered ? (filtered.ok ? `${filtered.values.length} match${filtered.values.length === 1 ? '' : 'es'}` : filtered.error) : 'Type a path'}
          </span>
          {path && <IconButton label="Clear JSONPath" className="h-6 w-6" onClick={() => setPath('')}><X className="h-3.5 w-3.5" /></IconButton>}
        </div>
      )}
      <div ref={box} className="min-h-0 flex-1 overflow-auto py-2" tabIndex={0} aria-label={`${kind} body`}>
        {effective === 'tree' && isJson && <JsonTree key={`${tree.epoch}-${path}`} value={shownValue} openDepth={tree.depth} />}
        {effective === 'pretty' && <div className="px-3"><CodeBlock text={pretty} json={isJson} query={query} active={Math.min(active, Math.max(total - 1, 0))} /></div>}
        {effective === 'raw' && <RawText text={raw} query={query} active={Math.min(active, Math.max(total - 1, 0))} />}
      </div>
    </div>
  )
}

function RawText({ text, query, active }: { text: string; query: string; active: number }) {
  return <pre className="whitespace-pre-wrap break-all px-3 font-mono text-xs leading-[18px]">{markText(text, query, { n: 0 }, active, 'raw')}</pre>
}
