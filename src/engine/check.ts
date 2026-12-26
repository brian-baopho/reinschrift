// Looks for everything that is wrong or unclear, row by row and across files.
//
// Three outcomes are possible. The files prove what is right: then it is corrected and the proof is
// kept. The files leave it open: then it becomes a question. It looks odd but is fine: then nothing
// happens. No rule here ever changes an amount without evidence in the files.

import { newer, overlap, type Part } from './sort.ts'
import { near } from './table.ts'
import { type Cause, type Cents, type Entry, type Note, type Question, type Why, worth } from './types.ts'
import { cents, currencyIn, fold, rateIn, shiftMonth } from './values.ts'
import { distance, monthNamed, scaleIn, signalIn, type Signal, taxIn, unitKey } from './words.ts'
import { nameKey } from './names.ts'

/** What a note means, for the notes no rule understands. */
export interface Reading {
  /** What it does to its booking, in the words of the rules. */
  signal: Signal | 'none'
  /** Why somebody might be buying less or more. */
  clue?: 'less' | 'more'
  /** What the note means, for readers of both languages. */
  says?: { en: string; de: string }
}

/** What the language model may contribute: meanings of words. Never a number, never a decision. */
export interface Hints {
  /** By note, in folded form. */
  notes?: Record<string, Reading>
  /** Pairs of names that could be the same company. */
  same?: [string, string][]
}

/** Upper case or umlauts make no difference, and the end of a very long note does not either. */
export const noteKey = (note: string) => fold(note.slice(0, 160))

export const readingOf = (hints: Hints, note: string): Reading | undefined => {
  const key = noteKey(note)
  return key && hints.notes && Object.hasOwn(hints.notes, key) ? hints.notes[key] : undefined
}

export interface Desk {
  month: string
  currency: string
  now: Part[]
  before: Part[]
  /** Every text of every file, to look for exchange rates. */
  texts: { file: string; text: string }[]
  hints: Hints
  questions: Question[]
  notes: Note[]
  /** What each region reported last month, for the question whether an amount is plausible. */
  usual: Map<string, Cents>
}

const settled = new WeakSet<Entry>()
const open = (entries: Entry[]) => entries.filter((e) => !e.covers && !settled.has(e))
const rows = (desk: Desk) => open(desk.now.flatMap((p) => p.entries))

/** The files prove that an amount does not count. */
function drop(entry: Entry, cause: Cause, why?: Why) {
  entry.steps = [{ cause, change: -entry.naive, by: 'files', why }]
  settled.add(entry)
}

/** The files prove what an amount should be. */
function correct(entry: Entry, cause: Cause, value: Cents, why?: Why) {
  const change = value - worth(entry)
  if (change) entry.steps.push({ cause, change, by: 'files', why })
}

type Asked = Omit<Question, 'matters' | 'from'> & { from?: Question['from'] }
const ask = (desk: Desk, question: Asked) => void desk.questions.push({ from: 'rule', matters: true, ...question })

/** The usual pair of answers: the amount counts, or it does not. */
const leaveOut = (cause: Cause) => (answer: string, _: Entry, now: Cents) => (answer === 'out' ? { cause, change: -now } : undefined)

const total = (entries: Entry[]) => entries.reduce((s, e) => s + (e.written ?? 0), 0)

export function check(desk: Desk) {
  olderCopies(desk)
  for (const part of [...desk.now, ...desk.before]) {
    readText(part)
    missingAmounts(desk, part)
    scales(desk, part)
    if (part.month === desk.month) slips(desk, part)
    taxes(desk, part)
  }
  duplicates(desk)
  otherMonths(desk)
  statusAndRemarks(desk)
  hiddenRows(desk)
  for (const part of desk.now) totals(desk, part)
  currencies(desk)
  summaries(desk)
}

// ---- whole tables ------------------------------------------------------------------------------------

function olderCopies(desk: Desk) {
  const parts = [...desk.now]
  for (const a of parts) {
    for (const b of parts) {
      if (parts.indexOf(a) >= parts.indexOf(b) || !a.unit || a.unit !== b.unit || overlap(a, b) < 0.5) continue
      const age = newer(a, b)
      const [fresh, old] = age >= 0 ? [a, b] : [b, a]
      const name = (p: Part) => (a.table.book === b.table.book ? p.table.sheet.name : p.table.book.file)
      const known = new Set(old.entries.map((e) => `${fold(e.id)}|${fold(e.party)}|${e.written}`))
      const why = { newer: name(fresh), older: name(old), added: open(fresh.entries).filter((e) => !known.has(`${fold(e.id)}|${fold(e.party)}|${e.written}`)).length }
      if (Math.abs(age) >= 2) for (const e of open(old.entries)) drop(e, 'version', why)
      else {
        ask(desk, {
          id: `version:${unitKey(a.unit)}`, kind: 'version', entries: [...open(a.entries), ...open(b.entries)], options: [name(fresh), name(old)], suggest: name(fresh), why: { ...why, unit: a.unit },
          apply: (answer, e, now) => ((e.file === fresh.table.book.file && e.sheet === fresh.table.sheet.name) === (answer === name(fresh)) ? undefined : { cause: 'version', change: -now }),
        })
      }
    }
  }
}

/** A sheet or file that only repeats what the others add up to. */
function summaries(desk: Desk) {
  const alive = desk.now.map((p) => ({ part: p, entries: open(p.entries) })).filter((p) => p.entries.length)
  for (const { part, entries } of alive) {
    const others = alive.filter((o) => o.part !== part && o.entries.length > 1)
    if (others.length < 2 || entries.length < 2) continue
    const sums = others.flatMap((o) => [o.entries.reduce((s, e) => s + worth(e), 0), cents(total(o.entries))])
    const repeated = entries.filter((e) => worth(e) && sums.some((s) => Math.abs(s - worth(e)) <= 100))
    if (repeated.length >= 2 && repeated.length >= entries.length * 0.5) {
      for (const e of entries) drop(e, 'summary')
    }
  }
}

// ---- the same booking twice ----------------------------------------------------------------------------

function duplicates(desk: Desk) {
  const seen = new Map<string, Entry>()
  const shape = (id: string) => id.replace(/\d+/g, '0')
  const usualShape = new Map(desk.now.map((p) => {
    const count = new Map<string, number>()
    for (const e of p.entries) if (e.id) count.set(shape(e.id), (count.get(shape(e.id)) ?? 0) + 1)
    return [`${p.table.book.file}|${p.table.sheet.name}`, [...count].sort((a, b) => b[1] - a[1])[0]?.[0]]
  }))
  const fits = (e: Entry) => shape(e.id) === usualShape.get(`${e.file}|${e.sheet}`)

  for (const e of rows(desk)) {
    if (!e.id || e.written === undefined || !e.written) continue
    const key = `${fold(e.id).replace(/ /g, '')}|${worth(e)}`
    const first = seen.get(key)
    if (!first) {
      seen.set(key, e)
      continue
    }
    const here = first.file === e.file && first.sheet === e.sheet
    // One invoice can have two lines with the same amount, but not for the same product.
    if (here && first.group !== e.group && first.group && e.group) continue
    if (here || first.unit === e.unit) drop(e, 'duplicate', { twin: first.key, id: e.id })
    else if (fits(first) !== fits(e)) {
      // The number of the invoice shows whose it is: S-1187 belongs to the file full of S numbers.
      const [mine, copy] = fits(first) ? [first, e] : [e, first]
      drop(copy, 'duplicate', { twin: mine.key, id: e.id })
      seen.set(key, mine)
    } else {
      ask(desk, {
        id: `unit:${e.key}`, kind: 'unit', entries: [first, e], options: [first.unit, e.unit], suggest: first.unit, why: { id: e.id, amount: worth(e), party: e.party || e.group, a: first.unit, b: e.unit },
        apply: (answer, entry, now) => (entry.unit === answer ? undefined : { cause: 'duplicate', change: -now }),
      })
    }
  }

  // Without invoice numbers, equal rows prove nothing on their own. A whole block pasted twice does.
  for (const part of desk.now) {
    const list = open(part.entries).filter((e) => e.written)
    const plain = list.filter((e) => !e.id && e.date)
    const sign = (e: Entry) => [e.date, fold(e.party), fold(e.group), e.quantity, worth(e)].join('|')
    const at = new Map<string, number>()
    const pairs: [Entry, Entry][] = []
    plain.forEach((e, i) => {
      const k = at.get(sign(e))
      if (k === undefined) at.set(sign(e), i)
      else pairs.push([plain[k], e])
    })
    for (const [first, copy] of pairs) {
      const block = pairs.some(([a, b]) => Math.abs(a.row - first.row) === 1 && b.row - copy.row === a.row - first.row)
      if (block) drop(copy, 'duplicate', { twin: first.key })
      else {
        ask(desk, { id: `duplicate:${copy.key}`, kind: 'duplicate', entries: [copy], options: ['out', 'in'], suggest: 'out', why: { twin: first.key, amount: worth(copy), party: copy.party || copy.group }, apply: leaveOut('duplicate') })
      }
    }
  }
}

// ---- one amount at a time --------------------------------------------------------------------------------

function readText(part: Part) {
  for (const e of open(part.entries)) if (e.written !== undefined && !e.naive) correct(e, 'text', cents(e.written))
}

/**
 * Quantity times price for every row, or undefined if this table does not work that way.
 * Some systems print rounded prices: 1,000 pieces at 1.33 make 1,333.33. If that is the habit of the
 * table, small gaps are fine.
 */
function multiplies(part: Part): { product: (e: Entry) => number | undefined; fits: (e: Entry) => boolean } | undefined {
  const product = (e: Entry) => (e.quantity !== undefined && e.price !== undefined ? e.quantity * e.price : undefined)
  const known = part.entries.filter((e) => !e.covers && e.written !== undefined && product(e))
  const fits = (rounded: boolean) => (e: Entry) => Math.abs(Math.abs(product(e)!) - Math.abs(e.written!)) <= (rounded ? 0.02 + Math.abs(e.quantity!) * 0.0051 : 0.02)
  const share = (rounded: boolean) => known.filter(fits(rounded)).length / known.length
  if (known.length < 3 || share(true) < 0.7) return undefined
  return { product, fits: fits(share(false) < 0.9 && share(true) >= 0.9) }
}

function missingAmounts(desk: Desk, part: Part) {
  const product = multiplies(part)?.product
  const missing = open(part.entries).filter((e) => e.written === undefined)
  for (const e of missing) {
    const said = String(part.table.sheet.rows[e.row]?.[e.column]?.value ?? '')
    if (/^[-–—]+$/.test(said)) continue
    const value = product?.(e)
    const sum = part.entries.find((t) => t.covers?.includes(e) && t.written !== undefined)
    if (value !== undefined) correct(e, 'broken', cents(value), { said, quantity: e.quantity!, price: e.price!, proof: 'product' })
    else if (sum && sum.covers!.filter((c) => c.written === undefined).length === 1 && sum.written! > total(sum.covers!)) {
      correct(e, 'broken', cents(sum.written! - total(sum.covers!)), { said, proof: 'total', total: cents(sum.written!) })
    } else if (part.month === desk.month) {
      ask(desk, {
        id: `broken:${e.key}`, kind: 'broken', entries: [e], options: ['out'], input: 'amount', suggest: 'out', why: { said, party: e.party || e.group, unit: e.unit },
        apply: (answer, _, now) => (answer === 'out' ? undefined : { cause: 'broken', change: cents(Number(answer)) - now }),
      })
    }
  }
}

function scales(desk: Desk, part: Part) {
  const title = part.column.title
  const factor = Math.max(scaleIn(title), scaleIn(part.table.title))
  const list = open(part.entries).filter((e) => e.written !== undefined)
  const sum = Math.abs(cents(total(list)))
  const usual = desk.usual.get(part.unit)
  const id = `scale:${unitKey(part.unit || part.table.book.file)}`
  const far = (value: number) => !!usual && Math.abs(Math.log10(value / usual)) > 1.7
  const apply = (answer: string, e: Entry, now: Cents) => (answer === '1' ? undefined : { cause: 'scale' as const, change: cents(e.written! * Number(answer)) - now })
  if (factor > 1 && !(far(sum * factor) && !far(sum))) for (const e of list) correct(e, 'scale', cents(e.written! * factor), { factor })
  else if (sum && part.month === desk.month && (factor > 1 || (far(sum) && !far(sum * 1000)))) {
    ask(desk, { id, kind: 'scale', entries: list, options: ['1000', '1'], suggest: factor > 1 ? '1' : '1000', why: { unit: part.unit, sum, usual: usual ?? 0 }, apply })
  }
}

/** A decimal point that slipped by one, two or three places. */
const SHIFTS = [0.1, 0.01, 0.001, 10, 100, 1000]
const digits = (n: number) => String(cents(Math.abs(n))).split('').sort().join('')

/** Slipped decimal points, extra zeros and swapped digits. */
function slips(desk: Desk, part: Part) {
  const table = multiplies(part)
  const list = open(part.entries).filter((e) => e.written)
  const question = (e: Entry, other: number, why: Why) =>
    ask(desk, {
      id: `typo:${e.key}`, kind: 'typo', entries: [e], options: ['as_is', 'other'], suggest: 'as_is', why: { written: cents(e.written!), other: cents(other), party: e.party || e.group, ...why },
      apply: (answer, _, now) => (answer === 'as_is' ? undefined : { cause: 'typo', change: cents(other) - now }),
    })
  if (table) {
    for (const e of list) {
      const value = table.product(e)
      if (!value || table.fits(e)) continue
      const right = Math.sign(e.written!) * Math.abs(value)
      const why = { quantity: e.quantity!, price: e.price!, written: e.written! }
      const discount = /(\d+(?:[.,]\d+)?)\s*%/.exec(e.remark)
      if (discount && near(e.written!, value * (1 - Number(discount[1].replace(',', '.')) / 100), 0.02)) continue
      if (SHIFTS.some((f) => cents(right * f) === cents(e.written!)) || digits(right) === digits(e.written!)) correct(e, 'typo', cents(right), why)
      else question(e, right, why)
    }
    return
  }
  // The total at the end of the file can give a slip away, too.
  for (const sum of part.entries.filter((t) => t.covers && t.written !== undefined)) {
    const gap = sum.written! - total(sum.covers!)
    if (near(gap, 0, 0.02)) continue
    const guilty = open(sum.covers!).filter((e) => e.written && (SHIFTS.some((f) => near(e.written! * f - e.written!, gap, 0.02)) || digits(e.written! + gap) === digits(e.written!)))
    if (guilty.length === 1) correct(guilty[0], 'typo', cents(guilty[0].written! + gap), { proof: 'total', total: cents(sum.written!), written: guilty[0].written! })
  }
  // Out of all proportion: far above everything else in the table and far above last month.
  const sizes = list.map((e) => Math.abs(e.written!)).sort((a, b) => b - a)
  const [first, second] = list.filter((e) => Math.abs(e.written!) === sizes[0])
  if (!first || second || first.steps.some((s) => s.cause === 'typo') || sizes.length < 6) return
  const before = desk.before.filter((p) => p.unit === part.unit || !p.unit).flatMap((p) => p.entries).find((e) => !e.covers && e.written && nameKey(e.party || e.group) === nameKey(first.party || first.group) && (!first.unit || !e.unit || e.unit === first.unit))
  const jump = before && list.filter((e) => nameKey(e.party || e.group) === nameKey(first.party || first.group)).length === 1 ? sizes[0] / Math.abs(before.written!) : undefined
  const middle = sizes[Math.floor(sizes.length / 2)]
  if ((jump && jump > 7 && jump < 14) || (!jump && sizes.length >= 8 && sizes[0] > 10 * sizes[1] && sizes[0] > 25 * middle)) question(first, first.written! / 10, { unit: part.unit })
}

function taxes(desk: Desk, part: Part) {
  const { table, column } = part
  const said = column.role === 'gross' ? (taxIn(column.title) ?? 0) : (taxIn(table.title) ?? (column.by || !/netto|net\b/i.test(column.title) ? taxIn(table.around.split('\n').filter((l) => !/netto|net\b/i.test(l)).join('\n')) : undefined))
  if (said === undefined) return
  const list = open(part.entries).filter((e) => e.written)
  const rate = said || taxIn(`brutto ${table.around}`)
  const net = (now: Cents, r: number) => ({ cause: 'gross' as const, change: cents(now / 100 / (1 + r)) - now, why: { rate: Math.round(r * 1000) / 10 } })
  if (rate) for (const e of list) correct(e, 'gross', worth(e) + net(worth(e), rate).change, { rate: Math.round(rate * 1000) / 10 })
  else if (part.month === desk.month) {
    ask(desk, { id: `gross:${unitKey(part.unit || table.book.file)}`, kind: 'gross', entries: list, options: ['0.19', '0.07', '0'], suggest: '0.19', why: { unit: part.unit, column: column.title }, apply: (answer, _, now) => (Number(answer) ? net(now, Number(answer)) : undefined) })
  }
}

/** The currency of a table: said by its header, by the format of its cells, or by its title. */
export function currencyOf({ table, column, entries }: Part): string | undefined {
  const formats = [...new Set(entries.map((e) => table.book.looks[table.sheet.rows[e.row][e.column]?.look ?? 0]?.format ?? ''))].join(' ')
  const rows = entries.filter((e) => !e.covers).map((e) => e.currency)
  return currencyIn(column.title) ?? currencyIn(formats) ?? (rows[0] && rows.every((c) => c === rows[0]) ? rows[0] : undefined) ?? currencyIn(table.title.split('\n').filter((l) => !/=|kurs|rate/i.test(l)).join('\n'))
}

function currencies(desk: Desk) {
  for (const part of [...desk.now, ...desk.before]) {
    const { table } = part
    const own = currencyOf(part) ?? desk.currency
    const foreign = new Map<string, Entry[]>()
    for (const e of open(part.entries)) {
      const c = e.currency || own
      if (c !== desk.currency) foreign.set(c, [...(foreign.get(c) ?? []), e])
    }
    for (const [currency, list] of foreign) {
      const here = desk.texts.filter((t) => t.file === table.book.file)
      const rate = [table.around, ...[...here, ...desk.texts].map((t) => t.text)].map((t) => rateIn(t, currency, desk.currency)).find(Boolean)
      const apply = (answer: string, _: Entry, now: Cents) => ({ cause: 'currency' as const, change: cents((now / 100) * Number(answer)) - now, why: { currency, rate: Number(answer) } })
      if (rate) for (const e of list) correct(e, 'currency', worth(e) + apply(String(rate), e, worth(e)).change, { currency, rate })
      else if (part.month === desk.month) {
        ask(desk, { id: `rate:${currency}`, kind: 'rate', entries: list, options: [], input: 'rate', suggest: '1', why: { currency, to: desk.currency, unit: part.unit, file: table.book.file }, apply })
      }
    }
  }
}

// ---- dates and remarks -------------------------------------------------------------------------------------

function otherMonths(desk: Desk) {
  /** Bookings between two months: the month of the invoice and the month of the delivery. */
  const moved = new Map<Entry, { invoice: string; delivery: string }>()
  for (const part of desk.now) {
    const list = open(part.entries)
    const serial = (e: Entry) => Number(/\d+$/.exec(e.id)?.[0] ?? NaN)
    list.forEach((e, i) => {
      const booked = e.date ? e.date.slice(0, 7) : desk.month
      const byRule = signalIn(e.remark, booked)
      const byModel = !byRule && readingOf(desk.hints, e.remark)?.signal === 'cutoff' ? (monthNamed(e.remark, booked) ?? shiftMonth(booked, 1)) : undefined
      const done = e.delivery?.slice(0, 7) ?? (byRule?.signal === 'cutoff' ? byRule.month : byModel) ?? booked
      if (booked === desk.month && done === desk.month) return
      if (booked === desk.month || done === desk.month) return void moved.set(e, { invoice: booked, delivery: done })
      // Invoice numbers run in order. If this one stands between two of this month, the date has a slip.
      const [prev, next] = [list[i - 1], list[i + 1]]
      const between = prev?.date?.startsWith(desk.month) && next?.date?.startsWith(desk.month) && serial(prev) < serial(e) && serial(e) < serial(next)
      const slip = e.date!.slice(5, 7) === desk.month.slice(5, 7) || distance(booked, desk.month) > 11
      if (between || slip) {
        ask(desk, { id: `month:${e.key}`, kind: 'month', entries: [e], options: ['in', 'out'], suggest: 'in', why: { date: e.date!, id: e.id, party: e.party || e.group, amount: worth(e) }, apply: leaveOut('month') })
      } else drop(e, 'month', { date: e.date!, month: booked })
    })
  }
  const entries = [...moved.keys()]
  const [first] = entries
  if (!first) return
  ask(desk, {
    id: 'cutoff', kind: 'cutoff', entries, options: ['invoice', 'delivery'], suggest: 'invoice',
    from: entries.every((e) => !e.delivery && !signalIn(e.remark, desk.month)) ? 'model' : 'rule',
    why: { count: entries.length, amount: entries.reduce((s, e) => s + worth(e), 0), party: first.party || first.group, remark: first.remark, date: first.date ?? '', unit: first.unit },
    apply: (answer, e, now) => {
      const month = moved.get(e)![answer === 'invoice' ? 'invoice' : 'delivery']
      return month === desk.month ? undefined : { cause: 'cutoff', change: -now, why: { month } }
    },
  })
}

function statusAndRemarks(desk: Desk) {
  const all = rows(desk)
  const returned: { e: Entry; from: Question['from'] }[] = []
  // A cancelled invoice whose counter-booking is in the files, too, is already zero.
  const answered = (e: Entry) => all.some((o) => o !== e && worth(o) === -worth(e) && nameKey(o.party) === nameKey(e.party))
  for (const part of desk.now) {
    const credits = open(part.entries).filter((e) => signalIn(e.status, desk.month)?.signal === 'credit' || (e.quantity ?? 0) < 0)
    const minus = credits.filter((e) => worth(e) < 0).length
    const wrong = credits.filter((e) => worth(e) > 0)
    for (const e of wrong) if ((e.quantity ?? 0) < 0 || minus) correct(e, 'sign', -worth(e), { status: e.status })
    const unsure = wrong.filter((e) => worth(e) > 0)
    if (unsure.length) {
      ask(desk, { id: `sign:${unitKey(part.unit || part.table.book.file)}`, kind: 'sign', entries: unsure, options: ['minus', 'plus'], suggest: 'minus', why: { count: unsure.length, amount: unsure.reduce((s, e) => s + worth(e), 0), unit: part.unit, status: unsure[0].status }, apply: (answer, _, now) => (answer === 'minus' ? { cause: 'sign', change: -2 * now } : undefined) })
    }
    for (const e of open(part.entries)) {
      if (worth(e) === 0 && e.written === undefined) continue
      const why: Why = { remark: e.remark || e.status, party: e.party || e.group, amount: worth(e), id: e.id, unit: e.unit }
      if (signalIn(e.status, desk.month)?.signal === 'cancelled' && !answered(e)) {
        drop(e, 'cancelled', why)
        continue
      }
      const byRule = signalIn(e.remark, desk.month)
      const signal = byRule?.signal ?? readingOf(desk.hints, e.remark)?.signal
      const from = byRule ? 'rule' : 'model'
      if (e.struck && !answered(e)) ask(desk, { id: `cancelled:${e.key}`, kind: 'cancelled', entries: [e], options: ['out', 'in'], suggest: 'out', why: { ...why, struck: 1 }, apply: leaveOut('cancelled') })
      else if (signal === 'cancelled' && !answered(e)) {
        if (byRule && fold(e.remark).split(' ').length <= 3) drop(e, 'cancelled', why)
        else ask(desk, { id: `cancelled:${e.key}`, kind: 'cancelled', entries: [e], options: ['out', 'in'], suggest: 'out', from, why, apply: leaveOut('cancelled') })
      } else if (signal === 'returned' && worth(e) > 0 && !answered(e)) returned.push({ e, from })
      else if (signal === 'credit' && worth(e) > 0 && !credits.includes(e)) {
        ask(desk, { id: `sign:${e.key}`, kind: 'sign', entries: [e], options: ['minus', 'plus'], suggest: 'minus', from, why, apply: (answer, _, now) => (answer === 'minus' ? { cause: 'sign', change: -2 * now } : undefined) })
      } else if (signal === 'gross') {
        ask(desk, { id: `gross:${e.key}`, kind: 'gross', entries: [e], options: ['0.19', '0.07', '0'], suggest: '0.19', from, why, apply: (answer, _, now) => (Number(answer) ? { cause: 'gross', change: cents(now / 100 / (1 + Number(answer))) - now, why: { rate: Math.round(Number(answer) * 1000) / 10 } } : undefined) })
      } else if (signal === 'duplicate') {
        const twin = all.find((o) => o !== e && !settled.has(o) && worth(o) === worth(e) && nameKey(o.party) === nameKey(e.party))
        if (twin) drop(e, 'duplicate', { ...why, twin: twin.key })
        else ask(desk, { id: `remark:${e.key}`, kind: 'remark', entries: [e], options: ['out', 'in'], suggest: 'out', from, why, apply: leaveOut('remark') })
      } else if (signal === 'wrong') ask(desk, { id: `remark:${e.key}`, kind: 'remark', entries: [e], options: ['in', 'out'], suggest: 'in', from, why, apply: leaveOut('remark') })
    }
  }
  if (returned.length) {
    const entries = returned.map((r) => r.e)
    ask(desk, {
      id: 'returned', kind: 'returned', entries, options: ['out', 'in'], suggest: 'out', from: returned.every((r) => r.from === 'model') ? 'model' : 'rule',
      why: { count: entries.length, amount: entries.reduce((s, e) => s + worth(e), 0), remark: entries[0].remark, party: entries[0].party || entries[0].group, unit: entries[0].unit }, apply: leaveOut('returned'),
    })
  }
}

function hiddenRows(desk: Desk) {
  for (const part of desk.now) {
    const hidden = open(part.entries).filter((e) => e.hidden && e.written)
    if (!hidden.length) continue
    const sum = part.entries.find((t) => t.covers?.includes(hidden[0]) && t.written !== undefined)
    if (sum && near(sum.written!, total(sum.covers!), 0.02)) continue
    if (sum && near(sum.written!, total(sum.covers!.filter((e) => !e.hidden)), 0.02)) {
      for (const e of hidden) drop(e, 'hidden', { proof: 'total', total: cents(sum.written!) })
      continue
    }
    const amount = hidden.reduce((s, e) => s + worth(e), 0)
    ask(desk, { id: `hidden:${unitKey(part.unit || part.table.sheet.name)}`, kind: 'hidden', entries: hidden, options: ['in', 'out'], suggest: 'in', why: { count: hidden.length, amount, unit: part.unit, sheet: part.table.sheet.hidden ? part.table.sheet.name : '' }, apply: leaveOut('hidden') })
  }
}

/** Compares the totals a file brings along with what its rows really add up to. */
function totals(desk: Desk, part: Part) {
  for (const sum of part.entries.filter((e) => e.covers && e.covers.length && e.written !== undefined)) {
    if (sum.steps[0]?.cause !== 'total') continue
    const covered = sum.covers!
    const note = (kind: Note['kind'], why: Why = {}) => desk.notes.push({ kind, file: sum.file, entries: [sum], why: { total: cents(sum.written!), rows: covered.length, ...why } })
    const matches = (list: Entry[], value = (e: Entry) => e.written ?? 0) => near(list.reduce((s, e) => s + value(e), 0), sum.written!, 0.02 + covered.length * 0.006)
    if (matches(covered)) note('sum_right')
    else if (matches(covered, (e) => e.naive / 100)) note('sum_explained', { by: 'text' })
    else if (matches(covered.filter((e) => !e.hidden))) note('sum_explained', { by: 'hidden' })
    else if (matches(covered.filter((e) => !settled.has(e) || e.steps[0]?.cause === 'version'), (e) => fixed(e))) note('sum_explained', { by: 'corrected' })
    else if (!settled.has(sum) && open(covered).length) {
      const rowsSum = cents(total(covered))
      const lone = covered.find((e) => near(e.written ?? 0, total(covered) - sum.written!, 0.02))
      settled.add(sum)
      ask(desk, {
        id: `sum:${sum.key}`, kind: 'sum', entries: [sum], options: ['rows', 'total'], suggest: 'rows', why: { stated: cents(sum.written!), rows: rowsSum, gap: cents(sum.written!) - rowsSum, unit: part.unit, ...(lone && { row: lone.key }) },
        apply: (answer) => (answer === 'total' ? { cause: 'sum', change: cents(sum.written!) - rowsSum } : undefined),
      })
    }
  }
  /** The amount after the corrections that are already certain, still in the unit of the file. */
  function fixed(e: Entry) {
    const step = e.steps.find((s) => s.cause === 'typo' || s.cause === 'broken')
    return step ? worth(e) / 100 : (e.written ?? 0)
  }
}
