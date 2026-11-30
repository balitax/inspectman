import { useMemo, useState } from 'react'
import { Braces, Code2, Loader2, Save, Send, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { METHOD_TEXT } from '@/components/ui/Badges'
import { Field, Input, Segmented, Select, Textarea } from '@/components/ui/Controls'
import { Tabs, type TabDef } from '@/components/ui/Tabs'
import { VarInput } from '@/components/ui/VarInput'
import { useCopy } from '@/hooks/use-copy'
import { useRequestContext } from '@/hooks/use-vars'
import { buildResolved, paramsFromUrl, withParams } from '@/lib/client/build'
import { draftToCurl } from '@/lib/client/curl'
import { looksLikeCurl, parseCurl } from '@/lib/client/curl-import'
import { CodeDialog } from './CodeDialog'
import { unresolvedVars } from '@/lib/client/vars'
import { tryParseJson } from '@/lib/formatting'
import { cn } from '@/lib/utils'
import { useSettingsStore } from '@/stores/settings-store'
import { toast } from '@/stores/toast-store'
import { useWorkspaceStore } from '@/stores/workspace-store'
import type { HttpMethod } from '@/types/request'
import type { BodyType, Tab } from '@/types/workspace'
import { AuthEditor } from './AuthEditor'
import { ScriptsEditor } from './ScriptsEditor'
import { TestsEditor } from './TestsEditor'
import { FormDataEditor } from './FormDataEditor'
import { KeyValueEditor } from './KeyValueEditor'

type Section = 'params' | 'headers' | 'body' | 'auth' | 'scripts' | 'tests' | 'docs' | 'settings'
const METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']
const HEADER_NAMES = ['Accept', 'Accept-Language', 'Authorization', 'Cache-Control', 'Content-Type', 'If-None-Match', 'Origin', 'X-API-Key', 'X-Request-ID']

const RAW_CT: Record<string, string> = { json: 'application/json', text: 'text/plain', xml: 'application/xml', html: 'text/html' }
const count = (n: number) => (n > 0 ? <span className="rounded bg-elevated px-1 text-2xs text-muted">{n}</span> : null)

export function RequestBuilder({ tab, sending, onSend, onSave }: { tab: Tab; sending: boolean; onSend: () => void; onSave: () => void }) {
  const d = tab.draft
  const update = useWorkspaceStore((s) => s.updateDraft)
  const cancel = useWorkspaceStore((s) => s.cancel)
  const { vars, auth: inheritedAuth } = useRequestContext(tab.collectionId)
  const [codeOpen, setCodeOpen] = useState(false)
  const defaultTimeout = useSettingsStore((s) => s.defaultTimeoutMs)
  const collection = useWorkspaceStore((s) => s.collections.find((c) => c.id === tab.collectionId))
  const [section, setSection] = useState<Section>('params')
  const copy = useCopy()
  const patch = (p: Parameters<typeof update>[1]) => update(d.id, p)

  const missing = useMemo(() => unresolvedVars(d.url, vars), [d.url, vars])
  const hasVars = d.url.includes('{{')
  const resolvedUrl = useMemo(() => { try { return buildResolved(d, vars, inheritedAuth).url } catch { return '' } }, [d, vars])

  const tabs: TabDef<Section>[] = [
    { id: 'params', label: 'Params', badge: count(d.params.filter((p) => p.enabled && p.key).length) },
    { id: 'headers', label: 'Headers', badge: count(d.headers.filter((h) => h.enabled && h.key).length) },
    { id: 'body', label: 'Body', badge: d.bodyType !== 'none' ? <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-label="has body" /> : null },
    { id: 'scripts', label: 'Scripts', badge: (d.preScript?.trim() || d.testScript?.trim()) ? <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-label="has scripts" /> : null },
    { id: 'tests', label: 'Tests', badge: count((d.tests ?? []).filter((t) => t.enabled).length + (d.extract ?? []).filter((x) => x.enabled).length) },
    { id: 'docs', label: 'Docs', badge: d.description?.trim() ? <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-label="has description" /> : null },
    { id: 'settings', label: 'Settings', badge: d.settings?.timeoutMs ? <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-label="custom settings" /> : null },
    { id: 'auth', label: 'Auth', badge: d.auth.type !== 'none' && d.auth.type !== 'inherit' ? <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-label="auth configured" /> : null },
  ]

  const copyCurl = () => {
    const curl = draftToCurl(d, vars, inheritedAuth)
    if (!curl) return toast.error('Enter a URL first')
    void copy(curl, missing.length ? 'cURL copied — some {{variables}} are unresolved' : 'cURL command copied')
  }

  const safeResolve = () => { try { return buildResolved(d, vars, inheritedAuth) } catch { return null } }
  const isRaw = d.bodyType in RAW_CT
  const bodyGroup = isRaw ? 'raw' : d.bodyType
  const bodyJsonError = d.bodyType === 'json' && d.body.trim() && !d.body.includes('{{') && !tryParseJson(d.body).ok

  return (
    <div className="flex h-full min-h-0 flex-col">
      <form className="flex flex-wrap items-center gap-2 p-3" onSubmit={(e) => { e.preventDefault(); onSend() }}>
        <Input aria-label="Request name" value={d.name} onChange={(e) => patch({ name: e.target.value })} placeholder="Untitled request" className="h-7 max-w-[260px] border-transparent bg-transparent px-1 text-sm font-medium hover:border-border" />
        <div className="ml-auto flex items-center gap-1">
          <Button size="sm" variant="ghost" onClick={() => setCodeOpen(true)} title="Generate code (fetch, axios, Python, Go, PHP, Swift, Kotlin…)"><Code2 className="h-3.5 w-3.5" />Code</Button>
          <Button size="sm" variant="ghost" onClick={copyCurl} title="Copy this request as a cURL command (variables resolved)"><Braces className="h-3.5 w-3.5" />Copy cURL</Button>
          <Button size="sm" onClick={onSave}><Save className="h-3.5 w-3.5" />Save</Button>
        </div>
        <div className="flex w-full min-w-0 items-stretch gap-0">
          <Select aria-label="HTTP method" value={d.method} onChange={(e) => patch({ method: e.target.value as HttpMethod })}
            className={cn('h-9 rounded-r-none border-r-0 font-mono text-xs font-semibold', METHOD_TEXT[d.method])}>
            {METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
          </Select>
          <VarInput aria-label="Request URL" value={d.url} vars={vars} spellCheck={false} autoComplete="off"
            onPaste={(e) => {
              const text = e.clipboardData.getData('text')
              if (!looksLikeCurl(text)) return
              e.preventDefault()
              try {
                const imp = parseCurl(text)
                patch({ method: imp.method, url: imp.url, params: imp.params, headers: imp.headers, bodyType: imp.bodyType, body: imp.body, form: imp.form, multipart: imp.multipart, auth: imp.auth, name: d.name || imp.name })
                toast.success('Imported from cURL')
              } catch (err) { toast.error(err instanceof Error ? err.message : 'Could not parse cURL') }
            }}
            onChange={(e) => patch({ url: e.target.value, params: paramsFromUrl(e.target.value, d.params) })}
            placeholder="https://api.example.com/v1/users  or  {{baseUrl}}/users"
            box="h-9 px-3" className="border-border bg-bg placeholder:text-muted/60 hover:border-muted/40 focus-visible:z-10 focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30" />
          {sending ? (
            <Button variant="secondary" className="h-9 rounded-l-none" onClick={() => cancel(d.id)}><Loader2 className="h-3.5 w-3.5 animate-spin" />Cancel<X className="h-3.5 w-3.5" /></Button>
          ) : (
            <Button type="submit" variant="primary" className="h-9 rounded-l-none px-4" title="Send (Ctrl/⌘ Enter)"><Send className="h-3.5 w-3.5" />Send</Button>
          )}
        </div>
        {hasVars && (
          <p className="w-full truncate text-2xs text-muted" title={resolvedUrl}>
            {missing.length ? <span className="text-warning">Unresolved: {missing.map((m) => `{{${m}}}`).join(', ')} · </span> : null}
            → <span className="mono">{resolvedUrl}</span>
          </p>
        )}
      </form>

      <div className="shrink-0 border-b border-border px-2"><Tabs tabs={tabs} value={section} onChange={setSection} label="Request sections" idPrefix="builder" /></div>
      <div role="tabpanel" id={`builder-panel-${section}`} aria-labelledby={`builder-tab-${section}`} className="min-h-0 flex-1 overflow-auto">
        {section === 'params' && <KeyValueEditor label="Query params" rows={d.params} onChange={(params) => patch({ params, url: withParams(d.url, params) })} />}
        {section === 'headers' && (
          <>
            <KeyValueEditor label="Headers" rows={d.headers} onChange={(headers) => patch({ headers })} keyListId="common-headers" />
            <datalist id="common-headers">{HEADER_NAMES.map((h) => <option key={h} value={h} />)}</datalist>
            <p className="px-3 py-2 text-2xs text-muted">Browsers silently drop forbidden headers such as Cookie, Host and User-Agent.</p>
          </>
        )}
        {section === 'body' && (
          <div className="space-y-3 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Segmented label="Body type" value={bodyGroup} onChange={(g) => patch({ bodyType: g === 'raw' ? (isRaw ? d.bodyType : 'json') : (g as BodyType) })} options={[
                { value: 'none', label: 'None' }, { value: 'formdata', label: 'form-data' }, { value: 'urlencoded', label: 'x-www-form-urlencoded' }, { value: 'raw', label: 'raw' },
              ]} />
              {isRaw && (
                <Select aria-label="Raw body format" value={d.bodyType} onChange={(e) => patch({ bodyType: e.target.value as BodyType })} className="h-7 text-xs">
                  <option value="json">JSON</option><option value="text">Text</option><option value="xml">XML</option><option value="html">HTML</option>
                </Select>
              )}
            </div>
            {d.method === 'GET' && d.bodyType !== 'none' && <p className="text-xs text-warning">GET requests can’t carry a body in browsers — it won’t be sent.</p>}
            {isRaw && (
              <div className="space-y-1.5">
                <Textarea aria-label="Request body" rows={10} spellCheck={false} value={d.body} onChange={(e) => patch({ body: e.target.value })} placeholder={d.bodyType === 'json' ? '{\n  "name": "value"\n}' : d.bodyType === 'xml' ? '<root>\n  <name>value</name>\n</root>' : 'Raw text'} aria-invalid={!!bodyJsonError} />
                <div className="flex items-center gap-2">
                  {d.bodyType === 'json' && <Button size="sm" variant="ghost" onClick={() => { const r = tryParseJson(d.body); if (r.ok) patch({ body: JSON.stringify(r.value, null, 2) }) }}>Format JSON</Button>}
                  {bodyJsonError && <span role="alert" className="text-xs text-danger">Invalid JSON</span>}
                  <span className="ml-auto text-2xs text-muted">Content-Type: {RAW_CT[d.bodyType]} (unless you set the header yourself)</span>
                </div>
              </div>
            )}
            {d.bodyType === 'urlencoded' && <div className="-mx-3"><KeyValueEditor label="Form fields" rows={d.form} onChange={(form) => patch({ form })} /></div>}
            {d.bodyType === 'formdata' && <div className="-mx-3"><FormDataEditor rows={d.multipart ?? []} onChange={(multipart) => patch({ multipart })} /><p className="px-3 pt-2 text-2xs text-muted">Sent as multipart/form-data. Selected files stay in memory only — re-select them after reloading the app.</p></div>}
            {d.bodyType === 'none' && <p className="text-xs text-muted">This request has no body.</p>}
          </div>
        )}
        {section === 'scripts' && <ScriptsEditor pre={d.preScript ?? ''} test={d.testScript ?? ''} onPre={(preScript) => patch({ preScript })} onTest={(testScript) => patch({ testScript })} collectionScriptsOff={collection?.scriptsEnabled === false && !!(d.preScript?.trim() || d.testScript?.trim() || collection.preScript?.trim() || collection.testScript?.trim())} hasCollectionScripts={!!(collection?.preScript?.trim() || collection?.testScript?.trim())} />}
        {section === 'tests' && <TestsEditor tests={d.tests ?? []} extract={d.extract ?? []} onTests={(tests) => patch({ tests })} onExtract={(extract) => patch({ extract })} />}
        {section === 'docs' && (
          <div className="space-y-2 p-3">
            <Field label="Description" hint="Markdown. Shown in generated docs (Markdown, HTML, Swagger/OpenAPI) and exported to Postman.">
              {(id) => <Textarea id={id} rows={8} value={d.description ?? ''} onChange={(e) => patch({ description: e.target.value })} placeholder="What does this endpoint do? Mention required headers, error cases, rate limits…" />}
            </Field>
          </div>
        )}
        {section === 'settings' && (
          <div className="max-w-md space-y-3 p-3">
            <Field label="Request timeout (ms)" hint={`0 uses the default from Settings (${defaultTimeout ? `${defaultTimeout} ms` : 'no timeout'}). The request is aborted and reported as timed out when exceeded.`}>
              {(id) => <Input id={id} type="number" min={0} step={500} value={d.settings?.timeoutMs ?? 0} onChange={(e) => patch({ settings: { ...d.settings, timeoutMs: Math.max(0, Number(e.target.value) || 0) } })} className="w-40 tabular-nums" />}
            </Field>
            <p className="text-2xs text-muted">Redirects are always followed — browsers don’t expose the redirect response itself.</p>
          </div>
        )}
        {section === 'auth' && <div className="p-3"><AuthEditor auth={d.auth} allowInherit={!!tab.collectionId} vars={vars} onChange={(auth) => patch({ auth })} /></div>}
      </div>
      <CodeDialog open={codeOpen} onClose={() => setCodeOpen(false)} resolved={codeOpen ? safeResolve() : null} />
    </div>
  )
}
