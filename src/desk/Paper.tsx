// One sheet of a file, as its author made it: the same widths, colours and bold headers. Row numbers
// and column letters are there because the app names cells, and the reader should find them.

import { memo } from 'react'
import type { Book, Cell, Sheet } from '../engine/types.ts'
import { columnLetter } from '../engine/read.ts'
import type { Formats } from '../words/format.ts'
import { shown } from './show.ts'

/** Pixels at 100 %, the sizes Excel uses. */
export const ROW = 20
export const TOP = 19
export const SIDE = 34

const count = (sheet: Sheet) => Math.min(40, Math.max(1, ...sheet.rows.map((r) => r.length)))
const wide = (sheet: Sheet, c: number) => Math.min(340, Math.max(26, Math.round((sheet.widths[c] ?? 11) * 7 + 5)))

/** Left edge of every column, and the right edge of the last one. */
export function edges(sheet: Sheet): number[] {
  const list = [SIDE]
  for (let c = 0; c < count(sheet); c++) list.push(list[c] + wide(sheet, c))
  return list
}

export const sizeOf = (sheet: Sheet) => ({ width: edges(sheet).at(-1)! + 1, height: TOP + sheet.rows.length * ROW + 1 })

/** Where a block of cells is on the paper. */
export function boxOf(sheet: Sheet, r1: number, c1: number, r2 = r1, c2 = c1) {
  const x = edges(sheet)
  const last = x.length - 2
  const [a, b] = [Math.min(c1, last), Math.min(c2, last)]
  return { x: x[a], y: TOP + r1 * ROW, width: x[b + 1] - x[a], height: (r2 - r1 + 1) * ROW }
}

interface Props {
  book: Book
  sheet: Sheet
  f: Formats
  /** Only these rows are built. A file with 50,000 rows must not become 50,000 table rows. */
  from: number
  to: number
  /** Without the empty space above the first row. */
  tight?: boolean
}

export const Paper = memo(function Paper({ book, sheet, f, from, to, tight }: Props) {
  const columns = Array.from({ length: count(sheet) }, (_, c) => c)
  const last = Math.min(to, sheet.rows.length - 1)
  const said = new Map(sheet.comments?.map(([r, c, text]) => [`${r} ${c}`, text]))
  return (
    <table className="paper" style={{ width: sizeOf(sheet).width }}>
      <colgroup>
        <col style={{ width: SIDE }} />
        {columns.map((c) => (
          <col key={c} style={{ width: wide(sheet, c) }} />
        ))}
      </colgroup>
      <thead>
        <tr>
          <th />
          {columns.map((c) => (
            <th key={c}>{columnLetter(c)}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {from > 0 && !tight && (
          <tr style={{ height: from * ROW }}>
            <th />
          </tr>
        )}
        {sheet.rows.slice(from, last + 1).map((row, i) => (
          <tr key={from + i} className={sheet.hiddenRows.includes(from + i) ? 'hidden-row' : undefined}>
            <th>{from + i + 1}</th>
            {columns.map((c) => {
              const cell = row[c]
              const note = said.get(`${from + i} ${c}`)
              if (!cell || cell.value === '')
                return (
                  <td key={c} className={note && 'n'} title={note} style={fill(book.looks[cell?.look ?? 0]?.fill)} />
                )
              const look = book.looks[cell.look]
              const right = look?.align ? look.align === 'right' : cell.kind === 'number' || cell.kind === 'date'
              return (
                <td
                  key={c}
                  className={
                    `${right ? 'r' : ''}${look?.bold ? ' b' : ''}${look?.strike ? ' s' : ''}${note ? ' n' : ''}` ||
                    undefined
                  }
                  title={note}
                  style={{
                    ...fill(look?.fill),
                    ...(look?.color && { color: look.color }),
                    ...(look?.align === 'center' && { textAlign: 'center' }),
                    ...(look?.size && look.size > 11.5 && { fontSize: Math.min(18, look.size * 1.25) }),
                  }}
                >
                  <span style={!right && cell.kind === 'text' ? { maxWidth: room(sheet, row, c) } : undefined}>
                    {shown(cell, look, f)}
                  </span>
                </td>
              )
            })}
          </tr>
        ))}
      </tbody>
    </table>
  )
})

/** Words that are too long run on over the empty cells beside them, as they do in Excel. */
function room(sheet: Sheet, row: (Cell | undefined)[], c: number) {
  let width = wide(sheet, c) - 5
  for (let next = c + 1; next < count(sheet) && !row[next]?.value; next++) width += wide(sheet, next)
  return width
}

const fill = (colour: string | undefined) => (colour ? { background: colour } : undefined)
