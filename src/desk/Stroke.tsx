// One stroke on a sheet. While the visitor watches, it is drawn along its path and takes the pen with it.

import { useLayoutEffect, useRef } from 'react'
import { still, touch } from '../pen/Tool.tsx'
import type { Mark } from './marks.ts'

/** `order`: strokes of one mark follow each other. */
export function Stroke({ mark, live, order }: { mark: Mark; live: boolean; order: number }) {
  const path = useRef<SVGPathElement>(null)
  useLayoutEffect(() => {
    const el = path.current!
    if (!live || still()) return
    const length = el.getTotalLength()
    const time = Math.min(420, 170 + length * 0.55)
    el.style.strokeDasharray = `${length}`
    el.style.strokeDashoffset = `${length}`
    const start = performance.now() + order * 190
    let frame = 0
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / time))
      const at = length * (1 - (1 - t) ** 1.7)
      el.style.strokeDashoffset = `${length - at}`
      const [point, matrix] = [el.getPointAtLength(at), el.getScreenCTM()]
      if (matrix && t > 0) {
        const { x, y } = point.matrixTransform(matrix)
        touch(x, y, mark.by === 'ink' ? 'pen' : 'pencil')
      }
      if (t < 1) frame = requestAnimationFrame(step)
      else el.style.strokeDasharray = ''
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [])
  return <path ref={path} className={mark.by} d={mark.d} />
}
