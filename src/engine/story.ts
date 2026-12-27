// What the numbers of a report say. The screen, the Excel file, the slides and the language model all
// start from here, so they cannot tell different stories.

import type { Report, Share } from './close.ts'
import { sum } from './close.ts'
import type { Table } from './columns.ts'
import type { Cause, Cents, Entry, Note, Question } from './types.ts'

export interface Mover {
  party: Share
  now: Cents
  before: Cents
  change: Cents
}

export interface Story {
  /** Change against last month, only counting who reported in both. */
  change?: { cents: Cents; share: number }
  /** Is that most of the month? If not, the total says more than the change. */
  main: boolean
  /** Units with a number for both months, and those that are new. */
  both: Share[]
  fresh: Share[]
  /** What a quick look would have said: Excel's sum against last month's total. */
  naive?: number
  /** The customer who moved the month the most, and all others together. */
  mover?: Mover
  /** The mover went the same way the month before. */
  again: boolean
  others: { count: number; now: Cents; before: Cents; change: Cents }
  /** How much of the change the mover explains. */
  part: 'whole' | 'most' | 'spread' | 'against'
  /** Did all of them move the same way? */
  units: 'fell' | 'grew' | 'mixed'
  /** The one that moved the most money. */
  far?: Share
}

export const share = (now: Cents, before: Cents) => (before ? (now - before) / Math.abs(before) : 0)

/** Customers by how much they moved the month, counting only units that reported in both. */
export function moversOf(r: Report): Mover[] {
  const both = new Set(r.units.filter((u) => u.before !== undefined).map((u) => u.name))
  const from = (list: Entry[]) => sum(list.filter((e) => both.has(e.unit)))
  return r.parties
    .map((party) => {
      const [now, before] = [from(party.entries), from(party.earlier) + Object.entries(party.last).reduce((s, [unit, amount]) => s + (both.has(unit) ? amount : 0), 0)]
      return { party, now, before, change: now - before }
    })
    .filter((m) => m.now || m.before)
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
}

export function tell(r: Report): Story {
  const change = r.comparable && { cents: r.comparable.now - r.comparable.before, share: share(r.comparable.now, r.comparable.before) }
  const last = r.units.reduce((s, u) => s + (u.before ?? 0), 0) + r.absent.reduce((s, u) => s + (u.before ?? 0), 0)

  const [mover, ...rest] = moversOf(r)
  const total = (value: (m: Mover) => Cents) => rest.reduce((s, m) => s + value(m), 0)
  const others = { count: rest.length, now: total((m) => m.now), before: total((m) => m.before), change: total((m) => m.change) }

  const [both, fresh] = [r.units.filter((u) => u.before !== undefined), r.units.filter((u) => u.before === undefined)]
  const [moved, all] = [mover?.change ?? 0, (mover?.change ?? 0) + others.change]
  const known = r.comparable && r.detailed && moved
  return {
    change, main: !!r.comparable && Math.abs(r.comparable.now) * 2 >= Math.abs(r.total), both, fresh, naive: last ? share(r.naive, last) : undefined, mover: known ? mover : undefined, others,
    again: !!known && !!mover.party.moved && Math.sign(mover.party.moved) === Math.sign(moved),
    part: Math.sign(moved) !== Math.sign(all) ? 'against' : Math.abs(moved) >= Math.abs(all) ? 'whole' : Math.abs(moved) >= Math.abs(all) / 2 ? 'most' : 'spread',
    units: both.every((u) => u.now < u.before!) ? 'fell' : both.every((u) => u.now > u.before!) ? 'grew' : 'mixed',
    far: [...both].sort((a, b) => Math.abs(b.now - b.before!) - Math.abs(a.now - a.before!))[0],
  }
}

/** What became of one table: what Excel's SUM makes of it, what counts, and why the two differ. */
export interface Source {
  /** Missing for amounts that last month's report has moved into this month. */
  table?: Table
  /** The title of the column with the amounts. */
  column?: string
  units: string[]
  /** Its rows, without the ones that are totals of others. */
  rows: Entry[]
  naive: Cents
  counts: Cents
  causes: Cause[]
  notes: Note[]
}

/** One line per table. Both columns add up to the first and the last number of the calculation. */
export function sourcesOf(r: Report): Source[] {
  const from = (all: Entry[]) => ({
    units: [...new Set(all.map((e) => e.unit).filter(Boolean))], rows: all.filter((e) => !e.covers), naive: sum(all, (e) => e.naive), counts: sum(all),
    causes: [...new Set(r.lines.map((l) => l.cause))].filter((c) => all.some((e) => e.steps.some((s) => s.change && s.cause === c))),
  })
  const list = [...Map.groupBy(r.parts.now, (p) => p.table)].map(([table, parts]): Source => {
    const all = parts.flatMap((p) => p.entries)
    return { table, column: parts[0].column.title, ...from(all), notes: r.notes.filter((n) => n.file === table.book.file && (n.entries.length ? n.entries.some((e) => all.includes(e)) : n.kind === 'unit_as')) }
  })
  const listed = new Set(r.parts.now.flatMap((p) => p.entries))
  const moved = r.entries.filter((e) => !listed.has(e))
  return moved.length ? [...list, { ...from(moved), notes: [] }] : list
}

/** The amount somebody means who points at a cell of this month: the one in it, or else the first one in its row. */
export function entryAt(r: Report, { file, sheet, row, column }: Pick<Entry, 'file' | 'sheet' | 'row' | 'column'>): Entry | undefined {
  const own = r.entries.filter((e) => e.file === file && e.sheet === sheet && e.row === row && e.column >= 0)
  return own.find((e) => e.column === column) ?? own[0]
}

export const openOnes = (r: Report): Question[] => r.questions.filter((q) => !q.answer)

/** Questions about names move money from one line to another. The total does not depend on them. */
export const aboutNames = (q: Question) => q.kind === 'same' || q.kind === 'names' || q.kind === 'renamed' || q.kind === 'sender'

/** Is a number still in pencil, because an open question could change it? Without a unit or a party: the total. */
export const unsettled = (r: Report, { unit, party }: { unit?: string; party?: Share } = {}) => openOnes(r).some((q) => {
  if (!aboutNames(q)) return q.entries.some((e) => (!unit || e.unit === unit) && (!party || party.members.includes(e.name)))
  if (!party || q.kind === 'renamed' || q.kind === 'sender') return false
  return q.kind === 'names' || [q.why.a, q.why.b].some((name) => party.members.some((m) => m.toLowerCase().includes(String(name).toLowerCase())))
})
