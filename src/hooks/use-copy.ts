import { useCallback } from 'react'
import { copyText } from '@/lib/clipboard'
import { toast } from '@/stores/toast-store'

export function useCopy() {
  return useCallback(async (text: string, label = 'Copied to clipboard') => {
    const ok = await copyText(text)
    if (ok) toast.success(label)
    else toast.error('Clipboard unavailable — copy manually')
    return ok
  }, [])
}
