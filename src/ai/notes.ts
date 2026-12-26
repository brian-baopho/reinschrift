// The notes no rule understands: which ones there are, and what the language model makes of them.

import { noteKey, type Reading, readingOf } from '../engine/desk.ts'
import type { Report, Share } from '../engine/close.ts'
import type { Entry } from '../engine/types.ts'
import { signalIn } from '../engine/remarks.ts'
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
  const everywhere = new Set(r.parts.now.filter((p) => p.entries.filter((e) => e.remark).length > p.entries.length * 0.6).flatMap((p) => p.entries))
  for (const e of r.entries) {
    const key = noteKey(e.remark)
    if (!/[a-z]{3}/.test(key) || signalIn(e.remark, e.date?.slice(0, 7) ?? r.month)) continue
    if (!list.has(key)) list.set(key, { note: e.remark.slice(0, MOST.letters), entries: [], reading: readingOf(r.hints, e.remark), everywhere: everywhere.has(e) })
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

/** Notes on this customer's rows that could explain why it buys less, or more. A guess, never a proof. */
export const cluesFor = (r: Report, party: Share, change: number) =>
  unknownNotes(r).filter((u) => u.reading?.clue === (change < 0 ? 'less' : 'more') && u.entries.some((e) => party.entries.includes(e)))
