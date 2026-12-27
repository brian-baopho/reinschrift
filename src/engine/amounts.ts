// One amount at a time: is it text, is it missing, has its decimal point slipped, is it written in
// thousands, with a minus, with tax, or in another currency?

import { ask, correct, type Desk, doubtful, follow, open, sumOf, who } from './desk.ts'
import { nameKey } from './names.ts'
import { amountIn, isReturn, signalIn } from './remarks.ts'
import type { Part } from './sort.ts'
import { numberOf, RATES } from './columns.ts'
import { type Cents, type Entry, type Question, type Why, worth } from './types.ts'
import { cents, currencyIn, fold, monthsIn, near, parseNumber, rateIn, shiftMonth, turned } from './values.ts'
import { isNet, scaleIn, scaleOf, taxIn, unitKey } from './words.ts'

export function checkAmounts(desk: Desk) {
  for (const part of [...desk.now, ...desk.before]) {
    for (const e of open(part.entries)) if (e.written !== undefined && !e.naive) correct(e, 'text', cents(e.written))
    sides(desk, part)
    missing(desk, part)
    if (part.month === desk.month) slips(desk, part)
    scales(desk, part)
    turnAround(part)
    taxes(desk, part)
  }
}

/** What was posted to the other side of the books counts with a minus, although the cell has none. */
const sideOf = (e: Entry) => (e.steps.some((s) => s.why?.side) ? -1 : 1)
export const written = (entries: Entry[]) => entries.reduce((s, e) => s + sideOf(e) * (e.written ?? 0), 0)

/** Rows with a number, or with one the files have proven although the cell is broken. */
const numbered = (entries: Entry[]) =>
  open(entries).filter((e) => e.written || e.steps.some((s) => s.cause === 'broken'))

/** The number in the cell, or the one that belongs there if the files prove that. Still in the unit of the file. */
export const inFile = (e: Entry) =>
  sideOf(e) * Number(e.steps.find((s) => s.why?.right !== undefined)?.why!.right ?? e.written ?? 0)

/** What the other columns say the amount of a row has to be, and whether it is that. */
interface Witness {
  product: (e: Entry) => number | undefined
  fits: (e: Entry) => boolean
}

/**
 * Quantity times price for every row, or undefined if this table does not work that way.
 * Some systems print rounded prices: 1,000 pieces at 1.33 make 1,333.33. If that is the habit of the
 * table, small gaps are fine.
 */
function multiplies(part: Part): Witness | undefined {
  // Amounts with tax are quantity times price plus the tax, and the rate can change from row to row.
  const { role, rate, by } = part.column
  const rates = role !== 'gross' || !by ? [0] : rate !== undefined ? [rate] : RATES
  const extra = onTop(part)
  const product = (e: Entry) => {
    if (e.quantity === undefined || e.price === undefined || (e.written === undefined && rates.length > 1))
      return undefined
    const gap = (value: number) => Math.abs(Math.abs(value) - Math.abs(e.written ?? 0))
    return rates.map((r) => extra(e, e.quantity! * e.price!) * (1 + r)).sort((a, b) => gap(a) - gap(b))[0]
  }
  const known = part.entries.filter((e) => !e.covers && e.written !== undefined && product(e))
  const fits = (rounded: boolean) => (e: Entry) =>
    Math.abs(Math.abs(product(e)!) - Math.abs(e.written!)) <= (rounded ? 0.02 + Math.abs(e.quantity!) * 0.0051 : 0.02)
  const share = (rounded: boolean) => known.filter(fits(rounded)).length / known.length
  if (known.length < 3 || share(true) < 0.7) return undefined
  return { product, fits: fits(share(false) < 0.9 && share(true) >= 0.9) }
}

/** A flat fee or freight on top of quantity times price, or a discount, each in a column of its own. */
function onTop({ table, column, entries }: Part): (e: Entry, value: number) => number {
  const rows = entries.filter(
    (e) => !e.covers && e.quantity !== undefined && e.price !== undefined && e.written !== undefined,
  )
  const ways = [
    (v: number, n: number) => v + n,
    (v: number, n: number) => v - n,
    (v: number, n: number) => v * (1 - n / 100),
    (v: number, n: number) => v * (1 - n),
  ]
  for (const c of rows.length > 2 ? table.columns : []) {
    if (
      c === column ||
      c.month ||
      ['quantity', 'price', 'id', 'ref', 'line', 'article', 'account', 'date', 'delivery'].includes(c.role)
    )
      continue
    const number = (e: Entry) => numberOf(table.sheet.rows[e.row]?.[c.index]) ?? 0
    const told = rows.filter(number)
    const way =
      told.length > 2 &&
      ways.find(
        (w) => told.filter((e) => near(w(e.quantity! * e.price!, number(e)), e.written!)).length >= told.length * 0.7,
      )
    if (way) return (e, value) => (number(e) ? way(value, number(e)) : value)
  }
  return (_, value) => value
}

/** Goods plus freight, or gross less tax: the amount of a row again, as its other columns have it. */
function besides({ table, column, entries }: Part): Witness | undefined {
  const rows = entries.filter((e) => !e.covers && e.written)
  const at = (e: Entry, index: number) => numberOf(table.sheet.rows[e.row]?.[index])
  const [taxes, grosses] = ['tax', 'gross'].map((role) =>
    table.columns.filter((c) => c.role === role && c !== column && !c.month).map((c) => c.index),
  )
  const { sums } = column
  const ways = sums
    ? [(e: Entry) => sums.reduce((s, c) => s + (at(e, c) ?? 0), 0)]
    : taxes.flatMap((tax) =>
        grosses.map((gross) => (e: Entry) => {
          const [t, g] = [at(e, tax), at(e, gross)]
          // Only where tax and gross agree with each other are they two witnesses against one.
          return t !== undefined && g && RATES.concat(0).some((r) => near(g - g / (1 + r), t)) ? g - t : undefined
        }),
      )
  // A web shop has two of them: "Gross sales" before the discount, and the total the customer pays.
  return ways
    .map((product) => ({ product, fits: (e: Entry) => near(product(e)!, e.written!) }))
    .find(({ product, fits }) => {
      const known = rows.filter((e) => product(e) !== undefined)
      return known.length > 2 && known.filter(fits).length >= known.length * 0.7
    })
}

function missing(desk: Desk, part: Part) {
  const lost = open(part.entries).filter((e) => e.written === undefined)
  const [product, pieces] = lost.length ? [multiplies(part)?.product, besides(part)?.product] : []
  for (const e of lost) {
    const said = String(part.table.sheet.rows[e.row]?.[e.column]?.value ?? '')
    if (/^[-–—]+$/.test(said)) continue
    const value = product?.(e)
    const sum = part.entries.find((t) => t.covers?.includes(e) && t.written !== undefined)
    const rest = sum && sum.written! - written(sum.covers!)
    const parts = pieces?.(e)
    if (value !== undefined)
      correct(e, 'broken', cents(value), {
        said,
        quantity: e.quantity!,
        price: e.price!,
        right: value,
        proof: 'product',
      })
    else if (parts) correct(e, 'broken', cents(parts), { said, right: parts, proof: 'columns' })
    else if (rest && rest > 0 && sum.covers!.filter((c) => c.written === undefined).length === 1)
      correct(e, 'broken', cents(rest), { said, right: rest, proof: 'total', total: cents(sum.written!) })
    else if (part.month === desk.month) {
      const named = amountIn(e.remark, 1)
      const id = `broken:${e.key}`
      // What somebody types in counts as if it had been in the cell: thousands, tax and crowns are taken care of like
      // in all other rows.
      const typed = desk.answers[id] === 'note' ? named : Number(desk.answers[id])
      if (typed)
        e.steps.push({ cause: 'broken', change: cents(typed), by: 'you', question: id, why: { said, right: typed } })
      ask(desk, {
        id,
        kind: 'broken',
        entries: [e],
        options: ['out', ...(named ? ['note'] : [])],
        input: 'amount',
        suggest: 'out',
        why: {
          said,
          party: who(e),
          unit: e.unit,
          factor: factorOf(part),
          currency: e.currency || currencyOf(part) || desk.currency,
          ...(named && { right: cents(named), remark: e.remark }),
        },
        apply: (answer, _, now) =>
          answer === 'out' || answer === desk.answers[id]
            ? undefined
            : { cause: 'broken', change: cents(answer === 'note' ? named! : Number(answer)) - now },
      })
    }
  }
}

// ---- slips --------------------------------------------------------------------------------------------

/** Another number in the cell: a rate, thousands and tax do to it what they have done to the first one. */
function instead(e: Entry, other: number, now: Cents): Cents {
  const factor = e.steps.reduce(
    (f, { cause, why }) =>
      cause === 'currency'
        ? f * Number(why?.rate)
        : cause === 'scale'
          ? f * Number(why?.factor)
          : cause === 'gross'
            ? f / (1 + Number(why?.rate) / 100)
            : f,
    sideOf(e),
  )
  return cents(other * (Math.abs(cents(e.written! * factor) - now) < 2 ? factor : now / 100 / e.written!))
}

/** A decimal point that slipped by one, two or three places. */
const SHIFTS = [0.1, 0.01, 0.001, 10, 100, 1000]
function isSlip(right: number, written: number): boolean {
  // Lists in thousands have up to five decimal places, all others two.
  const places = Math.max(2, String(Number(written.toFixed(5))).split('.')[1]?.length ?? 0)
  const whole = (n: number) => Math.round(Math.abs(n) * 10 ** places)
  const digits = (n: number) => String(whole(n)).split('').sort().join('')
  return (
    whole(written) > 9 && (SHIFTS.some((f) => whole(right * f) === whole(written)) || digits(right) === digits(written))
  )
}

/** Slipped decimal points, extra zeros and swapped digits. */
function slips(desk: Desk, part: Part) {
  const list = doubtful(part.entries, 'typo').filter((e) => e.written)
  // One question about one cell, even if two things give the slip away.
  const question = (e: Entry, other: number, why: Why, suggest = 'as_is') =>
    desk.questions.some((q) => q.id === `typo:${e.key}`) || e.steps.some((s) => s.cause === 'typo')
      ? undefined
      : ask(desk, {
          id: `typo:${e.key}`,
          kind: 'typo',
          entries: [e],
          options: ['as_is', 'other'],
          suggest,
          why: { party: who(e), ...why, written: cents(e.written!), other: cents(other) },
          apply: (answer, _, now) =>
            answer === 'as_is' ? undefined : { cause: 'typo', change: instead(e, other, now) - now },
        })

  usualPrices(list, question)
  pricesElsewhere(desk, part, list, question)
  const byPrice = multiplies(part)
  const table = byPrice ?? besides(part)
  if (table) {
    for (const e of list) {
      const value = table.product(e)
      // Quantity and price say it is a sale. A minus without any reason has slipped in.
      const flipped =
        value &&
        table.fits(e) &&
        value > 0 &&
        e.written! < 0 &&
        list.filter((o) => o.written! < 0).length === 1 &&
        !e.remark &&
        !e.status &&
        !isReturn(e.item)
      if (flipped) question(e, -e.written!, { quantity: e.quantity!, price: e.price! }, 'other')
      if (!value || table.fits(e) || explained(part, e, Math.abs(value))) continue
      const right = Math.sign(e.written!) * Math.abs(value)
      const extra = byPrice ? Math.round((Math.abs(value) - Math.abs(e.quantity! * e.price!)) * 100) / 100 : 0
      const why: Why = byPrice
        ? { quantity: e.quantity!, price: e.price!, written: e.written!, ...(extra && { extra }) }
        : { proof: 'columns', written: e.written! }
      const slip = isSlip(right, e.written!)
      // Tax and gross agree with each other. Quantity times price is only another opinion: the quantity could have the
      // slip.
      const proof = byPrice || part.column.sums ? proofOf(desk, part, e, right) : 'columns'
      if (slip && proof) correct(e, 'typo', sideOf(e) * cents(right), { ...why, proof, right })
      else question(e, right, why, slip ? 'other' : 'as_is')
    }
    if (byPrice) return
  }

  // The total in the file can give a slip away, too, even if somebody added rows after it was written.
  for (const sum of part.entries.filter((t) => t.covers?.length && t.written !== undefined)) {
    for (const rows of [sum.covers!, ...shorter(sum.covers!)]) {
      const should = (e: Entry) => e.written! + sideOf(e) * (sum.written! - written(rows))
      // Nothing slipped if the total is right, or if its formula has only skipped the amounts stored as text.
      if (near(written(rows), sum.written!) || near(rows.reduce((s, e) => s + e.naive, 0) / 100, sum.written!)) break
      const guilty = open(rows).filter(
        (e) => e.written && isSlip(should(e), e.written) && (rows === sum.covers || should(e) * e.written > 0),
      )
      if (guilty.length !== 1) continue
      const [e] = guilty
      correct(e, 'typo', sideOf(e) * cents(should(e)), {
        proof: 'total',
        total: cents(sum.written!),
        written: e.written!,
        right: should(e),
      })
      break
    }
  }

  // "Instalment for February as agreed 6,480.00", and in the cell 64,800. If a note says that itself, it gets its own
  // question.
  for (const e of list) {
    if (signalIn(e.remark, desk.month)?.signal === 'wrong') continue
    const said = [...`${e.item} ${e.remark}`.matchAll(/(?<![\d.,])\d{1,3}(?:[.,' ]?\d{3})*[.,]\d\d(?![\d.,])/g)].map(
      ([n]) => parseNumber(n),
    )
    const [other, more] = [...new Set(said)].filter((n): n is number => !!n)
    if (other && !more && other !== Math.abs(e.written!) && SHIFTS.some((f) => near(other * f, Math.abs(e.written!))))
      question(e, Math.sign(e.written!) * other, { note: e.remark || e.item }, 'other')
  }

  // "31 days @ $60.00", and in the cell 18,600.
  if (!table)
    for (const e of list) {
      const text = [e.item, e.remark].find((words) => productIn(words)) ?? ''
      const value = productIn(text)
      if (value && SHIFTS.some((f) => near(value * f, Math.abs(e.written!))))
        question(e, Math.sign(e.written!) * value, { note: text }, 'other')
    }

  // The same amount every month, and once ten times as much. In a table in thousands, somebody may have typed it in
  // euros.
  for (const e of list) {
    const past = e.history ?? []
    const [least, most] = [Math.min(...past), Math.max(...past)]
    if (
      past.length < 2 ||
      least <= 0 ||
      most > least * (past.length > 2 ? 1.3 : 1.1) ||
      e.steps.some((s) => s.cause === 'typo')
    )
      continue
    const other = [e.written! / 10, e.written! / 100, e.written! / 1000, e.written! * 10].find(
      (v) => v >= least * 0.85 && v <= most * 1.15,
    )
    if (other) question(e, other, { unit: part.unit, months: past.length }, 'other')
  }

  // "1.345" typed into an English Excel is 1.345, and nobody notices among thousands. Money has no third decimal place.
  const places = (e: Entry) => String(Number(e.written!.toFixed(5))).split('.')[1]?.length ?? 0
  const fine = list.filter((e) => places(e) > 2)
  if (fine.length === 1 && !fine[0].quantity)
    question(fine[0], fine[0].written! * 1000, { how: 'places', said: fine[0].written! }, 'other')
  // A small amount can be right, so it is only said. Last month's amount can say more.
  const [least, next] = [...list].sort((a, b) => Math.abs(a.written!) - Math.abs(b.written!))
  if (list.length > 4 && !fine.includes(least) && Math.abs(least.written!) * 100 < Math.abs(next.written!)) {
    const last = desk.before
      .flatMap((p) => p.entries)
      .find((e) => !e.covers && e.written && who(least) && nameKey(who(e)) === nameKey(who(least)))
    const jump = last ? Math.abs(last.written! / least.written!) : 0
    if (jump > 300 && jump < 3000)
      question(least, least.written! * 1000, { how: 'small', last: cents(last!.written!) }, 'other')
    else
      desk.notes.push({
        kind: 'small',
        file: part.table.book.file,
        entries: [least],
        why: { row: least.row + 1, amount: worth(least) },
      })
  }

  // Out of all proportion: far above everything else in the table and far above last month.
  const sizes = list.map((e) => Math.abs(e.written!)).sort((a, b) => b - a)
  const [first, second] = list.filter((e) => Math.abs(e.written!) === sizes[0])
  if (!first || second || first.history || sizes.length < 6 || first.steps.some((s) => s.cause === 'typo')) return
  const same = (e: Entry) => nameKey(who(e)) === nameKey(who(first))
  const before = desk.before
    .filter((p) => p.unit === part.unit || !p.unit)
    .flatMap((p) => p.entries)
    .find((e) => !e.covers && e.written && same(e) && (!first.unit || !e.unit || e.unit === first.unit))
  const jump = before && list.filter(same).length === 1 ? sizes[0] / Math.abs(before.written!) : undefined
  const middle = sizes[Math.floor(sizes.length / 2)]
  if (
    (jump && jump > 7 && jump < 14) ||
    (!jump && sizes.length >= 8 && sizes[0] > 10 * sizes[1] && sizes[0] > 25 * middle)
  )
    question(first, first.written! / 10, { unit: part.unit })
}

/**
 * What else says that the amount is wrong, and not the quantity: everywhere else Excel works it out and
 * this cell was typed over, the total of the file needs the right one, or an older copy still has it.
 */
function proofOf(desk: Desk, part: Part, e: Entry, right: number): 'typed' | 'total' | 'copy' | undefined {
  const isWorkedOut = (o: Entry) => !!part.table.sheet.rows[o.row]?.[o.column]?.formula
  const others = part.entries.filter((o) => o !== e && !o.covers && o.written !== undefined)
  if (!isWorkedOut(e) && others.length > 2 && others.filter(isWorkedOut).length >= others.length * 0.7) return 'typed'
  if (
    part.entries.some(
      (t) =>
        t.covers?.includes(e) &&
        t.written !== undefined &&
        near(written(t.covers) + sideOf(e) * (right - e.written!), t.written),
    )
  )
    return 'total'
  return e.id &&
    desk.now.some(
      (p) =>
        p !== part &&
        p.unit === part.unit &&
        p.entries.some((o) => o.id === e.id && o.written && near(o.written, right)),
    )
    ? 'copy'
    : undefined
}

/**
 * Every bowl costs 13.50, and one row says 135.00. Quantity times price fits there, so only the price gives it away.
 */
function usualPrices(list: Entry[], question: (e: Entry, other: number, why: Why, suggest: string) => void) {
  for (const same of Map.groupBy(
    list.filter((e) => e.price && (e.article || e.item)),
    (e) => fold(e.article || e.item),
  ).values()) {
    const prices = same.map((e) => Math.abs(e.price!)).sort((a, b) => a - b)
    const usual = prices[Math.floor(prices.length / 2)]
    const odd = same.filter((e) => Math.abs(e.price!) > usual * 5 || Math.abs(e.price!) < usual / 5)
    if (
      same.length < 4 ||
      odd.length !== 1 ||
      prices.filter((p) => p >= usual * 0.7 && p <= usual * 1.4).length < same.length - 1
    )
      continue
    const slip = SHIFTS.find((f) => near(Math.abs(odd[0].price!) * f, usual))
    if (slip) question(odd[0], odd[0].written! * slip, { price: odd[0].price!, usual, times: same.length - 1 }, 'other')
  }
}

/** Three grinders for 2,243.70, and in the list of another shop one costs 74.79. */
function pricesElsewhere(
  desk: Desk,
  part: Part,
  list: Entry[],
  question: (e: Entry, other: number, why: Why, suggest: string) => void,
) {
  const thing = (e: Entry) => fold(e.article || e.item)
  const each = (e: Entry) => Math.abs(e.written! / e.quantity!)
  const others = Map.groupBy(
    [...desk.now, ...desk.before]
      .filter((p) => p.table !== part.table)
      .flatMap((p) => p.entries.filter((e) => !e.covers && e.quantity && e.written && thing(e))),
    thing,
  )
  const odd = list
    .filter((e) => e.quantity)
    .flatMap((e) => {
      const prices = (others.get(thing(e)) ?? []).map(each)
      // With one list against another, the higher price is the one to look at.
      const slip = [0.1, 0.01, 0.001, 10, 100].find(
        (f) =>
          prices.some((p) => near(each(e) * f, p, p * 0.005)) &&
          (f < 1 || prices.length > 1) &&
          prices.every((p) => Math.abs(Math.log2((each(e) * f) / p)) < 0.7),
      )
      return slip ? [{ e, slip, usual: each(e) * slip }] : []
    })
  // If all of them are odd, the whole list is written in another unit.
  if (odd.length === 1)
    question(
      odd[0].e,
      odd[0].e.written! * odd[0].slip,
      { price: each(odd[0].e), usual: odd[0].usual, where: 'other' },
      'other',
    )
}

/** "30 Tage à 60,00", "31 days @ $60.00": what a text multiplies. "Regal 80 x 200" is no such text. */
function productIn(text: string): number | undefined {
  const [, count, , each] =
    /(?<![\d.,])(\d{1,4}(?:[.,]\d{1,2})?)\s*((?:Tagen?|Std\.?|Stunden?|Stk\.?|Stück|Nächten?|Monaten?|Personen|days?|hours?|hrs?|pcs\.?|pieces?|nights?|months?|people)\s*)(?:@|à|a|x|×|\*|zu je|zu|je|at)\s*(?:€|\$|£|EUR|USD|CHF|GBP|Fr\.)?\s*(\d[\d.,'’]*\d|\d)(?![\d%])/iu.exec(
      text,
    ) ??
    /(?<![\d.,])(\d{1,4})\s*(@|à|zu je)\s*(?:€|\$|£|EUR|USD|CHF|GBP|Fr\.)?()(\d[\d.,'’]*\d|\d)(?![\d%])/iu
      .exec(text)
      ?.map((v, i, all) => (i === 3 ? all[4] : v)) ??
    []
  const [a, b] = [count, each].map((v) => (v ? parseNumber(v) : undefined))
  return a && b ? Math.round(a * b * 100) / 100 : undefined
}

/** The same list without its last rows, one by one. */
export const shorter = (list: Entry[]) =>
  Array.from({ length: Math.max(0, Math.min(8, list.length - 3)) }, (_, k) => list.slice(0, -k - 1))

/** Another number in the row accounts for the gap: a discount in per cent or in euros, or freight on top. */
function explained(part: Part, e: Entry, value: number): boolean {
  const others = (part.table.sheet.rows[e.row] ?? [])
    .filter((_, c) => c !== e.column)
    .map((cell) => numberOf(cell))
    .filter((n): n is number => !!n)
  for (const [, n] of e.remark.matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)) others.push(Number(n.replace(',', '.')))
  const amount = Math.abs(e.written!)
  return others.some(
    (n) =>
      [n, n / 100].some((d) => d > 0 && d < 1 && near(amount, value * (1 - d))) ||
      (n !== e.quantity && n !== e.price && (near(amount, value - Math.abs(n)) || near(amount, value + Math.abs(n)))),
  )
}

// ---- thousands, signs, tax, currency --------------------------------------------------------------------

/** 1,000 for a list in thousands, if its title, a header or a line below it says so. */
function factorOf({ table, column }: Part): number {
  const notes =
    table.notes
      .split('\n')
      .find(
        (line) => /^\W*(?:angaben|alle|betr|werte|amounts?|values|figures|all|in)\b/i.test(line) && scaleIn(line) !== 1,
      ) ?? ''
  return scaleOf(column.title, table.title, table.sheet.name, notes)
}

function scales(desk: Desk, part: Part) {
  const factor = factorOf(part)
  const list = numbered(part.entries)
  const sum = Math.abs(cents(doubtful(list, 'scale').reduce((s, e) => s + inFile(e), 0)))
  const usual = desk.usual.get(unitKey(part.unit))
  const others = usual || factor !== 1 || part.month !== desk.month ? undefined : besideOthers(desk, part, list)
  if (others)
    return void ask(desk, {
      id: `scale:${unitKey(part.unit || part.table.book.file)}`,
      kind: 'scale',
      entries: list,
      options: ['1000', '1'],
      suggest: others.round ? '1000' : '1',
      why: { unit: part.unit, sum, low: others.low, high: others.high, factor: 1000 },
      apply: (answer, e, now) =>
        answer === '1' ? undefined : { cause: 'scale', change: cents(inFile(e) * 1000) - now },
    })
  const far = (value: number) => !!usual && Math.abs(Math.log10(value / usual)) > 1.7
  // Next to last month it could be in thousands, or somebody lost the decimal point on the way.
  const likely =
    factor !== 1 ? factor : ([1000, 0.01].find((f) => usual && Math.abs(Math.log10((sum * f) / usual)) < 0.7) ?? 1000)
  const apply = (answer: string, e: Entry, now: Cents) =>
    answer === '1' ? undefined : { cause: 'scale' as const, change: cents(inFile(e) * Number(answer)) - now }
  if (factor !== 1 && !(far(sum * factor) && !far(sum)))
    for (const e of list) correct(e, 'scale', cents(inFile(e) * factor), { factor })
  else if (sum && part.month === desk.month && (factor !== 1 || (far(sum) && !far(sum * likely)))) {
    ask(desk, {
      id: `scale:${unitKey(part.unit || part.table.book.file)}`,
      kind: 'scale',
      entries: list,
      options: [String(likely), '1'],
      suggest: factor !== 1 ? '1' : String(likely),
      why: { unit: part.unit, sum, usual: usual ?? 0, factor: likely },
      apply,
    })
  }
}

/**
 * Nobody knows this unit from last month, and its amounts are a thousand times smaller than those of all
 * others: 86.4 for wages, where the others have 48,600. That is a list in thousands that does not say so.
 */
function besideOthers(desk: Desk, part: Part, list: Entry[]): { low: Cents; high: Cents; round: boolean } | undefined {
  const middle = (entries: Entry[]) =>
    entries.map((e) => Math.abs(inFile(e))).sort((a, b) => a - b)[Math.floor(entries.length / 2)]
  const rest = [
    ...Map.groupBy(
      desk.now.filter(
        (p) => p.unit && unitKey(p.unit) !== unitKey(part.unit) && scaleOf(p.column.title, p.table.title) === 1,
      ),
      (p) => unitKey(p.unit),
    ).values(),
  ]
    .map((parts) => numbered(parts.flatMap((p) => p.entries)))
    .filter((entries) => entries.length > 2)
  if (rest.length < 2 || list.length < 3) return undefined
  const usual = rest.map(middle).sort((a, b) => a - b)[Math.floor(rest.length / 2)]
  const own = middle(list)
  const sums = rest.map((entries) => Math.abs(cents(entries.reduce((s, e) => s + inFile(e), 0)))).sort((a, b) => a - b)
  if (
    !own ||
    own * 1000 < usual / 6 ||
    own * 1000 > usual * 6 ||
    Math.abs(cents(list.reduce((s, e) => s + inFile(e), 0))) > sums[0] / 10
  )
    return undefined
  // Euros and cents hardly ever end in a zero every time.
  return {
    low: sums[0],
    high: sums.at(-1)!,
    round: list.length > 3 && list.every((e) => Number.isInteger(Math.round(e.written! * 1e6) / 1e5)),
  }
}

/**
 * In the books, costs are posted to debit and revenue to credit. The other side takes something back, and has no minus.
 */
function sides(desk: Desk, part: Part) {
  const all = [...desk.now, ...desk.before]
    .filter((p) => p.table === part.table && p.month === part.month)
    .flatMap((p) => p.entries)
    .filter((e) => e.side && e.written && !e.covers)
  const debit = all.filter((e) => e.side === 'debit').length
  const usual =
    debit > all.length * 0.7
      ? 'debit'
      : debit < all.length * 0.3
        ? 'credit'
        : desk.measure === 'cost'
          ? 'debit'
          : 'credit'
  const back = open(part.entries).filter((e) => e.side && e.side !== usual && e.written)
  if (back.every((e) => e.written! > 0)) for (const e of back) correct(e, 'sign', -worth(e), { side: e.side! })
}

/** Bank statements and ledgers often write everything with a minus. Then the whole table is turned around. */
function turnAround(part: Part) {
  const list = open(part.entries).filter((e) => e.written)
  if (
    list.length > 1 &&
    !isReturn(part.table.sheet.name) &&
    !part.table.title.split('\n').some(isReturn) &&
    list.filter((e) => e.written! < 0).length >= list.length * 0.8
  )
    for (const e of list) correct(e, 'sign', -worth(e), { all: list.length })
}

const percent = (rate: number) => Math.round(rate * 1000) / 10
const net = (now: Cents, rate: number) => cents(now / 100 / (1 + rate))
const untaxed: Question['apply'] = (answer, _, now) =>
  Number(answer)
    ? { cause: 'gross', change: net(now, Number(answer)) - now, why: { rate: percent(Number(answer)) } }
    : undefined

function taxes(desk: Desk, part: Part) {
  const { table, column } = part
  const unnamed: Entry[] = []
  const list = numbered(part.entries)
  // "* incl. 19 % VAT" is about the rows with a star, if there are any.
  const isMarked = (line: string) =>
    /^\s*[*¹²³]/.test(line) && list.some((e) => e.remark.includes(line.replace(/^\s*[*¹²³]+/, '').trim()))
  // A line below the table can say it for all amounts, unless the column or a neighbour knows better.
  const small =
    table.columns.some((c) => c !== column && c.role === 'gross') || isNet(column.title)
      ? undefined
      : taxIn(
          `${table.title}\n${table.notes}`
            .split('\n')
            .filter((line) => !isNet(line) && !isMarked(line))
            .join('\n'),
        )
  // "VK inkl. MwSt" times pieces makes amounts with tax, even if the column is only called "Umsatz".
  const price = table.columns.find((c) => c.role === 'price')
  const priced =
    price && column.role === 'amount' && !isNet(column.title) && multiplies(part) ? taxIn(price.title) : undefined
  const said = taxIn(column.title) ?? (column.role === 'gross' ? 0 : (priced ?? small))
  const nearby = taxIn(`brutto ${table.around}`)
  const product =
    column.role === 'gross' && column.by && column.rate === undefined ? multiplies(part)?.product : undefined
  const rates = said === 0 ? taxPerRow(part, list) : undefined
  const special = [...(small ? taxedWords(`${table.title}\n${table.notes}`) : [])]
  for (const e of list) {
    const note = signalIn(e.remark, desk.month)?.signal === 'gross'
    const own = note ? taxIn(`brutto ${e.remark}`) : undefined
    if (said === undefined && !note) continue
    if (/steuerfrei|tax.?free|vat.?exempt|reverse charge|ohne (?:mwst|ust)/i.test(e.remark)) continue
    const pure = product?.(e) && e.quantity! * e.price!
    if (pure)
      correct(e, 'gross', cents(Math.sign(worth(e)) * Math.abs(pure)), {
        rate: percent(Math.abs(inFile(e) / pure) - 1),
      })
    else {
      const rate =
        own ||
        column.rate ||
        special.find(([word]) => fold(`${e.item} ${e.group}`).split(' ').includes(word))?.[1] ||
        said ||
        rates?.get(e) ||
        nearby
      if (rates?.get(e) === 0) continue
      if (rate) correct(e, 'gross', net(worth(e), rate), { rate: percent(rate) })
      else unnamed.push(e)
    }
  }
  if (!unnamed.length) return
  const whole = said !== undefined
  const id = `gross:${whole ? unitKey(part.unit || table.book.file) : unnamed[0].key}`
  const why: Why = whole
    ? { unit: part.unit, column: priced === undefined ? column.title : price!.title }
    : { unit: part.unit, remark: unnamed[0].remark, party: who(unnamed[0]), amount: worth(unnamed[0]) }
  if (part.month === desk.month)
    ask(desk, {
      id,
      kind: 'gross',
      entries: unnamed,
      options: ['0.19', '0.07', '0'],
      suggest: '0.19',
      why,
      apply: untaxed,
    })
  else follow(desk, id, unnamed)
}

/** "Amounts include VAT (19 %, books 7 %)": the rate for the rows that are about books. */
const taxedWords = (text: string) =>
  [...text.matchAll(/(\p{L}{3,})\s+(\d{1,2})\s?%/gu)]
    .filter(([, word]) => !/^(?:mwst|ust|vat|tax|steuer|inkl|incl|including|with|mit|und|and)$/i.test(word))
    .flatMap(([, word, rate]) =>
      [fold(word), fold(word).replace(/(?:er|e|s|n)$/, '')].map((w) => [w, Number(rate) / 100] as const),
    )

/** A column beside amounts with tax can hold the rate of every row, or how much of it is tax. */
function taxPerRow({ table }: Part, list: Entry[]): Map<Entry, number> | undefined {
  const known = [0, ...RATES]
  for (const c of table.columns.filter((c) => c.role === 'tax')) {
    const inCell = (e: Entry) => {
      const cell = table.sheet.rows[e.row]?.[c.index]
      return Math.abs(
        numberOf(cell) ??
          Number(/^\s*(\d+(?:[.,]\d+)?)\s*%/.exec(String(cell?.value ?? ''))?.[1]?.replace(',', '.') ?? NaN),
      )
    }
    const asRate = (e: Entry) => known.find((r) => near(inCell(e), r * 100, 1e-6) || near(inCell(e), r, 1e-6))
    const asMoney = (e: Entry) =>
      known.find((r) => Math.abs(inCell(e) - Math.abs(inFile(e) - inFile(e) / (1 + r))) < 0.0101)
    // An order with books and lamps has a bit of both rates. Then the money says how much it was.
    const mixed = (e: Entry) =>
      inCell(e) < Math.abs(inFile(e)) * 0.21 ? inCell(e) / (Math.abs(inFile(e)) - inCell(e)) : undefined
    if (list.every((e) => asRate(e) !== undefined)) return new Map(list.map((e) => [e, asRate(e)!]))
    const rates = list.map((e) => [e, asMoney(e) ?? mixed(e)] as const)
    if (
      rates.every(([, rate]) => rate !== undefined) &&
      list.filter((e) => asMoney(e) !== undefined).length >= list.length * 0.7
    )
      return new Map(rates as [Entry, number][])
  }
  return undefined
}

/** The currency of a table: said by its header, by most of its rows, by its title, or by the name of the file. */
export function currencyOf({ table, column, entries }: Part): string | undefined {
  const rows = entries.filter((e) => !e.covers).map((e) => e.currency)
  const said = new Set(rows.filter(Boolean))
  const [only] = said.size === 1 && rows.filter(Boolean).length * 2 >= rows.length ? said : []
  // Nobody but the Swiss writes 1'250.40.
  const swiss =
    !/€|\bEUR/i.test(table.around) &&
    entries.some((e) => /\d['’]\d{3}/.test(String(table.sheet.rows[e.row]?.[e.column]?.value ?? '')))
  return (
    currencyIn(column.title) ??
    only ??
    currencyIn(
      table.title
        .split('\n')
        .filter((l) => !/=|kurs|rate/i.test(l))
        .join('\n'),
    ) ??
    currencyIn(`${table.sheet.name} ${table.book.file}`) ??
    (swiss ? 'CHF' : undefined)
  )
}

export function currencies(desk: Desk) {
  // A file with nothing but rates is about this month, too, unless it names another one.
  const [current, past] = [desk.now, desk.before].map((parts) => new Set(parts.map((p) => p.table.book.file)))
  const isCurrent = (file: string) =>
    current.has(file) || (!past.has(file) && monthsIn(file).every((m) => desk.month.endsWith(m)))
  const isPast = (file: string) =>
    !current.has(file) && (past.has(file) || monthsIn(file).some((m) => shiftMonth(desk.month, -1).endsWith(m)))
  for (const part of [...desk.now, ...desk.before]) {
    const { table } = part
    const usual = currencyOf(part) ?? desk.currency
    const foreign = Map.groupBy(open(part.entries), (e) => e.currency || usual)
    for (const [currency, all] of foreign) {
      if (currency === desk.currency) continue
      const rateOf = (e: Entry) => (e.rate ? turned(e.rate, currency, desk.currency) : undefined)
      for (const e of all)
        if (rateOf(e)) correct(e, 'currency', cents((worth(e) / 100) * rateOf(e)!), { currency, rate: rateOf(e)! })
      const list = all.filter((e) => !rateOf(e))
      if (!list.length) continue
      // The file itself knows best, then the others about the same month. Last month's rate is not this month's.
      const isNow = part.month === desk.month
      const own = [table.around, ...desk.texts.filter((t) => t.file === table.book.file).map((t) => t.text)]
      const others = desk.texts.filter((t) => (isNow ? isCurrent : isPast)(t.file)).map((t) => t.text)
      const rate =
        own.map((t) => rateIn(t, currency, desk.currency)).find(Boolean) ??
        others.map((t) => rateIn(t, currency, desk.currency, false)).find(Boolean)
      const id = `rate:${currency}`
      if (rate) for (const e of list) correct(e, 'currency', cents((worth(e) / 100) * rate), { currency, rate })
      else if (isNow) {
        const asked = desk.questions.find((q) => q.id === id)
        if (asked) asked.entries.push(...list)
        else {
          ask(desk, {
            id,
            kind: 'rate',
            entries: list,
            options: [],
            input: 'rate',
            suggest: '1',
            why: { currency, to: desk.currency, unit: part.unit, file: table.book.file, amount: sumOf(list) },
            apply: (answer, _, now) => ({
              cause: 'currency',
              change: cents((now / 100) * Number(answer)) - now,
              why: { currency, rate: Number(answer) },
            }),
          })
        }
      } else if (!follow(desk, id, list)) part.entries = part.entries.filter((e) => !list.includes(e))
    }
  }
}
