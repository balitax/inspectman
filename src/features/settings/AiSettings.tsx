import { useState } from 'react'
import { ExternalLink, Loader2, Plug, RefreshCw, ShieldAlert } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Input, Select, Switch } from '@/components/ui/Controls'
import { listModels, PROVIDERS, providerMeta } from '@/lib/ai/providers'
import { useAiStore } from '@/stores/ai-store'
import { toast } from '@/stores/toast-store'
import type { ProviderId } from '@/types/ai'

function Row({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0"><p className="text-sm">{title}</p>{hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}</div>
      {children}
    </div>
  )
}

export function AiSettings() {
  const { provider, configs, rememberKeys, setProvider, setConfig, setRememberKeys, testConnection } = useAiStore()
  const [testing, setTesting] = useState(false)
  const [loadingModels, setLoadingModels] = useState(false)
  const [fetched, setFetched] = useState<Partial<Record<ProviderId, string[]>>>({})
  const meta = providerMeta(provider)
  const cfg = configs[provider]

  const loadModels = async () => {
    setLoadingModels(true)
    try {
      const list = await listModels(provider, cfg)
      setFetched((f) => ({ ...f, [provider]: list }))
      toast.success(`Loaded ${list.length} models from ${meta.label}`)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not load models') }
    finally { setLoadingModels(false) }
  }

  const test = async () => {
    setTesting(true)
    try { await testConnection(); toast.success(`Connected to ${meta.label}`) }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Connection failed') }
    finally { setTesting(false) }
  }

  return (
    <section className="rounded-xl border border-border bg-surface">
      <header className="border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold">AI Assistant</h2>
        <p className="mt-0.5 text-xs text-muted">Bring your own key. Requests go straight from your browser to the provider — Inspectman has no server in between.</p>
      </header>
      <div className="divide-y divide-border/60">
        <Row title="Provider">
          <Select aria-label="AI provider" value={provider} onChange={(e) => setProvider(e.target.value as ProviderId)}>
            {PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.label}{p.free ? ' — free tier' : ''}</option>)}
          </Select>
        </Row>
        {provider === 'custom' && (
          <Row title="Base URL" hint={meta.note}>
            <Input aria-label="Base URL" className="w-72 font-mono text-xs" value={cfg.baseUrl ?? ''} onChange={(e) => setConfig(provider, { baseUrl: e.target.value })} placeholder="http://localhost:11434/v1" />
          </Row>
        )}
        {meta.free && <div className="px-4 py-2 text-xs text-success">Free tier: {meta.free}. Limits and models change — check the provider’s site.</div>}
        <Row title="API key" hint={meta.needsKey ? undefined : 'Optional for local servers.'}>
          <div className="flex items-center gap-2">
            <Input aria-label="API key" type="password" autoComplete="off" spellCheck={false} className="w-64 font-mono text-xs" value={cfg.apiKey} onChange={(e) => setConfig(provider, { apiKey: e.target.value })} placeholder={meta.keyPlaceholder} />
            {meta.keyUrl && <a href={meta.keyUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 whitespace-nowrap text-xs text-primary hover:underline">Get key<ExternalLink className="h-3 w-3" /></a>}
          </div>
        </Row>
        <Row title="Model" hint="Model lists change often — check the provider’s docs, or load the live list with your key.">
          <div className="flex flex-col items-start gap-1.5">
            <div className="flex items-center gap-2">
              <Input aria-label="Model" list={`models-${provider}`} className="w-64 font-mono text-xs" value={cfg.model} onChange={(e) => setConfig(provider, { model: e.target.value })} placeholder={meta.defaultModel} />
              <Button size="sm" onClick={loadModels} disabled={loadingModels || (meta.needsKey && !cfg.apiKey.trim())} title="Fetch the models available to your key">
                {loadingModels ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}Load models
              </Button>
            </div>
            <datalist id={`models-${provider}`}>{(fetched[provider] ?? meta.models).map((m) => <option key={m} value={m} />)}</datalist>
            <div className="flex items-center gap-3 text-xs">
              {fetched[provider] && <span className="text-success">{fetched[provider]!.length} models loaded — click the field to pick</span>}
              <a href={meta.modelsUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">{provider === 'custom' ? 'Ollama model library' : 'Browse models'}<ExternalLink className="h-3 w-3" /></a>
              {meta.limitsUrl && <a href={meta.limitsUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">Rate limits<ExternalLink className="h-3 w-3" /></a>}
            </div>
          </div>
        </Row>
        <Row title="Remember API keys on this device" hint={rememberKeys ? 'Stored unencrypted in this browser’s localStorage.' : 'Kept in memory only — you’ll re-enter keys after reloading.'}>
          <Switch label="Remember API keys" checked={rememberKeys} onChange={setRememberKeys} />
        </Row>
        <div className="flex flex-wrap items-center gap-3 px-4 py-3">
          <Button size="sm" onClick={test} disabled={testing || (meta.needsKey && !cfg.apiKey.trim())}>
            {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plug className="h-3.5 w-3.5" />}Test connection
          </Button>
          <p className="flex min-w-[240px] flex-1 items-start gap-1.5 text-xs text-muted">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
            Selected request data is sent to the provider you choose. Authorization, cookies and sensitive JSON fields are always masked first, regardless of the Privacy settings.
          </p>
        </div>
      </div>
    </section>
  )
}
