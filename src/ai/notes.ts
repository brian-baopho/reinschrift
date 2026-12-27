// What no rule understands: notes that somebody typed next to a booking, and names that every office
// writes in its own words. Which ones there are, and what the language model makes of them.

import { noteKey, type Reading, readingOf } from '../engine/desk.ts'
import type { Report, Share } from '../engine/close.ts'
import { type Entry, worth } from '../engine/types.ts'
import { isWaiting, signalIn } from '../engine/remarks.ts'
import { MOST } from './model.ts'

export interface Unknown {
  /** The way somebody typed it. */
  note: string
  entries: Entry[]
  /** Undefined as long as nobody has read it. */
  reading?: Reading
  /** From a list with such a text in nearly every row. Then it describes the booking and is no note. */
  everywhere?: boolean
}

export function unknownNotes(r: Report): Unknown[] {
  const list = new Map<string, Unknown>()
  const everywhere = new Set(
    r.parts.now
      .filter((p) => p.entries.length > 5 && p.entries.filter((e) => e.remark).length > p.entries.length * 0.6)
      .flatMap((p) => p.entries),
  )
  for (const e of r.entries) {
    const key = noteKey(e.remark)
    if (!/[a-z]{3}/.test(key) || isWaiting(e.remark) || signalIn(e.remark, e.date?.slice(0, 7) ?? r.month)) continue
    if (!list.has(key))
      list.set(key, {
        note: e.remark.slice(0, MOST.letters),
        entries: [],
        reading: readingOf(r.hints, e.remark),
        everywhere: everywhere.has(e),
      })
    list.get(key)!.entries.push(e)
  }
  return [...list.values()].slice(0, MOST.notes)
}

export const matters = (u: Unknown) => !!u.reading && (u.reading.signal !== 'none' || !!u.reading.clue)

/** What the note says, unless that is only the note once more. */
export function meaningOf(note: string, reading: Reading | undefined, lang: 'en' | 'de'): string {
  const says = reading?.says?.[lang] ?? ''
  const bare = (text: string) => text.toLowerCase().replace(/[^\p{L}\d]/gu, '')
  return bare(note).includes(bare(says)) ? '' : says
}

/**
 * Kinds of cost or products that are not in the report by that name, and the names they could belong
 * to: those of last month's report, or of the longest list if there is none. Names of customers are
 * the same in every language, so they are left to the rules.
 */
export function foreignNames(r: Report): { report: string[]; names: string[] } {
  const none = { report: [], names: [] }
  if (r.partner !== 'group' && r.partner !== 'item') return none
  const parties = r.parties.filter((p) => p.now || p.before)
  const size = (list: Entry[]) => list.reduce((s, e) => s + Math.abs(worth(e)), 0)
  const tables = (of: (p: Share) => Entry[]) => [
    ...Map.groupBy(
      parties.flatMap((party) => of(party).map((e) => ({ party, e }))),
      ({ e }) => `${e.file}|${e.sheet}`,
    ).values(),
  ]
  const larger = (a: { e: Entry }[], b: { e: Entry }[]) => size(b.map((x) => x.e)) - size(a.map((x) => x.e))
  // Last month's report has a word for everything. A single office has only its own, so there the longest list wins.
  const [last] = tables((p) => p.earlier)
    .filter((list) => new Set(list.map((x) => x.e.unit)).size > 1)
    .sort(larger)
  const [longest] = tables((p) => p.entries).sort(
    (a, b) => new Set(b.map((x) => x.party)).size - new Set(a.map((x) => x.party)).size || larger(a, b),
  )
  const known = new Set(
    parties.some((p) => Object.keys(p.last).length)
      ? parties.filter((p) => Object.keys(p.last).length)
      : (last ?? longest ?? []).map((x) => x.party),
  )
  const names = parties.filter((p) => !known.has(p)).sort((a, b) => Math.abs(b.now) - Math.abs(a.now))
  return names.length && known.size
    ? {
        report: [...known].map((p) => p.name).slice(0, MOST.names),
        names: names.map((p) => p.name).slice(0, MOST.names),
      }
    : none
}

/** Notes on this customer's rows that could explain why it buys less, or more. A guess, never a proof. */
export const cluesFor = (r: Report, party: Share, change: number) =>
  unknownNotes(r).filter(
    (u) => u.reading?.clue === (change < 0 ? 'less' : 'more') && u.entries.some((e) => party.entries.includes(e)),
  )
