import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Controls'
import { Dialog } from '@/components/ui/Dialog'
import { emptyAuth } from '@/lib/client/build'
import { useWorkspaceStore } from '@/stores/workspace-store'
import { AuthEditor } from './AuthEditor'
import { KeyValueEditor } from './KeyValueEditor'

function Body({ id }: { id: string }) {
  const col = useWorkspaceStore((s) => s.collections.find((c) => c.id === id))
  const update = useWorkspaceStore((s) => s.updateCollection)
  const [name, setName] = useState(col?.name ?? '')
  if (!col) return null
  return (
    <div className="space-y-5">
      <Field label="Collection name">{(fid) => <Input id={fid} value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && update(id, { name: name.trim() })} />}</Field>
      <section>
        <h3 className="mb-1 text-xs font-semibold">Authorization</h3>
        <p className="mb-2 text-xs text-muted">Requests set to “Inherit auth from collection” use this.</p>
        <AuthEditor auth={col.auth ?? { ...emptyAuth(), type: 'none' }} onChange={(auth) => update(id, { auth })} />
      </section>
      <section>
        <h3 className="mb-1 text-xs font-semibold">Variables</h3>
        <p className="mb-2 text-xs text-muted">Available as <span className="mono">{'{{name}}'}</span> in this collection’s requests. The active environment overrides them.</p>
        <div className="rounded-lg border border-border"><KeyValueEditor label="Collection variables" rows={col.variables ?? []} onChange={(variables) => update(id, { variables })} keyPlaceholder="Variable" valuePlaceholder="Value" /></div>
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
