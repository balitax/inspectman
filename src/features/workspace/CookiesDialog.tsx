import { useCallback, useEffect, useState } from 'react'
import { Plus, RefreshCw, Trash2 } from 'lucide-react'
import { Button, IconButton } from '@/components/ui/Button'
import { Input } from '@/components/ui/Controls'
import { Dialog } from '@/components/ui/Dialog'
import { buildResolved } from '@/lib/client/build'
import { listCookies, removeCookie, saveCookie, type BrowserCookie } from '@/lib/cookies'
import { toast } from '@/stores/toast-store'
import { requestContext, useWorkspaceStore } from '@/stores/workspace-store'

const small = 'h-7 min-w-0 rounded-md border border-border bg-bg px-2 font-mono text-xs focus-visible:border-primary focus-visible:outline-none'

function activeHost(): string {
  const st = useWorkspaceStore.getState()
  const tab = st.tabs.find((t) => t.draft.id === st.activeTabId)
  if (!tab?.draft.url) return ''
  try { const { vars, auth } = requestContext(st, tab.collectionId); return new URL(buildResolved(tab.draft, vars, auth).url).hostname } catch { return '' }
}

function Manager() {
  const [domain, setDomain] = useState(activeHost)
  const [cookies, setCookies] = useState<BrowserCookie[]>([])
  const [loading, setLoading] = useState(false)
  const [draft, setDraft] = useState({ name: '', value: '', path: '/', secure: true })

  const load = useCallback(async (d: string) => {
    if (!d.trim()) { setCookies([]); return }
    setLoading(true)
    try { setCookies((await listCookies(d.trim())).sort((a, b) => a.domain.localeCompare(b.domain) || a.name.localeCompare(b.name))) }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Could not read cookies') }
    finally { setLoading(false) }
  }, [])
  useEffect(() => { void load(domain) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const update = async (c: BrowserCookie, value: string) => {
    if (value === c.value) return
    try { await saveCookie({ ...c, value, hostOnly: c.hostOnly, expirationDate: c.expirationDate }); toast.success(`Updated ${c.name}`); void load(domain) }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Could not update cookie') }
  }
  const del = async (c: BrowserCookie) => { await removeCookie(c); void load(domain) }
  const delAll = async () => { await Promise.all(cookies.map(removeCookie)); toast.success(`Deleted ${cookies.length} cookies`); void load(domain) }
  const add = async () => {
    if (!draft.name.trim() || !domain.trim()) return toast.error('Enter a domain and a cookie name')
    try { await saveCookie({ name: draft.name.trim(), value: draft.value, domain: domain.trim(), path: draft.path || '/', secure: draft.secure, httpOnly: false, hostOnly: true }); setDraft({ ...draft, name: '', value: '' }); void load(domain) }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Could not add cookie') }
  }

  return (
    <div className="space-y-3">
      <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); void load(domain) }}>
        <Input aria-label="Domain" value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="example.com" className="font-mono text-xs" />
        <Button type="submit" disabled={loading}><RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />Load</Button>
        <Button variant="danger" type="button" disabled={!cookies.length} onClick={() => void delAll()}><Trash2 className="h-3.5 w-3.5" />Delete all</Button>
      </form>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[640px] text-xs">
          <thead><tr className="border-b border-border text-left text-2xs uppercase tracking-wide text-muted"><th className="px-2 py-1.5 font-medium">Name</th><th className="px-2 py-1.5 font-medium">Value</th><th className="px-2 py-1.5 font-medium">Domain</th><th className="px-2 py-1.5 font-medium">Path</th><th className="px-2 py-1.5 font-medium">Expires</th><th className="px-2 py-1.5 font-medium">Flags</th><th /></tr></thead>
          <tbody>
            {cookies.map((c) => (
              <tr key={`${c.domain}${c.path}${c.name}${c.storeId}`} className="border-b border-border/50 last:border-0 hover:bg-elevated/40">
                <td className="mono px-2 py-1">{c.name}</td>
                <td className="px-1 py-0.5"><input aria-label={`Value of ${c.name}`} defaultValue={c.value} onBlur={(e) => void update(c, e.target.value)} spellCheck={false} className={`${small} w-full border-transparent bg-transparent hover:border-border`} /></td>
                <td className="mono px-2 py-1 text-muted">{c.domain}</td>
                <td className="mono px-2 py-1 text-muted">{c.path}</td>
                <td className="px-2 py-1 text-muted">{c.session ? 'Session' : c.expirationDate ? new Date(c.expirationDate * 1000).toLocaleDateString() : '—'}</td>
                <td className="px-2 py-1 text-2xs text-muted">{[c.secure && 'Secure', c.httpOnly && 'HttpOnly', c.sameSite && c.sameSite !== 'unspecified' && c.sameSite].filter(Boolean).join(' · ')}</td>
                <td className="px-1"><IconButton label={`Delete ${c.name}`} tipSide="left" className="h-6 w-6 hover:text-danger" onClick={() => void del(c)}><Trash2 className="h-3 w-3" /></IconButton></td>
              </tr>
            ))}
            {!cookies.length && <tr><td colSpan={7} className="px-3 py-6 text-center text-muted">{domain.trim() ? (loading ? 'Loading…' : `No cookies for ${domain.trim()}`) : 'Enter a domain to see its cookies'}</td></tr>}
          </tbody>
        </table>
      </div>
      <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void add() }}>
        <input aria-label="New cookie name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="name" className={`${small} w-32`} />
        <input aria-label="New cookie value" value={draft.value} onChange={(e) => setDraft({ ...draft, value: e.target.value })} placeholder="value" className={`${small} min-w-[120px] flex-1`} />
        <input aria-label="New cookie path" value={draft.path} onChange={(e) => setDraft({ ...draft, path: e.target.value })} placeholder="/" className={`${small} w-20`} />
        <label className="flex items-center gap-1 text-xs text-muted"><input type="checkbox" checked={draft.secure} onChange={(e) => setDraft({ ...draft, secure: e.target.checked })} className="h-3.5 w-3.5 accent-[rgb(var(--primary))]" />Secure</label>
        <Button type="submit"><Plus className="h-3.5 w-3.5" />Add cookie</Button>
      </form>
      <p className="text-2xs text-muted">These are your real browser cookies for the domain. Turn on <span className="text-fg">Settings → Send browser cookies with requests</span> to include them when sending from the Workspace.</p>
    </div>
  )
}

export function CookiesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Cookies" className="w-[min(860px,calc(100vw-24px))]" description="View and edit cookies stored in this browser (extension only)." footer={<Button variant="primary" onClick={onClose}>Done</Button>}>
      {open && <Manager />}
    </Dialog>
  )
}
