// Small helpers to write workbooks by hand inside a test.

import { closeMonth, type Memory, type Report } from '../src/engine/close.ts'
import type { Hints } from '../src/engine/desk.ts'
import type { Book, Cell, Look, Sheet } from '../src/engine/types.ts'

export type Value = string | number | null | undefined | Cell
const looks: Look[] = [
  { format: '' },
  { format: 'dd.mm.yyyy' },
  { format: '#,##0.00', strike: true },
  { format: '[$CHF] #,##0.00' },
  { format: '#,##0.00', bold: true },
  { format: '[$$-409]#,##0.00' },
  { format: '#,##0.00 €' },
  { format: '', fill: '#ffff00' },
  { format: '', fill: '#f8cbad' },
]

export const day = (iso: string): Cell => ({ value: Date.parse(iso) / 864e5 + 25569, kind: 'date', look: 1 })
export const struck = (value: number): Cell => ({ value, kind: 'number', look: 2 })
export const francs = (value: number): Cell => ({ value, kind: 'number', look: 3 })
export const formula = (text: string, value: number): Cell => ({ value, kind: 'number', formula: text, look: 0 })
export const broken = (value = '#REF!'): Cell => ({ value, kind: 'error', look: 0 })

export function sheet(name: string, rows: Value[][], more: Partial<Sheet> = {}): Sheet {
  const cell = (v: Value): Cell | undefined =>
    v === null || v === undefined
      ? undefined
      : typeof v === 'object'
        ? v
        : { value: v, kind: typeof v === 'number' ? 'number' : 'text', look: 0 }
  return { name, hidden: false, rows: rows.map((r) => r.map(cell)), hiddenRows: [], widths: [], merges: [], ...more }
}

export function book(file: string, content: Value[][] | Sheet[], modified?: string): Book {
  const sheets =
    content.length && 'name' in content[0] ? (content as Sheet[]) : [sheet('Tabelle1', content as Value[][])]
  return { file, sheets, looks, modified }
}

export function close(
  books: Book[],
  answers: Record<string, string> = {},
  more: { memory?: Memory; hints?: Hints } = {},
): Report {
  const report = closeMonth({ books, answers, ...more })
  if (!report) throw new Error('no month found')
  return report
}

export const euros = (cents: number | undefined) => (cents === undefined ? undefined : Math.round(cents) / 100)
export const units = (r: Report) => Object.fromEntries(r.units.map((u) => [u.name, euros(u.now)]))
export const parties = (r: Report) =>
  Object.fromEntries(r.parties.filter((p) => p.now).map((p) => [p.name, euros(p.now)]))
export const causes = (r: Report) => Object.fromEntries(r.lines.map((l) => [l.cause, euros(l.change)]))
export const asked = (r: Report) => r.questions.map((q) => q.kind)

function cell(text: string): Value {
  if (!text) return undefined
  // "[yellow] 1200" is a cell with a colour behind it.
  const colour = /^\[(yellow|orange)\] ?(.*)$/.exec(text)
  if (colour) {
    const [inner, look] = [cell(colour[2]), colour[1] === 'yellow' ? 7 : 8]
    return typeof inner === 'object' && inner
      ? { ...inner, look }
      : { value: inner ?? '', kind: typeof inner === 'number' ? 'number' : 'text', look }
  }
  const date = /^(\d\d)\.(\d\d)\.(\d{4})$/.exec(text)
  if (date) return day(`${date[3]}-${date[2]}-${date[1]}`)
  if (/^-?\d+(\.\d+)?$/.test(text)) return Number(text)
  if (/^[$€]\d/.test(text)) return { value: Number(text.slice(1)), kind: 'number', look: text[0] === '$' ? 5 : 6 }
  if (/^=/.test(text))
    return { value: Number(text.split(' ')[1]), kind: 'number', formula: text.split(' ')[0].slice(1), look: 0 }
  return text.replace(/^"(.*)"$/, '$1')
}

/** A file drawn as text. "== Name" starts a sheet, "in quotes" is text even if it looks like a number. */
export function draw(name: string, drawn: string): Book {
  const parts = drawn.split(/^\s*== (.+)$/m)
  const rows = (text: string) =>
    text
      .replace(/^\n|\n\s*$/g, '')
      .split('\n')
      .map((line) => line.split('|').map((c) => c.trim()))
  if (/\.(csv|txt)$/.test(name))
    return {
      file: name,
      looks,
      sheets: [
        sheet(
          'CSV',
          rows(drawn).map((r) =>
            r.map((v): Cell | undefined =>
              v ? { value: v.replace(/^"(.*)"$/, '$1'), kind: 'text', look: 0 } : undefined,
            ),
          ),
        ),
      ],
    }
  const sheets =
    parts.length > 1
      ? parts.slice(1).flatMap((text, i) => (i % 2 ? [] : [[text, parts[i + 2]]]))
      : [['Tabelle1', drawn]]
  return {
    file: name,
    looks,
    sheets: sheets.map(([title, text]) =>
      sheet(
        title,
        rows(text).map((r) => r.map(cell)),
      ),
    ),
  }
}
