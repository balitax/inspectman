import { useMemo, useRef, useState } from 'react'
import { Braces, Check, ChevronRight, Folder, FolderOpen, FolderPlus, Inbox, Upload, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { MethodBadge, StatusBadge } from '@/components/ui/Badges'
import { IconButton } from '@/components/ui/Button'
import { Segmented } from '@/components/ui/Controls'
import { useCopy } from '@/hooks/use-copy'
import { useActiveVars } from '@/hooks/use-vars'
import { draftToCurl } from '@/lib/client/curl'
import { buildTree, folderOf, titleOf, type FolderNode } from '@/lib/client/folders'
import { draftFromHttpRequest } from '@/lib/client/from-request'
import { parsePostman } from '@/lib/client/postman'
import { cn } from '@/lib/utils'
import { toast } from '@/stores/toast-store'
import { useRequestStore } from '@/stores/request-store'
import { useWorkspaceStore } from '@/stores/workspace-store'
import type { Collection, RequestDraft } from '@/types/workspace'

function RequestRow({ r, collectionId, depth }: { r: RequestDraft; collectionId: string; depth: number }) {
  const { activeTabId, openSaved, deleteRequest } = useWorkspaceStore()
  const copy = useCopy()
  const vars = useActiveVars()
  const title = titleOf(r) || r.url || 'Untitled request'
  return (
    <li className={cn('group flex items-center pr-1', r.id === activeTabId ? 'bg-primary/10' : 'hover:bg-elevated/70')}>
      <button onClick={() => openSaved(collectionId, r.id)} style={{ paddingLeft: 12 + depth * 12 + 16 }} className="flex min-w-0 flex-1 items-center gap-2 py-1 pr-1 text-left text-xs" title={r.url}>
        <MethodBadge method={r.method} className="min-w-[40px] text-[9.5px]" />
        <span className="truncate">{title}</span>
      </button>
      <IconButton label={`Copy ${title} as cURL`} className="h-6 w-6 opacity-0 focus-visible:opacity-100 group-hover:opacity-100" onClick={() => { const c = draftToCurl(r, vars); if (c) void copy(c, 'cURL command copied') }}><Braces className="h-3 w-3" /></IconButton>
      <IconButton label={`Delete ${title}`} tipSide="left" className="h-6 w-6 opacity-0 hover:text-danger focus-visible:opacity-100 group-hover:opacity-100" onClick={() => deleteRequest(collectionId, r.id)}><Trash2 className="h-3 w-3" /></IconButton>
    </li>
  )
}

function FolderTree({ node, collectionId, depth, forceOpen }: { node: FolderNode; collectionId: string; depth: number; forceOpen: boolean }) {
  const { addRequestTo, deleteFolder } = useWorkspaceStore()
  return (
    <>
      {node.folders.map((f) => <FolderRow key={f.path.join('\u0000')} node={f} collectionId={collectionId} depth={depth} forceOpen={forceOpen} addRequestTo={addRequestTo} deleteFolder={deleteFolder} />)}
      {node.requests.map((r) => <RequestRow key={r.id} r={r} collectionId={collectionId} depth={depth} />)}
    </>
  )
}

function FolderRow({ node, collectionId, depth, forceOpen, addRequestTo, deleteFolder }: {
  node: FolderNode; collectionId: string; depth: number; forceOpen: boolean
  addRequestTo: (c: string, folder?: string[]) => void; deleteFolder: (c: string, path: string[]) => void
}) {
  const [open, setOpen] = useState(false)
  const expanded = open || forceOpen
  return (
    <li>
      <div className="group flex items-center pr-1 hover:bg-elevated/50" style={{ paddingLeft: 12 + depth * 12 }}>
        <button onClick={() => setOpen(!open)} aria-expanded={expanded} className="flex min-w-0 flex-1 items-center gap-1.5 py-1 text-left text-xs">
          <ChevronRight className={cn('h-3 w-3 shrink-0 text-muted transition-transform', expanded && 'rotate-90')} />
          {expanded ? <FolderOpen className="h-3.5 w-3.5 shrink-0 text-muted" /> : <Folder className="h-3.5 w-3.5 shrink-0 text-muted" />}
          <span className="truncate">{node.name}</span>
          <span className="text-muted">({node.total})</span>
        </button>
        <span className="flex opacity-0 focus-within:opacity-100 group-hover:opacity-100">
          <IconButton label="Add request to folder" className="h-6 w-6" onClick={() => { setOpen(true); addRequestTo(collectionId, node.path) }}><Plus className="h-3 w-3" /></IconButton>
          <IconButton label="Delete folder" tipSide="left" className="h-6 w-6 hover:text-danger" onClick={() => deleteFolder(collectionId, node.path)}><Trash2 className="h-3 w-3" /></IconButton>
        </span>
      </div>
      {expanded && <ul><FolderTree node={node} collectionId={collectionId} depth={depth + 1} forceOpen={forceOpen} /></ul>}
    </li>
  )
}

function CollectionRow({ c, q }: { c: Collection; q: string }) {
  const { addRequestTo, deleteCollection, renameCollection } = useWorkspaceStore()
  const [open, setOpen] = useState(true)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(c.name)
  const reqs = q ? c.requests.filter((r) => `${r.name} ${r.url} ${r.method} ${folderOf(r).join(' ')}`.toLowerCase().includes(q)) : c.requests
  const tree = useMemo(() => buildTree(reqs), [reqs])
  if (q && !reqs.length) return null

  const commit = () => { const n = name.trim(); if (n) renameCollection(c.id, n); else setName(c.name); setEditing(false) }

  return (
    <li>
      <div className="group flex items-center gap-0.5 pr-1">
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
          <span className="flex opacity-0 focus-within:opacity-100 group-hover:opacity-100">
            <IconButton label="Add request" className="h-6 w-6" onClick={() => addRequestTo(c.id)}><Plus className="h-3 w-3" /></IconButton>
            <IconButton label="Rename collection" className="h-6 w-6" onClick={() => setEditing(true)}><Pencil className="h-3 w-3" /></IconButton>
            <IconButton label="Delete collection" tipSide="left" className="h-6 w-6 hover:text-danger" onClick={() => deleteCollection(c.id)}><Trash2 className="h-3 w-3" /></IconButton>
          </span>
        )}
      </div>
      {open && (
        <ul>
          <FolderTree node={tree} collectionId={c.id} depth={0} forceOpen={q !== ''} />
          {!reqs.length && <li className="py-1 pl-9 text-2xs text-muted">No requests — use + to add one</li>}
        </ul>
      )}
    </li>
  )
}

export function Sidebar() {
  const collections = useWorkspaceStore((s) => s.collections)
  const createCollection = useWorkspaceStore((s) => s.createCollection)
  const addCollection = useWorkspaceStore((s) => s.addCollection)
  const addEnvironmentFull = useWorkspaceStore((s) => s.addEnvironmentFull)
  const fileInput = useRef<HTMLInputElement>(null)
  const openDraft = useWorkspaceStore((s) => s.openDraft)
  const history = useRequestStore((s) => s.requests)
  const [view, setView] = useState<'collections' | 'history'>('collections')
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()

  const importFile = async (file?: File) => {
    if (!file) return
    try {
      const res = parsePostman(JSON.parse(await file.text()))
      if (res.kind === 'environment') {
        addEnvironmentFull(res.environment)
        toast.success(`Imported environment “${res.environment.name}” (${res.environment.vars.length} variables)`)
      } else {
        addCollection(res.collection)
        if (res.variables) addEnvironmentFull(res.variables)
        const n = res.collection.requests.length
        toast.success(`Imported “${res.collection.name}” — ${n} request${n === 1 ? '' : 's'}${res.variables ? ' + variables environment' : ''}${res.warnings.length ? ` · ${res.warnings.length} note${res.warnings.length === 1 ? '' : 's'}: ${res.warnings[0]}` : ''}`)
      }
    } catch (e) {
      toast.error(e instanceof SyntaxError ? 'That file is not valid JSON' : e instanceof Error ? e.message : 'Could not import file')
    }
    if (fileInput.current) fileInput.current.value = ''
  }

  const recent = useMemo(() => [...history].reverse().filter((r) => !q || r.url.toLowerCase().includes(q)).slice(0, 100), [history, q])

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
            <ul>{collections.map((c) => <CollectionRow key={c.id} c={c} q={q} />)}</ul>
            {!collections.length && <p className="px-3 py-6 text-center text-xs text-muted">No collections yet.</p>}
            <button onClick={() => createCollection('New collection')} className="mt-1 flex w-full items-center gap-2 px-3 py-1.5 text-xs text-muted hover:text-fg"><FolderPlus className="h-3.5 w-3.5" />New collection</button>
            <button onClick={() => fileInput.current?.click()} className="flex w-full items-center gap-2 px-3 py-1.5 text-xs text-muted hover:text-fg" title="Postman Collection v2.0/v2.1 or Postman Environment (.json)"><Upload className="h-3.5 w-3.5" />Import from Postman…</button>
            <input ref={fileInput} type="file" accept=".json,application/json" hidden aria-label="Import Postman collection or environment" onChange={(e) => void importFile(e.target.files?.[0])} />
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
    </div>
  )
}
