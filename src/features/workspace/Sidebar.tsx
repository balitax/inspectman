import { useMemo, useRef, useState } from 'react'
import { Braces, Cable, Check, FileText, PlayCircle, Radio, ChevronRight, Copy, Download, FileCode2, GitBranch, FolderInput, Folder, FolderOpen, FolderPlus, Inbox, MoreHorizontal, Pencil, Plus, Search, Settings2, Terminal, Trash2, Upload } from 'lucide-react'
import { MethodBadge, StatusBadge, requestLabel } from '@/components/ui/Badges'
import { IconButton } from '@/components/ui/Button'
import { Segmented } from '@/components/ui/Controls'
import { Menu, type MenuItem } from '@/components/ui/Menu'
import { useCopy } from '@/hooks/use-copy'
import { useRequestContext } from '@/hooks/use-vars'
import { draftToCurl } from '@/lib/client/curl'
import { buildTree, folderOf, titleOf, type FolderNode } from '@/lib/client/folders'
import { draftFromHttpRequest } from '@/lib/client/from-request'
import { parseImportFile } from '@/lib/client/import'
import { collectionToHtml, collectionToMarkdown } from '@/lib/client/docs'
import { toPostmanCollection } from '@/lib/client/postman-export'
import { download } from '@/lib/export'
import { canPickDirectory, exportCollectionToFolder, importFromFileList, importFromFolder, type ImportSummary } from '@/lib/git/actions'
import { PickerCancelled } from '@/lib/git/disk'
import { cn } from '@/lib/utils'
import { toast } from '@/stores/toast-store'
import { useRequestStore } from '@/stores/request-store'
import { useWorkspaceStore } from '@/stores/workspace-store'
import type { Collection, RequestDraft } from '@/types/workspace'
import { CollectionDialog } from './CollectionDialog'
import { GitSyncDialog } from './GitSyncDialog'
import { ImportCurlDialog } from './ImportCurlDialog'
import { RunnerDialog } from './RunnerDialog'

const DND = 'application/x-inspectly-request'

function More({ label, items }: { label: string; items: MenuItem[] }) {
  return (
    <Menu label={label} items={items} trigger={({ toggle, ref, ...aria }) => (
      <IconButton ref={ref} label={label} className="h-6 w-6" onClick={toggle} {...aria}><MoreHorizontal className="h-3.5 w-3.5" /></IconButton>
    )} />
  )
}

/** Drop target for dragging requests into a collection root or folder. */
function useDropTarget(collectionId: string, folder: string[]) {
  const move = useWorkspaceStore((s) => s.moveRequest)
  const [over, setOver] = useState(false)
  return {
    over,
    props: {
      onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes(DND)) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setOver(true) } },
      onDragLeave: () => setOver(false),
      onDrop: (e: React.DragEvent) => {
        setOver(false)
        const raw = e.dataTransfer.getData(DND)
        if (!raw) return
        e.preventDefault()
        const { colId, reqId } = JSON.parse(raw) as { colId: string; reqId: string }
        move(colId, reqId, collectionId, folder)
      },
    },
  }
}

function RequestRow({ r, collectionId, depth }: { r: RequestDraft; collectionId: string; depth: number }) {
  const { activeTabId, openSaved, deleteRequest, duplicateRequest } = useWorkspaceStore()
  const copy = useCopy()
  const { vars, auth } = useRequestContext(collectionId)
  const title = titleOf(r) || r.url || 'Untitled request'
  return (
    <li draggable onDragStart={(e) => { e.dataTransfer.setData(DND, JSON.stringify({ colId: collectionId, reqId: r.id })); e.dataTransfer.effectAllowed = 'move' }}
      className={cn('group flex items-center pr-1', r.id === activeTabId ? 'bg-primary/10' : 'hover:bg-elevated/70')}>
      <button onClick={() => openSaved(collectionId, r.id)} style={{ paddingLeft: 12 + depth * 12 + 16 }} className="flex min-w-0 flex-1 items-center gap-2 py-1 pr-1 text-left text-xs" title={r.url}>
        <MethodBadge method={requestLabel(r) as never} className="min-w-[40px] text-[9.5px]" />
        <span className="truncate">{title}</span>
      </button>
      <span className="opacity-0 focus-within:opacity-100 group-hover:opacity-100">
        <More label={`Actions for ${title}`} items={[
          { label: 'Duplicate', icon: <Copy className="h-3.5 w-3.5" />, onSelect: () => duplicateRequest(collectionId, r.id) },
          ...((r.kind ?? 'http') === 'http' ? [{ label: 'Copy as cURL', icon: <Braces className="h-3.5 w-3.5" />, onSelect: () => { const c = draftToCurl(r, vars, auth); if (c) void copy(c, 'cURL command copied') } }] : []),
          { label: 'Delete', icon: <Trash2 className="h-3.5 w-3.5" />, onSelect: () => deleteRequest(collectionId, r.id) },
        ]} />
      </span>
    </li>
  )
}

function FolderRow({ node, collectionId, depth, forceOpen, onRun }: { node: FolderNode; collectionId: string; depth: number; forceOpen: boolean; onRun: RunHandler }) {
  const { addRequestTo, deleteFolder, renameFolder } = useWorkspaceStore()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(node.name)
  const drop = useDropTarget(collectionId, node.path)
  const expanded = open || forceOpen
  const commit = () => { const n = name.trim(); if (n) renameFolder(collectionId, node.path, n); else setName(node.name); setEditing(false) }
  return (
    <li>
      <div {...drop.props} className={cn('group flex items-center pr-1 hover:bg-elevated/50', drop.over && 'bg-primary/15 ring-1 ring-inset ring-primary')} style={{ paddingLeft: 12 + depth * 12 }}>
        {editing ? (
          <form className="flex min-w-0 flex-1 items-center gap-1 py-0.5" onSubmit={(e) => { e.preventDefault(); commit() }}>
            <Folder className="h-3.5 w-3.5 shrink-0 text-muted" />
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Escape') { setName(node.name); setEditing(false) } }} aria-label="Folder name" className="h-6 min-w-0 flex-1 rounded border border-primary bg-bg px-1.5 text-xs focus-visible:outline-none" />
            <button type="submit" aria-label="Save name" className="text-muted hover:text-fg"><Check className="h-3.5 w-3.5" /></button>
          </form>
        ) : (
          <button onClick={() => setOpen(!open)} onDoubleClick={() => { setName(node.name); setEditing(true) }} aria-expanded={expanded} className="flex min-w-0 flex-1 items-center gap-1.5 py-1 text-left text-xs">
            <ChevronRight className={cn('h-3 w-3 shrink-0 text-muted transition-transform', expanded && 'rotate-90')} />
            {expanded ? <FolderOpen className="h-3.5 w-3.5 shrink-0 text-muted" /> : <Folder className="h-3.5 w-3.5 shrink-0 text-muted" />}
            <span className="truncate">{node.name}</span><span className="text-muted">({node.total})</span>
          </button>
        )}
        {!editing && (
          <span className="opacity-0 focus-within:opacity-100 group-hover:opacity-100">
            <More label={`Actions for folder ${node.name}`} items={[
              { label: 'Add request', icon: <Plus className="h-3.5 w-3.5" />, onSelect: () => { setOpen(true); addRequestTo(collectionId, node.path) } },
              { label: 'Run folder…', icon: <PlayCircle className="h-3.5 w-3.5" />, onSelect: () => onRun({ collectionId, folder: node.path }) },
              { label: 'Rename', icon: <Pencil className="h-3.5 w-3.5" />, onSelect: () => { setName(node.name); setEditing(true) } },
              { label: 'Delete folder', icon: <Trash2 className="h-3.5 w-3.5" />, onSelect: () => deleteFolder(collectionId, node.path) },
            ]} />
          </span>
        )}
      </div>
      {expanded && <ul><FolderTree node={node} collectionId={collectionId} depth={depth + 1} forceOpen={forceOpen} onRun={onRun} /></ul>}
    </li>
  )
}

type RunHandler = (t: { collectionId: string; folder?: string[] }) => void

function FolderTree({ node, collectionId, depth, forceOpen, onRun }: { node: FolderNode; collectionId: string; depth: number; forceOpen: boolean; onRun: RunHandler }) {
  return (
    <>
      {node.folders.map((f) => <FolderRow key={f.path.join('\u0000')} node={f} collectionId={collectionId} depth={depth} forceOpen={forceOpen} onRun={onRun} />)}
      {node.requests.map((r) => <RequestRow key={r.id} r={r} collectionId={collectionId} depth={depth} />)}
    </>
  )
}

const importSummary = (r: ImportSummary) => {
  const parts = r.collections.map((c) => `${c.updated ? 'updated' : 'added'} “${c.name}” (${c.requests} request${c.requests === 1 ? '' : 's'})`)
  if (r.environments) parts.push(`${r.environments} environment${r.environments === 1 ? '' : 's'}`)
  return parts.join(' · ')
}

async function exportToFolder(c: Collection) {
  if (!canPickDirectory()) { toast.error('Exporting to a folder needs a Chromium browser (Chrome, Edge, Brave).'); return }
  try {
    const r = await exportCollectionToFolder(c, { environments: true })
    toast.success(`Wrote “${c.name}” to ${r.folder}/${r.dir} — ${r.written} changed, ${r.unchanged} unchanged${r.removed ? `, ${r.removed} removed` : ''}. Secrets were left out.`)
  } catch (e) {
    if (!(e instanceof PickerCancelled)) toast.error(e instanceof Error ? e.message : 'Could not write to the folder')
  }
}

function CollectionRow({ c, q, onSettings, onRun, onSync }: { c: Collection; q: string; onSettings: (id: string) => void; onRun: RunHandler; onSync: (id: string) => void }) {
  const { addRequestTo, deleteCollection, renameCollection } = useWorkspaceStore()
  const [open, setOpen] = useState(true)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(c.name)
  const drop = useDropTarget(c.id, [])
  const reqs = q ? c.requests.filter((r) => `${r.name} ${r.url} ${r.method} ${folderOf(r).join(' ')}`.toLowerCase().includes(q)) : c.requests
  const tree = useMemo(() => buildTree(reqs), [reqs])
  if (q && !reqs.length) return null
  const commit = () => { const n = name.trim(); if (n) renameCollection(c.id, n); else setName(c.name); setEditing(false) }

  return (
    <li>
      <div {...drop.props} className={cn('group flex items-center gap-0.5 pr-1', drop.over && 'bg-primary/15 ring-1 ring-inset ring-primary')}>
        <button onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`${open ? 'Collapse' : 'Expand'} ${c.name}`} className="flex h-7 w-6 items-center justify-center text-muted hover:text-fg"><ChevronRight className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-90')} /></button>
        {editing ? (
          <form className="flex flex-1 items-center gap-1" onSubmit={(e) => { e.preventDefault(); commit() }}>
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Escape') { setName(c.name); setEditing(false) } }} aria-label="Collection name" className="h-6 min-w-0 flex-1 rounded border border-primary bg-bg px-1.5 text-xs focus-visible:outline-none" />
            <button type="submit" aria-label="Save name" className="text-muted hover:text-fg"><Check className="h-3.5 w-3.5" /></button>
          </form>
        ) : (
          <button onClick={() => setOpen(!open)} onDoubleClick={() => setEditing(true)} className="min-w-0 flex-1 truncate py-1 text-left text-xs font-medium">{c.name} <span className="font-normal text-muted">({c.requests.length})</span></button>
        )}
        {!editing && (
          <span className="opacity-0 focus-within:opacity-100 group-hover:opacity-100">
            <More label={`Actions for collection ${c.name}`} items={[
              { label: 'Add request', icon: <Plus className="h-3.5 w-3.5" />, onSelect: () => addRequestTo(c.id) },
              { label: 'Add WebSocket', icon: <Cable className="h-3.5 w-3.5" />, onSelect: () => addRequestTo(c.id, undefined, 'ws') },
              { label: 'Add SSE stream', icon: <Radio className="h-3.5 w-3.5" />, onSelect: () => addRequestTo(c.id, undefined, 'sse') },
              { label: 'Run collection…', icon: <PlayCircle className="h-3.5 w-3.5" />, onSelect: () => onRun({ collectionId: c.id }) },
              { label: 'Settings (auth, variables)…', icon: <Settings2 className="h-3.5 w-3.5" />, onSelect: () => onSettings(c.id) },
              { label: 'Rename', icon: <Pencil className="h-3.5 w-3.5" />, onSelect: () => { setName(c.name); setEditing(true) } },
              { label: 'Export docs (Markdown)', icon: <FileText className="h-3.5 w-3.5" />, onSelect: () => { download(`${c.name.replace(/[^\w.-]+/g, '_')}.md`, collectionToMarkdown(c), 'text/markdown'); toast.success(`Documentation exported for “${c.name}”`) } },
              { label: 'Export docs (HTML page)', icon: <FileText className="h-3.5 w-3.5" />, onSelect: () => { download(`${c.name.replace(/[^\w.-]+/g, '_')}.html`, collectionToHtml(c), 'text/html'); toast.success(`Documentation exported for “${c.name}”`) } },
              { label: 'Export (Postman v2.1)', icon: <Download className="h-3.5 w-3.5" />, onSelect: () => { download(`${c.name.replace(/[^\w.-]+/g, '_')}.postman_collection.json`, JSON.stringify(toPostmanCollection(c), null, 2), 'application/json'); toast.success(`Exported “${c.name}”`) } },
              { label: 'Sync with Git (GitHub, GitLab…)…', icon: <GitBranch className="h-3.5 w-3.5" />, onSelect: () => onSync(c.id) },
              { label: 'Export to folder (Git)…', icon: <GitBranch className="h-3.5 w-3.5" />, onSelect: () => void exportToFolder(c) },
              { label: 'Delete collection', icon: <Trash2 className="h-3.5 w-3.5" />, onSelect: () => deleteCollection(c.id) },
            ]} />
          </span>
        )}
      </div>
      {open && (
        <ul>
          <FolderTree node={tree} collectionId={c.id} depth={0} forceOpen={q !== ''} onRun={onRun} />
          {!reqs.length && <li className="py-1 pl-9 text-2xs text-muted">No requests — use ⋯ → Add request</li>}
        </ul>
      )}
    </li>
  )
}

export function Sidebar() {
  const collections = useWorkspaceStore((s) => s.collections)
  const { createCollection, addCollection, addEnvironmentFull, openDraft } = useWorkspaceStore()
  const history = useRequestStore((s) => s.requests)
  const fileInput = useRef<HTMLInputElement>(null)
  const [view, setView] = useState<'collections' | 'history'>('collections')
  const [query, setQuery] = useState('')
  const [settingsFor, setSettingsFor] = useState<string | null>(null)
  const [syncFor, setSyncFor] = useState<string | null>(null)
  const [curlOpen, setCurlOpen] = useState(false)
  const [runTarget, setRunTarget] = useState<{ collectionId: string; folder?: string[] } | null>(null)
  const q = query.trim().toLowerCase()

  const recent = useMemo(() => [...history].reverse().filter((r) => !q || r.url.toLowerCase().includes(q)).slice(0, 100), [history, q])

  const folderInput = useRef<HTMLInputElement>(null)
  const importFolder = async () => {
    if (!canPickDirectory()) { folderInput.current?.click(); return }
    try { toast.success(`Imported folder: ${importSummary(await importFromFolder())}`) }
    catch (e) { if (!(e instanceof PickerCancelled)) toast.error(e instanceof Error ? e.message : 'Could not read the folder') }
  }
  const importFolderFiles = async (list: FileList | null) => {
    if (!list?.length) return
    try { toast.success(`Imported folder: ${importSummary(await importFromFileList(list))}`) }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Could not read the folder') }
    if (folderInput.current) folderInput.current.value = ''
  }

  const importFile = async (file?: File) => {
    if (!file) return
    try {
      const res = parseImportFile(await file.text())
      if (res.kind === 'environment') {
        addEnvironmentFull(res.environment)
        toast.success(`Imported environment “${res.environment.name}” (${res.environment.vars.length} variables)`)
      } else {
        addCollection(res.collection)
        const n = res.collection.requests.length
        const nv = res.collection.variables?.length ?? 0
        toast.success(`Imported “${res.collection.name}” — ${n} request${n === 1 ? '' : 's'}${nv ? ` + ${nv} variable${nv === 1 ? '' : 's'}` : ''}${res.warnings.length ? ` · ${res.warnings.length} note${res.warnings.length === 1 ? '' : 's'}: ${res.warnings[0]}` : ''}`)
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not import file')
    }
    if (fileInput.current) fileInput.current.value = ''
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface">
      <div className="space-y-2 border-b border-border p-2">
        <Segmented size="sm" label="Sidebar view" value={view} onChange={setView} options={[{ value: 'collections', label: 'Collections' }, { value: 'history', label: 'History' }]} />
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" aria-hidden />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={view === 'collections' ? 'Search collections' : 'Search history'} aria-label="Search sidebar"
            className="h-7 w-full rounded-md border border-border bg-bg pl-7 pr-2 text-xs placeholder:text-muted/70 focus-visible:border-primary focus-visible:outline-none" />
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto py-1">
        {view === 'collections' ? (
          <>
            <ul>{collections.map((c) => <CollectionRow key={c.id} c={c} q={q} onSettings={setSettingsFor} onRun={setRunTarget} onSync={setSyncFor} />)}</ul>
            {!collections.length && <p className="px-3 py-6 text-center text-xs text-muted">No collections yet.</p>}
            <div className="mt-1 border-t border-border/60 pt-1">
              <button onClick={() => createCollection('New collection')} className="flex w-full items-center gap-2 px-3 py-1.5 text-xs text-muted hover:text-fg"><FolderPlus className="h-3.5 w-3.5" />New collection</button>
              <button onClick={() => fileInput.current?.click()} className="flex w-full items-center gap-2 px-3 py-1.5 text-xs text-muted hover:text-fg" title="Postman Collection/Environment or OpenAPI/Swagger (.json, .yaml)"><Upload className="h-3.5 w-3.5" />Import file…</button>
              <button onClick={() => void importFolder()} className="flex w-full items-center gap-2 px-3 py-1.5 text-xs text-muted hover:text-fg" title="Open a folder written by “Export to folder (Git)” — e.g. a Git repo checkout"><FolderInput className="h-3.5 w-3.5" />Import from folder (Git)…</button>
              <input ref={folderInput} type="file" hidden aria-label="Import collection folder" onChange={(e) => void importFolderFiles(e.target.files)} {...{ webkitdirectory: '' }} />
              <button onClick={() => setCurlOpen(true)} className="flex w-full items-center gap-2 px-3 py-1.5 text-xs text-muted hover:text-fg"><Terminal className="h-3.5 w-3.5" />Import cURL…</button>
              <input ref={fileInput} type="file" accept=".json,.yaml,.yml,application/json" hidden aria-label="Import Postman, OpenAPI or Swagger file" onChange={(e) => void importFile(e.target.files?.[0])} />
            </div>
            <p className="flex items-start gap-1.5 px-3 pb-2 pt-1 text-2xs text-muted"><FileCode2 className="mt-0.5 h-3 w-3 shrink-0" />Postman v2.x · OpenAPI 3 · Swagger 2 · cURL</p>
          </>
        ) : recent.length ? (
          <ul>
            {recent.map((r) => (
              <li key={r.id}>
                <button onClick={() => openDraft(draftFromHttpRequest(r))} className="flex w-full items-center gap-2 px-3 py-1 text-left text-xs hover:bg-elevated/70" title="Open in a new tab">
                  <MethodBadge method={r.method} className="min-w-[40px] text-[9.5px]" />
                  <span className="mono min-w-0 flex-1 truncate">{r.path.split('?')[0]}</span>
                  <StatusBadge status={r.status} />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-col items-center gap-2 px-4 py-8 text-center text-xs text-muted"><Inbox className="h-5 w-5" />Requests you send will appear here.</div>
        )}
      </div>
      <RunnerDialog target={runTarget} onClose={() => setRunTarget(null)} />
      <GitSyncDialog collectionId={syncFor} onClose={() => setSyncFor(null)} />
      <CollectionDialog collectionId={settingsFor} onClose={() => setSettingsFor(null)} />
      <ImportCurlDialog open={curlOpen} onClose={() => setCurlOpen(false)} onImport={(d) => { openDraft(d); toast.success('Imported from cURL — send it, or save it to a collection') }} />
    </div>
  )
}
