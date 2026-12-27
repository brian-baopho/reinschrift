// A table with bars on squared paper: hatched by hand, and one square along a bar is a round amount.
// Last month is a pencil outline, and whoever has not reported yet is only that outline.

import { type MouseEvent, useEffect, useRef, useState } from 'react'
import { dice } from '../pen/pen.ts'
import type { Words } from '../words/en.ts'

export interface Bar {
  key: string
  name: string
  note?: string
  /** One text for each column of the table. */
  cells: (string | undefined)[]
  /** What the bar shows. Totals have none. */
  now?: number
  before?: number
  total?: boolean
  /** Could still change with an open question. */
  soft?: boolean
  /** Last month's number shows last month's cells first. */
  onShow?: (before: boolean) => void
  title?: string
}

const SQUARE = 12
const n = (v: number) => v.toFixed(1)

/** The next round amount per column: 1, 2 or 5 with zeros. */
export function round(least: number): number {
  const ten = 10 ** Math.floor(Math.log10(Math.max(1, least)))
  return [1, 2, 5, 10].map((k) => k * ten).find((v) => v >= least)!
}

export function Squares({
  heads,
  bars,
  w,
  currency,
  caption,
}: {
  heads: string[]
  bars: Bar[]
  w: Words
  currency: string
  caption: (square: string) => string
}) {
  const box = useRef<HTMLDivElement>(null)
  const [columns, setColumns] = useState(60)
  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => setColumns(Math.floor(entry.contentRect.width / SQUARE)))
    watch.observe(box.current!)
    return () => watch.disconnect()
  }, [])

  const all = bars.flatMap((b) => [b.now ?? 0, b.before ?? 0])
  const [low, high] = [Math.min(0, ...all), Math.max(0, ...all)]
  const per = round((high - low) / Math.max(8, columns - 2))
  const zero = low < 0 ? Math.ceil(-low / per) + 1 : 0
  return (
    <div ref={box} className={heads.length > 1 ? 'squares' : 'squares one'}>
      <div className="bar heads" aria-hidden="true">
        <b />
        {heads.map((h) => (
          <span key={h}>{h}</span>
        ))}
      </div>
      {bars.map((b, i) => {
        const Row = b.onShow ? 'button' : 'div'
        return (
          <Row
            key={b.key}
            {...(b.onShow && {
              type: 'button' as const,
              onClick: (e: MouseEvent) => b.onShow!(!!(e.target as Element).closest('.before')),
              title: b.title,
            })}
            className={['bar', b.soft && 'soft', b.total && 'total-row'].filter(Boolean).join(' ')}
          >
            <b>
              {b.name}
              {b.note && <i>{b.note}</i>}
            </b>
            {heads.map((h, k) => (
              <span key={h} className={k === 1 ? 'before' : undefined}>
                {b.cells[k] && (
                  <>
                    <i className="unseen">{h} </i>
                    {b.cells[k]}
                  </>
                )}
              </span>
            ))}
            {(b.now !== undefined || b.before !== undefined) && (
              <svg height={SQUARE * 3 + 1} aria-hidden="true">
                {zero > 0 && <path className="axis" d={`M${zero * SQUARE} 0V${SQUARE * 3}`} />}
                <Hatch from={zero * SQUARE} to={(zero + (b.now ?? 0) / per) * SQUARE} seed={i + 3} />
                {b.before !== undefined && (
                  <path className="outline" d={outline(zero * SQUARE, (zero + b.before / per) * SQUARE, i)} />
                )}
              </svg>
            )}
          </Row>
        )
      })}
      <small>{caption(w.f.whole(per * 100, currency))}</small>
    </div>
  )
}

const [TOP, BOTTOM] = [SQUARE * 0.5, SQUARE * 2.5]

/** A filled bar: a drawn frame and close diagonal strokes, none of them quite the same. */
function Hatch({ from, to, seed }: { from: number; to: number; seed: number }) {
  const [a, b] = [Math.min(from, to), Math.max(from, to)]
  if (b - a < 0.5) return null
  const roll = dice(seed)
  const slip = (much: number) => (roll() - 0.5) * much
  const [height, gap] = [BOTTOM - TOP, 4.2]
  let strokes = ''
  for (let x = a + gap / 2; x < b + height; x += gap) {
    // Clipped by hand: each stroke starts at the floor or the right edge and ends at the ceiling or the left edge.
    const [x1, y1] = x > b ? [b, BOTTOM - (x - b)] : [x, BOTTOM]
    const [x2, y2] = x - height < a ? [a, BOTTOM - (x - a)] : [x - height, TOP]
    if (y1 - y2 < 2) continue
    strokes += `M${n(x2 + slip(0.8))} ${n(y2 + slip(0.8))}Q${n((x1 + x2) / 2 + slip(1.6))} ${n((y1 + y2) / 2 + slip(1.6))} ${n(x1 + slip(0.8))} ${n(y1 + slip(0.8))}`
  }
  return (
    <>
      <path className="hatch" d={strokes} />
      <path
        className="frame"
        d={`M${n(a)} ${n(TOP + slip(1))}L${n(b + slip(1))} ${n(TOP)}L${n(b)} ${n(BOTTOM + slip(1))}L${n(a + slip(1))} ${n(BOTTOM)}Z`}
      />
    </>
  )
}

function outline(from: number, to: number, seed: number): string {
  const roll = dice(seed + 40)
  const slip = () => (roll() - 0.5) * 1.4
  const [a, b] = [Math.min(from, to), Math.max(from, to)]
  return `M${n(a - 2)} ${n(TOP - 4 + slip())}L${n(b + slip())} ${n(TOP - 4 + slip())}L${n(b + slip())} ${n(BOTTOM + 4 + slip())}L${n(a - 2)} ${n(BOTTOM + 4 + slip())}`
}
