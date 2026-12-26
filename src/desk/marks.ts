// What the pen does on a sheet: strike out, circle, bracket, cross. All as SVG paths with the small
// irregularities of a hand, always the same ones for the same cell.

import type { Line } from '../engine/close.ts'
import type { Cause, Entry, Sheet } from '../engine/types.ts'
import { dice } from '../pen/pen.ts'
import { boxOf, sizeOf } from './Paper.tsx'

export interface Mark {
  d: string
  /** Ink for what is certain, pencil for what is still a question. */
  by: 'ink' | 'lead'
}
/** A short remark written beside a cell. */
export interface Scribble {
  text: string
  x: number
  y: number
  by: 'ink' | 'lead'
}

const n = (v: number) => v.toFixed(1)

function stroke(x1: number, y1: number, x2: number, y2: number, seed: number): string {
  const roll = dice(seed)
  const bow = () => (roll() - 0.5) * Math.min(9, 2 + Math.hypot(x2 - x1, y2 - y1) * 0.02)
  return `M${n(x1)} ${n(y1)}C${n(x1 + (x2 - x1) * 0.3)} ${n(y1 + (y2 - y1) * 0.3 + bow())} ${n(x1 + (x2 - x1) * 0.7)} ${n(y1 + (y2 - y1) * 0.7 + bow())} ${n(x2)} ${n(y2 + bow() * 0.4)}`
}

/** A loop that does not quite close, as when somebody circles a word. */
function loop(x: number, y: number, width: number, height: number, seed: number): string {
  const roll = dice(seed)
  const [cx, cy, rx, ry] = [x + width / 2, y + height / 2, width / 2 + 5, height / 2 + 3]
  const points = Array.from({ length: 9 }, (_, i) => {
    const angle = -2.5 + (i / 8) * (Math.PI * 2 + 0.5)
    const grow = 1 + i * 0.008 + (roll() - 0.5) * 0.05
    return [cx + Math.cos(angle) * rx * grow, cy + Math.sin(angle) * ry * grow]
  })
  // Smooth curve through the points.
  return points.map(([px, py], i) => {
    if (!i) return `M${n(px)} ${n(py)}`
    const [a, b, c, d] = [points[Math.max(0, i - 2)], points[i - 1], points[i], points[Math.min(8, i + 1)]]
    return `C${n(b[0] + (c[0] - a[0]) / 6)} ${n(b[1] + (c[1] - a[1]) / 6)} ${n(c[0] - (d[0] - b[0]) / 6)} ${n(c[1] - (d[1] - b[1]) / 6)} ${n(c[0])} ${n(c[1])}`
  }).join('')
}

/** Cells of one column that follow each other become one block. */
export function blocks(entries: Pick<Entry, 'row' | 'column'>[]): { from: number; to: number; column: number }[] {
  const list: { from: number; to: number; column: number }[] = []
  for (const e of [...entries].sort((a, b) => a.column - b.column || a.row - b.row)) {
    const last = list[list.length - 1]
    if (last && last.column === e.column && e.row - last.to <= 1) last.to = e.row
    else list.push({ from: e.row, to: e.row, column: e.column })
  }
  return list
}

const WHOLE_ROW: Cause[] = ['duplicate', 'cancelled', 'credited']
const CIRCLED: Cause[] = ['returned', 'cutoff', 'remark', 'sign', 'orphan', 'hidden']

/** The marks one line of the calculation leaves on a sheet. */
export function marksOf(line: Pick<Line, 'cause' | 'entries'> & { open?: boolean }, sheet: Sheet, dateColumn: number | undefined, write: (e: Entry) => string): { marks: Mark[]; scribbles: Scribble[] } {
  const marks: Mark[] = []
  const scribbles: Scribble[] = []
  const by = line.open ? 'lead' : 'ink'
  const { cause, entries } = line
  if (!entries.length) return { marks, scribbles }
  const first = entries[0]
  if (cause === 'version' || cause === 'summary') {
    const { width, height } = sizeOf(sheet)
    marks.push({ d: stroke(width * 0.1, height * 0.06, width * 0.9, height * 0.9, 3), by }, { d: stroke(width * 0.92, height * 0.08, width * 0.08, height * 0.88, 5), by })
    return { marks, scribbles }
  }
  for (const { from, to, column } of blocks(entries)) {
    const box = boxOf(sheet, from, column, to)
    const [middle, end, seed] = [box.y + box.height / 2, box.x + box.width, from * 31 + column]
    if (cause === 'total') marks.push({ d: stroke(box.x + 6, middle + 3, end - 2, middle - 3, seed), by }, { d: stroke(box.x + 9, middle + 7, end - 4, middle + 1, seed + 1), by })
    else if (cause === 'typo') {
      marks.push({ d: stroke(box.x + 8, middle + 2, end - 2, middle - 2, seed), by })
      scribbles.push({ text: write(entries.find((e) => e.row === from) ?? first), x: end + 10, y: middle + 6, by })
    } else if (WHOLE_ROW.includes(cause)) marks.push({ d: stroke(boxOf(sheet, from, 0).x + 4, middle + 1, end - 2, middle - 1, seed), by })
    else if (cause === 'month' && dateColumn !== undefined) {
      const date = boxOf(sheet, from, dateColumn, to)
      marks.push({ d: loop(date.x + 3, date.y, date.width - 6, date.height, seed), by })
      for (let r = from; r <= to; r++) marks.push({ d: stroke(box.x + 8, box.y + (r - from) * 20 + 11, end - 2, box.y + (r - from) * 20 + 9, seed + r), by })
    } else if (CIRCLED.includes(cause) || to - from < 2) marks.push({ d: loop(box.x + 8, box.y + 1, box.width - 10, box.height - 2, seed), by })
    else {
      // Numbers stand on the right of their column, so its left side has room for a bracket.
      const x = box.x + 15
      marks.push({ d: `M${n(x)} ${n(box.y + 4)}C${n(x - 9)} ${n(box.y + 7)} ${n(x - 2)} ${n(middle - 12)} ${n(x - 12)} ${n(middle)}C${n(x - 2)} ${n(middle + 12)} ${n(x - 9)} ${n(box.y + box.height - 7)} ${n(x)} ${n(box.y + box.height - 4)}`, by })
    }
  }
  if (cause === 'currency' || cause === 'scale') {
    const [block] = blocks(entries)
    const box = boxOf(sheet, block.from, block.column, block.to)
    scribbles.push({ text: write(first), x: box.x + box.width + 22, y: box.y + box.height / 2 + 5, by })
  }
  return { marks, scribbles }
}
