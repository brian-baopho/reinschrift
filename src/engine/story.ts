// What the numbers of a report say. The screen, the Excel file, the slides and the language model all
// start from here, so they cannot tell different stories.

import type { Report, Share } from './close.ts'
import { sum } from './close.ts'
import type { Table } from './columns.ts'
import { isWaiting } from './remarks.ts'
import { type Cause, type Cents, type Entry, type Note, type Question, worth } from './types.ts'
import { fold } from './values.ts'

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
  /** Units whose file for last month came only after its report. */
  late: Share[]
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
      const [now, before] = [
        from(party.entries),
        from(party.earlier) +
          Object.entries(party.last).reduce((s, [unit, amount]) => s + (both.has(unit) ? amount : 0), 0),
      ]
      return { party, now, before, change: now - before }
    })
    .filter((m) => m.now || m.before)
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
}

export function tell(r: Report): Story {
  const change = r.comparable && {
    cents: r.comparable.now - r.comparable.before,
    share: share(r.comparable.now, r.comparable.before),
  }
  const last = r.units.reduce((s, u) => s + (u.before ?? 0), 0) + r.absent.reduce((s, u) => s + (u.before ?? 0), 0)

  const [mover, ...rest] = moversOf(r)
  const total = (value: (m: Mover) => Cents) => rest.reduce((s, m) => s + value(m), 0)
  const others = {
    count: rest.length,
    now: total((m) => m.now),
    before: total((m) => m.before),
    change: total((m) => m.change),
  }

  const [both, fresh] = [r.units.filter((u) => u.before !== undefined), r.units.filter((u) => u.before === undefined)]
  const [moved, whole] = [mover?.change ?? 0, (mover?.change ?? 0) + others.change]
  const known = r.comparable && r.detailed && moved
  return {
    change,
    main: !!r.comparable && Math.abs(r.comparable.now) * 2 >= Math.abs(r.total),
    both,
    fresh,
    late: both.some((u) => !u.earlier.length)
      ? both.filter((u) => u.earlier.length && u.before === sum(u.earlier))
      : [],
    naive: last ? share(r.naive, last) : undefined,
    mover: known ? mover : undefined,
    others,
    again: !!known && !!mover.party.moved && Math.sign(mover.party.moved) === Math.sign(moved),
    part:
      Math.sign(moved) !== Math.sign(whole)
        ? 'against'
        : Math.abs(moved) >= Math.abs(whole)
          ? 'whole'
          : Math.abs(moved) >= Math.abs(whole) / 2
            ? 'most'
            : 'spread',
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
  /** Some of its dates are mistyped. */
  slips: boolean
  notes: Note[]
  /** The file adds itself up somewhere, so its rows could be compared with something. */
  checked: boolean
}

/** One line per table. Both columns add up to the first and the last number of the calculation. */
export function sourcesOf(r: Report): Source[] {
  const from = (all: Entry[]) => ({
    units: [...new Set(all.map((e) => e.unit).filter(Boolean))],
    rows: all.filter((e) => !e.covers),
    naive: sum(all, (e) => e.naive),
    counts: sum(all),
    causes: [...new Set(r.lines.map((l) => l.cause))].filter((c) =>
      all.some((e) => e.steps.some((s) => s.change && s.cause === c)),
    ),
    slips: all.some((e) => e.slip),
    checked: all.some((e) => e.covers?.length && e.written !== undefined),
  })
  const list = [...Map.groupBy(r.parts.now, (p) => p.table)].map(([table, parts]): Source => {
    const all = parts.flatMap((p) => p.entries)
    return {
      table,
      column: parts[0].column.title,
      ...from(all),
      notes: r.notes.filter(
        (n) =>
          n.file === table.book.file &&
          (n.entries.length ? n.entries.some((e) => all.includes(e)) : n.kind === 'unit_as'),
      ),
    }
  })
  const listed = new Set(r.parts.now.flatMap((p) => p.entries))
  const moved = r.entries.filter((e) => !listed.has(e))
  return moved.length ? [...list, { ...from(moved), notes: [] }] : list
}

/** Something these files cannot prove, one way or the other. */
export type Gap =
  /** Files without a total of their own: nothing proves that all their rows are here. */
  | { kind: 'totals'; areas: string[]; files: string[]; entries: Entry[] }
  /**
   * Invoices of last month, left out here. Were they part of it? `listed`: its files name every invoice, and these are
   * not among them.
   */
  | { kind: 'past'; listed: boolean; entries: Entry[] }
  /** A note says that a paper is still missing. */
  | { kind: 'paper'; note: string; entries: Entry[] }
  /** Rows that do not say who or what they are for, while others do. They count, but only in the total. */
  | { kind: 'nameless'; entries: Entry[] }

export function gapsOf(r: Report): Gap[] {
  const blind = sourcesOf(r).filter((s) => s.table && s.counts && !s.checked)
  const known = new Set(r.parts.before.flatMap((p) => p.entries.map((e) => fold(e.id))))
  known.delete('')
  const past = r.entries.filter(
    (e) => e.steps.some((s) => s.cause === 'month' && s.why?.month === r.previous) && !known.has(fold(e.id)),
  )
  const papers = Map.groupBy(
    r.entries.filter((e) => worth(e) && isWaiting(e.remark)),
    (e) => fold(e.remark),
  )
  const nameless = r.parties.some((p) => p.now) ? r.entries.filter((e) => worth(e) && !e.name) : []
  return [
    ...(nameless.length ? [{ kind: 'nameless' as const, entries: nameless }] : []),
    ...(blind.length
      ? [
          {
            kind: 'totals' as const,
            areas: [...new Set(blind.flatMap((s) => s.units))],
            files: [...new Set(blind.map((s) => s.table!.book.file))],
            entries: blind.flatMap((s) => s.rows),
          },
        ]
      : []),
    ...(past.length && r.units.some((u) => u.before !== undefined)
      ? [{ kind: 'past' as const, listed: known.size > 0, entries: past }]
      : []),
    ...[...papers.values()].map((entries) => ({
      kind: 'paper' as const,
      note: entries.map((e) => e.remark).find((note) => note !== note.toUpperCase()) ?? entries[0].remark,
      entries,
    })),
  ]
}

/** The amount somebody means who points at a cell of this month: the one in it, or else the first one in its row. */
export function entryAt(
  r: Report,
  { file, sheet, row, column }: Pick<Entry, 'file' | 'sheet' | 'row' | 'column'>,
): Entry | undefined {
  const own = r.entries.filter((e) => e.file === file && e.sheet === sheet && e.row === row && e.column >= 0)
  return own.find((e) => e.column === column) ?? own[0]
}

export const openOnes = (r: Report): Question[] => r.questions.filter((q) => !q.answer)

/** What the total would be with the other answer. If there are several, the one that moves it the furthest. */
export const otherwise = (r: Report, q: Question): Cents | undefined =>
  [...new Set([...q.options, q.suggest])]
    .map((o) => r.totalWith(q, o))
    .filter((t) => t !== r.total)
    .sort((a, b) => Math.abs(b - r.total) - Math.abs(a - r.total))[0]

/**
 * A number somebody has to type in can be anything, and two open questions about the same amount have a say in each
 * other. Then no digit is certain.
 */
export function isVague(r: Report): boolean {
  const open = openOnes(r).filter((q) => !aboutNames(q))
  const all = open.flatMap((q) => [...new Set([...q.entries, ...(q.also ?? [])])])
  return open.some((q) => q.input) || new Set(all).size < all.length
}

/**
 * Between which results the month can still end: as totals, and as changes against last month if the open questions are
 * only about units that have one.
 */
export function reach(r: Report): { totals: Cents[]; shares?: number[] } | undefined {
  const totals = [Math.min(...r.outcomes), Math.max(...r.outcomes)]
  if (isVague(r) || totals[0] === totals[1]) return undefined
  const { change, main, both } = tell(r)
  const compared = openOnes(r).every(
    (q) => aboutNames(q) || q.entries.every((e) => both.some((u) => u.name === e.unit)),
  )
  return {
    totals,
    shares:
      change && main && compared
        ? totals.map((t) => share(r.comparable!.now + t - r.total, r.comparable!.before))
        : undefined,
  }
}

/** Customers who only seem to buy less or more: an amount of theirs counts in another month. */
export function shifted(r: Report) {
  const moved = (e: Entry) =>
    e.steps.filter((s) => s.change && (s.cause === 'cutoff' || (s.cause === 'carried' && s.why?.months === 1)))
  return !r.detailed || !r.comparable
    ? []
    : moversOf(r)
        .flatMap(({ party, change }) => {
          const entries = r.entries.filter((e) => party.members.includes(e.name) && moved(e).length)
          const steps = entries.flatMap(moved)
          const amount = steps.reduce((s, step) => s + step.change, 0)
          // What comes from last month is missing there, so it makes twice the difference.
          const effect = steps.reduce((s, step) => s + step.change * (step.cause === 'carried' ? 2 : 1), 0)
          return effect * change > 0 && Math.abs(effect) * 2 >= Math.abs(change)
            ? [
                {
                  name: party.name,
                  change,
                  amount,
                  all: Math.abs(effect) >= Math.abs(change),
                  month: String(steps[0].why?.month),
                  entries,
                },
              ]
            : []
        })
        .slice(0, 2)
}

/** Questions about names move money from one line to another. The total does not depend on them. */
export const aboutNames = (q: Question) =>
  q.kind === 'same' || q.kind === 'names' || q.kind === 'renamed' || q.kind === 'sender'

/** Is a number still in pencil, because an open question could change it? Without a unit or a party: the total. */
export const unsettled = (r: Report, { unit, party }: { unit?: string; party?: Share } = {}) =>
  openOnes(r).some((q) => {
    if (!aboutNames(q))
      return q.entries.some((e) => (!unit || e.unit === unit) && (!party || party.members.includes(e.name)))
    if (!party || q.kind === 'renamed' || q.kind === 'sender') return false
    return (
      q.kind === 'names' ||
      [q.why.a, q.why.b].some((name) => party.members.some((m) => m.toLowerCase().includes(String(name).toLowerCase())))
    )
  })
