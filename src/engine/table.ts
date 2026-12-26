// Finds the tables in a sheet, works out what each column means, and turns every amount cell into
// an entry. Header words come first; where they fail, the numbers explain themselves:
// if two columns multiplied give a third, the third is the amount.

import { address } from './read.ts'
import type { Book, Cell, Column, Entry, Role, Sheet } from './types.ts'
import { cents, currencyIn, dateOrder, type DateOrder, fold, monthsIn, type NumberStyle, numberStyle, parseDate, parseNumber, serialToDate } from './values.ts'
import { isBalance, isNet, isTailLabel, isTotalLabel, roleOf } from './words.ts'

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

const text = (cell: Cell | undefined) => (cell ? String(cell.value).trim() : '')
const isCsv = (book: Book) => !/\.xlsx$/i.test(book.file)

/** A written date in a column of dates, or the serial number behind an Excel date. */
function dateOf(cell: Cell | undefined, order: DateOrder = 'dm'): string | undefined {
  if (!cell || cell.value === '') return undefined
  if (cell.kind === 'date' || (cell.kind === 'number' && Number(cell.value) > 36526 && Number(cell.value) < 73050)) return serialToDate(Math.floor(Number(cell.value)))
  return cell.kind === 'text' ? parseDate(text(cell), order) : undefined
}

const looksNumeric = (cell: Cell | undefined) => !!cell && (cell.kind === 'number' || (cell.kind === 'text' && parseNumber(text(cell)) !== undefined))
const looksDated = (cell: Cell | undefined) => !!cell && (cell.kind === 'date' || (cell.kind === 'text' && (parseDate(text(cell)) ?? parseDate(text(cell), 'md')) !== undefined))

/** The month a header cell names: "Nov 26", "11/2026" or a real date, which is then the first or the last day. */
function monthOfHeader(cell: Cell | undefined): string | undefined {
  if (cell?.kind === 'date') return [cell.value, Number(cell.value) + 1].some((v) => /-01$/.test(serialToDate(Number(v)))) ? serialToDate(Number(cell.value)).slice(0, 7) : undefined
  return cell?.kind === 'text' && text(cell).length < 40 ? monthsIn(text(cell))[0] : undefined
}

// ---- where the tables are --------------------------------------------------------------------------

function headerScore(row: (Cell | undefined)[]): number {
  const known = new Set<string>()
  let [texts, numbers] = [0, 0]
  for (const cell of row) {
    if (!cell || cell.value === '') continue
    const month = monthOfHeader(cell)
    if (month) known.add(month)
    else if (cell.kind !== 'text' || looksNumeric(cell) || looksDated(cell)) numbers++
    else {
      texts++
      const role = text(cell).length < 40 ? roleOf(text(cell)) : undefined
      if (role && role !== 'ignore') known.add(role)
    }
  }
  return known.size < 2 || texts < 1 ? 0 : known.size * 2 + texts - numbers * 4
}

/**
 * Merged cells carry their text only in the first cell, and a month above two columns is often written
 * once. A header spread over several columns belongs to all of them.
 */
function spread(sheet: Sheet, r: number, upper = false): (Cell | undefined)[] {
  const row = [...(sheet.rows[r] ?? [])]
  for (const [r1, c1, r2, c2] of sheet.merges) if (r1 <= r && r <= r2) for (let c = c1; c <= c2; c++) row[c] = sheet.rows[r1]?.[c1]
  const below = sheet.rows[r + 1] ?? []
  if (upper) for (let c = 1; c < below.length; c++) if (!text(row[c]) && text(below[c]) && monthOfHeader(row[c - 1])) row[c] = row[c - 1]
  return row
}

export function tablesIn(book: Book, sheet: Sheet): Table[] {
  const filled = (r: number) => (sheet.rows[r] ?? []).filter((c) => c && c.value !== '')
  const scores = sheet.rows.map((row) => headerScore(row))
  const best = Math.max(0, ...scores.slice(0, 60))
  const heads: number[][] = []
  if (best >= 4) {
    const first = scores.indexOf(best)
    const same = (r: number) => filled(r).map((c) => text(c)).join('|') === filled(first).map((c) => text(c)).join('|')
    const hasRows = (r: number) => filled(r + 1).length > 1 && filled(r + 1).some(looksNumeric)
    scores.forEach((s, r) => {
      if (r === first || (s >= Math.max(4, best * 0.6) && !same(r) && (r > first || hasRows(r)))) heads.push([r])
    })
    // A header in two lines: "Rechnungs-" over "nummer", or "November" over "Ist" and "Plan".
    const onlyText = (r: number) => filled(r).length > 1 && filled(r).every((c) => monthOfHeader(c) || (c!.kind === 'text' && !looksNumeric(c) && !looksDated(c)))
    for (const head of heads) {
      if (onlyText(head[0] + 1) && filled(head[0] + 1).some((c) => roleOf(text(c)) || monthOfHeader(c)) && !filled(head[0] + 1).some((c) => isTotalLabel(text(c)))) head.push(head[0] + 1)
      // The line above belongs to the header if it covers the columns. A line such as "Period 01/10/2025 | GBP" does not.
      const above = head[0] > 0 ? spread(sheet, head[0] - 1).filter((c) => text(c)) : []
      const words = new Set(above.map(text))
      if (words.size > 1 && above.length >= filled(head[0]).length / 2 && above.every((c) => monthOfHeader(c) || (c!.kind === 'text' && !looksNumeric(c) && !looksDated(c) && !/:|\d[./]\d/.test(text(c))))) head.unshift(head[0] - 1)
    }
  } else {
    // No header at all: start where the first row with a number starts.
    const start = sheet.rows.findIndex((row) => row.filter((c) => looksNumeric(c)).length > 0 && row.filter(Boolean).length > 1)
    if (start < 0) return []
    heads.push([start - 1])
  }
  const tables: Table[] = []
  heads.forEach((header, i) => {
    const from = header[header.length - 1] + 1
    const to = (heads[i + 1]?.[0] ?? sheet.rows.length) - 1
    const lines = (a: number, b: number) => sheet.rows.slice(a, b).map((row) => row.filter((c) => c?.kind === 'text').map(text).join(' ')).filter(Boolean).join('\n')
    const above = i ? heads[i - 1][0] : 0
    const title = lines(above, Math.max(0, header[0]))
    const columns = readColumns(sheet, header, from, to)
    const notes = sheet.rows.slice(from, to + 1).filter((row) => row.filter((c) => c && c.value !== '').length <= 2 && !row.some(looksNumeric)).map((row) => row.map(text).join(' ')).join('\n')
    const formats = [...new Set(columns.filter((c) => c.role === 'amount').flatMap((c) => sheet.rows.slice(from, to + 1).map((row) => (row[c.index]?.kind === 'number' ? book.looks[row[c.index]!.look]?.format : ''))))].join(' ')
    tables.push({ book, sheet, header: header.filter((r) => r >= 0), from, to, columns, title, above, notes, around: [title, columns.map((c) => c.title).join(' | '), notes, sheet.name, book.file, formats].join('\n') })
  })
  return tables
}

// ---- what the columns mean ---------------------------------------------------------------------------

const NUMERIC: Role[] = ['quantity', 'price', 'amount', 'gross', 'tax', 'plan', 'before']
/** The usual tax rates of the countries whose files turn up here. */
export const RATES = [0.19, 0.07, 0.2, 0.1, 0.081, 0.077, 0.21, 0.22, 0.23, 0.25]

function readColumns(sheet: Sheet, header: number[], from: number, to: number): Column[] {
  const rows = sheet.rows.slice(from, to + 1)
  const width = Math.max(0, ...rows.map((r) => r.length), ...header.map((r) => sheet.rows[r]?.length ?? 0))
  const heads = header.map((r, i) => (r >= 0 ? spread(sheet, r, i < header.length - 1) : []))
  const columns: (Column & { numeric: number; dated: number; filled: number })[] = []
  for (let c = 0; c < width; c++) {
    const cells = rows.map((r) => r[c]).filter((v): v is Cell => !!v && v.value !== '')
    const names = heads.map((h) => h[c]).filter((v): v is Cell => !!v && v.value !== '')
    const title = [...new Set(names.map((n) => (n.kind === 'date' ? serialToDate(Number(n.value)).slice(0, 7) : text(n))))].join(' ').replace(/(\p{L})- (?=\p{Ll})/gu, '$1')
    if (!cells.length && !title) continue
    const share = (test: (cell: Cell) => boolean) => (cells.length ? cells.filter(test).length / cells.length : 0)
    const [numeric, dated] = [share(looksNumeric), share((v) => (dateOf(v) ?? dateOf(v, 'md')) !== undefined && (v.kind !== 'number' || roleOf(title) === 'date'))]
    const month = names.map(monthOfHeader).find(Boolean)
    let role = month && numeric >= 0.4 ? (roleOf(title.replace(/\d/g, '')) ?? 'amount') : roleOf(title)
    // The content has the last word: a "date" without dates is no date.
    if (role && NUMERIC.includes(role) && numeric < 0.4 && cells.length) role = undefined
    if ((role === 'date' || role === 'delivery') && dated < 0.4) role = undefined
    if (role === 'party' && numeric > 0.8) role = 'account'
    if (!role && dated > 0.8) role = 'date'
    columns.push({ index: c, title, role: role ?? 'ignore', ...(month && (role === 'amount' || role === 'gross') && { month }), numeric, dated, filled: cells.length / Math.max(1, rows.length) })
  }
  prove(columns, rows)
  keepOne(columns, 'date', /rechnung|invoice|inv|beleg|document/, 'delivery')
  keepOne(columns, 'party', /name/)
  keepOne(columns, 'id', /\b(?:re|rg|rechn\w*|inv\w*|faktur\w*|bel\w*|doc\w*|voucher)\b/, 'ref')
  if (!columns.some((c) => c.role === 'id')) for (const c of columns.filter((c) => c.role === 'ref').slice(0, 1)) c.role = 'id'
  for (const role of ['group', 'item', 'unit', 'line', 'ref'] as Role[]) keepOne(columns, role, /./)
  // Prices without a quantity are amounts.
  if (!columns.some((c) => c.role === 'amount' || c.role === 'gross')) for (const c of columns.filter((c) => c.role === 'price').slice(-1)) if (!columns.some((q) => q.role === 'quantity')) c.role = 'amount'
  // A list needs a name. If no header says so, it is the first column full of words.
  if (!columns.some((c) => c.role === 'party' || c.role === 'group' || c.role === 'item')) {
    const words = columns.find((c) => c.role === 'ignore' && c.filled > 0.5 && c.numeric < 0.2 && c.dated < 0.2)
    if (words) Object.assign(words, { role: 'party', by: 'numbers' })
  }
  // Scribbles beside the table have no header but often say what matters.
  for (const c of columns) if (c.role === 'ignore' && !c.title && c.filled < 0.5 && c.numeric < 0.5) c.role = 'remark'
  return columns.map(({ index, title, role, month, by, rate }) => ({ index, title, role, ...(month && { month }), ...(by && { by }), ...(rate && { rate }) }))
}

/** Lets the numbers prove which column is quantity, price, amount, or amount including tax. */
function prove(columns: (Column & { numeric: number })[], rows: (Cell | undefined)[][]) {
  const numeric = columns.filter((c) => c.numeric > 0.6 && !c.month && !['id', 'ref', 'line', 'article', 'date', 'account'].includes(c.role))
  const style = numberStyle(rows.flatMap((r) => numeric.map((c) => r[c.index])).filter((v) => v?.kind === 'text').map(text))
  const values = new Map(numeric.map((c) => [c, rows.map((r) => numberOf(r[c.index], style))]))
  const agree = (test: (i: number) => boolean | undefined) => {
    const known = rows.map((_, i) => test(i)).filter((v) => v !== undefined)
    return known.length >= 3 && known.filter(Boolean).length >= known.length * 0.7
  }
  const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.011, Math.abs(b) * 1e-4)
  for (const amount of numeric) {
    for (const a of numeric) {
      for (const b of numeric) {
        if (a.index >= b.index || a === amount || b === amount) continue
        const [q, p, v] = [values.get(a)!, values.get(b)!, values.get(amount)!]
        const makes = (rates: number[]) => agree((i) => (q[i] === undefined || p[i] === undefined || v[i] === undefined || q[i] === 1 || p[i] === 1 ? undefined : rates.some((t) => close(q[i]! * p[i]! * (1 + t), v[i]!))))
        if (makes([0])) {
          if (!['amount', 'gross', 'plan', 'before', 'tax'].includes(amount.role)) Object.assign(amount, { role: 'amount', by: 'numbers' })
        } else if (makes(RATES) && !isNet(amount.title) && ['amount', 'gross', 'ignore'].includes(amount.role)) {
          // Quantity times price is always 19 % less than the amount: the amount includes the tax.
          Object.assign(amount, { role: 'gross', by: 'numbers', rate: RATES.find((t) => makes([t])) })
        } else continue
        const whole = (list: (number | undefined)[]) => list.filter((n) => n !== undefined && Number.isInteger(n)).length
        const [quantity, price] = b.role === 'quantity' || a.role === 'price' || (a.role !== 'quantity' && b.role !== 'price' && whole(p) > whole(q)) ? [b, a] : [a, b]
        if (quantity.role !== 'quantity') Object.assign(quantity, { role: 'quantity', by: 'numbers' })
        if (price.role !== 'price') Object.assign(price, { role: 'price', by: 'numbers' })
      }
    }
  }
  // Two amount columns where one is always 19 % (or another usual rate) above the other: gross and net.
  const amounts = numeric.filter((c) => c.role === 'amount' || c.role === 'gross' || c.role === 'ignore')
  for (const net of amounts) {
    for (const gross of amounts) {
      if (net === gross || gross.role === 'gross') continue
      const [n, g] = [values.get(net)!, values.get(gross)!]
      const taxed = agree((i) => (n[i] === undefined || g[i] === undefined || !n[i] ? undefined : RATES.some((t) => close(n[i]! * (1 + t), g[i]!))))
      if (taxed) {
        if (net.role !== 'amount') Object.assign(net, { role: 'amount', by: 'numbers' })
        Object.assign(gross, { role: 'gross', by: 'numbers' })
      }
    }
  }
}

/** One column per meaning. The others get a second meaning, or none. */
function keepOne(columns: (Column & { filled: number })[], role: Role, better: RegExp, otherwise: Role = 'ignore') {
  const found = columns.filter((c) => c.role === role)
  const best = found.find((c) => better.test(fold(c.title)) && c.filled > 0.3) ?? found.find((c) => c.filled > 0.3) ?? found[0]
  for (const c of found) if (c !== best) c.role = otherwise
}

/** Equal up to a rounding difference. In a table in thousands, two cents are twenty euros, so small numbers get less room. */
export const near = (a: number, b: number, room = 0.02) => Math.abs(a - b) <= Math.min(room, Math.max(1e-6, Math.abs(b) * 5e-4))

export function numberOf(cell: Cell | undefined, style?: NumberStyle): number | undefined {
  if (!cell || cell.value === '') return undefined
  if (cell.kind === 'number') return Number(cell.value)
  return cell.kind === 'text' ? parseNumber(text(cell), style) : undefined
}

/** The column with the amounts of a month. Columns that name no month belong to the month of the file. */
export function amountColumn(table: Table, month: string, own = month): Column | undefined {
  const wide = table.columns.some((c) => c.month)
  const fits = (c: Column) => (c.month ? month.endsWith(c.month) : month === own && !(wide && isTotalLabel(c.title)))
  const [amounts, gross] = (['amount', 'gross'] as Role[]).map((role) => table.columns.filter((c) => c.role === role && fits(c)).sort((a, b) => Number(!!b.month) - Number(!!a.month)))
  // Net before anything else, then the column that was proven or named first.
  return amounts.find((c) => c.month) ?? amounts.find((c) => isNet(c.title)) ?? amounts.find((c) => currencyIn(c.title) === 'EUR') ?? amounts[0] ?? gross[0]
}

// ---- rows --------------------------------------------------------------------------------------------

/** One entry for every amount cell of the table. Totals are recognised here, because only the neighbours give them away. */
export function entriesOf(table: Table, amount: Column, month?: string): Entry[] {
  const { sheet, book, columns } = table
  const of = (role: Role) => columns.find((c) => c.role === role)
  const cellsOf = (c: Column | undefined) => (c ? sheet.rows.slice(table.from, table.to + 1).map((r) => r[c.index]) : [])
  const textsOf = (c: Column | undefined) => cellsOf(c).filter((v) => v?.kind === 'text').map(text)
  const usual = numberStyle(columns.filter((c) => NUMERIC.includes(c.role)).flatMap(textsOf))
  const styles = new Map(columns.map((c) => [c, numberStyle(textsOf(c)) ?? usual]))
  const orders = new Map(columns.filter((c) => c.role === 'date' || c.role === 'delivery').map((c) => [c, dateOrder(textsOf(c), month)]))
  const remarks = columns.filter((c) => c.role === 'remark')
  const others = columns.filter((c) => c.month && c !== amount && c.role === amount.role)
  const pinned = (r: number) => (sheet.comments ?? []).filter(([row, column]) => row === r && columns.some((c) => c.index === column)).map(([, , said]) => said)
  // A name that stands once above a block of rows, often in a merged cell, holds for the whole block.
  const blocky = (c: Column | undefined) => {
    const cells = cellsOf(c).map(text)
    const full = cells.filter(Boolean)
    return !!cells[0] && full.length < cells.length * 0.7 && full.every((v, i) => !i || v !== full[i - 1])
  }
  const fillDown = (['party', 'group', 'unit'] as Role[]).map(of).filter(blocky)
  const last = new Map<Column, string>()
  const numberIn = (row: (Cell | undefined)[], role: Role) => numberOf(row[of(role)?.index ?? -1], styles.get(of(role)!))

  const entries: Entry[] = []
  let section = ''
  // The rows since the last total, all rows, and the totals of the blocks so far, in the numbers as written.
  let block: Entry[] = []
  const everything: Entry[] = []
  const blocks: Entry[][] = []

  const entryAt = (r: number, number: number | undefined): Entry => {
    const row = sheet.rows[r] ?? []
    const get = (role: Role) => {
      const c = of(role)
      if (!c || c === amount) return ''
      const value = text(row[c.index])
      if (value) last.set(c, value)
      return value || (fillDown.includes(c) ? (last.get(c) ?? '') : '')
    }
    const dated = (role: Role) => {
      const c = of(role)
      if (!c) return undefined
      const cell = row[c.index]
      // "Leistungsmonat: Mai 2026" is no day, but the month is enough.
      return dateOf(cell, orders.get(c)) ?? (role === 'delivery' && cell?.kind === 'text' ? monthsIn(text(cell)).find((m) => !m.startsWith('-')) : undefined)
    }
    const history = others.map((c) => numberOf(row[c.index], styles.get(c))).filter((n) => n !== undefined)
    return {
      key: `${book.file}|${sheet.name}|${address(r, amount.index)}`,
      file: book.file, sheet: sheet.name, row: r, column: amount.index,
      unit: get('unit'), party: get('party'), name: '', group: get('group'), item: get('item'), id: get('id'), ref: get('ref'), line: get('line'), article: get('article'), account: get('account'),
      currency: currencyIn(get('currency')) ?? '', date: dated('date'), delivery: dated('delivery'), quantity: numberIn(row, 'quantity'), price: numberIn(row, 'price'),
      remark: [...remarks.map((c) => text(row[c.index])), ...pinned(r)].filter(Boolean).join(' · '),
      status: get('status'), section, hidden: sheet.hidden || sheet.hiddenRows.includes(r),
      struck: columns.some((c) => (c === amount || c.role === 'party' || c.role === 'id') && text(row[c.index]) && book.looks[row[c.index]!.look]?.strike),
      written: number,
      // SUM in Excel skips text. A CSV has only text, and Excel turns it into numbers when it opens the file.
      naive: number !== undefined && (row[amount.index]!.kind === 'number' || isCsv(book)) ? cents(number) : 0,
      ...(history.length && { history }),
      steps: [],
    }
  }

  for (let r = table.from; r <= table.to; r++) {
    const row = sheet.rows[r] ?? []
    const filled = columns.filter((c) => text(row[c.index]))
    if (!filled.length) continue
    // The header again, as on every printed page.
    if (table.header.length && filled.length > 1 && filled.every((c) => c.title.includes(text(row[c.index])))) continue
    const cell = row[amount.index]
    const number = numberOf(cell, styles.get(amount))
    const words = filled.filter((c) => c !== amount && row[c.index]?.kind === 'text' && numberOf(row[c.index]) === undefined).map((c) => text(row[c.index]))
    const [idColumn, dateColumn] = [of('id') ?? of('article'), of('date')]
    const keyless = (!idColumn || !text(row[idColumn.index]) || isTotalLabel(text(row[idColumn.index]))) && (!dateColumn || !dateOf(row[dateColumn.index], orders.get(dateColumn)))
    const label = words.find(isTotalLabel)
    const tail = words.find(isTailLabel)
    const balance = words.find(isBalance)

    if (number === undefined) {
      if (balance) continue
      // Words alone: a heading above a block, or a note below the table.
      if (cell?.kind !== 'error' && filled.length === 1 && words.length) {
        section = words[0].length < 60 ? words[0] : section
        continue
      }
      if (keyless && (cell?.kind !== 'error' || label || tail)) continue
      if (cell?.kind !== 'error' && filled.length < 3) continue
    }

    const entry = entryAt(r, number)
    // Several currencies in one table: every currency has a total of its own.
    const same = (list: Entry[]) => (entry.currency ? list.filter((e) => e.currency === entry.currency) : list)
    const makes = (list: Entry[]) => {
      const rows = same(list)
      return rows.length > 1 && (near(number!, rows.reduce((s, e) => s + (e.written ?? 0), 0)) || near(number!, rows.reduce((s, e) => s + e.naive, 0) / 100))
    }
    const adds = number !== undefined && (makes(block) || makes(everything) || (blocks.length > 1 && makes(blocks.flat())))
    const summed = /\b(SUM|SUMME|SUBTOTAL|TEILERGEBNIS|AGGREGATE)\(/i.test(cell?.formula ?? '')
    const leftover = label && fold(label).replace(/\b(summen?|gesamt\w*|total|totals|sub|grand|zwischensumme|sum|netto|net|eur|region|filiale|monat|\d+)\b/g, '').trim()
    // "Summe Nord" needs more than its name to be a total: "Total Büro GmbH" is a customer.
    const plainLabel = leftover === '' || (!!leftover && leftover.split(' ').length < 3 && !!(idColumn || dateColumn))
    const bare = !words.length && filled.every((c) => NUMERIC.includes(c.role) || c.role === 'ignore')
    const rest = sheet.rows.slice(r + 1, table.to + 1).some((next) => numberOf(next[amount.index], styles.get(amount)) !== undefined)
    const isTotal = (!!balance && filled.length < 5) || keyless && everything.length > 0 && number !== undefined && ((label && (plainLabel || adds || summed)) || (tail && !block.length) || (bare && (adds || summed || !rest)) || (adds && (!!idColumn || !!dateColumn)) || summed)

    entries.push(entry)
    if (isTotal) {
      // A total right after another one adds up everything; otherwise it closes the rows above it.
      const whole = !block.length || near(number!, same(everything).reduce((s, e) => s + (e.written ?? 0), 0)) || (blocks.length > 0 && /gesamt|grand|total|insgesamt/.test(fold(label ?? '')))
      const name = label ?? tail ?? balance ?? ''
      entry.covers = label || (!tail && !balance) ? same(whole ? [...everything] : block) : []
      entry.steps.push({ cause: 'total', change: -entry.naive, by: 'files', why: { label: name, rows: entry.covers.length } })
      entry.party = name
      if (balance) continue
      if (block.length) blocks.push(block)
      block = []
      continue
    }
    block.push(entry)
    everything.push(entry)
  }
  totalsOnTop(entries)
  // Some files put their total above the header. It is not in the way there, but it can be checked.
  for (let r = table.above; everything.length > 1 && r < (table.header[0] ?? 0); r++) {
    const number = numberOf(sheet.rows[r]?.[amount.index], styles.get(amount))
    const label = [...(sheet.rows[r] ?? [])].map(text).find(isTotalLabel)
    if (number !== undefined && label) entries.push({ ...entryAt(r, number), party: label, naive: 0, covers: [...everything], steps: [{ cause: 'total', change: 0, by: 'files', why: { label, rows: everything.length } }] })
  }
  return entries
}

/** Pivot tables put the total of a block above it: "Nord 412" and then the customers of Nord. */
function totalsOnTop(entries: Entry[]) {
  const rows = entries.filter((e) => !e.steps.length && e.written !== undefined)
  if (rows.length < 4 || rows.some((e) => e.id || e.date)) return
  const heads: Entry[] = []
  let i = 0
  let blocks = 0
  while (i < rows.length) {
    let [sum, k] = [0, 0]
    do sum += rows[i + ++k]?.written ?? NaN
    while (sum + 0.02 < rows[i].written! && i + k < rows.length - 1)
    if (!near(sum, rows[i].written!)) return
    heads.push(rows[i])
    blocks += Number(k > 1)
    i += k + 1
  }
  if (blocks < 2) return
  heads.forEach((head, n) => {
    head.covers = rows.slice(rows.indexOf(head) + 1, heads[n + 1] ? rows.indexOf(heads[n + 1]) : undefined)
    head.steps.push({ cause: 'total', change: -head.naive, by: 'files', why: { label: head.party || head.group, rows: head.covers.length } })
    for (const e of head.covers) e.section = head.party || head.group
  })
}
