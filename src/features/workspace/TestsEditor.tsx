import { Plus, Trash2 } from 'lucide-react'
import { Button, IconButton } from '@/components/ui/Button'
import { Select } from '@/components/ui/Controls'
import { needsValue, newAssertion, newExtraction, OPS_FOR, OP_LABEL, SOURCE_LABEL } from '@/lib/client/assertions'
import type { Assertion, AssertSource, Extraction } from '@/types/workspace'

const cell = 'h-7 min-w-0 rounded-md border border-border bg-bg px-2 text-xs focus-visible:border-primary focus-visible:outline-none'
const SOURCES = Object.keys(SOURCE_LABEL) as AssertSource[]
const defaults = (source: AssertSource): Partial<Assertion> =>
  source === 'status' ? { op: 'equals', value: '200', target: '' }
  : source === 'time' ? { op: 'lt', value: '1000', target: '' }
  : source === 'size' ? { op: 'lt', value: '100000', target: '' }
  : source === 'header' ? { op: 'exists', value: '', target: 'Content-Type' }
  : source === 'body' ? { op: 'contains', value: '', target: '' }
  : { op: 'exists', value: '', target: '$.id' }

export function TestsEditor({ tests, extract, onTests, onExtract }: { tests: Assertion[]; extract: Extraction[]; onTests: (t: Assertion[]) => void; onExtract: (x: Extraction[]) => void }) {
  const patchT = (id: string, p: Partial<Assertion>) => onTests(tests.map((t) => (t.id === id ? { ...t, ...p } : t)))
  const patchX = (id: string, p: Partial<Extraction>) => onExtract(extract.map((x) => (x.id === id ? { ...x, ...p } : x)))
  return (
    <div className="space-y-6 p-3">
      <section aria-label="Tests">
        <h3 className="text-xs font-semibold">Tests</h3>
        <p className="mb-2 text-xs text-muted">Checks run after every send. Results appear in the response’s <span className="text-fg">Tests</span> tab and in the Collection Runner. Values accept {'{{variables}}'}.</p>
        <ul className="space-y-1.5">
          {tests.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-1.5">
              <input type="checkbox" checked={t.enabled} onChange={(e) => patchT(t.id, { enabled: e.target.checked })} aria-label="Enable test" className="h-3.5 w-3.5 accent-[rgb(var(--primary))]" />
              <Select aria-label="Check" value={t.source} className="h-7 text-xs" onChange={(e) => patchT(t.id, { source: e.target.value as AssertSource, ...defaults(e.target.value as AssertSource) })}>
                {SOURCES.map((s) => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}
              </Select>
              {(t.source === 'header' || t.source === 'jsonpath') && (
                <input aria-label={t.source === 'header' ? 'Header name' : 'JSONPath'} value={t.target} onChange={(e) => patchT(t.id, { target: e.target.value })} placeholder={t.source === 'header' ? 'Content-Type' : '$.data[0].id'} spellCheck={false} className={`${cell} w-40 font-mono`} />
              )}
              <Select aria-label="Condition" value={t.op} className="h-7 text-xs" onChange={(e) => patchT(t.id, { op: e.target.value as Assertion['op'] })}>
                {OPS_FOR[t.source].map((o) => <option key={o} value={o}>{OP_LABEL[o]}</option>)}
              </Select>
              {needsValue(t.op) && <input aria-label="Expected value" value={t.value} onChange={(e) => patchT(t.id, { value: e.target.value })} placeholder={t.source === 'status' ? '200 or 2xx' : 'value'} spellCheck={false} className={`${cell} w-40 flex-1 font-mono`} />}
              <IconButton label="Remove test" tipSide="left" className="h-6 w-6" onClick={() => onTests(tests.filter((x) => x.id !== t.id))}><Trash2 className="h-3 w-3" /></IconButton>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <Button size="sm" onClick={() => onTests([...tests, newAssertion()])}><Plus className="h-3.5 w-3.5" />Add test</Button>
          <span className="text-2xs text-muted">Quick add:</span>
          <Button size="sm" variant="ghost" onClick={() => onTests([...tests, newAssertion({ source: 'status', op: 'equals', value: '2xx' })])}>Status is 2xx</Button>
          <Button size="sm" variant="ghost" onClick={() => onTests([...tests, newAssertion({ source: 'time', op: 'lt', value: '1000' })])}>Time &lt; 1s</Button>
          <Button size="sm" variant="ghost" onClick={() => onTests([...tests, newAssertion({ source: 'header', target: 'Content-Type', op: 'contains', value: 'json' })])}>JSON response</Button>
        </div>
      </section>

      <section aria-label="Save to variables">
        <h3 className="text-xs font-semibold">Save response values to variables</h3>
        <p className="mb-2 text-xs text-muted">Pull a value out of the response (e.g. a login token) so later requests can use it as <span className="mono">{'{{name}}'}</span>.</p>
        <ul className="space-y-1.5">
          {extract.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center gap-1.5">
              <input type="checkbox" checked={x.enabled} onChange={(e) => patchX(x.id, { enabled: e.target.checked })} aria-label="Enable extraction" className="h-3.5 w-3.5 accent-[rgb(var(--primary))]" />
              <Select aria-label="Take from" value={x.source} className="h-7 text-xs" onChange={(e) => patchX(x.id, { source: e.target.value as Extraction['source'] })}>
                <option value="jsonpath">JSON value</option><option value="header">Header</option><option value="status">Status code</option><option value="body">Whole body</option>
              </Select>
              {(x.source === 'jsonpath' || x.source === 'header') && <input aria-label="Path or header" value={x.target} onChange={(e) => patchX(x.id, { target: e.target.value })} placeholder={x.source === 'header' ? 'Set-Cookie' : '$.accessToken'} spellCheck={false} className={`${cell} w-40 font-mono`} />}
              <span className="text-xs text-muted">→</span>
              <input aria-label="Variable name" value={x.variable} onChange={(e) => patchX(x.id, { variable: e.target.value })} placeholder="token" spellCheck={false} className={`${cell} w-32 font-mono`} />
              <Select aria-label="Scope" value={x.scope} className="h-7 text-xs" onChange={(e) => patchX(x.id, { scope: e.target.value as Extraction['scope'] })}>
                <option value="environment">Environment</option><option value="collection">Collection</option>
              </Select>
              <IconButton label="Remove" tipSide="left" className="h-6 w-6" onClick={() => onExtract(extract.filter((v) => v.id !== x.id))}><Trash2 className="h-3 w-3" /></IconButton>
            </li>
          ))}
        </ul>
        <Button size="sm" className="mt-2" onClick={() => onExtract([...extract, newExtraction()])}><Plus className="h-3.5 w-3.5" />Add variable</Button>
        <p className="mt-2 text-2xs text-muted">Environment scope needs an active environment; otherwise nothing is saved.</p>
      </section>
    </div>
  )
}
