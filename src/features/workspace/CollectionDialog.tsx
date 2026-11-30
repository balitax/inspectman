import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Field, Input, Switch, Textarea } from '@/components/ui/Controls'
import { Dialog } from '@/components/ui/Dialog'
import { useActiveVars } from '@/hooks/use-vars'
import { emptyAuth } from '@/lib/client/build'
import { useWorkspaceStore } from '@/stores/workspace-store'
import { AuthEditor } from './AuthEditor'
import { KeyValueEditor } from './KeyValueEditor'

function Body({ id }: { id: string }) {
  const col = useWorkspaceStore((s) => s.collections.find((c) => c.id === id))
  const update = useWorkspaceStore((s) => s.updateCollection)
  const [name, setName] = useState(col?.name ?? '')
  const vars = useActiveVars(id)
  if (!col) return null
  return (
    <div className="space-y-5">
      <Field label="Collection name">{(fid) => <Input id={fid} value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && update(id, { name: name.trim() })} />}</Field>
      <Field label="Description" hint="Markdown. Appears at the top of generated docs and as the API description in OpenAPI.">{(fid) => <Textarea id={fid} rows={3} value={col.description ?? ''} onChange={(e) => update(id, { description: e.target.value })} placeholder="What is this API for?" />}</Field>
      <section>
        <h3 className="mb-1 text-xs font-semibold">Authorization</h3>
        <p className="mb-2 text-xs text-muted">Requests set to “Inherit auth from collection” use this.</p>
        <AuthEditor auth={col.auth ?? { ...emptyAuth(), type: 'none' }} vars={vars} onChange={(auth) => update(id, { auth })} />
      </section>
      <section>
        <h3 className="mb-1 text-xs font-semibold">Variables</h3>
        <p className="mb-2 text-xs text-muted">Available as <span className="mono">{'{{name}}'}</span> in this collection’s requests. The active environment overrides them.</p>
        <div className="rounded-lg border border-border"><KeyValueEditor label="Collection variables" rows={col.variables ?? []} onChange={(variables) => update(id, { variables })} keyPlaceholder="Variable" valuePlaceholder="Value" /></div>
      </section>
      <section>
        <div className="mb-1 flex items-center justify-between gap-3">
          <h3 className="text-xs font-semibold">Scripts</h3>
          <label className="flex items-center gap-2 text-xs text-muted">Run scripts in this collection<Switch label="Run scripts in this collection" checked={col.scriptsEnabled !== false} onChange={(v) => update(id, { scriptsEnabled: v })} /></label>
        </div>
        {col.scriptsEnabled === false && <p className="mb-2 rounded-lg border border-warning/30 bg-warning/10 p-2 text-xs">Scripts are <span className="font-medium">off</span>. Collections imported with scripts start this way — read them first, then turn this on. They run in a sandbox; the only network access is pm.sendRequest, which is logged in the Console.</p>}
        <p className="mb-2 text-xs text-muted">Collection scripts run before (pre-request) and after (post-response) every request in the collection, ahead of each request’s own script.</p>
        <div className="space-y-3">
          <Field label="Pre-request script">{(fid) => <Textarea id={fid} rows={5} spellCheck={false} value={col.preScript ?? ''} onChange={(e) => update(id, { preScript: e.target.value })} placeholder="// runs before every request" />}</Field>
          <Field label="Post-response script">{(fid) => <Textarea id={fid} rows={5} spellCheck={false} value={col.testScript ?? ''} onChange={(e) => update(id, { testScript: e.target.value })} placeholder="// runs after every response" />}</Field>
        </div>
      </section>
    </div>
  )
}

export function CollectionDialog({ collectionId, onClose }: { collectionId: string | null; onClose: () => void }) {
  return (
    <Dialog open={collectionId !== null} onClose={onClose} title="Collection settings" className="w-[min(620px,calc(100vw-24px))]" footer={<Button variant="primary" onClick={onClose}>Done</Button>}>
      {collectionId && <Body id={collectionId} />}
    </Dialog>
  )
}
