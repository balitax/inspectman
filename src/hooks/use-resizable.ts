import { useCallback, useRef, useState } from 'react'
import { clamp } from '@/lib/utils'

/** Drag-to-resize a panel. `axis` is the direction of the dragged size; `reverse` when the handle sits on the leading edge. */
export function useResizable(initial: number, min: number, max: number, axis: 'x' | 'y', reverse = true) {
  const [size, setSize] = useState(initial)
  const drag = useRef<{ start: number; startSize: number } | null>(null)

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    e.preventDefault()
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
    drag.current = { start: axis === 'x' ? e.clientX : e.clientY, startSize: size }
  }, [axis, size])

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    if (!drag.current) return
    const delta = (axis === 'x' ? e.clientX : e.clientY) - drag.current.start
    setSize(clamp(drag.current.startSize + (reverse ? -delta : delta), min, max))
  }, [axis, min, max, reverse])

  const onPointerUp = useCallback(() => { drag.current = null }, [])
  const onKeyDown = useCallback((e: React.KeyboardEvent) => {
    const dec = axis === 'x' ? 'ArrowLeft' : 'ArrowUp'
    const inc = axis === 'x' ? 'ArrowRight' : 'ArrowDown'
    if (e.key !== dec && e.key !== inc) return
    e.preventDefault()
    const step = (e.key === inc ? 1 : -1) * 24 * (reverse ? -1 : 1)
    setSize((s) => clamp(s + step, min, max))
  }, [axis, min, max, reverse])

  return { size, setSize, handleProps: { onPointerDown, onPointerMove, onPointerUp, onKeyDown } }
}
