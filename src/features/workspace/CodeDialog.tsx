import { useMemo, useState } from 'react'
import { CodeBlock } from '@/components/json-viewer/JsonHighlight'
import { Button } from '@/components/ui/Button'
import { Select } from '@/components/ui/Controls'
import { Dialog } from '@/components/ui/Dialog'
import { useCopy } from '@/hooks/use-copy'
import type { Resolved } from '@/lib/client/build'
import { CODE_LANGS, generateCode, type CodeLang } from '@/lib/client/codegen'

const KEY = 'inspectly:code-lang'
const initialLang = (): CodeLang => { try { return (localStorage.getItem(KEY) as CodeLang) || 'curl' } catch { return 'curl' } }

/** Generated client code for the current request (variables resolved). */
export function CodeDialog({ open, onClose, resolved }: { open: boolean; onClose: () => void; resolved: Resolved | null }) {
  const [lang, setLang] = useState<CodeLang>(initialLang)
  const copy = useCopy()
  const code = useMemo(() => (resolved ? generateCode(lang, resolved) : ''), [lang, resolved])
  const pick = (l: CodeLang) => { setLang(l); try { localStorage.setItem(KEY, l) } catch { /* ignore */ } }
  return (
    <Dialog open={open} onClose={onClose} title="Code snippet" className="w-[min(760px,calc(100vw-24px))]"
      description="Generated from the current request, with {{variables}} and auth resolved. Dynamic variables are evaluated once."
      footer={<><Button onClick={onClose}>Close</Button><Button variant="primary" onClick={() => copy(code, 'Code copied')}>Copy code</Button></>}>
      <div className="space-y-3">
        <Select aria-label="Language" value={lang} onChange={(e) => pick(e.target.value as CodeLang)}>
          {CODE_LANGS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
        </Select>
        <div className="max-h-[50vh] overflow-auto rounded-lg border border-border bg-bg py-2 pl-2">
          <CodeBlock text={code} json={false} />
        </div>
      </div>
    </Dialog>
  )
}
