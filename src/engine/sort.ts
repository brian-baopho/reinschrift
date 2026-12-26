// Sorts the pile on the desk: which month is it about, who sent which table, which table is last
// month's, which one is an older copy of another.

import { amountColumn, entriesOf, type Table } from './table.ts'
import type { Book, Column, Entry, Note } from './types.ts'
import { fold, monthsIn, shiftMonth } from './values.ts'
import { distance } from './remarks.ts'
import { FILLER, unitKey } from './words.ts'

/** A table that says something about this month or the one before. */
export interface Part {
  table: Table
  column: Column
  month: string
  /** Who sent it. Empty if every row names its own region. */
  unit: string
  entries: Entry[]
}

const mode = <T>(list: T[]): T | undefined => {
  const count = new Map<T, number>()
  for (const v of list) count.set(v, (count.get(v) ?? 0) + 1)
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0]
}

const place = (t: Table) => `${t.title}\n${t.sheet.name}\n${t.book.file}`

/** The months a table is about: columns named after months, else its title, else its dates. */
function monthsOf(table: Table, year: string): { wide: string[]; named: string[]; dated?: string } {
  const months = table.columns.filter((c) => c.month && (c.role === 'amount' || c.role === 'gross'))
  const amount = amountColumn(table, '') ?? amountColumn(table, months[0]?.month ?? '')
  const dated = mode(amount ? entriesOf(table, amount).flatMap((e) => (e.date ? [e.date.slice(0, 7)] : [])) : [])
  const own = /20\d\d/.exec(place(table))?.[0] ?? dated?.slice(0, 4) ?? year
  const named = [...new Set([table.title, table.sheet.name, table.book.file].flatMap(monthsIn).map((m) => (m.startsWith('-') ? own + m : m)))]
  // A column called "Dez" in a file about January belongs to the year before.
  const full = (m: string) => (!m.startsWith('-') ? m : [own, String(+own - 1), String(+own + 1)].slice(0, named.length ? 3 : 1).map((y) => y + m).sort((a, b) => (named.length ? distance(a, named[0]) - distance(b, named[0]) : 0))[0])
  return { wide: months.map((c) => (c.month = full(c.month!))), named, dated }
}

export function reportMonth(tables: Table[], expected?: string): string | undefined {
  const year = mode(tables.flatMap((t) => [...place(t).matchAll(/20\d\d/g)].map((m) => m[0]))) ?? tables.map((t) => t.book.modified?.slice(0, 4)).find(Boolean) ?? String(new Date().getFullYear())
  const votes = new Map<string, Set<string>>()
  for (const table of tables) {
    const { wide, named, dated } = monthsOf(table, year)
    const speaks = named.length === 1 ? named : wide.length ? wide : named.length || !dated ? named : [dated]
    for (const m of speaks) votes.set(m, (votes.get(m) ?? new Set()).add(table.book.file))
  }
  const best = [...votes].sort((a, b) => b[1].size - a[1].size || Number(b[0] === expected) - Number(a[0] === expected) || (a[0] < b[0] ? 1 : -1))
  return best[0]?.[0]
}

/** Gives every table its part: this month, last month, both, or none. */
export function castParts(tables: Table[], month: string, notes: Note[]): { now: Part[]; before: Part[] } {
  const previous = shiftMonth(month, -1)
  const result = { now: [] as Part[], before: [] as Part[] }
  for (const table of tables) {
    const { wide, named, dated } = monthsOf(table, month.slice(0, 4))
    const own = named.includes(month) ? month : named.includes(previous) ? previous : dated === month || dated === previous ? dated : (named[0] ?? dated ?? month)
    const add = (m: string, column: Column | undefined, rows = (list: Entry[]) => list) => {
      const entries = column ? rows(entriesOf(table, column, m)) : []
      // Quantities, notes and dates in the row are about the month of the file, not about the column beside it.
      if (m !== own && column !== amountColumn(table, own)) for (const e of entries) Object.assign(e, { quantity: undefined, price: undefined, delivery: undefined, date: undefined, remark: '', status: '' })
      // A sheet without a single amount still says who has not reported yet.
      if (column && (entries.length || m === month)) return result[m === month ? 'now' : 'before'].push({ table, column, month: m, unit: '', entries })
    }
    const now = add(month, amountColumn(table, month, own))
    const before = add(previous, amountColumn(table, previous, own) ?? (own === month ? table.columns.find((c) => c.role === 'before') : undefined))
    // An export of several months has last month in the same rows, if it covers the whole of it.
    if (now && !before) {
      add(previous, amountColumn(table, month, own), (list) => {
        const days = list.filter((e) => !e.covers && e.date?.startsWith(previous))
        const span = days.map((e) => Number(e.date!.slice(8))).sort((a, b) => a - b)
        return days.length > 9 && span[0] <= 5 && span[span.length - 1] >= 25 ? days : []
      })
    }
    if (!now && !before) notes.push({ kind: 'other_file', file: table.book.file, entries: [], why: { month: wide.at(-1) ?? own } })
  }
  return result
}

// ---- who sent it -------------------------------------------------------------------------------------

/** What is left of "Umsatz Nord November 2026.xlsx" without everything that is not a name: "Nord". */
function nameIn(text: string, common: Set<string>, costs: boolean): string {
  const words = text.replace(/\.(xlsx|csv|tsv|txt)$/i, '').replace(/(\p{L})(\d)/gu, '$1 $2').replace(/(\d)(\p{L})/gu, '$1 $2').split(/[^\p{L}\d&-]+|(?<!\p{L})-|-(?!\p{L})/u).filter(Boolean)
  const kept = words.filter((word) => {
    const f = fold(word)
    if (!f || common.has(f) || monthsIn(word).length || /^\d+$/.test(f)) return false
    if (costs && /^(sales|verkauf|einkauf)$/.test(f)) return true
    return !f.split(' ').every((piece) => FILLER.test(piece) && piece.replace(FILLER, '') === '')
  })
  return kept.length && kept.length <= 4 ? kept.join(' ') : ''
}

/** "Lindwerth Filiale Hamburg" and "Region Süd – März" say who it is, whatever the file is called. */
const LABELLED = /(?<!\p{L})(?:Filiale|Region|Verkaufsgebiet|Vertriebsgebiet|Gebiet|Niederlassung|Standort|Zweigstelle|Verkaufsbüro|Abteilung|Bereich|Branch|Store|Office|Department):?\s+(\p{Lu}[\p{L}&-]*(?:\s+(?:(?:am|an der|im|bei|&|und|and)\s+)?\p{Lu}[\p{L}&-]*){0,2})/u

export function nameUnits(now: Part[], before: Part[], known: string[]) {
  const all = [...now, ...before]
  const files = [...new Set(all.map((p) => p.table.book.file))]
  // A word in every file name is the company, not the region.
  const counts = new Map<string, number>()
  for (const f of files) for (const word of new Set(fold(f).split(' '))) counts.set(word, (counts.get(word) ?? 0) + 1)
  const common = new Set([...counts].filter(([, n]) => files.length > 2 && n === files.length).map(([word]) => word))
  const costs = isCost(all)

  const spelled = new Map<string, string>()
  const spell = (name: string) => {
    const key = unitKey(name)
    if (!spelled.has(key)) spelled.set(key, name)
    return spelled.get(key)!
  }
  known.forEach(spell)
  // Last month first: a hand-made report often lists all regions, and that is how they are called here.
  // Then the files of one sender each, and at the end those whose rows name several senders.
  const own = (p: Part) => [...new Set(p.entries.filter((e) => !e.covers && e.unit).map((e) => e.unit))]
  const rank = (p: Part) => (before.includes(p) ? 0 : own(p).length > 1 ? 2 : 1)
  for (const part of all.sort((a, b) => rank(a) - rank(b))) {
    const { table } = part
    const listed = own(part)
    // Several sheets of one file: the name is on the sheet, not on the file.
    const several = all.some((p) => p !== part && p.table.book === table.book && p.table.sheet !== table.sheet && p.month === part.month)
    const sources = several ? [table.sheet.name, ...table.title.split('\n')] : [table.book.file, ...table.title.split('\n'), table.sheet.name]
    const words = ` ${fold(sources.join(' '))} `
    const labelled = nameIn(LABELLED.exec(table.title)?.[1] ?? '', common, costs)
    const found = labelled || (sources.map((s) => nameIn(s, common, costs)).find(Boolean) ?? '')
    const known = [...spelled.values()].find((name) => words.includes(` ${fold(name)} `) || sources.some((s) => unitKey(nameIn(s, common, costs) || '?') === unitKey(name)))
    const match = listed.filter((u) => spelled.has(unitKey(u))).length
    if (listed.length > 1 && (before.includes(part) || !(known ?? found) || match >= listed.length / 2 || now.length === 1)) {
      for (const e of part.entries) e.unit = e.unit && !e.covers ? spell(e.unit) : ''
    } else {
      part.unit = spell(known ?? (found || (listed.length === 1 ? listed[0] : several ? table.sheet.name : table.book.file.replace(/\.\w+$/, ''))))
      for (const e of part.entries) e.unit = part.unit
    }
  }
}

export const isCost = (parts: Part[]) => {
  const words = parts.map((p) => fold(`${place(p.table)} ${p.column.title} ${p.table.columns.map((c) => c.title).join(' ')}`)).join(' ')
  const count = (r: RegExp) => (words.match(r) ?? []).length
  return count(/\b(\w*kosten\w*|costs?|expenses?|aufwand|ausgaben|spend\w*|lieferant\w*|supplier\w*|vendor\w*|kreditor\w*)\b/g) > count(/\b(\w*umsatz\w*|\w*umsaetze|sales|revenue|turnover|erloes\w*|kunden?\w*|customers?|verkauf\w*|verkaeufe)\b/g)
}

// ---- older copies ------------------------------------------------------------------------------------

const rowKey = (e: Entry) => [fold(e.id || e.article), e.line, ...(e.id || e.article ? [] : [e.date ?? '', fold(e.party), fold(e.group), fold(e.item)])].join('|')

/** The share of the rows of the smaller table that the other one has, too. */
export function overlap(a: Part, b: Part): number {
  const [x, y] = [a, b].map((p) => p.entries.filter((e) => !e.covers).map(rowKey))
  const [few, many] = x.length <= y.length ? [x, new Set(y)] : [y, new Set(x)]
  return few.length ? few.filter((k) => many.has(k)).length / few.length : 0
}

/** How much speaks for `a` being the newer of two copies. Negative: `b` is newer. */
export function newer(a: Part, b: Part): number {
  const latest = (p: Part) => p.entries.map((e) => e.date ?? '').sort().pop() ?? ''
  const said = (p: Part) => /stand[: ]+(?:vom )?(\d{1,2})\.(\d{1,2})\.(\d{4})/i.exec(p.table.around)?.slice(1).reverse().map((s) => s.padStart(2, '0')).join('') ?? ''
  const word = (p: Part) => {
    const name = ` ${fold(`${p.table.book.file} ${p.table.sheet.name}`.replace(/([a-z])(\d)/gi, '$1 $2'))} `
    return Number(/ (neu|neue|new|korr\w*|corr\w*|aktuell|update\w*|rev|v 2|v 3|2) /.test(name)) - 2 * Number(/ (alt|old|entwurf|draft|vorab|vorlaeufig|kopie|copy|backup|sicherung|obsolet\w*|v 1|v 0) /.test(name)) - 3 * Number(p.table.sheet.hidden)
  }
  const compare = (x: string | number, y: string | number) => (x && y && x !== y ? (x > y ? 1 : -1) : 0)
  return compare(said(a), said(b)) * 3 + compare(a.table.book.modified ?? '', b.table.book.modified ?? '') * 2 + compare(latest(a), latest(b)) + compare(a.entries.length, b.entries.length) + (word(a) - word(b))
}

export const booksOf = (parts: Part[]): Book[] => [...new Set(parts.map((p) => p.table.book))]
