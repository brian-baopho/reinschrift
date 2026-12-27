// The sheets behind a report. They lie on the desk, and they go along in the Excel file.

import type { Report } from './close.ts'
import type { Book, Column, Entry, Sheet } from './types.ts'

export interface Leaf {
  key: string
  name: string
  book: Book
  sheet: Sheet
  /** Where the header is, and which columns hold dates and names. */
  header: number
  columns: Column[]
  dates?: number
  names?: number
  /** Last month's file. It stays in the drawer until a number needs it. */
  earlier: boolean
}

export const keyOf = (s: Pick<Entry, 'file' | 'sheet'>) => `${s.file}|${s.sheet}`

/** Every sheet that says something about this month or the one before, in the order of the files. */
export function leavesOf({ parts: { now, before }, partner }: Pick<Report, 'parts' | 'partner'>): Leaf[] {
  const list = new Map<string, Leaf>()
  for (const part of [...now, ...before]) {
    const { book, sheet, columns, header } = part.table
    const key = `${book.file}|${sheet.name}`
    if (list.has(key)) continue
    const at = (role: string) => columns.find((c) => c.role === role)?.index
    list.set(key, {
      key,
      name: book.sheets.length > 1 ? `${book.file}, ${sheet.name}` : book.file,
      book,
      sheet,
      columns,
      header: header.at(-1) ?? 0,
      dates: at('date'),
      names: at(partner === 'group' || partner === 'item' ? partner : 'party'),
      earlier: !now.includes(part),
    })
  }
  return [...list.values()].sort((a, b) => Number(a.earlier) - Number(b.earlier))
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
