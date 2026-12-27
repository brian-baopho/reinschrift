// What the checks work on: this month's tables, last month's, and what has come out of them so far.
//
// Every doubt ends in one of three ways. The files prove what is right: then it is corrected, and the
// proof is kept. The files leave it open: then it becomes a question. It looks odd but is fine: then
// nothing happens. No rule ever changes an amount without evidence in the files.

import type { Signal } from './remarks.ts'
import type { Part } from './sort.ts'
import { type Cause, type Cents, type Entry, type Note, type Question, type Why, worth } from './types.ts'
import { fold, MONTH_WORD } from './values.ts'

/** What a note means, for the notes no rule understands. */
export interface Reading {
  /** What it does to its booking, in the words of the rules. */
  signal: Signal
  /** Why somebody might be buying less or more. */
  clue?: 'less' | 'more'
  /** What the note means, for readers of both languages. */
  says?: { en: string; de: string }
}

/** What the language model may contribute: meanings of words. Never a number, never a decision. */
export interface Hints {
  /** By note, in folded form. */
  notes?: Record<string, Reading>
  /** Names from the files, as keys, and the name in the report that means the same. */
  names?: Record<string, string>
}

/** Upper case or umlauts make no difference, and the end of a very long note does not either. */
export const noteKey = (note: string) => fold(note.slice(0, 160))

/**
 * These readings need a word in the note that supports them. Otherwise the model sees tax in a cash discount, and a
 * later month in a sale after Christmas.
 */
const NEEDS: Partial<Record<Signal, RegExp>> = {
  credit: /gutschr|gutgeschr|erstatt|storn|korrektur|zurueck|rueck|retour|credit|refund|return|revers|\bback\b/,
  gross: /\b(?:mwst|ust|vat|tax|steuer|brutto|gross)/,
  wrong: /betrag|preis|summe|wert|amount|price|total|value|\bzu (?:hoch|viel|niedrig|wenig)|too (?:high|low|much)|\d/,
  returned: /^(?!.*\b(?:geht nicht|nicht moeglich|ausgeschlossen|not possible|(?:kein|no) (?:umtausch|exchange))\b)/,
  cutoff: new RegExp(
    `liefer|leistung|ware|versand|abhol|abnahme|rechnung|kommt|geht|vorab|voraus|spaeter|naechst|folge|monat|` +
      `\\bkw\\b|goods|deliver|ship|leave|arriv|invoice|billed|later|next|month|advance|\\b${MONTH_WORD}\\b`,
  ),
}

export function readingOf(hints: Hints, note: string): Reading | undefined {
  const key = noteKey(note)
  const reading = key && hints.notes && Object.hasOwn(hints.notes, key) ? hints.notes[key] : undefined
  return reading && NEEDS[reading.signal]?.test(key) === false ? { ...reading, signal: 'none' } : reading
}

export interface Desk {
  month: string
  currency: string
  measure: 'revenue' | 'cost'
  now: Part[]
  before: Part[]
  /** Every text of every file, to look for exchange rates. */
  texts: { file: string; text: string }[]
  hints: Hints
  /** What the reader has answered so far. */
  answers: Record<string, string>
  questions: Question[]
  notes: Note[]
  /** What each region reported last month, for the question whether an amount is plausible. */
  usual: Map<string, Cents>
}

const settled = new WeakSet<Entry>()
export const isSettled = (entry: Entry) => settled.has(entry)

/** Entries that can still change: no totals, and nothing that is already out. */
export const open = (entries: Entry[]) => entries.filter((e) => !e.covers && !settled.has(e))
export const everything = (parts: Part[]) => open(parts.flatMap((p) => p.entries))

/**
 * Amounts a person has decided to count: a single cell whatever the reason, or a whole file that would repeat another.
 */
const kept = new WeakMap<Entry, 'cell' | 'file'>()
const REPEATS: Cause[] = ['version', 'summary', 'stale', 'duplicate']
export const keep = (entry: Entry, as: 'cell' | 'file') => void kept.set(entry, as)
export const isKept = (entry: Entry, cause: Cause) =>
  kept.get(entry) === 'cell' || (kept.has(entry) && REPEATS.includes(cause))
/** The amounts a rule may doubt or compare with others. What somebody has decided to count is not among them. */
export const doubtful = (entries: Entry[], cause: Cause) => open(entries).filter((e) => !isKept(e, cause))

/** The files prove that an amount does not count. */
export function drop(entry: Entry, cause: Cause, why?: Why) {
  if (isKept(entry, cause)) return
  entry.steps = [{ cause, change: -entry.naive, by: 'files', why }]
  settled.add(entry)
}

/** The files prove what an amount should be. */
export function correct(entry: Entry, cause: Cause, value: Cents, why?: Why) {
  const change = value - worth(entry)
  if (change) entry.steps.push({ cause, change, by: 'files', why })
}

type Asked = Omit<Question, 'matters' | 'from'> & { from?: Question['from'] }
export const ask = (desk: Desk, question: Asked) =>
  void desk.questions.push({ from: 'rule', matters: true, ...question })

/** Nobody is asked about last month. If this month raises the same question, its answer holds for both. */
export function follow(desk: Desk, id: string, entries: Entry[]): boolean {
  const question = desk.questions.find((q) => q.id === id)
  if (question) question.also = [...(question.also ?? []), ...entries]
  return !!question
}

/** The usual pair of answers: the amount counts, or it does not. */
export const leaveOut = (cause: Cause) => (answer: string, _: Entry, now: Cents) =>
  answer === 'out' ? { cause, change: -now } : undefined

/** The other usual pair: a credit note is subtracted, or it is not. */
export const turn = (answer: string, _: Entry, now: Cents) =>
  answer === 'minus' ? { cause: 'sign' as const, change: -2 * now } : undefined

export const who = (e: Entry) => e.party || e.item || e.group
export const sumOf = (entries: Entry[]) => entries.reduce((s, e) => s + worth(e), 0)
