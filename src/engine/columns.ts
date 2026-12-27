// What the columns of a table mean. Header words come first. Where they fail, the numbers explain
// themselves: if two columns multiplied give a third, the third is the amount, and if several add up
// to another one, they are its parts.

import type { Book, Cell, Column, Role, Sheet } from './types.ts'
import {
  currencyIn,
  type DateOrder,
  fold,
  monthsIn,
  near,
  nearest,
  type NumberStyle,
  numberStyle,
  parseDate,
  parseNumber,
  serialToDate,
} from './values.ts'
import {
  COMPONENT,
  DOCUMENT,
  isCompany,
  isFee,
  isNet,
  isTotalLabel,
  isUnitName,
  MEASURE,
  nameIn,
  roleOf,
  WEEK,
} from './words.ts'

export interface Table {
  book: Book
  sheet: Sheet
  header: number[]
  from: number
  to: number
  columns: Column[]
  /** Titles above, notes below, header, sheet and file name: where currency, rate and month are written. */
  around: string
  /** The lines below and between the rows that are no bookings. */
  notes: string
  /** The lines above the header, for the name of the region. */
  title: string
  /** Where those lines begin. Some files put their total up there. */
  above: number
}

type Row = (Cell | undefined)[]

// ---- single cells --------------------------------------------------------------------------------------

export const text = (cell: Cell | undefined) => (cell ? String(cell.value).trim() : '')
export const looksNumeric = (cell: Cell | undefined) =>
  !!cell && (cell.kind === 'number' || (cell.kind === 'text' && parseNumber(text(cell)) !== undefined))
/** 0.42 in the format of a time is ten in the morning, and no day. */
const isDay = (cell: Cell) => cell.kind === 'date' && Number(cell.value) >= 1
export const looksDated = (cell: Cell | undefined) =>
  !!cell &&
  (isDay(cell) || (cell.kind === 'text' && (parseDate(text(cell)) ?? parseDate(text(cell), 'md')) !== undefined))

export function numberOf(cell: Cell | undefined, style?: NumberStyle): number | undefined {
  if (!cell || cell.value === '') return undefined
  if (cell.kind === 'number') return Number(cell.value)
  return cell.kind === 'text' ? parseNumber(text(cell), style) : undefined
}

/**
 * A written date in a column of dates, or the serial number behind an Excel date. "28.10." and
 * "October" get the year that brings them closest to `month`.
 */
export function dateOf(cell: Cell | undefined, order: DateOrder = 'dm', month?: string): string | undefined {
  if (!cell || cell.value === '') return undefined
  if (isDay(cell) || (cell.kind === 'number' && Number(cell.value) > 36526 && Number(cell.value) < 73050))
    return serialToDate(Math.floor(Number(cell.value)))
  if (cell.kind === 'error' || cell.kind === 'date') return undefined
  const full = parseDate(text(cell), order)
  if (full || !month || text(cell).length > 20) return full
  // Accountants' exports write the 15th of November as 1511.
  const day = /^(\d{1,2})\.\s?(\d{1,2})\.?$/.exec(text(cell)) ?? /^(\d{1,2})(\d\d)$/.exec(text(cell))
  const named = day ? `-${day[2].padStart(2, '0')}` : monthsIn(text(cell))[0]
  return named && parseDate(`${nearest(named, month)}-${day?.[1] ?? '01'}`)
}

/** The day a row says. A month that is only a number takes its year from the column beside it. */
export function dayIn(row: Row, column: Column, order: DateOrder, near: string): string | undefined {
  if (column.year === undefined) return dateOf(row[column.index], order, near)
  const month = numberOf(row[column.index])
  if (!month) return undefined
  const [year, number] = column.shift
    ? ['', ((month - 1 + column.shift + 12) % 12) + 1]
    : [numberOf(row[column.year]) ?? '', month]
  return `${nearest(`${year}-${String(number).padStart(2, '0')}`, near)}-01`
}

/** "Periode 8" is November where the year begins in April. The last period of a file is the month it is about. */
export function readPeriodColumn(columns: Column[], rows: Row[], named: string | undefined) {
  const column = columns.find((c) => c.year !== undefined && PERIODS.test(fold(c.title)))
  const found = new Set(column && rows.map((row) => numberOf(row[column.index])).filter((n) => n !== undefined))
  const month = Number(named?.slice(-2))
  // One period in every row says nothing the file does not say itself.
  if (column && found.size < 2) column.role = 'ignore'
  else if (column && month && !found.has(month)) column.shift = month - Math.max(...found)
}

/** What "P08" means depends on when the financial year starts, and that is written somewhere else. */
export const periods = new WeakMap<Cell, string>()

/** "Jan-Nov" beside the single months is their sum. */
const isSpan = (cell: Cell | undefined) =>
  cell?.kind === 'text' && text(cell).length < 40 && monthsIn(text(cell)).length > 1

/** The month a header cell names: "Nov 26", "11/2026" or a real date, which is then the first or the last day. */
export function monthOfHeader(cell: Cell | undefined): string | undefined {
  if (cell && periods.has(cell)) return periods.get(cell)
  if (isSpan(cell)) return undefined
  if (cell?.kind === 'date')
    return [cell.value, Number(cell.value) + 1].some((v) => /-01$/.test(serialToDate(Number(v))))
      ? serialToDate(Number(cell.value)).slice(0, 7)
      : undefined
  return cell?.kind === 'text' && text(cell).length < 40 ? monthsIn(text(cell))[0] : undefined
}

// ---- the columns of a table ------------------------------------------------------------------------------

export const NUMERIC: Role[] = ['quantity', 'price', 'amount', 'gross', 'tax', 'plan', 'before', 'rate']
/** The usual tax rates of the countries whose files turn up here. */
export const RATES = [0.19, 0.07, 0.2, 0.1, 0.081, 0.077, 0.21, 0.22, 0.23, 0.25]
const KIND =
  /^(?:typ|type|tipo|art|kind)\b(?!.*(?:buch|beleg|zahl|versand|liefer|vorgang|umsatz|doc|pay|pai|trans|entry|post|inv|fact|ship|deliver|movement))/
const SIDES = /^(?:s|h|d|c|dr|cr|soll|haben|debit|credit)$/i
const PERIODS = /^(?:(?:buchungs)?periode|(?:posting |fiscal )?period)(?: nr| no)?$/
const MONTHS = /^(?:(?:buchungs|abrechnungs|kalender)?monat|(?:calendar |posting )?month)(?: nr| no)?$/
const YEARS = /^(?:(?:buchungs|kalender|geschaefts)?jahr|(?:calendar |posting |fiscal )?year)$/

/** A column while it is being read: how much of it is numbers or dates, and what its title says on its own. */
type Draft = Column & {
  numeric: number
  dated: number
  monthly: boolean
  filled: number
  kinds: number
  firms: number
  known?: Role
  values: (number | undefined)[]
}

/** Enough rows to prove something. More of them only take longer. */
const ENOUGH = 3000

export function readColumns(heads: Row[], all: Row[]): Column[] {
  const rows = all.length > ENOUGH ? all.filter((_, i) => i % Math.ceil(all.length / ENOUGH) === 0) : all
  const width = Math.max(0, ...rows.map((r) => r.length), ...heads.map((r) => r.length))
  const drafts: Draft[] = []
  for (let c = 0; c < width; c++) {
    const cells = rows.map((r) => r[c]).filter((v): v is Cell => !!v && v.value !== '')
    const names = heads.map((h) => h[c]).filter((v): v is Cell => !!v && v.value !== '')
    const title = [
      ...new Set(names.map((n) => (n.kind === 'date' ? serialToDate(Number(n.value)).slice(0, 7) : text(n)))),
    ]
      .join(' ')
      .replace(/(\p{L})- (?=\p{Ll})/gu, '$1')
    if (!cells.length && !title) continue
    let known = roleOf(title)
    const share = (test: (cell: Cell) => boolean) => (cells.length ? cells.filter(test).length / cells.length : 0)
    const [numeric, dated] = [
      share(looksNumeric),
      share(
        (v) => (dateOf(v, 'dm', '2020-06') ?? dateOf(v, 'md')) !== undefined && (known === 'date' || looksDated(v)),
      ),
    ]
    // "Unit" is a plant or a shop if that is what stands below it, and not "pcs" or "hours".
    if (
      /^(?:business |org |reporting )?units?$|^einheit(?:en)?$/.test(fold(title)) &&
      share((v) => v.kind === 'text' && /\p{L}{3}/u.test(text(v)) && !MEASURE.test(fold(text(v)))) > 0.7
    )
      known = 'unit'
    // "Type" says invoice or credit note. If it says hardware, travel or rent, it is the kind of cost. So does "Type de
    // coût", in any language.
    if (
      known === 'status' &&
      KIND.test(fold(title)) &&
      new Set(cells.map((v) => fold(text(v)))).size > 2 &&
      share((v) => /\p{L}{3}/u.test(text(v))) > 0.7 &&
      !cells.some((v) => DOCUMENT.test(fold(text(v))))
    )
      known = 'group'
    const month = names.map(monthOfHeader).find(Boolean)
    let role = month && numeric >= 0.4 ? (roleOf(title.replace(/\d/g, '')) ?? 'amount') : known
    // The content has the last word: a "date" without dates is no date.
    if (
      role &&
      NUMERIC.includes(role) &&
      numeric < 0.4 &&
      cells.length &&
      !(role === 'tax' && share((v) => /\d ?%$/.test(text(v))) > 0.6)
    )
      role = undefined
    if ((role === 'date' || role === 'delivery') && dated < 0.4) role = undefined
    if (role === 'side' && share((v) => SIDES.test(text(v))) < 0.7) role = undefined
    if (role === 'party' && numeric > 0.8) role = 'account'
    if (names.some(isSpan)) role = 'ignore'
    const numbered =
      (MONTHS.test(fold(title)) || PERIODS.test(fold(title))) &&
      share((v) => [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].includes(numberOf(v)!)) > 0.9
    if (numbered) role = 'date'
    if (!role && dated > 0.8) role = 'date'
    const style = numberStyle(cells.filter((v) => v.kind === 'text').map(text))
    drafts.push({
      index: c,
      title,
      role: role ?? 'ignore',
      ...(month && (role === 'amount' || role === 'gross') && { month }),
      ...(numbered && { year: -1 }),
      known,
      numeric,
      dated,
      monthly: share(looksDated) < 0.4,
      filled: cells.length / Math.max(1, rows.length),
      kinds: new Set(cells.map((v) => fold(text(v)))).size,
      firms: share((v) => v.kind === 'text' && isCompany(text(v))),
      values: rows.map((r) => numberOf(r[c], style)),
    })
  }
  for (const c of drafts) if (c.year) c.year = drafts.find((d) => YEARS.test(fold(d.title)))?.index ?? -1
  // "November" in every row says less than the date beside it.
  if (drafts.filter((c) => c.role === 'date').length > 1)
    for (const c of drafts) if (c.role === 'date' && c.monthly) c.role = 'ignore'
  // When it was ordered is no second date for the month.
  if (drafts.filter((c) => c.role === 'date').length > 1)
    for (const c of drafts)
      if (
        c.role === 'date' &&
        /\b(?:(?:bestell|auftrags?|angebots?)\w*|order(?:ed)?|po|quote|valuta|wertstellung)\b/.test(fold(c.title))
      )
        c.role = 'ignore'
  ledger(drafts)
  prove(drafts)
  split(drafts)
  keepOne(drafts, 'date', /rechnung|invoice|inv|beleg|document/, 'delivery')
  // Beside a vendor, "Account" is what the money was for.
  const parties = drafts.filter((c) => c.role === 'party')
  if (parties.length > 1 && !drafts.some((c) => c.role === 'group'))
    for (const c of parties.filter((c) => isAccount(c.title)).slice(0, 1)) c.role = 'group'
  keepOne(drafts, 'party', /name/)
  keepOne(drafts, 'id', /\b(?:re|rg|rechn\w*|inv\w*|faktur\w*|bel\w*|doc\w*|voucher)\b/, 'ref')
  if (!drafts.some((c) => c.role === 'id'))
    for (const c of drafts.filter((c) => c.role === 'ref').slice(0, 1)) c.role = 'id'
  // "KST | Bereich": the name says more than its number.
  const units = drafts.filter((c) => c.role === 'unit')
  if (units.some((c) => c.numeric < 0.2)) for (const c of units) if (c.numeric > 0.8) c.role = 'ignore'
  // "6601 | Gebäudereinigung | Fremdleistungen": the kind of cost has a name, and its number is no second one.
  const groups = drafts.filter((c) => c.role === 'group')
  if (groups.some((c) => c.numeric < 0.2)) for (const c of groups) if (c.numeric > 0.5) c.role = 'ignore'
  // "Strom | Energie": of two names, the one that stands for more rows is the group, and the other one says what the
  // row is about.
  const kinds = groups.filter((c) => c.role === 'group' && c.kinds > 1).sort((a, b) => a.kinds - b.kinds)
  for (const c of kinds.slice(1)) c.role = drafts.some((o) => o.role === 'item') ? 'ignore' : 'item'
  for (const role of ['group', 'item', 'unit', 'line', 'ref', 'rate', 'side'] as Role[]) keepOne(drafts, role, /./)
  // Prices without a quantity are amounts.
  if (!drafts.some(isAmount))
    for (const c of drafts.filter((c) => c.role === 'price').slice(-1))
      if (!drafts.some((q) => q.role === 'quantity')) c.role = 'amount'
  // Nobody knows the title "ADRESSAT", but everybody knows GmbH, AG and Ltd in its rows.
  if (!drafts.some((c) => c.role === 'party'))
    for (const c of drafts.filter((c) => c.role === 'ignore' && c.known === undefined && c.firms > 0.4).slice(0, 1))
      c.role = 'party'
  // A list needs a name. If no header says so, it is the first column full of words.
  if (!drafts.some((c) => c.role === 'party' || c.role === 'group' || c.role === 'item')) {
    const words = drafts.find((c) => c.role === 'ignore' && c.filled > 0.5 && c.numeric < 0.2 && c.dated < 0.2)
    // Beside an article number it is the name of the article.
    if (words)
      Object.assign(words, { role: drafts.some((c) => c.role === 'article') ? 'item' : 'party', by: 'numbers' })
  }
  // Scribbles beside the table have no header but often say what matters.
  for (const c of drafts) if (c.role === 'ignore' && !c.title && c.filled < 0.5 && c.numeric < 0.5) c.role = 'remark'
  // So does a column with a title nobody knows, if only a few rows have words in it.
  if (!drafts.some((c) => c.role === 'remark'))
    for (const c of drafts)
      if (
        c.role === 'ignore' &&
        c.known === undefined &&
        c.filled > 0 &&
        c.filled < 0.5 &&
        c.numeric < 0.2 &&
        c.dated < 0.2
      )
        c.role = 'remark'
  return drafts.map(({ index, title, role, month, year, by, rate, part, side, sums }) => ({
    index,
    title,
    role,
    ...(month && { month }),
    ...(year !== undefined && { year }),
    ...(by && { by }),
    ...(rate && { rate }),
    ...(part !== undefined && { part }),
    ...(side && { side }),
    ...(sums && { sums }),
  }))
}

/** "Account" can be a customer. In a list of costs it says what the money was for. */
export const isAccount = (title: string) => /^(?:gl |ledger |cost )?accounts?(?: name)?$/.test(fold(title))

export const isAmount = (c: Column) => c.role === 'amount' || c.role === 'gross'

/** Does something hold for at least 70 % of the rows that can tell? The test returns undefined if a row cannot. */
function agree(columns: Draft[], test: (values: number[]) => boolean | undefined): boolean {
  let [known, right] = [0, 0]
  for (let i = 0; i < columns[0].values.length; i++) {
    const values = columns.map((c) => c.values[i])
    const fits = values.includes(undefined) ? undefined : test(values as number[])
    if (fits !== undefined) known++
    if (fits) right++
  }
  return known >= 3 && right >= known * 0.7
}
const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.011, Math.abs(b) * 1e-4)

/** Books with one column for debit and one for credit. "Soll" next to "Ist" is a plan instead. */
function ledger(columns: Draft[]) {
  const [debit, credit] = [/^(?:soll|debit|dr)\b/, /^(?:haben|credit|cr)\b/].map((side) =>
    columns.find((c) => side.test(fold(c.title)) && c.numeric > 0.6),
  )
  if (!debit || !credit || columns.some(isAmount)) return
  Object.assign(debit, { role: 'amount', part: '', side: 'debit' })
  Object.assign(credit, { role: 'amount', part: '', side: 'credit' })
}

/** Lets the numbers prove which column is quantity, price, amount, or amount including tax. */
function prove(columns: Draft[]) {
  const numeric = columns.filter(
    (c) =>
      c.numeric > 0.6 &&
      !c.month &&
      !c.side &&
      !['id', 'ref', 'line', 'article', 'date', 'account', 'rate'].includes(c.role),
  )
  for (const amount of numeric) {
    for (const a of numeric) {
      for (const b of numeric) {
        if (a.index >= b.index || a === amount || b === amount) continue
        const makes = (rates: number[]) =>
          agree([a, b, amount], ([q, p, v]) =>
            // Nothing times nothing is nothing, and proves nothing.
            q === 1 || p === 1 || !v ? undefined : rates.some((t) => close(q * p * (1 + t), v)),
          )
        if (makes([0])) {
          if (!['amount', 'gross', 'plan', 'before', 'tax'].includes(amount.role))
            Object.assign(amount, { role: 'amount', by: 'numbers' })
        } else if (makes(RATES) && !isNet(amount.title) && ['amount', 'gross', 'ignore'].includes(amount.role)) {
          // Quantity times price is always 19 % less than the amount: the amount includes the tax.
          Object.assign(amount, { role: 'gross', by: 'numbers', rate: RATES.find((t) => makes([t])) })
        } else continue
        const whole = (c: Draft) => c.values.filter((n) => n !== undefined && Number.isInteger(n)).length
        const [quantity, price] =
          b.role === 'quantity' ||
          a.role === 'price' ||
          (a.role !== 'quantity' && b.role !== 'price' && whole(b) > whole(a))
            ? [b, a]
            : [a, b]
        if (quantity.role !== 'quantity') Object.assign(quantity, { role: 'quantity', by: 'numbers' })
        if (price.role !== 'price') Object.assign(price, { role: 'price', by: 'numbers' })
      }
    }
  }
  const amounts = numeric.filter((c) => isAmount(c) || c.role === 'ignore')
  for (const net of amounts) {
    for (const gross of amounts) {
      if (net === gross || currencyIn(net.title) !== currencyIn(gross.title)) continue
      // Two amount columns where one is always 19 % (or another usual rate) above the other: gross and net.
      if (
        gross.role !== 'gross' &&
        agree([net, gross], ([n, g]) => (n ? RATES.some((t) => close(n * (1 + t), g)) : undefined))
      ) {
        if (net.role !== 'amount') Object.assign(net, { role: 'amount', by: 'numbers' })
        Object.assign(gross, { role: 'gross', by: 'numbers' })
      }
      // What a payment service calls "net" is what it pays out after its fee. That is not what was sold.
      const fee = columns.find((c) => isFee(c.title) && c.numeric > 0.6)
      if (
        fee &&
        isAmount(gross) &&
        isAmount(net) &&
        agree([net, gross, fee], ([n, g, f]) => (f ? close(g - Math.abs(f), n) : undefined))
      )
        net.role = 'ignore'
    }
  }
}

/** One column per region, per week or per tax rate: only all of them together are the amount. */
function split(columns: Draft[]) {
  const isPiece = (c: Draft) =>
    c.numeric > 0.6 &&
    !!c.title &&
    !c.month &&
    c.part === undefined &&
    !isTotalLabel(c.title) &&
    (c.known === undefined
      ? c.role === 'ignore'
      : isAmount(c) || (['unit', 'group', 'item', 'party'].includes(c.known) && !!nameIn(c.title)))
  const isNamed = (list: Draft[]) => list.every((c) => nameIn(c.title) && !COMPONENT.test(fold(c.title)))
  const parts = (list: Draft[], named: boolean) =>
    list.forEach((c) =>
      Object.assign(c, { role: c.role === 'gross' ? 'gross' : 'amount', part: named ? nameIn(c.title) : '' }),
    )

  // The columns directly before a total, or behind it, that add up to it in every row.
  for (const [at, total] of columns.entries()) {
    if (
      total.numeric < 0.6 ||
      total.month ||
      !(total.known === undefined || isAmount(total)) ||
      total.part !== undefined
    )
      continue
    const runs = [columns.slice(0, at).reverse(), ...(isTotalLabel(total.title) ? [columns.slice(at + 1)] : [])]
    for (const run of runs) {
      const stop = run.findIndex((c) => !isPiece(c))
      const pieces = stop < 0 ? run : run.slice(0, stop)
      const sum = pieces
        .map((_, k) => pieces.slice(0, pieces.length - k))
        .find((list) => list.length > 1 && addsUp(list, total))
      if (!sum) continue
      // Goods and freight are parts of an invoice, and its total is the amount. Regions are worth more on their own.
      const named = isNamed(sum) && !columns.some((c) => c.role === 'id')
      if (named) parts(sum, true)
      else for (const c of sum) c.role = 'ignore'
      if (!named) total.sums = sum.map((c) => c.index)
      total.role = named ? 'ignore' : total.role === 'gross' ? 'gross' : 'amount'
      return
    }
  }
  const pieces = columns.filter(isPiece)
  const amounts = pieces.filter((c) => c.role === 'amount')
  const taxed = amounts.filter((c) => /\d ?%/.test(c.title))
  if (taxed.length > 1 && taxed.length === amounts.length) parts(taxed, false)
  else if (amounts.length > 1 && amounts.every((c) => isUnitName(nameIn(c.title)))) parts(amounts, true)
  else if (!amounts.length && pieces.length > 1 && pieces.every((c) => isUnitName(nameIn(c.title) || c.title)))
    parts(pieces, true)
  // Two regions under each month.
  for (const own of Map.groupBy(
    columns.filter((c) => c.month && isAmount(c)),
    (c) => c.month,
  ).values()) {
    if (own.length > 1 && isNamed(own) && new Set(own.map((c) => nameIn(c.title))).size === own.length) parts(own, true)
  }
}

function addsUp(list: Draft[], total: Draft): boolean {
  const rows = total.values
    .map((t, i) => [t, list.map((c) => c.values[i]).filter((n) => n !== undefined)] as const)
    .filter(([t, n]) => t && n.length)
  return (
    rows.length > 1 &&
    rows.some(([, n]) => n.filter(Boolean).length > 1) &&
    rows.filter(([t, n]) =>
      near(
        n.reduce((a, b) => a + b, 0),
        t!,
      ),
    ).length >=
      rows.length * 0.7
  )
}

/**
 * Last resort for a file in which no column says what it is. The only column with money in it must be
 * the amount, and columns that are all called like places or people are its parts.
 */
export function guessAmounts(table: Table): boolean {
  const rows = table.sheet.rows.slice(table.from, table.to + 1)
  const open = table.columns.filter((c) => {
    const cells = rows.map((r) => r[c.index]).filter((v) => v && v.value !== '')
    return (
      c.role === 'ignore' &&
      roleOf(c.title) === undefined &&
      (cells.length > 1 || (cells.length && WEEK.test(fold(c.title)))) &&
      cells.filter(looksNumeric).length >= cells.length * 0.7
    )
  })
  const money = open.filter((c) => rows.some((r) => !Number.isInteger(numberOf(r[c.index]) ?? 0)))
  const names = rows.flatMap((r) => r.filter((v) => v?.kind === 'text').map(text))
  // A list of exchange rates has one such column, too.
  if (names.filter((n) => currencyIn(n) && n.length < 12).length >= rows.length / 2) return false
  const list = money.length ? money : open
  if (list.length === 1) Object.assign(list[0], { role: 'amount', by: 'numbers' })
  else if (
    list.length > 1 &&
    (list.every((c) => WEEK.test(fold(c.title))) || list.every((c) => /\p{Ll}/u.test(nameIn(c.title))))
  )
    for (const c of list) Object.assign(c, { role: 'amount', by: 'numbers', part: nameIn(c.title) })
  else return false
  return true
}

/**
 * Quantity and price, and nobody wrote down what they make. The amount gets a column of its own beside the table, with the
 * formula the author left out. A discount in the table would make it wrong, and so would a price for a hundred.
 */
export function multiplied(table: Table): boolean {
  const { sheet, columns, header, from, to } = table
  const head = header.at(-1)
  const made = columns.find((c) => c.title.includes(' × '))
  const named = (role: Role) => columns.filter((c) => c !== made && roleOf(c.title) === role)
  const [quantities, prices] = [named('quantity'), named('price')]
  if (head === undefined || quantities.length !== 1 || prices.length !== 1) return false
  const [quantity, price] = [quantities[0], prices[0]]
  if (/\b(?:\d+|tsd|hundert|tausend|hundred|thousand)\b/.test(fold(price.title))) return false
  if (columns.some((c) => /rabatt|nachlass|skonto|discount|rebate|remise/.test(fold(c.title)))) return false
  if (!columns.some((c) => ['date', 'party', 'id'].includes(c.role))) return false
  const title = `${quantity.title} × ${price.title}`
  if (made && made.title !== title) return false
  const index = made?.index ?? Math.max(...sheet.rows.map((row) => row.length))
  if (!made) {
    let found = 0
    for (let r = from; r <= to; r++) {
      const [q, p] = [quantity, price].map((c) => numberOf(sheet.rows[r]?.[c.index]))
      if (q === undefined || p === undefined) continue
      const look = sheet.rows[r][price.index]?.look ?? 0
      sheet.rows[r][index] = { value: Math.round(q * p * 100) / 100, kind: 'number', look }
      found++
    }
    if (!found) return false
    sheet.rows[head][index] = { ...sheet.rows[head][price.index]!, value: title }
    columns.push({ index, title, role: 'amount' })
  }
  for (const c of columns)
    if (c.index === index) c.role = /brutto|gross/.test(fold(price.title)) ? 'gross' : 'amount'
    else if (c === quantity) c.role = 'quantity'
    else if (c === price) c.role = 'price'
  return true
}

/** Every column that could hold the amounts, if no title says which one does. The likeliest comes first. */
export function couldBeAmounts(table: Table): { column: Column; sum: number }[] {
  const rows = table.sheet.rows.slice(table.from, table.to + 1)
  return table.columns
    .filter((c) => c.role === 'ignore' || c.role === 'price' || c.role === 'quantity')
    .flatMap((column) => {
      const cells = rows.map((r) => r[column.index]).filter((v) => v && v.value !== '')
      const numbers = cells.map((cell) => numberOf(cell)).filter((n) => n !== undefined)
      const plain =
        numbers.every((n, i) => !i || n === numbers[i - 1] + 1) || numbers.every((n) => n > 1990 && n < 2100)
      return numbers.length > 1 && numbers.length >= cells.length * 0.6 && !plain
        ? [{ column, sum: numbers.reduce((a, b) => a + b, 0), money: numbers.some((n) => !Number.isInteger(n)) }]
        : []
    })
    .sort((a, b) => Number(b.money) - Number(a.money) || Math.abs(b.sum) - Math.abs(a.sum))
}

/** One column per meaning. The others get a second meaning, or none. */
function keepOne(columns: Draft[], role: Role, better: RegExp, otherwise: Role = 'ignore') {
  const found = columns.filter((c) => c.role === role)
  const best =
    found.find((c) => better.test(fold(c.title)) && c.filled > 0.3) ?? found.find((c) => c.filled > 0.3) ?? found[0]
  for (const c of found) if (c !== best) c.role = otherwise
}

/** The column with the amounts of a month, or all of them if they only make the amount together. */
export function amountColumns(table: Table, month: string, own = month): Column[] {
  const wide = table.columns.some((c) => c.month)
  const fits = (c: Column) => (c.month ? month.endsWith(c.month) : month === own && !(wide && isTotalLabel(c.title)))
  const parts = table.columns.filter((c) => c.part !== undefined && fits(c))
  if (parts.length) return parts
  const [amounts, gross] = (['amount', 'gross'] as Role[]).map((role) =>
    table.columns.filter((c) => c.role === role && fits(c)).sort((a, b) => Number(!!b.month) - Number(!!a.month)),
  )
  // Net before anything else, then the column that was proven or named first.
  const best =
    amounts.find((c) => c.month) ??
    amounts.find((c) => isNet(c.title)) ??
    amounts.find((c) => currencyIn(c.title) === 'EUR') ??
    amounts[0] ??
    gross[0]
  return best ? [best] : []
}
