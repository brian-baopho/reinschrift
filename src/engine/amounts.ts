// One amount at a time: is it text, is it missing, has its decimal point slipped, is it written in
// thousands, with a minus, with tax, or in another currency?

import { ask, correct, type Desk, follow, open, sumOf, who } from './desk.ts'
import { nameKey } from './names.ts'
import { isReturn, signalIn } from './remarks.ts'
import type { Part } from './sort.ts'
import { numberOf, RATES } from './columns.ts'
import { type Cents, type Entry, type Question, type Why, worth } from './types.ts'
import { cents, currencyIn, near, rateIn, turned } from './values.ts'
import { isNet, scaleIn, scaleOf, taxIn, unitKey } from './words.ts'

export function checkAmounts(desk: Desk) {
  for (const part of [...desk.now, ...desk.before]) {
    for (const e of open(part.entries)) if (e.written !== undefined && !e.naive) correct(e, 'text', cents(e.written))
    missing(desk, part)
    if (part.month === desk.month) slips(desk, part)
    scales(desk, part)
    sides(desk, part)
    turnAround(part)
    taxes(desk, part)
  }
}

export const written = (entries: Entry[]) => entries.reduce((s, e) => s + (e.written ?? 0), 0)

/** The number in the cell, or the one that belongs there if the files prove that. Still in the unit of the file. */
export const inFile = (e: Entry) => Number(e.steps.find((s) => s.why?.right !== undefined)?.why!.right ?? e.written ?? 0)

/**
 * Quantity times price for every row, or undefined if this table does not work that way.
 * Some systems print rounded prices: 1,000 pieces at 1.33 make 1,333.33. If that is the habit of the
 * table, small gaps are fine.
 */
function multiplies(part: Part): { product: (e: Entry) => number | undefined; fits: (e: Entry) => boolean } | undefined {
  // Amounts with tax are quantity times price plus the tax, and the rate can change from row to row.
  const { role, rate, by } = part.column
  const rates = role !== 'gross' || !by ? [0] : rate !== undefined ? [rate] : RATES
  const product = (e: Entry) => {
    if (e.quantity === undefined || e.price === undefined || (e.written === undefined && rates.length > 1)) return undefined
    const gap = (value: number) => Math.abs(Math.abs(value) - Math.abs(e.written ?? 0))
    return rates.map((r) => e.quantity! * e.price! * (1 + r)).sort((a, b) => gap(a) - gap(b))[0]
  }
  const known = part.entries.filter((e) => !e.covers && e.written !== undefined && product(e))
  const fits = (rounded: boolean) => (e: Entry) => Math.abs(Math.abs(product(e)!) - Math.abs(e.written!)) <= (rounded ? 0.02 + Math.abs(e.quantity!) * 0.0051 : 0.02)
  const share = (rounded: boolean) => known.filter(fits(rounded)).length / known.length
  if (known.length < 3 || share(true) < 0.7) return undefined
  return { product, fits: fits(share(false) < 0.9 && share(true) >= 0.9) }
}

function missing(desk: Desk, part: Part) {
  const product = multiplies(part)?.product
  for (const e of open(part.entries).filter((e) => e.written === undefined)) {
    const said = String(part.table.sheet.rows[e.row]?.[e.column]?.value ?? '')
    if (/^[-–—]+$/.test(said)) continue
    const value = product?.(e)
    const sum = part.entries.find((t) => t.covers?.includes(e) && t.written !== undefined)
    const rest = sum && sum.written! - written(sum.covers!)
    if (value !== undefined) correct(e, 'broken', cents(value), { said, quantity: e.quantity!, price: e.price!, right: value, proof: 'product' })
    else if (rest && rest > 0 && sum.covers!.filter((c) => c.written === undefined).length === 1) correct(e, 'broken', cents(rest), { said, right: rest, proof: 'total', total: cents(sum.written!) })
    else if (part.month === desk.month) {
      ask(desk, {
        id: `broken:${e.key}`, kind: 'broken', entries: [e], options: ['out'], input: 'amount', suggest: 'out', why: { said, party: who(e), unit: e.unit },
        apply: (answer, _, now) => (answer === 'out' ? undefined : { cause: 'broken', change: cents(Number(answer)) - now }),
      })
    }
  }
}

// ---- slips --------------------------------------------------------------------------------------------

/** A decimal point that slipped by one, two or three places. */
const SHIFTS = [0.1, 0.01, 0.001, 10, 100, 1000]
function isSlip(right: number, written: number): boolean {
  // Lists in thousands have up to five decimal places, all others two.
  const places = Math.max(2, String(Number(written.toFixed(5))).split('.')[1]?.length ?? 0)
  const whole = (n: number) => Math.round(Math.abs(n) * 10 ** places)
  const digits = (n: number) => String(whole(n)).split('').sort().join('')
  return whole(written) > 9 && (SHIFTS.some((f) => whole(right * f) === whole(written)) || digits(right) === digits(written))
}

/** Slipped decimal points, extra zeros and swapped digits. */
function slips(desk: Desk, part: Part) {
  const list = open(part.entries).filter((e) => e.written)
  const question = (e: Entry, other: number, why: Why, suggest = 'as_is') =>
    ask(desk, {
      id: `typo:${e.key}`, kind: 'typo', entries: [e], options: ['as_is', 'other'], suggest, why: { written: cents(e.written!), other: cents(other), party: who(e), ...why },
      apply: (answer, _, now) => (answer === 'as_is' ? undefined : { cause: 'typo', change: cents(((now / 100) * other) / e.written!) - now }),
    })

  const table = multiplies(part)
  if (table) {
    for (const e of list) {
      const value = table.product(e)
      // Quantity and price say it is a sale. A minus without any reason has slipped in.
      const flipped = value && table.fits(e) && value > 0 && e.written! < 0 && list.filter((o) => o.written! < 0).length === 1 && !e.remark && !e.status && !isReturn(e.item)
      if (flipped) question(e, -e.written!, { quantity: e.quantity!, price: e.price! }, 'other')
      if (!value || table.fits(e) || explained(part, e, Math.abs(value))) continue
      const right = Math.sign(e.written!) * Math.abs(value)
      const why = { quantity: e.quantity!, price: e.price!, written: e.written! }
      if (isSlip(right, e.written!)) correct(e, 'typo', cents(right), { ...why, right })
      else question(e, right, why)
    }
    return
  }

  // The total in the file can give a slip away, too, even if somebody added rows after it was written.
  for (const sum of part.entries.filter((t) => t.covers?.length && t.written !== undefined)) {
    for (const rows of [sum.covers!, ...shorter(sum.covers!)]) {
      const gap = sum.written! - written(rows)
      if (near(written(rows), sum.written!)) break
      const guilty = open(rows).filter((e) => e.written && isSlip(e.written + gap, e.written))
      if (guilty.length !== 1) continue
      const [e] = guilty
      correct(e, 'typo', cents(e.written! + gap), { proof: 'total', total: cents(sum.written!), written: e.written!, right: e.written! + gap })
      break
    }
  }

  // The same amount every month, and once ten times as much.
  for (const e of list) {
    const past = e.history ?? []
    const [least, most] = [Math.min(...past), Math.max(...past)]
    if (past.length < 3 || least <= 0 || most > least * 1.3 || e.steps.some((s) => s.cause === 'typo')) continue
    const other = [e.written! / 10, e.written! / 100, e.written! * 10].find((v) => v >= least * 0.85 && v <= most * 1.15)
    if (other) question(e, other, { unit: part.unit, months: past.length }, 'other')
  }

  // Out of all proportion: far above everything else in the table and far above last month.
  const sizes = list.map((e) => Math.abs(e.written!)).sort((a, b) => b - a)
  const [first, second] = list.filter((e) => Math.abs(e.written!) === sizes[0])
  if (!first || second || first.history || sizes.length < 6 || first.steps.some((s) => s.cause === 'typo')) return
  const same = (e: Entry) => nameKey(who(e)) === nameKey(who(first))
  const before = desk.before.filter((p) => p.unit === part.unit || !p.unit).flatMap((p) => p.entries).find((e) => !e.covers && e.written && same(e) && (!first.unit || !e.unit || e.unit === first.unit))
  const jump = before && list.filter(same).length === 1 ? sizes[0] / Math.abs(before.written!) : undefined
  const middle = sizes[Math.floor(sizes.length / 2)]
  if ((jump && jump > 7 && jump < 14) || (!jump && sizes.length >= 8 && sizes[0] > 10 * sizes[1] && sizes[0] > 25 * middle)) question(first, first.written! / 10, { unit: part.unit })
}

/** The same list without its last rows, one by one. */
export const shorter = (list: Entry[]) => Array.from({ length: Math.max(0, Math.min(8, list.length - 3)) }, (_, k) => list.slice(0, -k - 1))

/** Another number in the row accounts for the gap: a discount in per cent or in euros, or freight on top. */
function explained(part: Part, e: Entry, value: number): boolean {
  const others = (part.table.sheet.rows[e.row] ?? []).filter((_, c) => c !== e.column).map((cell) => numberOf(cell)).filter((n): n is number => !!n)
  for (const [, n] of e.remark.matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)) others.push(Number(n.replace(',', '.')))
  const amount = Math.abs(e.written!)
  return others.some((n) => [n, n / 100].some((d) => d > 0 && d < 1 && near(amount, value * (1 - d))) || (n !== e.quantity && n !== e.price && (near(amount, value - Math.abs(n)) || near(amount, value + Math.abs(n)))))
}

// ---- thousands, signs, tax, currency --------------------------------------------------------------------

function scales(desk: Desk, part: Part) {
  const notes = part.table.notes.split('\n').find((line) => /^\W*(?:angaben|alle|betr|werte|amounts?|values|figures|all|in)\b/i.test(line) && scaleIn(line) !== 1) ?? ''
  const factor = scaleOf(part.column.title, part.table.title, notes)
  const list = open(part.entries).filter((e) => e.written !== undefined)
  const sum = Math.abs(cents(list.reduce((s, e) => s + inFile(e), 0)))
  const usual = desk.usual.get(unitKey(part.unit))
  const far = (value: number) => !!usual && Math.abs(Math.log10(value / usual)) > 1.7
  // Next to last month it could be in thousands, or somebody lost the decimal point on the way.
  const likely = factor !== 1 ? factor : [1000, 0.01].find((f) => usual && Math.abs(Math.log10((sum * f) / usual)) < 0.7) ?? 1000
  const apply = (answer: string, e: Entry, now: Cents) => (answer === '1' ? undefined : { cause: 'scale' as const, change: cents(inFile(e) * Number(answer)) - now })
  if (factor !== 1 && !(far(sum * factor) && !far(sum))) for (const e of list) correct(e, 'scale', cents(inFile(e) * factor), { factor })
  else if (sum && part.month === desk.month && (factor !== 1 || (far(sum) && !far(sum * likely)))) {
    ask(desk, { id: `scale:${unitKey(part.unit || part.table.book.file)}`, kind: 'scale', entries: list, options: [String(likely), '1'], suggest: factor !== 1 ? '1' : String(likely), why: { unit: part.unit, sum, usual: usual ?? 0, factor: likely }, apply })
  }
}

/** In the books, costs are posted to debit and revenue to credit. The other side takes something back, and has no minus. */
function sides(desk: Desk, part: Part) {
  const all = [...desk.now, ...desk.before].filter((p) => p.table === part.table && p.month === part.month).flatMap((p) => p.entries).filter((e) => e.side && e.written && !e.covers)
  const debit = all.filter((e) => e.side === 'debit').length
  const usual = debit > all.length * 0.7 ? 'debit' : debit < all.length * 0.3 ? 'credit' : desk.measure === 'cost' ? 'debit' : 'credit'
  const back = open(part.entries).filter((e) => e.side && e.side !== usual && e.written)
  if (back.every((e) => e.written! > 0)) for (const e of back) correct(e, 'sign', -worth(e), { side: e.side! })
}

/** Bank statements and ledgers often write everything with a minus. Then the whole table is turned around. */
function turnAround(part: Part) {
  const list = open(part.entries).filter((e) => e.written)
  if (list.length > 3 && list.filter((e) => e.written! < 0).length >= list.length * 0.8) for (const e of list) correct(e, 'sign', -worth(e), { all: list.length })
}

const percent = (rate: number) => Math.round(rate * 1000) / 10
const net = (now: Cents, rate: number) => cents(now / 100 / (1 + rate))
const untaxed: Question['apply'] = (answer, _, now) => (Number(answer) ? { cause: 'gross', change: net(now, Number(answer)) - now, why: { rate: percent(Number(answer)) } } : undefined)

function taxes(desk: Desk, part: Part) {
  const { table, column } = part
  const unnamed: Entry[] = []
  const list = open(part.entries).filter((e) => e.written)
  // A line below the table can say it for all amounts, unless the column or a neighbour knows better.
  const small = table.columns.some((c) => c !== column && c.role === 'gross') || isNet(column.title) ? undefined : taxIn(`${table.title}\n${table.notes}`.split('\n').filter((line) => !isNet(line)).join('\n'))
  const said = taxIn(column.title) ?? (column.role === 'gross' ? 0 : small)
  const nearby = taxIn(`brutto ${table.around}`)
  const product = column.role === 'gross' && column.by && column.rate === undefined ? multiplies(part)?.product : undefined
  const rates = said === 0 ? taxPerRow(part, list) : undefined
  for (const e of list) {
    const note = signalIn(e.remark, desk.month)?.signal === 'gross'
    const own = note ? taxIn(`brutto ${e.remark}`) : undefined
    if (said === undefined && !note) continue
    if (/steuerfrei|tax.?free|vat.?exempt|reverse charge|ohne (?:mwst|ust)/i.test(e.remark)) continue
    const pure = product?.(e) && e.quantity! * e.price!
    if (pure) correct(e, 'gross', cents(Math.sign(worth(e)) * Math.abs(pure)), { rate: percent(Math.abs(e.written! / pure) - 1) })
    else {
      const rate = own || column.rate || said || rates?.get(e) || nearby
      if (rates?.get(e) === 0) continue
      if (rate) correct(e, 'gross', net(worth(e), rate), { rate: percent(rate) })
      else unnamed.push(e)
    }
  }
  if (!unnamed.length) return
  const whole = said !== undefined
  const id = `gross:${whole ? unitKey(part.unit || table.book.file) : unnamed[0].key}`
  const why: Why = whole ? { unit: part.unit, column: column.title } : { unit: part.unit, remark: unnamed[0].remark, party: who(unnamed[0]), amount: worth(unnamed[0]) }
  if (part.month === desk.month) ask(desk, { id, kind: 'gross', entries: unnamed, options: ['0.19', '0.07', '0'], suggest: '0.19', why, apply: untaxed })
  else follow(desk, id, unnamed)
}

/** A column beside amounts with tax can hold the rate of every row, or how much of it is tax. */
function taxPerRow({ table }: Part, list: Entry[]): Map<Entry, number> | undefined {
  for (const c of table.columns.filter((c) => c.role === 'tax')) {
    const rates = new Map<Entry, number>()
    for (const e of list) {
      const cell = table.sheet.rows[e.row]?.[c.index]
      const n = Math.abs(numberOf(cell) ?? Number(/^\s*(\d+(?:[.,]\d+)?)\s*%/.exec(String(cell?.value ?? ''))?.[1]?.replace(',', '.') ?? NaN))
      const rate = [0, ...RATES].find((r) => near(n, r * 100, 1e-6) || near(n, r, 1e-6) || near(n, Math.abs(e.written! - e.written! / (1 + r)), 0.011))
      if (rate !== undefined) rates.set(e, rate)
    }
    if (rates.size === list.length) return rates
  }
  return undefined
}

/** The currency of a table: said by its header, by most of its rows, by its title, or by the name of the file. */
export function currencyOf({ table, column, entries }: Part): string | undefined {
  const rows = entries.filter((e) => !e.covers).map((e) => e.currency)
  const said = new Set(rows.filter(Boolean))
  const [only] = said.size === 1 && rows.filter(Boolean).length * 2 >= rows.length ? said : []
  return currencyIn(column.title) ?? only ?? currencyIn(table.title.split('\n').filter((l) => !/=|kurs|rate/i.test(l)).join('\n')) ?? currencyIn(`${table.sheet.name} ${table.book.file}`)
}

export function currencies(desk: Desk) {
  const current = new Set(desk.now.map((p) => p.table.book.file))
  for (const part of [...desk.now, ...desk.before]) {
    const { table } = part
    const own = currencyOf(part) ?? desk.currency
    const foreign = Map.groupBy(open(part.entries), (e) => e.currency || own)
    for (const [currency, all] of foreign) {
      if (currency === desk.currency) continue
      const rated = all.filter((e) => e.rate)
      for (const e of rated) correct(e, 'currency', cents((worth(e) / 100) * turned(e.rate!, currency, desk.currency)), { currency, rate: turned(e.rate!, currency, desk.currency) })
      const list = all.filter((e) => !e.rate)
      if (!list.length) continue
      // The file itself knows best, then the others about the same month. Last month's rate is not this month's.
      const isNow = part.month === desk.month
      const texts = [table.around, ...desk.texts.filter((t) => t.file === table.book.file).map((t) => t.text), ...desk.texts.filter((t) => isNow === current.has(t.file)).map((t) => t.text)]
      const rate = texts.map((t) => rateIn(t, currency, desk.currency)).find(Boolean)
      const id = `rate:${currency}`
      if (rate) for (const e of list) correct(e, 'currency', cents((worth(e) / 100) * rate), { currency, rate })
      else if (isNow) {
        const asked = desk.questions.find((q) => q.id === id)
        if (asked) asked.entries.push(...list)
        else {
          ask(desk, {
            id, kind: 'rate', entries: list, options: [], input: 'rate', suggest: '1', why: { currency, to: desk.currency, unit: part.unit, file: table.book.file, amount: sumOf(list) },
            apply: (answer, _, now) => ({ cause: 'currency', change: cents((now / 100) * Number(answer)) - now, why: { currency, rate: Number(answer) } }),
          })
        }
      } else if (!follow(desk, id, list)) part.entries = part.entries.filter((e) => !list.includes(e))
    }
  }
}
