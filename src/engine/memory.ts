// The Excel file remembers. A hidden sheet holds last month's answers and totals, so there is no
// account and nothing is stored anywhere else: whoever drops the file in next month has the memory.

import type { Memory } from './close.ts'
import type { Book } from './types.ts'

export const MEMORY_SHEET = '_reinschrift'

/** The memory as text, in pieces that fit into Excel cells. */
export const pack = (memory: Memory): string[] => ['reinschrift', ...(JSON.stringify(memory).match(/[\s\S]{1,30000}/g) ?? [])]

/** Takes last month's report out of a pile of files. The files that remain are the new month. */
export function unpack(all: Book[]): { books: Book[]; memory?: Memory } {
  const books: Book[] = []
  const found: Memory[] = []
  for (const book of all) {
    const sheet = book.sheets.find((s) => s.name === MEMORY_SHEET)
    const memory = sheet && parse(sheet.rows.slice(1).map((row) => row[0]?.value ?? '').join(''))
    if (memory) found.push(memory)
    // Even with a damaged memory it is still a report, not one of its sources.
    if (!sheet) books.push(book)
  }
  return { books, memory: found.sort((a, b) => (a.month < b.month ? 1 : -1))[0] }
}

/** Anybody can change a file, so nothing in it is trusted: every field has to be what it should be. */
function parse(text: string): Memory | undefined {
  let m: Partial<Memory>
  try {
    m = JSON.parse(text)
  } catch {
    return undefined
  }
  const words = (...list: unknown[]) => list.every((v) => typeof v === 'string' && v.length < 500)
  const list = <T>(value: unknown, fits: (item: T) => boolean): T[] => (Array.isArray(value) ? value.filter((item) => item && fits(item)) : [])
  if (!m || typeof m.month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(m.month) || !Number.isSafeInteger(m.total)) return undefined
  return {
    month: m.month,
    total: m.total!,
    answers: Object.fromEntries(Object.entries(m.answers ?? {}).filter(([id, answer]) => words(id, answer))),
    units: list<Memory['units'][0]>(m.units, (u) => words(u.name) && Number.isSafeInteger(u.total)),
    parties: list<Memory['parties'][0]>(m.parties, (p) => words(p.name) && Number.isSafeInteger(p.total) && (p.before === undefined || Number.isSafeInteger(p.before)) && Array.isArray(p.members) && p.members.length > 0 && words(...p.members)),
    left: list<Memory['left'][0]>(m.left, (l) => words(l.key, l.id, l.party, l.group, l.unit) && /^(returned|cutoff)$/.test(l.reason) && /^[^|]+\|[^|]*\|[A-Z]+\d+$/.test(l.key) && Number.isSafeInteger(l.amount)),
  }
}
