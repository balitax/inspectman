import { useRef, useState } from 'react'
import { ShieldCheck, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Segmented } from '@/components/ui/Controls'

const PRE_SNIPPETS: [string, string][] = [
  ['Set variable', "pm.environment.set('myVar', 'value');"],
  ['Timestamp', "pm.environment.set('ts', Date.now());"],
  ['Add header', "pm.request.headers.upsert({ key: 'X-Request-Time', value: new Date().toISOString() });"],
  ['Base64 auth', "const creds = btoa(pm.environment.get('user') + ':' + pm.environment.get('pass'));\npm.request.headers.upsert({ key: 'Authorization', value: 'Basic ' + creds });"],
  ['Set next request', "pm.setNextRequest('Request name');"],
]
const POST_SNIPPETS: [string, string][] = [
  ['Status is 200', "pm.test('Status code is 200', () => {\n  pm.response.to.have.status(200);\n});"],
  ['Time < 500ms', "pm.test('Response time is under 500ms', () => {\n  pm.expect(pm.response.responseTime).to.be.below(500);\n});"],
  ['JSON value', "const json = pm.response.json();\npm.test('Has an id', () => {\n  pm.expect(json).to.have.property('id');\n});"],
  ['Body contains', "pm.test('Body contains text', () => {\n  pm.expect(pm.response.text()).to.include('success');\n});"],
  ['Save token', "const token = pm.response.json().token;\npm.environment.set('token', token);"],
  ['Header present', "pm.test('Has Content-Type', () => {\n  pm.response.to.have.header('Content-Type');\n});"],
]

export function ScriptsEditor({ pre, test, onPre, onTest, collectionScriptsOff, hasCollectionScripts }: {
  pre: string; test: string; onPre: (v: string) => void; onTest: (v: string) => void; collectionScriptsOff: boolean; hasCollectionScripts: boolean
}) {
  const [which, setWhich] = useState<'pre' | 'test'>('pre')
  const area = useRef<HTMLTextAreaElement>(null)
  const value = which === 'pre' ? pre : test
  const set = which === 'pre' ? onPre : onTest
  const snippets = which === 'pre' ? PRE_SNIPPETS : POST_SNIPPETS
  const insert = (code: string) => { set(value.trim() ? `${value.replace(/\s+$/, '')}\n\n${code}\n` : `${code}\n`); setTimeout(() => area.current?.focus(), 0) }

  return (
    <div className="space-y-3 p-3">
      {collectionScriptsOff && (
        <p role="alert" className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 p-2.5 text-xs"><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" />Scripts are turned off for this request’s collection (it was imported with scripts). Review them and enable under the collection’s <span className="font-medium">⋯ → Settings</span>; until then these scripts won’t run.</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Segmented label="Script type" value={which} onChange={setWhich} options={[
          { value: 'pre', label: <>Pre-request{pre.trim() && <span className="ml-1 h-1.5 w-1.5 rounded-full bg-primary" />}</> },
          { value: 'test', label: <>Post-response{test.trim() && <span className="ml-1 h-1.5 w-1.5 rounded-full bg-primary" />}</> },
        ]} />
        <span className="text-2xs text-muted">{which === 'pre' ? 'Runs before the request is sent.' : 'Runs after the response arrives — use pm.test() and pm.expect().'}</span>
      </div>
      <textarea ref={area} aria-label={which === 'pre' ? 'Pre-request script' : 'Post-response script'} value={value} onChange={(e) => set(e.target.value)} rows={14} spellCheck={false} autoCapitalize="off" autoCorrect="off"
        placeholder={which === 'pre' ? "// e.g. pm.environment.set('timestamp', Date.now());" : "pm.test('Status code is 200', () => {\n  pm.response.to.have.status(200);\n});"}
        className="w-full resize-y rounded-lg border border-border bg-bg p-2.5 font-mono text-xs leading-5 placeholder:text-muted/60 focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30" />
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-2xs text-muted">Snippets:</span>
        {snippets.map(([label, code]) => <Button key={label} size="sm" variant="ghost" onClick={() => insert(code)}>{label}</Button>)}
      </div>
      {hasCollectionScripts && <p className="text-2xs text-muted">This collection also has its own {which === 'pre' ? 'pre-request' : 'post-response'} script that runs first (see collection Settings).</p>}
      <p className="flex items-start gap-1.5 text-2xs text-muted"><ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />Scripts run in an isolated sandbox (a Web Worker with QuickJS): no direct network, DOM or timers, stopped after 3 seconds of CPU time. <span className="mono">pm.sendRequest</span> is the only way out and goes through Inspectman, so every call shows up in the Console. Available: <span className="mono">pm.environment / collectionVariables / globals / variables, pm.request, pm.response, pm.test, pm.expect, pm.sendRequest, console.log, atob/btoa</span>, and <span className="mono">_ (lodash), CryptoJS, moment, require('chai' | 'uuid')</span>.</p>
    </div>
  )
}
