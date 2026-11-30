import { Braces, Check, Copy } from 'lucide-react'
import { useState } from 'react'
import { useCopy } from '@/hooks/use-copy'
import { IconButton } from './Button'

/** Icon button that copies `text` and briefly shows a check mark. */
export function CopyButton({ text, label, toast, className, icon }: { text: string; label: string; toast?: string; className?: string; icon?: 'curl' }) {
  const copy = useCopy()
  const [done, setDone] = useState(false)
  return (
    <IconButton label={label} className={className} tipSide="left" onClick={async () => {
      if (await copy(text, toast)) { setDone(true); setTimeout(() => setDone(false), 1200) }
    }}>
      {done ? <Check className="h-3.5 w-3.5 text-success" /> : icon === 'curl' ? <Braces className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
    </IconButton>
  )
}
