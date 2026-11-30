import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Field, Textarea } from '@/components/ui/Controls'
import { Dialog } from '@/components/ui/Dialog'

function Body({ initial, onSave, onClose }: { initial: string; onSave: (v: string) => void; onClose: () => void }) {
  const [text, setText] = useState(initial)
  return (
    <div className="space-y-3">
      <Field label="Description" hint="Markdown. Shown in generated docs and the OpenAPI spec.">{(id) => <Textarea id={id} rows={6} autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="What lives in this folder?" />}</Field>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={() => { onSave(text); onClose() }}>Save</Button>
      </div>
    </div>
  )
}

export function DescriptionDialog({ open, title, initial, onSave, onClose }: { open: boolean; title: string; initial: string; onSave: (v: string) => void; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title={title} className="w-[min(520px,calc(100vw-24px))]">
      {open && <Body initial={initial} onSave={onSave} onClose={onClose} />}
    </Dialog>
  )
}
