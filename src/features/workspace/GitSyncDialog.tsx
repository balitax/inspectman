import { useEffect, useRef, useState } from 'react'
import { ArrowDownToLine, ArrowUpFromLine, GitMerge, RefreshCw, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select, Switch } from '@/components/ui/Controls'
import { Dialog } from '@/components/ui/Dialog'
import { createProvider, PROVIDERS, providerInfo, type GitProvider, type ProviderKind } from '@/lib/git/providers'
import { makePlan, planIsEmpty, preview, runSync, type Choice, type Plan, type PlanItem, type Preview, type SyncConfig } from '@/lib/git/sync'
import { syncKey, useGitStore, type SyncLink } from '@/stores/git-store'
import { useSyncStatusStore } from '@/stores/sync-status-store'
import { toast } from '@/stores/toast-store'
import { useWorkspaceStore } from '@/stores/workspace-store'

const verb = { added: 'new', modified: 'changed', deleted: 'removed' } as const

function Items({ title, icon, items, tone }: { title: string; icon: React.ReactNode; items: PlanItem[]; tone: string }) {
  if (!items.length) return null
  return (
    <div>
      <p className={`flex items-center gap-1.5 text-xs font-medium ${tone}`}>{icon}{title} ({items.length})</p>
      <ul className="mt-1 max-h-32 divide-y divide-border/60 overflow-y-auto rounded border border-border bg-bg text-xs">
        {items.map((i) => <li key={i.path} className="flex items-center justify-between gap-2 px-2 py-1" title={i.path}><span className="truncate">{i.label}</span><span className="shrink-0 text-2xs text-muted">{verb[i.change]}</span></li>)}
      </ul>
    </div>
  )
}

function Body({ id, onClose }: { id: string; onClose: () => void }) {
  const col = useWorkspaceStore((s) => s.collections.find((c) => c.id === id))
  const g = useGitStore()
  const info = providerInfo(g.provider)
  const configured = !!g.repo.trim() && !!g.tokens[g.provider].trim()
  const [editing, setEditing] = useState(!configured)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [state, setState] = useState<{ pv: Preview; plan: Plan } | null>(null)
  const [choices, setChoices] = useState<Record<string, Choice>>({})
  const [message, setMessage] = useState('')
  // The exact remote folder of this collection (set by Import from Git). Per collection, not global.
  const [dir, setDir] = useState(() => useGitStore.getState().links[id]?.dir ?? '')
  const autoChecked = useRef(false)

  const cfg: SyncConfig = { base: g.base.trim(), includeEnvironments: g.includeEnvironments, dir: dir.trim() || undefined }
  const link: SyncLink = { provider: g.provider, baseUrl: g.baseUrl, username: g.username, repo: g.repo, branch: g.branch, base: g.base, includeEnvironments: g.includeEnvironments, dir: dir.trim() || undefined }
  /** Snapshot from the last sync is only valid for the same repo/branch/folder. */
  const key = syncKey(id, link)
  const target = (): GitProvider => createProvider({ kind: g.provider, repo: g.repo, branch: g.branch, token: g.tokens[g.provider], baseUrl: g.baseUrl.trim() || undefined, username: g.username.trim() || undefined })
  const envs = () => useWorkspaceStore.getState().environments
  const current = () => useWorkspaceStore.getState().collections.find((c) => c.id === id)!

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label); setError('')
    try { await fn() } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong') }
    finally { setBusy(null) }
  }

  const check = () => run('check', async () => {
    const t = target()
    const pv = await preview(t, current(), envs(), cfg)
    const snap = useGitStore.getState().synced[key]
    const plan = makePlan(pv, snap?.hashes)
    // None of the remote changes affect this collection: remember the new head so the sidebar badge clears.
    const theirs = plan.pull.length + plan.conflicts.length > 0
    if (!theirs && snap && snap.sha !== pv.head.sha) g.markSynced(id, link, key, pv.head.sha, snap.hashes)
    if (snap) useSyncStatusStore.getState().setAhead(id, theirs)
    setState({ pv, plan })
    setChoices({})
  })

  // Check automatically once when the dialog opens with a saved connection.
  useEffect(() => { if (configured && !autoChecked.current) { autoChecked.current = true; void check() } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [])

  const sync = () => run('sync', async () => {
    if (!state) return
    const t = target()
    const out = await runSync(t, state.pv, state.plan, choices, current(), envs(), cfg, message.trim() || `Update ${col?.name ?? 'collection'}`)
    const ws = useWorkspaceStore.getState()
    if (out.collection) ws.replaceCollection(out.collection)
    out.environments.forEach((e) => ws.upsertEnvironment(e))
    g.markSynced(id, link, key, out.sha, out.hashes)
    useSyncStatusStore.getState().setAhead(id, false)
    const parts = [out.pushed && `pushed ${out.pushed}`, out.pulled && `pulled ${out.pulled}`].filter(Boolean).join(' · ')
    toast.success(`Synced with ${info.label}${parts ? ` — ${parts} file${out.pushed + out.pulled === 1 ? '' : 's'}` : ''}`)
    setMessage('')
    const pv = await preview(t, current(), envs(), cfg)
    setState({ pv, plan: makePlan(pv, out.hashes) })
    setChoices({})
  })

  if (!col) return null
  const plan = state?.plan
  const open = plan ? plan.conflicts.filter((i) => !choices[i.path]).length : 0
  const nothing = plan ? planIsEmpty(plan) : true

  return (
    <div className="space-y-4">
      {!editing ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-bg px-3 py-2 text-xs">
          <span className="min-w-0 truncate"><span className="font-medium">{info.label}</span> · <span className="mono">{g.repo.trim()}@{g.branch.trim() || 'main'}</span>{dir.trim() || cfg.base ? <> · <span className="mono">{dir.trim() || cfg.base}/</span></> : null}{g.baseUrl.trim() ? <span className="text-muted"> · {g.baseUrl.trim()}</span> : null}</span>
          <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>Change</Button>
        </div>
      ) : (
        <>
          <p className="text-xs text-muted">Share “{col.name}” with your team through a Git repository. Each request is its own file, so teammates editing <em>different</em> requests never conflict. <span className="font-medium text-fg">Secrets are never pushed.</span></p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Provider">{(fid) => (
              <Select id={fid} value={g.provider} onChange={(e) => { g.set({ provider: e.target.value as ProviderKind }); setDir(''); setState(null); setError('') }}>
                {PROVIDERS.map((p) => <option key={p.kind} value={p.kind}>{p.label}</option>)}
              </Select>
            )}</Field>
            {info.selfHosted !== 'none' && <Field label="Server address" hint={info.selfHosted === 'optional' ? 'Leave blank for the public site' : 'Your server, or blank for the default'}>{(fid) => <Input id={fid} value={g.baseUrl} onChange={(e) => { g.set({ baseUrl: e.target.value }); setDir(''); setState(null) }} placeholder={info.serverPlaceholder} />}</Field>}
            <Field label="Repository" hint={info.repoHint}>{(fid) => <Input id={fid} value={g.repo} onChange={(e) => { g.set({ repo: e.target.value }); setDir(''); setState(null) }} placeholder="acme/api-collections" />}</Field>
            <Field label="Branch">{(fid) => <Input id={fid} value={g.branch} onChange={(e) => { g.set({ branch: e.target.value }); setState(null) }} placeholder="main" />}</Field>
            <Field label="Folder in repo" hint={dir ? `Imported from ${dir}` : 'Optional, e.g. api'}>{(fid) => <Input id={fid} value={g.base} onChange={(e) => { g.set({ base: e.target.value }); setDir(''); setState(null) }} placeholder="(repo root)" />}</Field>
            {g.provider === 'bitbucket' && <Field label="Username" hint="Only for app passwords; blank for access tokens">{(fid) => <Input id={fid} value={g.username} onChange={(e) => g.set({ username: e.target.value })} autoComplete="off" />}</Field>}
            <Field label={info.tokenLabel} hint={info.tokenHint}>{(fid) => <Input id={fid} type="password" autoComplete="off" value={g.tokens[g.provider]} onChange={(e) => g.setToken(g.provider, e.target.value)} placeholder="paste token" />}</Field>
          </div>
          {info.note && <p className="text-xs text-muted">{info.note}</p>}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-muted">
            <label className="flex items-center gap-2">Include environments (names only)<Switch label="Include environments" checked={g.includeEnvironments} onChange={(v) => { g.set({ includeEnvironments: v }); setState(null) }} /></label>
            <label className="flex items-center gap-2">Check for remote changes in the background<Switch label="Check remote in the background" checked={g.watchRemote} onChange={(v) => g.set({ watchRemote: v })} /></label>
            <label className="flex items-center gap-2">Remember token in this browser<Switch label="Remember token" checked={g.rememberToken} onChange={(v) => g.set({ rememberToken: v })} /></label>
          </div>
          <Button variant="primary" onClick={() => { setEditing(false); void check() }} disabled={!!busy || !configured}>Save &amp; check</Button>
        </>
      )}

      {error && <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-2 text-xs text-danger">{error}</p>}

      {!editing && (
        <section className="space-y-3" aria-label="Sync">
          {!state ? (
            <p className="text-xs text-muted">{busy === 'check' ? 'Checking the repository…' : 'Not checked yet.'}</p>
          ) : (
            <>
              {!state.pv.remoteExists && <p className="text-xs text-muted">This collection isn’t in the repository yet — the first sync uploads it.</p>}
              {nothing ? <p className="rounded-lg border border-success/30 bg-success/10 p-2 text-xs">Everything is in sync.</p> : (
                <div className="space-y-3">
                  <Items title="Your changes — will be pushed" icon={<ArrowUpFromLine className="h-3.5 w-3.5" />} items={plan!.push} tone="text-success" />
                  <Items title="Teammates’ changes — will be pulled" icon={<ArrowDownToLine className="h-3.5 w-3.5" />} items={plan!.pull} tone="text-info" />
                  {!!plan!.conflicts.length && (
                    <div>
                      <p className="flex items-center gap-1.5 text-xs font-medium text-warning"><TriangleAlert className="h-3.5 w-3.5" />Changed on both sides — choose which to keep ({plan!.conflicts.length})</p>
                      <ul className="mt-1 divide-y divide-border/60 rounded border border-warning/30 bg-bg text-xs">
                        {plan!.conflicts.map((i) => (
                          <li key={i.path} className="flex items-center justify-between gap-2 px-2 py-1.5" title={i.path}>
                            <span className="truncate">{i.label}</span>
                            <span className="flex shrink-0 gap-1" role="radiogroup" aria-label={`Resolve ${i.label}`}>
                              {(['mine', 'theirs'] as const).map((c) => (
                                <button key={c} role="radio" aria-checked={choices[i.path] === c} onClick={() => setChoices({ ...choices, [i.path]: c })}
                                  className={`rounded border px-2 py-0.5 text-2xs ${choices[i.path] === c ? 'border-primary bg-primary/15 text-fg' : 'border-border text-muted hover:text-fg'}`}>{c === 'mine' ? 'Keep mine' : 'Take theirs'}</button>
                              ))}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <Input aria-label="Commit message" value={message} onChange={(e) => setMessage(e.target.value)} placeholder={`Commit message (default: Update ${col.name})`} className="min-w-[14rem] flex-1" />
                    <Button variant="primary" onClick={() => void sync()} disabled={!!busy || open > 0}><GitMerge className="h-3.5 w-3.5" />{busy === 'sync' ? 'Syncing…' : open ? `Resolve ${open} conflict${open === 1 ? '' : 's'}` : 'Sync'}</Button>
                  </div>
                  <p className="text-2xs text-muted">Sync pulls teammates’ changes into your collection (your secrets, environment values and unsaved tabs are kept) and pushes yours as a single commit — never a force push.</p>
                </div>
              )}
              <Button size="sm" variant="ghost" onClick={() => void check()} disabled={!!busy}><RefreshCw className={`h-3.5 w-3.5 ${busy === 'check' ? 'animate-spin' : ''}`} />Check again</Button>
            </>
          )}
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
