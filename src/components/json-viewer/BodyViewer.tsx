import { useMemo, useState } from 'react'
import { ChevronsDownUp, ChevronsUpDown, Copy, FileJson } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Segmented } from '@/components/ui/Controls'
import { EmptyState } from '@/components/ui/States'
import { useCopy } from '@/hooks/use-copy'
import { formatBytes, prettyJson, tryParseJson } from '@/lib/formatting'
import { JsonTree } from './JsonTree'
import { CodeBlock } from './JsonHighlight'

type Mode = 'tree' | 'pretty' | 'raw'

export function BodyViewer({ text, kind, emptyTitle, emptyHint }: { text?: string; kind: 'payload' | 'response'; emptyTitle: string; emptyHint: string }) {
  const parsed = useMemo(() => tryParseJson(text), [text])
  const isJson = parsed.ok
  const modes: Mode[] = kind === 'response' ? ['tree', 'pretty', 'raw'] : ['pretty', 'raw']
  const [mode, setMode] = useState<Mode>(modes[0])
  const [tree, setTree] = useState({ epoch: 0, depth: 2 })
  const copy = useCopy()

  if (!text) return <EmptyState icon={<FileJson className="h-5 w-5" />} title={emptyTitle} description={emptyHint} />

  const effective: Mode = !isJson && mode !== 'raw' ? 'pretty' : mode
  const raw = isJson ? JSON.stringify(parsed.value) : text
  const pretty = isJson ? prettyJson(text) : text
  const label: Record<Mode, string> = { tree: 'Tree', pretty: 'Pretty', raw: 'Raw' }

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
        {!isJson && <span className="text-2xs text-muted">Not JSON — showing as text</span>}
        <span className="ml-auto text-2xs text-muted">{formatBytes(new TextEncoder().encode(raw).length)}</span>
        <Button size="sm" onClick={() => copy(effective === 'raw' ? raw : pretty, kind === 'payload' ? 'Payload copied' : 'Response copied')}>
          <Copy className="h-3.5 w-3.5" />Copy {kind === 'payload' ? 'JSON' : 'response'}
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto py-2" tabIndex={0} aria-label={`${kind} body`}>
        {effective === 'tree' && isJson && <JsonTree key={tree.epoch} value={parsed.value} openDepth={tree.depth} />}
        {effective === 'pretty' && <div className="px-3"><CodeBlock text={pretty} json={isJson} /></div>}
        {effective === 'raw' && <pre className="whitespace-pre-wrap break-all px-3 font-mono text-xs leading-[18px]">{raw}</pre>}
      </div>
    </div>
  )
}
