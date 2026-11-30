import { useMemo, useState } from 'react'
import { Braces, Loader2, Save, Send, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { METHOD_TEXT } from '@/components/ui/Badges'
import { Field, Input, Segmented, Select, Textarea } from '@/components/ui/Controls'
import { Tabs, type TabDef } from '@/components/ui/Tabs'
import { useCopy } from '@/hooks/use-copy'
import { useActiveVars } from '@/hooks/use-vars'
import { buildResolved, paramsFromUrl, withParams } from '@/lib/client/build'
import { draftToCurl } from '@/lib/client/curl'
import { unresolvedVars } from '@/lib/client/vars'
import { tryParseJson } from '@/lib/formatting'
import { cn } from '@/lib/utils'
import { toast } from '@/stores/toast-store'
import { useWorkspaceStore } from '@/stores/workspace-store'
import type { HttpMethod } from '@/types/request'
import type { AuthType, BodyType, Tab } from '@/types/workspace'
import { KeyValueEditor } from './KeyValueEditor'

type Section = 'params' | 'headers' | 'body' | 'auth'
const METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']
const HEADER_NAMES = ['Accept', 'Accept-Language', 'Authorization', 'Cache-Control', 'Content-Type', 'If-None-Match', 'Origin', 'X-API-Key', 'X-Request-ID']

const count = (n: number) => (n > 0 ? <span className="rounded bg-elevated px-1 text-2xs text-muted">{n}</span> : null)

export function RequestBuilder({ tab, sending, onSend, onSave }: { tab: Tab; sending: boolean; onSend: () => void; onSave: () => void }) {
  const d = tab.draft
  const update = useWorkspaceStore((s) => s.updateDraft)
  const cancel = useWorkspaceStore((s) => s.cancel)
  const vars = useActiveVars()
  const [section, setSection] = useState<Section>('params')
  const copy = useCopy()
  const patch = (p: Parameters<typeof update>[1]) => update(d.id, p)

  const missing = useMemo(() => unresolvedVars(d.url, vars), [d.url, vars])
  const hasVars = d.url.includes('{{')
  const resolvedUrl = useMemo(() => { try { return buildResolved(d, vars).url } catch { return '' } }, [d, vars])

  const tabs: TabDef<Section>[] = [
    { id: 'params', label: 'Params', badge: count(d.params.filter((p) => p.enabled && p.key).length) },
    { id: 'headers', label: 'Headers', badge: count(d.headers.filter((h) => h.enabled && h.key).length) },
    { id: 'body', label: 'Body', badge: d.bodyType !== 'none' ? <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-label="has body" /> : null },
    { id: 'auth', label: 'Auth', badge: d.auth.type !== 'none' ? <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-label="auth configured" /> : null },
  ]

  const copyCurl = () => {
    const curl = draftToCurl(d, vars)
    if (!curl) return toast.error('Enter a URL first')
    void copy(curl, missing.length ? 'cURL copied — some {{variables}} are unresolved' : 'cURL command copied')
  }

  const bodyJsonError = d.bodyType === 'json' && d.body.trim() && !d.body.includes('{{') && !tryParseJson(d.body).ok

  return (
    <div className="flex h-full min-h-0 flex-col">
      <form className="flex flex-wrap items-center gap-2 p-3" onSubmit={(e) => { e.preventDefault(); onSend() }}>
        <Input aria-label="Request name" value={d.name} onChange={(e) => patch({ name: e.target.value })} placeholder="Untitled request" className="h-7 max-w-[260px] border-transparent bg-transparent px-1 text-sm font-medium hover:border-border" />
        <div className="ml-auto flex items-center gap-1">
          <Button size="sm" variant="ghost" onClick={copyCurl} title="Copy this request as a cURL command (variables resolved)"><Braces className="h-3.5 w-3.5" />Copy cURL</Button>
          <Button size="sm" onClick={onSave}><Save className="h-3.5 w-3.5" />Save</Button>
        </div>
        <div className="flex w-full min-w-0 items-stretch gap-0">
          <Select aria-label="HTTP method" value={d.method} onChange={(e) => patch({ method: e.target.value as HttpMethod })}
            className={cn('h-9 rounded-r-none border-r-0 font-mono text-xs font-semibold', METHOD_TEXT[d.method])}>
            {METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
          </Select>
          <input aria-label="Request URL" value={d.url} spellCheck={false} autoComplete="off"
            onChange={(e) => patch({ url: e.target.value, params: paramsFromUrl(e.target.value, d.params) })}
            placeholder="https://api.example.com/v1/users  or  {{baseUrl}}/users"
            className="h-9 min-w-0 flex-1 border border-border bg-bg px-3 font-mono text-xs placeholder:text-muted/60 hover:border-muted/40 focus-visible:z-10 focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30" />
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
            <Segmented label="Body type" value={d.bodyType} onChange={(bodyType: BodyType) => patch({ bodyType })} options={[
              { value: 'none', label: 'None' }, { value: 'json', label: 'JSON' }, { value: 'text', label: 'Text' }, { value: 'urlencoded', label: 'x-www-form-urlencoded' },
            ]} />
            {d.method === 'GET' && d.bodyType !== 'none' && <p className="text-xs text-warning">GET requests can’t carry a body in browsers — it won’t be sent.</p>}
            {(d.bodyType === 'json' || d.bodyType === 'text') && (
              <div className="space-y-1.5">
                <Textarea aria-label="Request body" rows={10} spellCheck={false} value={d.body} onChange={(e) => patch({ body: e.target.value })} placeholder={d.bodyType === 'json' ? '{\n  "name": "value"\n}' : 'Raw text'} aria-invalid={!!bodyJsonError} />
                <div className="flex items-center gap-2">
                  {d.bodyType === 'json' && <Button size="sm" variant="ghost" onClick={() => { const r = tryParseJson(d.body); if (r.ok) patch({ body: JSON.stringify(r.value, null, 2) }) }}>Format JSON</Button>}
                  {bodyJsonError && <span role="alert" className="text-xs text-danger">Invalid JSON</span>}
                </div>
              </div>
            )}
            {d.bodyType === 'urlencoded' && <div className="-mx-3"><KeyValueEditor label="Form fields" rows={d.form} onChange={(form) => patch({ form })} /></div>}
            {d.bodyType === 'none' && <p className="text-xs text-muted">This request has no body.</p>}
          </div>
        )}
        {section === 'auth' && (
          <div className="max-w-lg space-y-3 p-3">
            <Field label="Type">{(id) => (
              <Select id={id} value={d.auth.type} onChange={(e) => patch({ auth: { ...d.auth, type: e.target.value as AuthType } })}>
                <option value="none">No auth</option><option value="bearer">Bearer token</option><option value="basic">Basic auth</option><option value="apikey">API key (header)</option>
              </Select>
            )}</Field>
            {d.auth.type === 'bearer' && <Field label="Token">{(id) => <Input id={id} className="font-mono text-xs" value={d.auth.token} onChange={(e) => patch({ auth: { ...d.auth, token: e.target.value } })} placeholder="{{token}}" />}</Field>}
            {d.auth.type === 'basic' && (<>
              <Field label="Username">{(id) => <Input id={id} value={d.auth.username} onChange={(e) => patch({ auth: { ...d.auth, username: e.target.value } })} />}</Field>
              <Field label="Password">{(id) => <Input id={id} type="password" value={d.auth.password} onChange={(e) => patch({ auth: { ...d.auth, password: e.target.value } })} />}</Field>
            </>)}
            {d.auth.type === 'apikey' && (<>
              <Field label="Header name">{(id) => <Input id={id} className="font-mono text-xs" value={d.auth.keyName} onChange={(e) => patch({ auth: { ...d.auth, keyName: e.target.value } })} />}</Field>
              <Field label="Value">{(id) => <Input id={id} className="font-mono text-xs" value={d.auth.keyValue} onChange={(e) => patch({ auth: { ...d.auth, keyValue: e.target.value } })} placeholder="{{apiKey}}" />}</Field>
            </>)}
            {d.auth.type !== 'none' && <p className="text-xs text-muted">Added as a header when sending. Use {'{{variables}}'} to keep secrets out of saved requests.</p>}
          </div>
        )}
      </div>
    </div>
  )
}
