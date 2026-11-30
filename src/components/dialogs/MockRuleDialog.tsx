import { useMemo, useState } from 'react'
import { Plus, Sparkles, Trash2 } from 'lucide-react'
import { Button, IconButton } from '@/components/ui/Button'
import { Field, Input, Select, Switch, Textarea } from '@/components/ui/Controls'
import { Dialog } from '@/components/ui/Dialog'
import { useCapturedRequests } from '@/hooks/use-requests'
import { statusTextFor } from '@/data/mock-requests'
import { ruleMatches } from '@/lib/match'
import { ruleFromRequest } from '@/lib/mock-from-request'
import { tryParseJson } from '@/lib/formatting'
import type { MockRule, MockRuleInput } from '@/types/mock'
import type { Header } from '@/types/request'

const STATUSES = [200, 201, 202, 204, 301, 302, 304, 400, 401, 403, 404, 409, 422, 429, 500, 502, 503, 504]
const EMPTY: MockRuleInput = { name: '', method: 'GET', urlPattern: '', status: 200, enabled: true, headers: [{ name: 'Content-Type', value: 'application/json' }], body: '{\n  \n}' }

interface Errors { name?: string; urlPattern?: string; body?: string; headers?: string }

function RuleForm({ rule, initial, onSave }: { rule?: MockRule; initial?: MockRuleInput; onSave: (v: MockRuleInput) => void }) {
  const [v, setV] = useState<MockRuleInput>(initial && !rule ? initial : rule ? { name: rule.name, method: rule.method, urlPattern: rule.urlPattern, status: rule.status, enabled: rule.enabled, headers: rule.headers, body: rule.body } : EMPTY)
  const [errors, setErrors] = useState<Errors>({})
  const captured = useCapturedRequests()
  const patch = <K extends keyof MockRuleInput>(k: K, val: MockRuleInput[K]) => setV((s) => ({ ...s, [k]: val }))
  const matches = useMemo(
    () => (v.urlPattern.trim() ? captured.filter((r) => ruleMatches({ ...v, id: '', updatedAt: 0, enabled: true }, r)).length : 0),
    [v, captured],
  )

  const setHeader = (i: number, h: Partial<Header>) => patch('headers', v.headers.map((x, j) => (j === i ? { ...x, ...h } : x)))

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const next: Errors = {}
    if (!v.name.trim()) next.name = 'Give the rule a name.'
    if (!v.urlPattern.trim()) next.urlPattern = 'A URL pattern is required, e.g. /api/v1/users*'
    const ct = v.headers.find((h) => h.name.toLowerCase() === 'content-type')?.value ?? 'application/json'
    if (ct.includes('json') && v.body.trim() && !tryParseJson(v.body).ok) next.body = 'Response body is not valid JSON (change Content-Type to save other formats).'
    if (v.headers.some((h) => !h.name.trim() && h.value.trim())) next.headers = 'Header names cannot be empty.'
    setErrors(next)
    if (Object.keys(next).length) return
    onSave({ ...v, name: v.name.trim(), urlPattern: v.urlPattern.trim(), headers: v.headers.filter((h) => h.name.trim()) })
  }

  const format = () => {
    const r = tryParseJson(v.body)
    if (r.ok) { patch('body', JSON.stringify(r.value, null, 2)); setErrors((e) => ({ ...e, body: undefined })) }
    else setErrors((e) => ({ ...e, body: 'Cannot format — body is not valid JSON.' }))
  }

  return (
    <form id="mock-rule-form" onSubmit={submit} noValidate className="space-y-4">
      {!rule && captured.length > 0 && (
        <Field label="Start from a request" hint="Copies method, URL, status, headers and body from a request in your history.">{(id) => (
          <Select id={id} className="w-full" value="" onChange={(e) => { const r = captured.find((x) => x.id === e.target.value); if (r) { setV(ruleFromRequest(r)); setErrors({}) } }}>
            <option value="">Choose a request…</option>
            {[...captured].reverse().map((r) => <option key={r.id} value={r.id}>{r.method} {r.path.split('?')[0]} · {r.status}</option>)}
          </Select>
        )}</Field>
      )}
      <Field label="Rule name" error={errors.name}>{(id) => <Input id={id} autoFocus value={v.name} onChange={(e) => patch('name', e.target.value)} placeholder="e.g. Orders — empty list" aria-invalid={!!errors.name} />}</Field>
      <div className="grid gap-4 sm:grid-cols-[130px_1fr]">
        <Field label="Method">{(id) => (
          <Select id={id} className="w-full" value={v.method} onChange={(e) => patch('method', e.target.value as MockRuleInput['method'])}>
            {['ANY', 'GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => <option key={m}>{m}</option>)}
          </Select>
        )}</Field>
        <Field label="URL pattern" error={errors.urlPattern}
          hint={v.urlPattern.trim() ? `Matches ${matches} captured request${matches === 1 ? '' : 's'}. Use * as a wildcard; start with / to match the path only.` : 'Use * as a wildcard; start with / to match the path only.'}>
          {(id) => <Input id={id} className="font-mono text-xs" value={v.urlPattern} onChange={(e) => patch('urlPattern', e.target.value)} placeholder="/api/v1/orders*" aria-invalid={!!errors.urlPattern} />}
        </Field>
      </div>
      <Field label="Response status">{(id) => (
        <Select id={id} value={v.status} onChange={(e) => patch('status', Number(e.target.value))}>
          {STATUSES.map((s) => <option key={s} value={s}>{s} {statusTextFor(s)}</option>)}
        </Select>
      )}</Field>

      <fieldset className="space-y-1.5">
        <legend className="mb-1.5 text-xs font-medium">Response headers</legend>
        {v.headers.map((h, i) => (
          <div key={i} className="flex gap-2">
            <Input aria-label={`Header ${i + 1} name`} className="font-mono text-xs" placeholder="Name" value={h.name} onChange={(e) => setHeader(i, { name: e.target.value })} />
            <Input aria-label={`Header ${i + 1} value`} className="font-mono text-xs" placeholder="Value" value={h.value} onChange={(e) => setHeader(i, { value: e.target.value })} />
            <IconButton label="Remove header" tipSide="left" className="h-8 w-8" onClick={() => patch('headers', v.headers.filter((_, j) => j !== i))}><Trash2 className="h-3.5 w-3.5" /></IconButton>
          </div>
        ))}
        {errors.headers && <p role="alert" className="text-xs text-danger">{errors.headers}</p>}
        <Button size="sm" variant="ghost" onClick={() => patch('headers', [...v.headers, { name: '', value: '' }])}><Plus className="h-3.5 w-3.5" />Add header</Button>
      </fieldset>

      <Field label="Response body (JSON)" error={errors.body}>{(id) => (
        <div className="space-y-1.5">
          <Textarea id={id} rows={9} spellCheck={false} value={v.body} onChange={(e) => patch('body', e.target.value)} aria-invalid={!!errors.body} />
          <Button size="sm" variant="ghost" onClick={format}><Sparkles className="h-3.5 w-3.5" />Format JSON</Button>
        </div>
      )}</Field>

      <div className="flex items-center justify-between rounded-lg border border-border bg-bg px-3 py-2">
        <div><p className="text-xs font-medium">Enabled</p><p className="text-2xs text-muted">Disabled rules are kept but never applied.</p></div>
        <Switch label="Enable rule" checked={v.enabled} onChange={(c) => patch('enabled', c)} />
      </div>
      <button type="submit" hidden />
    </form>
  )
}

export function MockRuleDialog({ open, rule, initial, onClose, onSave }: { open: boolean; rule?: MockRule; initial?: MockRuleInput; onClose: () => void; onSave: (v: MockRuleInput) => void }) {
  return (
    <Dialog open={open} onClose={onClose} title={rule ? 'Edit mock rule' : 'New mock rule'}
      description="When enabled, matching requests sent from the Workspace get this response locally."
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" type="submit" form="mock-rule-form">{rule ? 'Save changes' : 'Create rule'}</Button></>}>
      <RuleForm key={rule?.id ?? `new-${initial?.name ?? ''}`} rule={rule} initial={initial} onSave={onSave} />
    </Dialog>
  )
}
