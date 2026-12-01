import { useRef, useState } from 'react'
import { Download, RotateCcw, ShieldAlert, Upload } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { applyBackup, downloadBackup, parseBackup, resetAllData, summarize, type Backup } from '@/lib/backup'
import { toast } from '@/stores/toast-store'

function Row({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0 max-w-md"><p className="text-sm">{title}</p>{hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}</div>
      {children}
    </div>
  )
}

export function DataSettings() {
  const [history, setHistory] = useState(false)
  const [creds, setCreds] = useState(false)
  const [pending, setPending] = useState<Backup | null>(null)
  const [mode, setMode] = useState<'merge' | 'replace'>('merge')
  const [confirmReset, setConfirmReset] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  const exportIt = async () => { const b = await downloadBackup({ includeHistory: history, includeCredentials: creds }); if (!b) return; const s = summarize(b); toast.success(`Backup saved — ${s.collections} collections, ${s.requests} requests, ${s.environments} environments`) }
  const pick = async (f?: File) => {
    if (!f) return
    try { setPending(parseBackup(await f.text())); setMode('merge') } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not read the backup') }
    if (fileInput.current) fileInput.current.value = ''
  }
  const apply = () => {
    if (!pending) return
    const s = applyBackup(pending, mode)
    toast.success(`${mode === 'replace' ? 'Restored' : 'Merged'} ${s.collections} collections, ${s.requests} requests, ${s.environments} environments, ${s.mocks} mocks`)
    setPending(null)
  }
  const sum = pending ? summarize(pending) : null

  return (
    <section className="rounded-xl border border-border bg-surface">
      <header className="border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold">Data &amp; backup</h2>
        <p className="mt-0.5 text-xs text-muted">Everything lives in this browser. Export a backup to move to another machine or keep a copy. AI API keys are never exported.</p>
      </header>
      <div className="divide-y divide-border/60">
        <div className="px-4 py-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 max-w-md"><p className="text-sm">Export backup</p><p className="mt-0.5 text-xs text-muted">Collections, environments, globals, mocks and settings as one JSON file.</p></div>
            <Button size="sm" onClick={() => void exportIt()}><Download className="h-3.5 w-3.5" />Export backup</Button>
          </div>
          <div className="mt-3 space-y-1.5">
            <label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={creds} onChange={(e) => setCreds(e.target.checked)} className="h-3.5 w-3.5 accent-[rgb(var(--primary))]" />Include credentials (tokens, passwords, secret variables)</label>
            <label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={history} onChange={(e) => setHistory(e.target.checked)} className="h-3.5 w-3.5 accent-[rgb(var(--primary))]" />Include request history</label>
          </div>
        </div>
        <Row title="Import backup" hint="Merge it into what you have, or replace everything with the backup.">
          <>
            <Button size="sm" onClick={() => fileInput.current?.click()}><Upload className="h-3.5 w-3.5" />Choose backup file…</Button>
            <input ref={fileInput} type="file" accept=".json,application/json" hidden aria-label="Backup file" onChange={(e) => void pick(e.target.files?.[0])} />
          </>
        </Row>
        <Row title="Reset all data" hint="Deletes collections, environments, mocks, history and settings from this browser, then reloads.">
          <Button size="sm" variant="danger" onClick={() => setConfirmReset(true)}><RotateCcw className="h-3.5 w-3.5" />Reset…</Button>
        </Row>
      </div>

      <Dialog open={pending !== null} onClose={() => setPending(null)} title="Import backup" className="w-[min(520px,calc(100vw-24px))]"
        footer={<><Button onClick={() => setPending(null)}>Cancel</Button><Button variant={mode === 'replace' ? 'danger' : 'primary'} onClick={apply}>{mode === 'replace' ? 'Replace everything' : 'Merge'}</Button></>}>
        {pending && sum && (
          <div className="space-y-4 text-sm">
            <p>From <span className="font-medium">{new Date(pending.exportedAt).toLocaleString()}</span>: {sum.collections} collections ({sum.requests} requests), {sum.environments} environments, {sum.mocks} mock rules{sum.history ? `, ${sum.history} history entries` : ''}.</p>
            {!pending.credentialsIncluded && <p className="text-xs text-muted">This backup has no credentials — tokens, passwords and secret variables will be empty after importing.</p>}
            <fieldset className="space-y-2">
              <legend className="sr-only">Import mode</legend>
              <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-border p-3 text-xs"><input type="radio" name="mode" checked={mode === 'merge'} onChange={() => setMode('merge')} className="mt-0.5 accent-[rgb(var(--primary))]" /><span><span className="block text-sm font-medium">Merge</span>Add the backup’s collections, environments and mocks next to yours. Nothing is overwritten.</span></label>
              <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-border p-3 text-xs"><input type="radio" name="mode" checked={mode === 'replace'} onChange={() => setMode('replace')} className="mt-0.5 accent-[rgb(var(--primary))]" /><span><span className="block text-sm font-medium">Replace</span>Make this app match the backup, including settings. Your current collections, environments, mocks and open tabs are discarded.</span></label>
            </fieldset>
          </div>
        )}
      </Dialog>

      <Dialog open={confirmReset} onClose={() => setConfirmReset(false)} title="Reset all data?" className="w-[min(440px,calc(100vw-24px))]"
        footer={<><Button onClick={() => setConfirmReset(false)}>Cancel</Button><Button variant="danger" onClick={() => void resetAllData()}>Delete everything</Button></>}>
        <p className="flex items-start gap-2 text-sm"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-danger" />This permanently deletes your collections, environments, mock rules, history, settings and saved AI keys from this browser. It can’t be undone — export a backup first if you might need them.</p>
      </Dialog>
    </section>
  )
}
