import { useEffect, useState } from 'react'
import { Download, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Controls'
import { Dialog } from '@/components/ui/Dialog'
import { toPostmanEnvironment } from '@/lib/client/postman-export'
import { download } from '@/lib/export'
import { cn } from '@/lib/utils'
import { useUiStore } from '@/stores/ui-store'
import { useWorkspaceStore } from '@/stores/workspace-store'
import { KeyValueEditor } from './KeyValueEditor'

const GLOBALS = '__globals__'

export function EnvironmentDialog() {
  const open = useUiStore((s) => s.envDialog)
  const setOpen = useUiStore((s) => s.setEnvDialog)
  const { environments, activeEnvId, addEnvironment, updateEnvironment, deleteEnvironment, setActiveEnv } = useWorkspaceStore()
  const [selected, setSelected] = useState<string | null>(null)

  useEffect(() => { if (open) setSelected((s) => (s === GLOBALS || (s && environments.some((e) => e.id === s)) ? s : activeEnvId ?? environments[0]?.id ?? null)) }, [open, environments, activeEnvId])
  const env = environments.find((e) => e.id === selected)
  const globals = useWorkspaceStore((s) => s.globals)
  const setGlobals = useWorkspaceStore((s) => s.setGlobals)
  const showGlobals = selected === GLOBALS

  return (
    <Dialog open={open} onClose={() => setOpen(false)} title="Environments" className="w-[min(760px,calc(100vw-24px))]"
      description="Variables are referenced as {{name}} in URLs, headers, bodies and auth. Changes save automatically."
      footer={<Button variant="primary" onClick={() => setOpen(false)}>Done</Button>}>
      <div className="grid min-h-[300px] gap-4 sm:grid-cols-[200px_1fr]">
        <div className="space-y-1">
          <button onClick={() => setSelected(GLOBALS)} className={cn('flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs', showGlobals ? 'bg-elevated font-medium' : 'text-muted hover:bg-elevated/60 hover:text-fg')}>Globals</button>
          {environments.map((e) => (
            <button key={e.id} onClick={() => setSelected(e.id)} className={cn('flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs', e.id === selected ? 'bg-elevated font-medium' : 'text-muted hover:bg-elevated/60 hover:text-fg')}>
              <span className="truncate">{e.name || 'Untitled'}</span>
              {e.id === activeEnvId && <span className="rounded bg-success/15 px-1 text-2xs text-success">active</span>}
            </button>
          ))}
          <Button size="sm" variant="ghost" className="w-full justify-start" onClick={() => setSelected(addEnvironment())}><Plus className="h-3.5 w-3.5" />New environment</Button>
        </div>
        {showGlobals ? (
          <div className="min-w-0 space-y-3">
            <p className="text-xs text-muted">Global variables are available everywhere, at the lowest priority (collection variables and the active environment override them). Scripts can read and write them with <span className="mono">pm.globals</span>.</p>
            <div className="rounded-lg border border-border"><KeyValueEditor label="Global variables" rows={globals} onChange={setGlobals} keyPlaceholder="Variable" valuePlaceholder="Value" /></div>
          </div>
        ) : env ? (
          <div className="min-w-0 space-y-3">
            <div className="flex items-center gap-2">
              <Input aria-label="Environment name" value={env.name} onChange={(e) => updateEnvironment(env.id, { name: e.target.value })} />
              <Button size="sm" onClick={() => download(`${(env.name || 'environment').replace(/[^\w.-]+/g, '_')}.postman_environment.json`, JSON.stringify(toPostmanEnvironment(env), null, 2), 'application/json')} title="Export as a Postman environment"><Download className="h-3.5 w-3.5" />Export</Button>
              <Button size="sm" disabled={env.id === activeEnvId} onClick={() => setActiveEnv(env.id)}>Set active</Button>
              <Button size="sm" variant="danger" onClick={() => deleteEnvironment(env.id)}><Trash2 className="h-3.5 w-3.5" />Delete</Button>
            </div>
            <div className="rounded-lg border border-border"><KeyValueEditor label="Variables" rows={env.vars} onChange={(vars) => updateEnvironment(env.id, { vars })} keyPlaceholder="Variable" valuePlaceholder="Value" /></div>
            <p className="text-2xs text-muted">Variables are stored in this browser only. Avoid putting production secrets here.</p>
          </div>
        ) : <p className="text-sm text-muted">Create an environment to define variables such as <span className="mono">baseUrl</span>.</p>}
      </div>
    </Dialog>
  )
}
