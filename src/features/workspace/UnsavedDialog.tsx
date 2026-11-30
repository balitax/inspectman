import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'

/** Shown when closing a tab that has unsaved changes. */
export function UnsavedDialog({ title, onSave, onDiscard, onCancel }: { title: string | null; onSave: () => void; onDiscard: () => void; onCancel: () => void }) {
  return (
    <Dialog open={title !== null} onClose={onCancel} title="Unsaved changes" className="w-[min(440px,calc(100vw-24px))]"
      footer={<>
        <Button onClick={onCancel}>Cancel</Button>
        <Button variant="danger" onClick={onDiscard}>Don’t save</Button>
        <Button variant="primary" autoFocus onClick={onSave}>Save</Button>
      </>}>
      <p className="text-sm">
        <span className="font-medium">“{title}”</span> has unsaved changes. Do you want to save them before closing?
      </p>
      <p className="mt-1.5 text-xs text-muted">If you don’t save, your changes to this request will be lost.</p>
    </Dialog>
  )
}
