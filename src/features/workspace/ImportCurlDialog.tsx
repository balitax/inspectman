import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Textarea } from '@/components/ui/Controls'
import { Dialog } from '@/components/ui/Dialog'
import { parseCurl } from '@/lib/client/curl-import'
import type { RequestDraft } from '@/types/workspace'

export function ImportCurlDialog({ open, onClose, onImport }: { open: boolean; onClose: () => void; onImport: (d: RequestDraft) => void }) {
  const [text, setText] = useState('')
  const [error, setError] = useState<string>()
  const close = () => { setText(''); setError(undefined); onClose() }
  const submit = () => {
    try { onImport(parseCurl(text)); close() } catch (e) { setError(e instanceof Error ? e.message : 'Could not parse the command') }
  }
  return (
    <Dialog open={open} onClose={close} title="Import cURL" className="w-[min(640px,calc(100vw-24px))]"
      description="Paste a cURL command — e.g. from Chrome DevTools (Network → right-click → Copy as cURL) or API docs."
      footer={<><Button onClick={close}>Cancel</Button><Button variant="primary" disabled={!text.trim()} onClick={submit}>Import</Button></>}>
      <Textarea aria-label="cURL command" autoFocus rows={10} spellCheck={false} value={text} onChange={(e) => { setText(e.target.value); setError(undefined) }}
        placeholder={"curl 'https://api.example.com/v1/users' \\\n  -H 'Authorization: Bearer …' \\\n  --data-raw '{\"name\":\"Maya\"}'"} aria-invalid={!!error} />
      {error && <p role="alert" className="mt-2 text-xs text-danger">{error}</p>}
      <p className="mt-2 text-2xs text-muted">Tip: you can also paste a cURL command straight into the URL bar.</p>
    </Dialog>
  )
}
