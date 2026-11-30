import { useState } from 'react'
import { ArrowDownToLine, ArrowUpFromLine, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select, Switch } from '@/components/ui/Controls'
import { slug as slugOf } from '@/lib/git/format'
import { Dialog } from '@/components/ui/Dialog'
import { ConflictError, createProvider, PROVIDERS, providerInfo, type GitProvider, type ProviderKind } from '@/lib/git/providers'
import { isEmptyDiff, preview, pull, push, type Preview, type SyncConfig } from '@/lib/git/sync'
import { useGitStore } from '@/stores/git-store'
import { toast } from '@/stores/toast-store'
import { useWorkspaceStore } from '@/stores/workspace-store'

function FileList({ title, files, tone }: { title: string; files: string[]; tone: string }) {
  if (!files.length) return null
  return (
    <div>
      <p className={`text-xs font-medium ${tone}`}>{title} ({files.length})</p>
      <ul className="mono mt-0.5 max-h-28 overflow-y-auto rounded border border-border bg-bg px-2 py-1 text-2xs text-muted">{files.map((f) => <li key={f} className="truncate" title={f}>{f}</li>)}</ul>
    </div>
  )
}

function Body({ id, onClose }: { id: string; onClose: () => void }) {
  const col = useWorkspaceStore((s) => s.collections.find((c) => c.id === id))
  const g = useGitStore()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [pv, setPv] = useState<Preview | null>(null)
  const [message, setMessage] = useState('')
  if (!col) return null

  const info = providerInfo(g.provider)
  const target = (): GitProvider => createProvider({ kind: g.provider, repo: g.repo, branch: g.branch, token: g.tokens[g.provider], baseUrl: g.baseUrl.trim() || undefined, username: g.username.trim() || undefined })
  const cfg: SyncConfig = { base: g.base.trim(), includeEnvironments: g.includeEnvironments }
  const envs = () => useWorkspaceStore.getState().environments
  const current = () => useWorkspaceStore.getState().collections.find((c) => c.id === id)!

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label); setError('')
    try { await fn() } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong'); }
    finally { setBusy(null) }
  }

  const check = () => run('check', async () => {
    const t = target()
    await t.whoAmI()
    setPv(await preview(t, current(), envs(), cfg))
  })

  const doPull = () => run('pull', async () => {
    if (!pv) return
    const out = pull(pv, current(), envs(), cfg)
    const st = useWorkspaceStore.getState()
    st.replaceCollection(out.collection)
    out.environments.forEach((e) => st.upsertEnvironment(e))
    g.markSynced(id, pv.head.sha)
    toast.success(`Pulled “${out.collection.name}” from ${info.label}`)
    setPv(await preview(target(), current(), envs(), cfg))
  })

  const doPush = () => run('push', async () => {
    if (!pv) return
    let r: Awaited<ReturnType<typeof push>>
    try { r = await push(target(), pv, message.trim() || `Update ${col.name}`) }
    catch (e) {
      if (e instanceof ConflictError) { try { setPv(await preview(target(), current(), envs(), cfg)) } catch { /* keep the error below */ } }
      throw e
    }
    g.markSynced(id, r.sha)
    toast.success(`Pushed ${r.changed} file${r.changed === 1 ? '' : 's'} to ${info.label} ${g.repo}@${g.branch}`)
    setMessage('')
    setPv(await preview(target(), current(), envs(), cfg))
  })

  const behind = pv && g.synced[id] && g.synced[id].sha !== pv.head.sha
  const diff = pv?.diff

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted">Sync “{col.name}” with a Git repository on {info.label}{g.baseUrl.trim() ? ` (${g.baseUrl.trim()})` : ''}. Each request is one file; <span className="font-medium text-fg">secrets (tokens, passwords, environment values) are never pushed</span>.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Provider">{(fid) => (
          <Select id={fid} value={g.provider} onChange={(e) => { g.set({ provider: e.target.value as ProviderKind }); setPv(null); setError('') }}>
            {PROVIDERS.map((p) => <option key={p.kind} value={p.kind}>{p.label}</option>)}
          </Select>
        )}</Field>
        {info.selfHosted !== 'none' && <Field label="Server address" hint={info.selfHosted === 'optional' ? 'Leave blank for the public site' : 'Your server, or blank for the default'}>{(fid) => <Input id={fid} value={g.baseUrl} onChange={(e) => { g.set({ baseUrl: e.target.value }); setPv(null) }} placeholder={info.serverPlaceholder} />}</Field>}
        <Field label="Repository" hint={info.repoHint}>{(fid) => <Input id={fid} value={g.repo} onChange={(e) => { g.set({ repo: e.target.value }); setPv(null) }} placeholder="acme/api-collections" />}</Field>
        <Field label="Branch">{(fid) => <Input id={fid} value={g.branch} onChange={(e) => { g.set({ branch: e.target.value }); setPv(null) }} placeholder="main" />}</Field>
        <Field label="Folder in repo" hint="Optional, e.g. api">{(fid) => <Input id={fid} value={g.base} onChange={(e) => { g.set({ base: e.target.value }); setPv(null) }} placeholder="(repo root)" />}</Field>
        {g.provider === 'bitbucket' && <Field label="Username" hint="Only for app passwords; blank for access tokens">{(fid) => <Input id={fid} value={g.username} onChange={(e) => g.set({ username: e.target.value })} autoComplete="off" />}</Field>}
        <Field label={info.tokenLabel} hint={info.tokenHint}>{(fid) => <Input id={fid} type="password" autoComplete="off" value={g.tokens[g.provider]} onChange={(e) => g.setToken(g.provider, e.target.value)} placeholder="paste token" />}</Field>
      </div>
      {info.note && <p className="text-xs text-muted">{info.note}</p>}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-muted">
        <label className="flex items-center gap-2">Include environments (names only)<Switch label="Include environments" checked={g.includeEnvironments} onChange={(v) => { g.set({ includeEnvironments: v }); setPv(null) }} /></label>
        <label className="flex items-center gap-2">Remember token in this browser<Switch label="Remember token" checked={g.rememberToken} onChange={(v) => g.set({ rememberToken: v })} /></label>
      </div>

      <div><Button variant="primary" onClick={() => void check()} disabled={!!busy}><RefreshCw className={`h-3.5 w-3.5 ${busy === 'check' ? 'animate-spin' : ''}`} />{pv ? 'Refresh' : `Compare with ${info.label}`}</Button></div>
      {error && <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-2 text-xs text-danger">{error}</p>}

      {pv && diff && (
        <section className="space-y-3 rounded-lg border border-border p-3" aria-label="Comparison">
          <p className="text-xs">
            {!pv.remoteExists ? <>Not on the remote yet — pushing creates <span className="mono">{cfg.base ? cfg.base + '/' : ''}…</span></> : isEmptyDiff(diff) ? 'Local and remote are identical.' : `${diff.added.length + diff.modified.length + diff.removed.length} file(s) differ.`}
            <span className="ml-1 text-muted">({diff.same} unchanged)</span>
          </p>
          {behind && !isEmptyDiff(diff) && <p className="rounded border border-warning/30 bg-warning/10 p-2 text-xs">The remote has commits you haven’t pulled. Pull first to take them in; pushing now adds a new commit on top and replaces those files with your local version (history keeps the old one).</p>}
          <FileList title="Only here — will be added on push / is new locally" files={diff.added} tone="text-success" />
          <FileList title="Different" files={diff.modified} tone="text-warning" />
          <FileList title="Only on the remote — removed on push / added on pull" files={diff.removed} tone="text-danger" />
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => void doPull()} disabled={!!busy || !pv.remoteExists || isEmptyDiff(diff)}><ArrowDownToLine className="h-3.5 w-3.5" />Pull</Button>
            <Input aria-label="Commit message" value={message} onChange={(e) => setMessage(e.target.value)} placeholder={`Commit message (default: Update ${col.name})`} className="min-w-[14rem] flex-1" />
            <Button variant="primary" onClick={() => void doPush()} disabled={!!busy || isEmptyDiff(diff)}><ArrowUpFromLine className="h-3.5 w-3.5" />{behind ? 'Push anyway' : 'Push'}</Button>
          </div>
          {!pv.remoteExists && <p className="text-2xs text-muted">Pull is disabled because this collection isn’t on the remote yet (looked for <span className="mono">{cfg.base ? cfg.base.replace(/^\/+|\/+$/g, '') + '/' : ''}{slugOf(col.name)}/inspectman.collection.json</span> on branch “{g.branch.trim() || 'main'}”). Push it first, or check the folder and branch above.</p>}
          <p className="text-2xs text-muted">Pull replaces local requests with the remote version; unsaved tabs are kept. Push makes a single commit and never force-pushes.</p>
        </section>
      )}
      <div className="flex justify-end"><Button variant="ghost" onClick={onClose}>Close</Button></div>
    </div>
  )
}

export function GitSyncDialog({ collectionId, onClose }: { collectionId: string | null; onClose: () => void }) {
  return (
    <Dialog open={collectionId !== null} onClose={onClose} title="Sync with Git" className="w-[min(680px,calc(100vw-24px))]">
      {collectionId && <Body key={collectionId} id={collectionId} onClose={onClose} />}
    </Dialog>
  )
}
