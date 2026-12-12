import { useEffect, useMemo, useState } from 'react'
import { Download, GitBranch, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select } from '@/components/ui/Controls'
import { Dialog } from '@/components/ui/Dialog'
import { isDesktop } from '@/lib/env'
import {
  importedHashes,
  parseGitUrl,
  pickCollections,
  previewImport,
  syncLinkFor,
  type ProviderChoice,
  type RemoteImport,
} from '@/lib/git/import'
import { PROVIDERS, type ProviderKind } from '@/lib/git/providers'
import { syncKey, useGitStore } from '@/stores/git-store'
import { toast } from '@/stores/toast-store'
import { uid } from '@/lib/utils'
import { useWorkspaceStore } from '@/stores/workspace-store'

const PROVIDER_CHOICES: { value: ProviderChoice; label: string }[] = [
  { value: 'auto', label: 'Auto-detect' },
  ...PROVIDERS.map((p) => ({ value: p.kind as ProviderKind, label: p.label })),
  { value: 'generic', label: 'Other (desktop git clone)' },
]

const reset = {
  url: '',
  branch: '',
  token: '',
  provider: 'auto' as ProviderChoice,
}

export function GitImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [url, setUrl] = useState(reset.url)
  const [branch, setBranch] = useState(reset.branch)
  const [token, setToken] = useState(reset.token)
  const [provider, setProvider] = useState<ProviderChoice>(reset.provider)
  const [busy, setBusy] = useState<'load' | 'import' | null>(null)
  const [error, setError] = useState('')
  const [remote, setRemote] = useState<RemoteImport | null>(null)
  const [selected, setSelected] = useState<Record<string, boolean>>({})

  useEffect(() => {
    if (open) return
    setUrl(reset.url); setBranch(reset.branch); setToken(reset.token); setProvider(reset.provider)
    setBusy(null); setError(''); setRemote(null); setSelected({})
  }, [open])

  const detected = useMemo(() => {
    if (!url.trim()) return null
    try { return parseGitUrl(url, provider) } catch { return null }
  }, [url, provider])

  const load = async () => {
    setBusy('load'); setError(''); setRemote(null)
    try {
      const r = await previewImport(url, { token, branch, provider })
      setRemote(r)
      setSelected(Object.fromEntries(r.collections.map((c) => [c.dir, true])))
      if (!r.collections.length) setError('No Inspectman collection found in this repository.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read the repository.')
    } finally {
      setBusy(null)
    }
  }

  const doImport = async () => {
    if (!remote) return
    const dirs = Object.keys(selected).filter((d) => selected[d])
    if (!dirs.length) return
    setBusy('import'); setError('')
    try {
      const chosen = pickCollections(remote, dirs)
      const ws = useWorkspaceStore.getState()
      const g = useGitStore.getState()
      let count = 0
      for (const item of chosen) {
        const taken = new Set(useWorkspaceStore.getState().collections.map((c) => c.id))
        const duplicate = taken.has(item.collection.id)
        // A second import of the same collection becomes a standalone copy (fresh ids, no sync link).
        const collection = duplicate
          ? { ...item.collection, id: uid('col'), requests: item.collection.requests.map((r) => ({ ...r, id: uid('req') })) }
          : item.collection

        // Environments are repository-wide; add the ones that are not here yet (same id = same environment).
        for (const env of item.environments) {
          if (!useWorkspaceStore.getState().environments.some((e) => e.id === env.id)) ws.addEnvironmentFull(env)
        }
        ws.addCollection(collection)

        const link = duplicate ? null : syncLinkFor(remote, item.dir)
        if (link) {
          g.set({
            provider: link.provider, baseUrl: link.baseUrl, username: link.username, repo: link.repo,
            branch: link.branch, base: link.base, includeEnvironments: link.includeEnvironments,
          })
          const remembered = token.trim() || remote.url.token || ''
          if (remembered && g.rememberToken) g.setToken(link.provider, remembered)
          g.markSynced(collection.id, link, syncKey(collection.id, link), remote.headSha, importedHashes(remote, item.dir, link.base, link.includeEnvironments))
        }
        count++
      }
      toast.success(`Imported ${count} collection${count === 1 ? '' : 's'} from ${remote.url.repo}`)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not import the collection.')
    } finally {
      setBusy(null)
    }
  }

  const selectedCount = Object.values(selected).filter(Boolean).length
  const generic = detected?.provider === 'generic'

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Import from Git"
      description="Paste an HTTPS or SSH Git URL. Inspectman reads the collection files from the repository — no need to clone it by hand."
      className="w-[min(720px,calc(100vw-24px))]"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          {!remote ? (
            <Button variant="primary" onClick={() => void load()} disabled={!url.trim() || !!busy}>
              {busy === 'load' ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />Reading…</> : <><GitBranch className="h-3.5 w-3.5" />Load collections</>}
            </Button>
          ) : (
            <Button variant="primary" onClick={() => void doImport()} disabled={!selectedCount || !!busy}>
              {busy === 'import' ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />Importing…</> : <><Download className="h-3.5 w-3.5" />Import {selectedCount || ''}</>}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Git URL" hint="Examples: https://github.com/acme/api-collections.git · git@gitlab.com:group/api-collections.git">
          {(id) => (
            <Input
              id={id}
              autoFocus
              value={url}
              onChange={(e) => { setUrl(e.target.value); setRemote(null); setError('') }}
              onKeyDown={(e) => { if (e.key === 'Enter' && url.trim() && !busy) void load() }}
              placeholder="https://github.com/owner/repo.git"
              spellCheck={false}
              autoComplete="off"
            />
          )}
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Provider" hint={detected ? `Detected: ${detected.provider === 'generic' ? 'other host' : detected.provider}` : 'Auto-detect reads the host name'}>
            {(id) => (
              <Select id={id} value={provider} onChange={(e) => { setProvider(e.target.value as ProviderChoice); setRemote(null); setError('') }}>
                {PROVIDER_CHOICES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
              </Select>
            )}
          </Field>
          <Field label="Branch" hint="Blank = the repository default branch">
            {(id) => <Input id={id} value={branch} onChange={(e) => { setBranch(e.target.value); setRemote(null) }} placeholder="main" autoComplete="off" />}
          </Field>
        </div>

        <Field label="Access token" hint="Optional for public repositories. Needs read access to the repository.">
          {(id) => <Input id={id} type="password" value={token} onChange={(e) => { setToken(e.target.value); setRemote(null) }} placeholder="paste a token (never leaves this device)" autoComplete="off" />}
        </Field>

        <p className="rounded-lg border border-border bg-bg px-3 py-2 text-xs text-muted">
          {generic
            ? isDesktop()
              ? 'This host is not one of the built-in providers, so the desktop app clones it with your system git (SSH keys and credential helpers work as usual).'
              : 'This host is not one of the built-in providers. Importing from it needs the Inspectman desktop app; GitHub, GitLab, Gitea/Forgejo and Bitbucket work everywhere, including SSH URLs.'
            : 'GitHub, GitLab, Gitea/Forgejo and Bitbucket are read through their API. HTTPS and SSH URLs both work; private repositories need a token. Choose “Other (desktop git clone)” to authenticate with SSH keys instead.'}
        </p>

        {error && <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-2 text-xs text-danger">{error}</p>}

        {remote && (
          <section className="space-y-2" aria-label="Collections found">
            <div className="flex items-center justify-between text-xs">
              <p className="font-medium">Collections in <span className="mono">{remote.url.repo}</span>@{remote.branch}</p>
              <span className="text-muted">{remote.collections.length} found · {remote.collections[0]?.environments.length ?? 0} environment{(remote.collections[0]?.environments.length ?? 0) === 1 ? '' : 's'}</span>
            </div>
            <ul className="max-h-64 divide-y divide-border/60 overflow-y-auto rounded-lg border border-border bg-bg">
              {remote.collections.map((c) => (
                <li key={c.dir}>
                  <label className="flex cursor-pointer items-start gap-2 px-3 py-2 text-xs hover:bg-elevated/50">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-3.5 w-3.5 accent-primary"
                      checked={!!selected[c.dir]}
                      onChange={(e) => setSelected({ ...selected, [c.dir]: e.target.checked })}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{c.collection.name}</span>
                      <span className="mono block truncate text-2xs text-muted">{c.dir}/inspectman.collection.json</span>
                    </span>
                    <span className="shrink-0 text-2xs text-muted">{c.collection.requests.length} request{c.collection.requests.length === 1 ? '' : 's'}</span>
                  </label>
                </li>
              ))}
            </ul>
            <p className="text-2xs text-muted">Imported collections are linked to this repository, so “Sync with Git” keeps working with the same folder. Environments are imported too, but environment files are only synced after you enable “Include environments” in Sync.</p>
          </section>
        )}
      </div>
    </Dialog>
  )
}
