// The blue desk with the files on it. One sheet lies in front, moved so that the cells in question
// can be read; the others wait behind it.

import { type CSSProperties, type MouseEvent, useEffect, useState } from 'react'
import type { Line } from '../engine/close.ts'
import { blocks, keyOf, type Leaf } from '../engine/leaves.ts'
import { columnLetter } from '../engine/read.ts'
import type { Entry } from '../engine/types.ts'
import type { Words } from '../words/en.ts'
import { type Mark, marksOf, type Scribble } from './marks.ts'
import { boxOf, Paper, ROW, sizeOf } from './Paper.tsx'
import { Stroke } from './Stroke.tsx'

/** A place in a file. */
export type Spot = Pick<Entry, 'file' | 'sheet' | 'row' | 'column'>

/** What the desk is showing: these cells, and the file in front if they are in several. */
export interface View {
  spots: Spot[]
  front?: string
  /** Somebody has clicked the first of these cells and wants to know what became of it. */
  asked?: boolean
}

/** The part of the window that is desk, without what lies on top of it. */
export interface Area {
  width: number
  height: number
  top: number
}

interface Props {
  leaves: Leaf[]
  fan: boolean
  view: View
  /** Lines of the calculation whose marks are on the sheets, the newest last. */
  lines: (Pick<Line, 'cause' | 'entries'> & { open?: boolean })[]
  w: Words
  write: (cause: Line['cause'], e: Entry) => string
  area: Area
  /** Somebody watches the pen work. */
  live: boolean
  onFront: (key: string) => void
  /** A cell of this month was clicked. */
  onCell: (spot: Spot) => void
}

export function Desk({ leaves, fan, view, lines, w, write, area, live, onFront, onCell }: Props) {
  const front = view.front ?? (view.spots[0] && keyOf(view.spots[0]))
  const behind = leaves.filter((s) => s.key !== front && !s.earlier)
  return (
    <>
      <div className="sheets" aria-hidden="true">
        {leaves.map((leaf, i) => (
          <SheetOnDesk
            key={leaf.key}
            {...{ leaf, fan, area, w, live, write, onFront, onCell }}
            index={i}
            front={leaf.key === front}
            waiting={behind.indexOf(leaf)}
            spots={view.spots.filter((e) => keyOf(e) === leaf.key)}
            lines={lines.filter((l) => l.entries.some((e) => keyOf(e) === leaf.key))}
          />
        ))}
      </div>
      {!fan && <Source {...{ leaves, view, front, w, onFront, onCell }} />}
    </>
  )
}

/** Names the file in front and the cells that are lit, and leads to the other files. */
function Source({
  leaves,
  view,
  front,
  w,
  onFront,
  onCell,
}: Pick<Props, 'leaves' | 'view' | 'w' | 'onFront' | 'onCell'> & { front?: string }) {
  const counts = new Map<string, Spot[]>()
  for (const s of view.spots) counts.set(keyOf(s), [...(counts.get(keyOf(s)) ?? []), s])
  if (!front) return null
  const leaf = (key: string) => leaves.find((l) => l.key === key)
  const name = (key: string) => leaf(key)?.name ?? key.split('|')[0]
  const own = counts.get(front) ?? []
  const [areas, rest] = [blocks(own).slice(0, 3), blocks(own).slice(3)]
  const cells = areas.map(({ from, to, column }) => ({
    spot: own.find((s) => s.row === from && s.column === column)!,
    text: `${columnLetter(column)}${from + 1}${to > from ? ` ${w.cells.to} ${columnLetter(column)}${to + 1}` : ''}`,
  }))
  return (
    <div className="source">
      <p aria-live="polite">
        <b>{name(front)}</b>
        {cells.map(({ spot, text }) =>
          leaf(front)?.earlier ? (
            <span key={text}>{text}</span>
          ) : (
            <button key={text} type="button" title={w.fate.show(text)} onClick={() => onCell(spot)}>
              {text}
            </button>
          ),
        )}
        {rest.length > 0 && <span>{w.cells.and(rest.reduce((n, { from, to }) => n + to - from + 1, 0))}</span>}
      </p>
      {[...counts]
        .filter(([key]) => key !== front)
        .map(([key, spots]) => (
          <button key={key} type="button" onClick={() => onFront(key)}>
            {name(key)} <span>{w.cells.count(spots.length)}</span>
          </button>
        ))}
    </div>
  )
}

interface One extends Pick<Props, 'fan' | 'area' | 'w' | 'lines' | 'write' | 'live' | 'onFront' | 'onCell'> {
  leaf: Leaf
  index: number
  front: boolean
  /** Place in the pile behind the front sheet; -1 for the front one and for last month's file. */
  waiting: number
  spots: Spot[]
}

/** Lying in the pile: a little to the side, a little turned, never the same twice. */
const REST = [
  [0.1, 0.1, -5],
  [0.34, 0.2, 4],
  [0.02, 0.42, 3],
  [0.3, 0.5, -4],
  [0.16, 0.3, 7],
  [0.4, 0.05, -7],
]

function SheetOnDesk({ leaf, index, fan, front, waiting, area, w, spots, lines, write, live, onFront, onCell }: One) {
  const { sheet, book } = leaf
  const size = sizeOf(sheet)
  const target = place(leaf, spots, area)
  const long = sheet.rows.length > 90
  const [rows, setRows] = useState({ from: 0, to: 27 })
  // At first only what is visible is built, the rest once the page has settled.
  useEffect(() => {
    const show = () =>
      setRows(long ? { from: Math.max(0, target.row - 45), to: target.row + 60 } : { from: 0, to: sheet.rows.length })
    if (!fan) return show()
    const timer = setTimeout(show, 1200)
    return () => clearTimeout(timer)
  }, [fan, long, target.row, sheet])

  const rest = REST[Math.max(0, waiting) % REST.length]
  const style = (
    fan
      ? {}
      : {
          '--x': `${front ? target.x : rest[0] * area.width - (area.width < 520 ? 20 : 60)}px`,
          '--y': `${front ? target.y : area.top + rest[1] * area.height}px`,
          '--turn': `${front ? target.turn : rest[2]}deg`,
          '--scale': front ? target.scale : target.scale * 0.94,
        }
  ) as CSSProperties
  const marks: Mark[] = []
  const scribbles: Scribble[] = []
  /** How many marks belong to the newest line: they are drawn one after the other. */
  let fresh = 0
  for (const line of lines) {
    const found = marksOf(
      { ...line, entries: line.entries.filter((e) => keyOf(e) === leaf.key) },
      sheet,
      leaf.dates,
      (e) => write(line.cause, e),
    )
    fresh = found.marks.length
    marks.push(...found.marks)
    scribbles.push(...found.scribbles)
  }
  // As with frozen panes in Excel, the header stays in sight when the sheet is moved up.
  const hidden = front ? (area.top - target.y) / target.scale - TAB : 0
  const frozen = hidden > (leaf.header + 1) * ROW
  // A sheet from the pile comes to the front. On the front one, every amount can be asked what became of it.
  const click = (e: MouseEvent) => {
    if (fan || live) return
    if (!front) return onFront(leaf.key)
    const cell = (e.target as Element).closest('td')
    const row = Number(cell?.closest('tr')!.cells[0].textContent) - 1
    if (cell && !leaf.earlier) onCell({ file: book.file, sheet: sheet.name, row, column: cell.cellIndex - 1 })
  }
  return (
    <div
      className={`sheet ${front ? 'front' : ''} ${leaf.earlier ? (front ? 'old' : 'away') : ''}`}
      onClick={click}
      style={{ ...style, zIndex: front ? 20 : 10 - waiting, '--i': index } as CSSProperties}
    >
      <div className="tab">{leaf.name}</div>
      <div className="leaf" style={size}>
        <Paper book={book} sheet={sheet} f={w.f} {...rows} />
        <svg className="over" width={size.width + 200} height={size.height}>
          {front &&
            blocks(spots).map(({ from, to, column }) => {
              const b = boxOf(sheet, from, column, to)
              return (
                <rect
                  key={`${from}-${column}`}
                  className="lit"
                  x={b.x + 1}
                  y={b.y + 1}
                  width={b.width - 2}
                  height={b.height - 2}
                />
              )
            })}
          {marks.map((m, i) => (
            <Stroke key={m.d} mark={m} live={live} order={i - (marks.length - fresh)} />
          ))}
          {scribbles.map((t) => (
            <text key={`${t.x}-${t.y}`} className={t.by} x={t.x} y={t.y}>
              {t.text}
            </text>
          ))}
        </svg>
        {frozen && (
          <div key={target.y} className="frozen" style={{ top: hidden, width: size.width }}>
            <Paper book={book} sheet={sheet} f={w.f} from={leaf.header} to={leaf.header} tight />
          </div>
        )}
      </div>
    </div>
  )
}

/** The height of the strip with the name of the file, above the sheet. */
const TAB = 31

/** Finds the position of a sheet at which the cells in question can be read, together with what belongs to them. */
function place({ sheet, columns, dates, names }: Leaf, spots: Spot[], area: Area) {
  const size = sizeOf(sheet)
  if (!area.width) return { x: 0, y: 0, scale: 1, turn: 0, row: 0 }
  const row = spots.length ? spots[Math.min(spots.length - 1, 4)].row : 0
  const amount = spots[0]?.column ?? 0
  const box = boxOf(sheet, row, amount)
  const narrow = area.width < 520
  const margin = narrow ? 10 : 28
  const room = area.width - 2 * margin
  // The date, the name and the amount should be in sight at once, and what somebody wrote beside them.
  const note = columns.find((c) => c.role === 'remark')?.index
  const said = note === undefined ? '' : String(sheet.rows[row]?.[note]?.value ?? '')
  const seen = [dates, names, amount].filter((c) => c !== undefined).map((c) => boxOf(sheet, row, c))
  const left = Math.min(...seen.map((b) => b.x)) - 4
  const right =
    Math.max(
      ...seen.map((b) => b.x + b.width),
      said ? boxOf(sheet, row, note!).x + Math.min(210, said.length * 7 + 8) : 0,
    ) + 8
  const scale = Math.max(
    narrow ? 0.64 : 0.76,
    Math.min(1.06, Math.max(room / size.width, spots.length ? room / (right - left) : 0.86)),
  )
  const [width, height] = [size.width * scale, (TAB + size.height) * scale]
  // If not everything fits, the amount and the note are worth more than the date.
  const wish = !spots.length
    ? margin
    : (right - left) * scale <= room
      ? margin + (room - (right - left) * scale) / 2 - left * scale
      : area.width - margin - right * scale
  const x = width <= room ? (area.width - width) / 2 : Math.min(margin, Math.max(area.width - margin - width, wish))
  const lift = area.top + area.height * 0.46 - (TAB + box.y + ROW / 2) * scale
  const y =
    height <= area.height - 40
      ? area.top + 20
      : Math.min(area.top + 20, Math.max(area.top + area.height - 20 - height, lift))
  return { x, y, scale, turn: narrow ? 0 : -0.6, row }
}
