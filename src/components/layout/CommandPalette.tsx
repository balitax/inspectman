import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { BarChart3, Cable, CornerDownLeft, Radio, FileText, FolderOpen, History, Moon, PanelBottom, Plus, Search, Send, Settings, Shuffle, SquareTerminal, Sparkles, Sun, Trash2, Globe, Cookie } from 'lucide-react'
import { MethodBadge } from '@/components/ui/Badges'
import { folderOf, titleOf } from '@/lib/client/folders'
import { cookiesAvailable } from '@/lib/cookies'
import { isDevtools } from '@/lib/env'
import { fuzzyScore } from '@/lib/fuzzy'
import { cn } from '@/lib/utils'
import { useResolvedTheme } from '@/hooks/use-theme'
import { useConsoleStore } from '@/stores/console-store'
import { useRequestStore } from '@/stores/request-store'
import { useSettingsStore } from '@/stores/settings-store'
import { useUiStore } from '@/stores/ui-store'
import { useWorkspaceStore } from '@/stores/workspace-store'

interface Item { id: string; group: string; label: string; hint?: ReactNode; icon?: ReactNode; keywords?: string; run: () => void }
const ic = 'h-3.5 w-3.5'

function useItems(): Item[] {
  const go = useUiStore((s) => s.go)
  const setEnvDialog = useUiStore((s) => s.setEnvDialog)
  const setCookies = useUiStore((s) => s.setCookiesDialog)
  const theme = useResolvedTheme()
  const setSetting = useSettingsStore((s) => s.set)
  const layout = useSettingsStore((s) => s.responseLayout)
  const { collections, environments, activeEnvId, newTab, setActiveEnv, openSaved } = useWorkspaceStore()
  const history = useRequestStore((s) => s.requests)
  const clear = useRequestStore((s) => s.clear)
  const select = useRequestStore((s) => s.select)
  const consoleStore = useConsoleStore()

  return useMemo(() => {
    const items: Item[] = []
    const nav = (id: Parameters<typeof go>[0], label: string, icon: ReactNode) => items.push({ id: `go-${id}`, group: 'Go to', label, icon, run: () => go(id) })
    if (!isDevtools) nav('workspace', 'Workspace', <Send className={ic} />)
    nav('requests', isDevtools ? 'Requests' : 'History', <History className={ic} />)
    nav('statistics', 'Statistics', <BarChart3 className={ic} />)
    nav('mocks', 'Mocks', <Shuffle className={ic} />)
    nav('assistant', 'Assistant', <Sparkles className={ic} />)
    nav('settings', 'Settings', <Settings className={ic} />)

    if (!isDevtools) {
      items.push({ id: 'new-request', group: 'Actions', label: 'New request', icon: <Plus className={ic} />, run: () => { go('workspace'); newTab() } })
      items.push({ id: 'new-ws', group: 'Actions', label: 'New WebSocket request', icon: <Cable className={ic} />, run: () => { go('workspace'); newTab('ws') } })
      items.push({ id: 'new-sse', group: 'Actions', label: 'New SSE stream', icon: <Radio className={ic} />, run: () => { go('workspace'); newTab('sse') } })
      items.push({ id: 'toggle-console', group: 'Actions', label: consoleStore.open ? 'Hide console' : 'Show console', icon: <SquareTerminal className={ic} />, run: () => { go('workspace'); consoleStore.setOpen(!consoleStore.open) } })
      items.push({ id: 'layout', group: 'Actions', label: layout === 'bottom' ? 'Show response on the right' : 'Show response below the request', icon: <PanelBottom className={ic} />, run: () => setSetting('responseLayout', layout === 'bottom' ? 'right' : 'bottom') })
    }
    items.push({ id: 'env-manage', group: 'Actions', label: 'Manage environments', icon: <Globe className={ic} />, run: () => setEnvDialog(true) })
    if (cookiesAvailable) items.push({ id: 'cookies', group: 'Actions', label: 'Manage cookies', icon: <Cookie className={ic} />, run: () => setCookies(true) })
    items.push({ id: 'theme', group: 'Actions', label: theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme', icon: theme === 'dark' ? <Sun className={ic} /> : <Moon className={ic} />, keywords: 'dark light appearance theme midnight nord solarized', run: () => { setSetting('followSystem', false); setSetting('theme', theme === 'dark' ? 'light' : 'dark') } })
    items.push({ id: 'clear-history', group: 'Actions', label: 'Clear request history', icon: <Trash2 className={ic} />, run: clear })

    for (const e of environments) items.push({ id: `env-${e.id}`, group: 'Environments', label: `Use environment: ${e.name || 'Untitled'}`, hint: e.id === activeEnvId ? 'active' : undefined, icon: <Globe className={ic} />, run: () => setActiveEnv(e.id) })
    if (activeEnvId) items.push({ id: 'env-none', group: 'Environments', label: 'Use no environment', icon: <Globe className={ic} />, run: () => setActiveEnv(null) })

    if (!isDevtools) for (const c of collections) for (const r of c.requests) {
      const title = [c.name, ...folderOf(r), titleOf(r) || r.url].join(' / ')
      items.push({ id: `req-${r.id}`, group: 'Requests', label: title, keywords: r.url, hint: <MethodBadge method={r.method} className="min-w-[40px] text-[9.5px]" />, icon: <FolderOpen className={ic} />, run: () => { go('workspace'); openSaved(c.id, r.id) } })
    }
    for (const r of [...history].reverse().slice(0, 40))
      items.push({ id: `hist-${r.id}`, group: 'History', label: `${r.method} ${r.path.split('?')[0]} → ${r.status}`, keywords: r.url, icon: <FileText className={ic} />, run: () => { go('requests'); select(r.id) } })
    return items
  }, [go, setEnvDialog, setCookies, theme, setSetting, layout, collections, environments, activeEnvId, newTab, setActiveEnv, openSaved, history, clear, select, consoleStore])
}

function Palette({ onClose }: { onClose: () => void }) {
  const items = useItems()
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const list = useRef<HTMLUListElement>(null)

  const results = useMemo(() => {
    if (!q.trim()) return items.filter((i) => i.group === 'Go to' || i.group === 'Actions' || i.group === 'Environments').slice(0, 30)
    return items.map((i) => ({ i, s: fuzzyScore(q, `${i.label} ${i.keywords ?? ''}`) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 40).map((x) => x.i)
  }, [items, q])

  useEffect(() => { setActive(0) }, [q])
  useEffect(() => { list.current?.querySelector(`[data-idx="${active}"]`)?.scrollIntoView({ block: 'nearest' }) }, [active])

  const run = (i?: Item) => { if (!i) return; onClose(); i.run() }
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(results.length - 1, a + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)) }
    else if (e.key === 'Enter') { e.preventDefault(); run(results[active]) }
  }

  let lastGroup = ''
  return (
    <div onKeyDown={onKey}>
      <div className="flex items-center gap-2 border-b border-border px-3">
        <Search className="h-4 w-4 shrink-0 text-muted" aria-hidden />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search requests, pages, actions, environments…" aria-label="Command palette" role="combobox" aria-expanded aria-controls="palette-list" aria-activedescendant={results[active] ? `pal-${results[active].id}` : undefined}
          spellCheck={false} className="h-11 w-full bg-transparent text-sm placeholder:text-muted/70 focus:outline-none" />
        <kbd className="kbd">Esc</kbd>
      </div>
      <ul id="palette-list" ref={list} role="listbox" className="max-h-[50vh] overflow-y-auto py-1">
        {results.map((it, idx) => {
          const head = it.group !== lastGroup ? it.group : null
          lastGroup = it.group
          return (
            <li key={it.id} role="presentation">
              {head && !q.trim() && <p className="px-3 pb-0.5 pt-2 text-2xs font-medium uppercase tracking-wide text-muted">{head}</p>}
              <button id={`pal-${it.id}`} role="option" aria-selected={idx === active} data-idx={idx} onMouseMove={() => setActive(idx)} onClick={() => run(it)}
                className={cn('flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-sm', idx === active ? 'bg-primary/15' : 'hover:bg-elevated/60')}>
                <span className="shrink-0 text-muted">{it.icon}</span>
                <span className="min-w-0 flex-1 truncate">{it.label}</span>
                {q.trim() && <span className="shrink-0 text-2xs text-muted">{it.group}</span>}
                {it.hint && <span className="shrink-0 text-2xs text-muted">{it.hint}</span>}
                {idx === active && <CornerDownLeft className="h-3 w-3 shrink-0 text-muted" />}
              </button>
            </li>
          )
        })}
        {!results.length && <li className="px-3 py-6 text-center text-sm text-muted">Nothing matches “{q}”</li>}
      </ul>
    </div>
  )
}

/** Ctrl/⌘ K quick switcher. */
export function CommandPalette() {
  const open = useUiStore((s) => s.palette)
  const setOpen = useUiStore((s) => s.setPalette)
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); useUiStore.getState().setPalette(!useUiStore.getState().palette) } }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  return (
    <dialog ref={ref} aria-label="Command palette" onClose={() => setOpen(false)} onMouseDown={(e) => { if (e.target === ref.current) setOpen(false) }}
      className="mx-auto mt-[12vh] w-[min(620px,calc(100vw-24px))] rounded-xl border border-border bg-surface p-0 text-fg shadow-2xl backdrop:backdrop-blur-[2px]">
      {open && <Palette onClose={() => setOpen(false)} />}
    </dialog>
  )
}
