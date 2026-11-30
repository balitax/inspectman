import { useEffect, useState } from 'react'
import { watchInspectedHost } from '@/adapters/chrome-source'
import { isDevtools } from '@/lib/env'

/** Host of the inspected page (DevTools mode only; undefined elsewhere). */
export function useInspectedHost() {
  const [host, setHost] = useState<string>()
  useEffect(() => (isDevtools ? watchInspectedHost(setHost) : undefined), [])
  return host
}
