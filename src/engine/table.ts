// Finds the tables in a sheet and turns every amount cell into an entry. What the columns mean is
// worked out in columns.ts.

import {
  type Table,
  dateOf,
  dayIn,
  isAmount,
  looksDated,
  looksNumeric,
  monthOfHeader,
  NUMERIC,
  numberOf,
  periods,
  readColumns,
  readPeriodColumn,
  text,
} from './columns.ts'
import { address } from './read.ts'
import { signalIn } from './remarks.ts'
import type { Book, Cell, Column, Entry, Role, Sheet } from './types.ts'
import {
  cents,
  colourIn,
  colourOf,
  currencyIn,
  dateOrder,
  fold,
  isRate,
  mended,
  MONTH_WORD,
  monthsIn,
  near,
  numberStyle,
  wayRound,
} from './values.ts'
import {
  isBalance,
  isDeduction,
  isCompared,
  isPartOf,
  isStatistic,
  isTailLabel,
  isTotalLabel,
  isUnitName,
  nameIn,
  roleOf,
} from './words.ts'

const isCsv = (book: Book) => !/\.xlsx$/i.test(book.file)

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
  for (const [r1, c1, r2, c2] of sheet.merges)
    if (r1 <= r && r <= r2) for (let c = c1; c <= c2; c++) row[c] = sheet.rows[r1]?.[c1]
  const below = sheet.rows[r + 1] ?? []
  if (upper)
    for (let c = 1; c < below.length; c++)
      if (!text(row[c]) && text(below[c]) && monthOfHeader(row[c - 1])) row[c] = row[c - 1]
  return row
}

/** Every table of a sheet: below each other, and sometimes side by side. */
export function tablesIn(book: Book, sheet: Sheet): Table[] {
  const filled = (r: number) => (sheet.rows[r] ?? []).filter((c) => c && c.value !== '')
  const written = (r: number) =>
    filled(r)
      .map((c) => text(c))
      .join('|')
  /** Lines of words above a header, without a gap of numbers or other rows. */
  const titleAbove = (r: number) => {
    let top = r
    while (
      top > 0 &&
      filled(top - 1).length <= 2 &&
      !filled(top - 1).some(looksNumeric) &&
      !filled(top - 1).some((c) => isTotalLabel(text(c)))
    )
      top--
    return top
  }
  readPeriods(book, sheet)
  const scores = sheet.rows.map((row) => headerScore(row))
  const best = Math.max(0, ...scores.slice(0, 60))
  const heads: number[][] = []
  if (best >= 4) {
    const first = scores.indexOf(best)
    const hasRows = (r: number) => filled(r + 1).length > 1 && filled(r + 1).some(looksNumeric)
    const named = (r: number) =>
      nameIn(
        sheet.rows
          .slice(titleAbove(r), r)
          .flatMap((row) => row.map(text))
          .join(' '),
      )
    const monthOf = (r: number) =>
      monthsIn(
        sheet.rows
          .slice(titleAbove(r), r)
          .flatMap((row) => row.map(text))
          .join('\n'),
      ).join()
    // The same header again is only the next page, unless a new name or another month stands above it.
    const same = (r: number) =>
      written(r) === written(first) &&
      (!named(r) || named(r) === named(first)) &&
      (!monthOf(r) || !monthOf(first) || monthOf(r) === monthOf(first))
    scores.forEach((s, r) => {
      if (r === first || (s >= Math.max(4, best * 0.6) && !same(r) && (r > first || hasRows(r)))) heads.push([r])
    })
  } else {
    // No header at all: start where the first row with a number starts.
    const start = sheet.rows.findIndex(
      (row) => row.filter((c) => looksNumeric(c)).length > 0 && row.filter(Boolean).length > 1,
    )
    if (start < 0) return []
    heads.push([start - 1])
  }
  // A header in two lines: "Rechnungs-" over "nummer", or "November" over "Ist" and "Plan".
  const onlyText = (r: number) =>
    filled(r).length > 1 &&
    filled(r).every((c) => monthOfHeader(c) || (c!.kind === 'text' && !looksNumeric(c) && !looksDated(c)))
  for (const head of heads.filter(([r]) => r >= 0)) {
    if (
      best >= 4 &&
      onlyText(head[0] + 1) &&
      filled(head[0] + 1).some((c) => roleOf(text(c)) || monthOfHeader(c)) &&
      !filled(head[0] + 1).some((c) => isTotalLabel(text(c)))
    )
      head.push(head[0] + 1)
    // The line above belongs to the header if it covers the columns. A line such as "Period 01/10/2025 | GBP" does not.
    const above = head[0] > 0 ? spread(sheet, head[0] - 1).filter((c) => text(c)) : []
    const words = new Set(above.map(text))
    if (
      words.size > 1 &&
      above.length >= filled(head[0]).length / 2 &&
      above.every(
        (c) =>
          monthOfHeader(c) || (c!.kind === 'text' && !looksNumeric(c) && !looksDated(c) && !/:|\d[./]\d/.test(text(c))),
      )
    )
      head.unshift(head[0] - 1)
  }
  // Both lines of a header look like one. It is still one table.
  for (let i = heads.length - 1; i > 0; i--) if (heads[i].every((r) => heads[i - 1].includes(r))) heads.splice(i, 1)
  const tops = heads.map((head, i) => (i ? Math.max(titleAbove(head[0]), heads[i - 1].at(-1)! + 1) : 0))
  return heads.flatMap((header, i) => {
    const [from, to] = [header.at(-1)! + 1, (tops[i + 1] ?? sheet.rows.length) - 1]
    return sideBySide((sheet.rows[from - 1] ?? []).map(text)).map(([left, right], _, blocks): Table => {
      // Of two tables side by side, each has its own title. The line above their headers is no header then.
      const own = blocks.length > 1 ? header.slice(-1) : header
      const cut = (row: (Cell | undefined)[]) =>
        blocks.length > 1 ? row.map((c, at) => (at >= left && at < right ? c : undefined)) : row
      const body = sheet.rows.slice(from, to + 1).map(cut)
      const lines = (rows: (Cell | undefined)[][]) =>
        rows
          .map((row) =>
            row
              .filter((c) => c?.kind === 'text')
              .map(text)
              .join(' '),
          )
          .filter(Boolean)
          .join('\n')
      const columns = readColumns(
        own.map((r, k) => (r >= 0 ? cut(spread(sheet, r, k < own.length - 1)) : [])),
        body,
      )
      const title = lines(sheet.rows.slice(tops[i], Math.max(0, own[0])).map(cut))
      readPeriodColumn(columns, body, monthsIn([title, sheet.name, book.file].join('\n'))[0])
      const notes = lines(
        body.filter((row) => row.filter((c) => c && c.value !== '').length <= 2 && !row.some(looksNumeric)),
      )
      const formats = [
        ...new Set(
          columns
            .filter((c) => c.role === 'amount')
            .flatMap((c) =>
              body.map((row) => (row[c.index]?.kind === 'number' ? book.looks[row[c.index]!.look]?.format : '')),
            ),
        ),
      ].join(' ')
      return {
        book,
        sheet,
        header: own.filter((r) => r >= 0),
        from,
        to,
        columns,
        title,
        above: tops[i],
        notes,
        around: [title, columns.map((c) => c.title).join(' | '), notes, sheet.name, book.file, formats].join('\n'),
      }
    })
  })
}

/** "P01" to "P12", and somewhere above: "financial year 1 July 2026 to 30 June 2027". Then P08 is February. */
function readPeriods(book: Book, sheet: Sheet) {
  const number = (cell: Cell | undefined) =>
    Number(/^(?:p|per|period|periode)\.? ?0?([1-9]|1[0-2])$/i.exec(text(cell))?.[1] ?? 0)
  const row = sheet.rows.slice(0, 40).find((r) => new Set(r.map(number)).size > 3)
  if (!row) return
  const words = [...sheet.rows.slice(0, 40).map((r) => r.map(text).join(' ')), sheet.name, book.file].map((t) =>
    fold(t.replace(/(\p{L})(\d)/gu, '$1 $2')),
  )
  const said = words
    .map((t) =>
      new RegExp(
        `\\b(?:financial year|fiscal year|fy|geschaeftsjahr|wirtschaftsjahr|gj)\\b.*?(?:\\b(?:0?1) (0?[1-9]|` +
          `1[0-2])\\b|\\b(${MONTH_WORD})\\b)(?: (20\\d\\d))?`,
      ).exec(t),
    )
    .find(Boolean)
  const start = said ? Number(said[1] ?? monthsIn(said[2])[0].slice(-2)) : 1
  // Without a year beside the month: FY27 and 2026/27 end in 2027, if they do not start in January.
  const ends =
    words
      .map((t) => /\b(?:fy|gj|year|geschaeftsjahr|wirtschaftsjahr) (?:(?:20)?\d\d )?(?:20)?(\d\d)\b/.exec(t)?.[1])
      .find(Boolean) ?? words.map((t) => /\b20(\d\d)\b/.exec(t)?.[1]).find(Boolean)
  const year = Number(said?.[3] ?? (ends ? 2000 + Number(ends) - Number(start > 1) : 0))
  if (year)
    for (const cell of row)
      if (cell && number(cell))
        periods.set(cell, new Date(Date.UTC(year, start - 1 + number(cell) - 1, 1)).toISOString().slice(0, 7))
}

/** A report that is only a few figures: "Umsatz | 12.500,40", then the number of invoices and of new customers. */
export function figureIn(book: Book): Table[] {
  const lines = book.sheets
    .filter((s) => !s.hidden)
    .flatMap((sheet) =>
      sheet.rows.flatMap((row, r) => {
        const cells = [...row.entries()].filter(([, cell]) => text(cell))
        const [words, numbers] = [
          cells.filter(([, c]) => c!.kind === 'text' && !looksNumeric(c)),
          cells.filter(([, c]) => looksNumeric(c) && !looksDated(c)),
        ]
        return numbers.length
          ? [
              {
                sheet,
                r,
                plain: words.length === 1 && numbers.length === 1,
                label: text(words[0]?.[1]),
                at: words[0]?.[0],
                column: numbers[0][0],
                number: numberOf(numbers[0][1])!,
              },
            ]
          : []
      }),
    )
  // "Umsatz Nord" is a figure, "Sales Partner GmbH" is a customer.
  const isFigure = (label: string) =>
    ['amount', 'gross'].includes(roleOf(label) ?? '') &&
    !isTotalLabel(label) &&
    (!nameIn(label) || isUnitName(nameIn(label)))
  const [money, more] = lines.filter((l) => isFigure(l.label))
  const others = lines.filter((l) => l !== money)
  if (
    !money ||
    more ||
    lines.length > 12 ||
    lines.some((l) => !l.plain) ||
    (others.length > 1 &&
      near(
        others.reduce((s, l) => s + l.number, 0),
        money.number,
      ))
  )
    return []
  const { sheet, r, label, at, column } = money
  const title = sheet.rows
    .slice(0, r)
    .map((row) => row.map(text).filter(Boolean).join(' '))
    .filter(Boolean)
    .join('\n')
  const columns: Column[] = [
    { index: at, title: '', role: 'item' },
    { index: column, title: label, role: roleOf(label) as Role, by: 'numbers' },
  ]
  return [
    {
      book,
      sheet,
      header: [],
      from: r,
      to: r,
      columns,
      title: `${title}\n${label}`,
      above: 0,
      notes: '',
      around: [title, label, sheet.name, book.file].join('\n'),
    },
  ]
}

/**
 * "Währung | 1 EUR =" is a list of exchange rates and not of sales. Each rate comes back as an equation,
 * as far as the list shows which way round it is meant.
 */
export function ratesIn({ sheet, header, from, to, title }: Table): string[] | undefined {
  const rows = sheet.rows
    .slice(from, to + 1)
    .filter((row) => row.some(looksNumeric))
    .map((row) => ({
      code: row.map((c) => (text(c).length < 30 && !looksNumeric(c) ? currencyIn(text(c)) : undefined)).find(Boolean),
      numbers: row.map((c) => numberOf(c)),
      count: row.map((c) => Number(/^(1|10|100|1000)$/.exec(text(c))?.[1] ?? 0)).find(Boolean) ?? 1,
    }))
  const foreign = rows.filter((r) => r.code !== 'EUR')
  if (!foreign.length || rows.some((r) => !r.code) || new Set(rows.map((r) => r.code)).size < rows.length)
    return undefined
  // The column in which every number can be a rate. A second one, such as last month's, leaves it open.
  const could = (value: number | undefined, r: (typeof rows)[0]) =>
    !!value &&
    [value, 1 / value].some((v) => isRate(v / r.count, r.code!, 'EUR') || isRate(v * r.count, r.code!, 'EUR'))
  const places = [...new Set(rows.flatMap((r) => [...r.numbers.keys()]))].filter(
    (at) =>
      foreign.every((r) => could(r.numbers[at], r)) && !foreign.every((r) => r.numbers[at] === r.count && r.count > 1),
  )
  if (!places.length) return undefined
  const words = [title, ...header.map((r) => sheet.rows[r].map(text).join(' '))].join(' ')
  const ways = new Set(foreign.map((r) => wayRound(r.numbers[places[0]]! / r.count, r.code!)).filter(Boolean))
  const way =
    ways.size === 1 ? [...ways][0] : /(?:\b1|je|pro|per|für 1|for 1) ?(?:EUR|€|Euro)/i.test(words) ? 'per' : undefined
  if (places.length > 1 || ways.size > 1 || !way) return []
  return foreign.map((r) =>
    way === 'per' ? `1 EUR = ${r.numbers[places[0]]} ${r.code}` : `${r.count} ${r.code} = ${r.numbers[places[0]]} EUR`,
  )
}

/** "Umsatzerlöse, Materialaufwand, Personalaufwand, Ergebnis": an income statement is no list of sales or costs. */
export function isStatement({ sheet, from, to }: Table): boolean {
  const labels = sheet.rows.slice(from, to + 1).map((row) => fold(text(row.find((c) => c?.kind === 'text'))))
  const count = (words: RegExp) => labels.filter((label) => words.test(label)).length
  return (
    count(/^(?:umsatz(?:erloese)?|erloese|gesamtleistung|revenue|(?:net )?sales)\b/) === 1 &&
    count(/(?:aufwand|aufwendungen|kosten|abschreibung(?:en)?|costs?|expenses?|depreciation)$/) > 1 &&
    count(
      /^(?:betriebs|jahres|vorlaeufiges )?(?:ergebnis|ueberschuss|gewinn|rohertrag|rohgewinn|deckungsbeitrag|ebit\w*|(?:net|gross|operating) (?:income|profit|result)|profit)\b/,
    ) > 0
  )
}

/**
 * What things cost, and not what was sold: a table that says so, or whose numbers are the prices in the
 * list of invoices beside it.
 */
export function isPriceList(table: Table, others: Table[]): boolean {
  const amount = table.columns.find(isAmount)
  if (
    !amount ||
    table.columns.some((c) => ['id', 'date', 'party', 'quantity', 'unit'].includes(c.role) && c.by !== 'numbers')
  )
    return false
  const numbers = (t: Table, column: Column) =>
    t.sheet.rows
      .slice(t.from, t.to + 1)
      .map((r) => numberOf(r[column.index]))
      .filter((n) => !!n)
  const own = numbers(table, amount)
  const prices = new Set(
    others
      .filter((t) => t !== table)
      .flatMap((t) => t.columns.filter((c) => c.role === 'price').flatMap((c) => numbers(t, c))),
  )
  const said = [table.sheet.name, ...table.title.split('\n')].some((line) =>
    /^(?:(?:unsere|aktuelle|our|current) )?(?:preis(?:e|liste|uebersicht)|listenpreise|tarife?|price ?list|prices|rate card|konditionen)\b/.test(
      fold(line),
    ),
  )
  return (
    own.length > 1 &&
    ((said && (roleOf(amount.title) === 'price' || !roleOf(amount.title))) ||
      (own.length > 2 && own.filter((n) => prices.has(n)).length >= own.length * 0.6))
  )
}

/** "Customer, Revenue" and beside it once more "Customer, Revenue": from where to where each table goes. */
function sideBySide(header: string[]): [number, number][] {
  const titles = Array.from(header, (text, at) => ({ at, text: fold(text ?? '') })).filter((t) => t.text)
  const starts = titles.flatMap((t, i) =>
    i + 1 < titles.length && t.text === titles[0].text && titles[i + 1].text === titles[1].text ? [t.at] : [],
  )
  // "Actual, Budget, Actual, Budget" are the months of one table. A table of its own brings its names along.
  const named = titles.some((t) => starts.length > 1 && t.at < starts[1] && !NUMERIC.includes(roleOf(t.text)!))
  return starts.length < 2 || !named ? [[0, Infinity]] : starts.map((at, k) => [at, starts[k + 1] ?? Infinity])
}

// ---- rows --------------------------------------------------------------------------------------------

/** The dates of the rows with an amount, to see which month a table is about. */
export function datesOf(table: Table, amount: Column, near: string): string[] {
  const column = table.columns.find((c) => c.role === 'date')
  if (!column) return []
  const rows = table.sheet.rows.slice(table.from, table.to + 1)
  const order = dateOrder(
    rows
      .map((r) => r[column.index])
      .filter((v) => v?.kind === 'text')
      .map(text),
  )
  return rows.flatMap((r) => (numberOf(r[amount.index]) ? (dayIn(r, column, order, near) ?? []) : []))
}

/** Rows and their sums so far, in all and by currency. A long list is not added up again for every row. */
interface Tally {
  rows: Entry[]
  sums: Map<string, { rows: number; written: number; naive: number }>
}
const tally = (): Tally => ({ rows: [], sums: new Map() })
function count(t: Tally, e: Entry) {
  t.rows.push(e)
  for (const key of e.currency ? ['', e.currency] : ['']) {
    const sum = t.sums.get(key) ?? { rows: 0, written: 0, naive: 0 }
    t.sums.set(key, { rows: sum.rows + 1, written: sum.written + (e.written ?? 0), naive: sum.naive + e.naive })
  }
}
const makes = (t: Tally, number: number, currency: string) => {
  const sum = t.sums.get(currency)
  return !!sum && sum.rows > 1 && (near(number, sum.written) || near(number, sum.naive / 100))
}

/**
 * One entry for every amount cell of the table. Totals are recognised here, because only the
 * neighbours give them away. Dates without a year get the one closest to `month`.
 */
export function entriesOf(table: Table, amount: Column, month?: string): Entry[] {
  const { sheet, book, columns } = table
  const found = new Map(columns.map((c) => [c.role, c]).reverse() as [Role, Column][])
  const of = (role: Role) => found.get(role)
  const cellsOf = (c: Column | undefined) =>
    c ? sheet.rows.slice(table.from, table.to + 1).map((r) => r[c.index]) : []
  const textsOf = (c: Column | undefined) =>
    cellsOf(c)
      .filter((v) => v?.kind === 'text')
      .map(text)
  const usual = numberStyle(columns.filter((c) => NUMERIC.includes(c.role)).flatMap(textsOf))
  const styles = new Map(
    columns.filter((c) => NUMERIC.includes(c.role)).map((c) => [c, numberStyle(textsOf(c)) ?? usual]),
  )
  const orders = new Map(
    columns.filter((c) => c.role === 'date' || c.role === 'delivery').map((c) => [c, dateOrder(textsOf(c), month)]),
  )
  const [remarks, statuses] = (['remark', 'status'] as Role[]).map((role) => columns.filter((c) => c.role === role))
  const others = columns.filter(
    (c) => c.month && c.month !== amount.month && c.role === amount.role && c.part === amount.part,
  )
  const pinned = Map.groupBy(
    (sheet.comments ?? []).filter(([, column]) => columns.some((c) => c.index === column)),
    ([row]) => row,
  )
  const hiddenRows = new Set(sheet.hiddenRows)
  const lastNumber =
    cellsOf(amount).findLastIndex((cell) => numberOf(cell, styles.get(amount)) !== undefined) + table.from
  // A name that stands once above a block of rows, often in a merged cell, holds for the whole block.
  const blocky = (c: Column | undefined) => {
    const cells = cellsOf(c).map(text)
    const full = cells.filter(Boolean)
    return !!cells[0] && full.length < cells.length * 0.7 && full.every((v, i) => !i || v !== full[i - 1])
  }
  const fillDown = (['party', 'group', 'unit'] as Role[]).map(of).filter(blocky)
  const last = new Map<Column, string>()
  const numberIn = (row: (Cell | undefined)[], role: Role) =>
    numberOf(row[of(role)?.index ?? -1], styles.get(of(role)!))
  const day = (row: (Cell | undefined)[], c: Column) =>
    dayIn(row, c, orders.get(c) ?? 'dm', month ?? `${/20\d\d/.exec(table.around)?.[0] ?? new Date().getFullYear()}-06`)

  // "10021 Ahorn GmbH": the number of the customer in front of the name, in the whole column.
  const coded = /^(\d{3,})[ ,;:/-]+(?=.*\p{L}{2})/u
  const [names, codes] = [
    cellsOf(of('party')).map(text).filter(Boolean),
    cellsOf(of('party'))
      .map(text)
      .filter((v) => coded.test(v)),
  ]
  const isCoded = codes.length > 1 && codes.length > names.length * 0.7

  /** "1.200,00*" or a star in the last column, and below the table "* vorläufig". */
  const footnotes = table.notes
    .split('\n')
    .map((line) => /^\s*([*¹²³]+)\s*(.+)/.exec(line))
    .filter((m) => !!m)
  const footnote = (row: (Cell | undefined)[]) => {
    const marks = footnotes.length ? row.map((cell) => /(?<!m)([*¹²³]+)\D{0,4}$/.exec(text(cell))?.[1]) : []
    return footnotes.filter(([, mark]) => marks.includes(mark)).map(([, , line]) => line.trim())
  }

  // "Gelb = storniert", or a yellow cell and the words beside it: what a colour in this sheet stands for.
  const fillOf = (cell: Cell | undefined) => colourOf(book.looks[cell?.look ?? 0]?.fill)
  const legend = new Map<string, string>()
  for (const row of sheet.rows) {
    const words = row.filter((c) => text(c))
    if (!words.length || words.length > 2 || words.some(looksNumeric)) continue
    const said = words.map(text).join(' ')
    const named =
      /^\W*(?:\p{L}+ ){0,2}?(\p{L}+)(?:[ -]?(?:markiert|hinterlegt|unterlegt|gefärbt|marked|highlighted|shaded)\p{L}*)?(?: (?:zeilen?|felder|zellen?|rows?|lines?|cells?))?\s*(?:=|:|–|-|→|sind|ist|heißt|bedeutet|are|is|means?)\s*(\S.*)$/iu.exec(
        said,
      )
    const [spoken, shown] = [named ? colourIn(named[1]) : undefined, row.map(fillOf).find(Boolean)]
    if (spoken) legend.set(spoken, named![2])
    // A title or a heading can be coloured, too. Without the name of the colour, the words have to say something about
    // a booking.
    else if (shown && (signalIn(said, month ?? '')?.signal ?? 'none') !== 'none') legend.set(shown, said)
  }
  const meaning = (row: (Cell | undefined)[]) =>
    [fillOf(row[amount.index]), ...row.map(fillOf)].map((colour) => legend.get(colour ?? '')).find(Boolean) ?? []

  // "WG 10 | KAFFEE" below the articles 1001 to 1015: its number looks different, and pieces and money both add up.
  // Without such a number, three rows and three columns have to agree. Less can be a coincidence.
  const shape = (row: (Cell | undefined)[]) =>
    text(row[(of('article') ?? of('id') ?? of('line'))?.index ?? -1])
      .replace(/\d+/g, '0')
      .replace(/\p{L}+/gu, 'a')
  const counted = columns.filter(
    (c) => c !== amount && (['quantity', 'before', 'plan'].includes(c.role) || isAmount(c)),
  )
  const sumShapes = new Set<string>()
  const addsAll = (r: number, number: number | undefined, rows: Entry[]): boolean => {
    if (
      number === undefined ||
      !rows.length ||
      !near(
        rows.reduce((s, e) => s + (e.written ?? 0), 0),
        number,
      )
    )
      return false
    const row = sheet.rows[r]
    const others = counted.filter((c) => numberOf(row[c.index], styles.get(c)) !== undefined)
    const right = others.filter((c) =>
      near(
        rows.reduce((s, e) => s + (numberOf(sheet.rows[e.row][c.index], styles.get(c)) ?? 0), 0),
        numberOf(row[c.index], styles.get(c))!,
      ),
    )
    const strange = !!shape(row) && !rows.some((e) => shape(sheet.rows[e.row]) === shape(row))
    return (
      right.length === others.length &&
      (strange
        ? right.length > 0 && (rows.length > 1 || sumShapes.has(shape(row)))
        : rows.length > 2 && right.length > 1 && !text(row[of('date')?.index ?? -1]))
    )
  }

  const entries: Entry[] = []
  let section = ''
  // The rows since the last total, all rows, and the blocks that already have their total.
  let block = tally()
  const [everything, closed] = [tally(), tally()]

  const entryAt = (r: number, number: number | undefined): Entry => {
    const row = sheet.rows[r] ?? []
    const cell = row[amount.index]
    const get = (role: Role) => {
      const c = of(role)
      if (!c || c === amount) return ''
      const value = mended(text(row[c.index]))
      if (value) last.set(c, value)
      return value || (fillDown.includes(c) ? (last.get(c) ?? '') : '')
    }
    const dated = (role: Role) => {
      const c = of(role)
      if (!c) return undefined
      // "Leistungsmonat: Mai 2026" is no day, but the month is enough.
      return role === 'date'
        ? day(row, c)
        : (dateOf(row[c.index], orders.get(c)) ??
            (row[c.index]?.kind === 'text' ? monthsIn(text(row[c.index])).find((m) => !m.startsWith('-')) : undefined))
    }
    const history = others.map((c) => numberOf(row[c.index], styles.get(c))).filter((n) => n !== undefined)
    const side =
      amount.side ?? (/^[sd]/i.test(get('side')) ? 'debit' : /^[hc]/i.test(get('side')) ? 'credit' : undefined)
    const remark = [
      ...remarks.map((c) => text(row[c.index])),
      ...(pinned.get(r) ?? []).map(([, , said]) => said),
      ...footnote(row),
      ...[meaning(row)].flat(),
    ]
      .filter(Boolean)
      .join(' · ')
    // "1.200,00 USD" in the cell itself or "in USD" beside it, then the title of the column, a column of its own, the
    // format of the cell.
    const currency =
      (cell?.kind === 'text' ? currencyIn(text(cell)) : undefined) ??
      currencyBeside(remark) ??
      currencyIn(amount.title) ??
      currencyIn(get('currency')) ??
      (cell?.kind === 'number' ? currencyIn(book.looks[cell.look]?.format ?? '') : undefined) ??
      ''
    return {
      key: `${book.file}|${sheet.name}|${address(r, amount.index)}`,
      file: book.file,
      sheet: sheet.name,
      row: r,
      column: amount.index,
      unit: get('unit'),
      party: isCoded ? get('party').replace(coded, '') : get('party'),
      name: '',
      group: get('group'),
      item: get('item'),
      id: get('id'),
      ref: get('ref'),
      line: get('line'),
      article: get('article'),
      account: get('account') || (isCoded ? (coded.exec(get('party'))?.[1] ?? '') : ''),
      currency,
      date: dated('date'),
      delivery: dated('delivery'),
      quantity: numberIn(row, 'quantity'),
      price: numberIn(row, 'price'),
      rate: numberIn(row, 'rate'),
      side,
      remark,
      status: statuses
        .map((c) => text(row[c.index]))
        .filter(Boolean)
        .join(' · '),
      section,
      hidden: sheet.hidden || hiddenRows.has(r),
      struck: columns.some(
        (c) =>
          (c === amount || c.role === 'party' || c.role === 'id') &&
          text(row[c.index]) &&
          book.looks[row[c.index]!.look]?.strike,
      ),
      written: number,
      // SUM in Excel skips text. A CSV has only text, and Excel turns it into numbers when it opens the file.
      naive: number !== undefined && (cell!.kind === 'number' || isCsv(book)) ? cents(number) : 0,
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
    const words = filled
      .filter((c) => c !== amount && row[c.index]?.kind === 'text' && numberOf(row[c.index]) === undefined)
      .map((c) => text(row[c.index]))
    const [idColumn, dateColumn] = [of('id') ?? of('article'), of('date')]
    // "Totaal" below a column of invoice numbers is a word, whatever it means.
    const wordy = (word: string) =>
      !/\d/.test(word) && everything.rows.length > 2 && everything.rows.every((e) => /\d/.test(e.id))
    const idText = idColumn ? text(row[idColumn.index]) : ''
    const keyless =
      (!idText || isTotalLabel(idText) || (wordy(idText) && filled.length < 4)) &&
      (!dateColumn || !day(row, dateColumn))
    // Excel's own subtotals are called "Ahorn Ergebnis" and stand below the rows of Ahorn.
    const mine = words.map((word) => rowsOf(word, everything.rows)).find((rows) => rows.length)
    // "Group total" and "NL Kassel gesamt" are totals if they add something up, too.
    const ends = words.find((word) => /[a-z&] (?:(?:sub ?)?totals?|gesamt|summe|insgesamt)$/.test(fold(word)))
    const label =
      words.find(isTotalLabel) ?? (mine && words.find((word) => rowsOf(word, everything.rows).length)) ?? ends
    // "1200 | Plant Leeds | Personnel" is a row like all others. A line under a total names one thing only.
    const named =
      filled.filter(
        (c) =>
          c !== amount &&
          ['party', 'group', 'item', 'unit', 'article'].includes(c.role) &&
          row[c.index]?.kind === 'text',
      ).length > 1
    const tail =
      named || (number !== undefined && number < 0 && words.some(isDeduction)) ? undefined : words.find(isTailLabel)
    const balance = words.find(isBalance)
    const statistic = named ? undefined : words.find(isStatistic)
    const within = block.rows.length > 0 && words.find(isPartOf)

    if (number === undefined) {
      if (balance) continue
      // Words alone: a heading above a block, or a note below the table.
      if (cell?.kind !== 'error' && filled.length === 1 && words.length) {
        section = words[0].length < 60 ? words[0] : section
        continue
      }
      // "pendent" or "offen" where the others have an amount: the row is there, and its amount is not.
      const spoken =
        cell?.kind === 'text' &&
        (filled.length > 2 || (columns.length < 3 && r < lastNumber)) &&
        !label &&
        !tail &&
        /\p{L}{2}/u.test(text(cell)) &&
        !roleOf(text(cell)) &&
        cellsOf(amount).filter(looksNumeric).length > 1
      if (keyless && !spoken && (cell?.kind !== 'error' || label || tail)) continue
      if (cell?.kind !== 'error' && !spoken && filled.length < 3) continue
      // One column per month or region: an empty cell means that there was nothing.
      if (!text(cell) && (amount.month || amount.part !== undefined)) continue
    }

    const entry = entryAt(r, number)
    if (label || tail) entry.currency ||= currencyIn(label ?? tail ?? '') ?? ''
    // Several currencies in one table: every currency can have a total of its own.
    const fits = (t: Tally) => makes(t, number!, '') || (!!entry.currency && makes(t, number!, entry.currency))
    const covered = (t: Tally) =>
      entry.currency && !makes(t, number!, '') && t.sums.has(entry.currency)
        ? t.rows.filter((e) => e.currency === entry.currency)
        : [...t.rows]
    const adds = number !== undefined && (fits(block) || fits(everything) || fits(closed))
    // "=SUM(C5:G5)" adds up the weeks of its own row. Only a formula about other rows makes a total.
    const below = [...(cell?.formula ?? '').matchAll(/(?<![A-Z!])\$?[A-Z]{1,3}\$?(\d+)/g)].some(
      ([, n]) => Number(n) !== r + 1,
    )
    const summed = below && /\b(SUM|SUMME|SUBTOTAL|TEILERGEBNIS|AGGREGATE)\(/i.test(cell?.formula ?? '')
    const chained = below && /^=?\$?([A-Z]{1,3})\$?\d+(?:\+\$?\1\$?\d+)+$/.test(cell?.formula ?? '')
    const leftover =
      label &&
      fold(label)
        .replace(
          /\b(summen?|gesamt\w*|total|totals|sub|grand|zwischensumme|sum|saldo|soll|haben|debit|credit|s h|netto|net|eur|region|filiale|monat|\d+)\b/g,
          '',
        )
        .trim()
    // "Summe Nord" needs more than its name to be a total: "Total Büro GmbH" is a customer.
    const plainLabel = leftover === '' || (!!leftover && leftover.split(' ').length < 3 && !!(idColumn || dateColumn))
    const bare = !words.length && filled.every((c) => NUMERIC.includes(c.role) || c.role === 'ignore')
    const called = addsAll(r, number, block.rows)
    if (called) sumShapes.add(shape(row))
    // SAP puts "*" in front of a sum and "**" in front of a sum of sums.
    const starred = /^\*{1,4}$/.test(text(row[filled[0].index])) && (adds || summed || chained)
    const isTotal =
      called ||
      starred ||
      (!!balance && filled.length < 5) ||
      (!!statistic && keyless) ||
      !!within ||
      (keyless &&
        everything.rows.length > 0 &&
        number !== undefined &&
        (!!mine ||
          (label && (plainLabel || adds || summed || chained)) ||
          (tail && (!block.rows.length || (isCompared(tail) && (!!idColumn || !!dateColumn)))) ||
          (bare && (adds || summed || chained || r >= lastNumber)) ||
          (adds && (!!idColumn || !!dateColumn)) ||
          // Nobody knows the word, but the last line is the sum of all others.
          (r >= lastNumber && filled.length === 2 && everything.rows.length > 3 && fits(everything)) ||
          summed))

    entries.push(entry)
    if (isTotal) {
      // A total right after another one adds up everything; otherwise it closes the rows above it.
      const whole =
        !block.rows.length ||
        (number !== undefined && fits(everything)) ||
        (closed.rows.length > 0 &&
          /gesamt|grand|total|insgesamt/.test(fold(label ?? '')) &&
          !(number !== undefined && fits(block)))
      const name =
        within || (label ?? tail ?? balance ?? statistic ?? words.filter((word) => /\p{L}/u.test(word)).join(' '))
      entry.covers =
        !within && (label || called || starred || (!tail && !balance && !statistic))
          ? (mine ?? covered(whole && !called ? everything : block))
          : []
      entry.steps.push({
        cause: 'total',
        change: -entry.naive,
        by: 'files',
        why: { label: name, rows: entry.covers.length },
      })
      entry.party = name
      if (balance || statistic || within) continue
      block.rows.forEach((e) => count(closed, e))
      block = tally()
      continue
    }
    count(block, entry)
    count(everything, entry)
  }
  totalsOnTop(entries)
  // Some files put their total above the header. It is not in the way there, but it can be checked.
  for (let r = table.above; everything.rows.length > 1 && r < (table.header[0] ?? 0); r++) {
    const number = numberOf(sheet.rows[r]?.[amount.index], styles.get(amount))
    const label = [...(sheet.rows[r] ?? [])].map(text).find(isTotalLabel)
    if (number !== undefined && label)
      entries.push({
        ...entryAt(r, number),
        party: label,
        naive: 0,
        covers: [...everything.rows],
        steps: [{ cause: 'total', change: 0, by: 'files', why: { label, rows: everything.rows.length } }],
      })
  }
  return entries
}

/** The rows a subtotal such as "Ahorn Ergebnis" or "Nord Total" is named after. */
function rowsOf(label: string, rows: Entry[]): Entry[] {
  const name = /^(.+) (?:(?:teil)?ergebnis|(?:sub ?)?total|summe|gesamt)$/.exec(fold(label))?.[1]
  const last = rows.at(-1)
  const key =
    name && last && (['party', 'group', 'unit', 'item', 'article'] as const).find((k) => fold(last[k]) === name)
  return key ? rows.filter((e) => fold(e[key]) === name) : []
}

/** "Betrag in USD" as a note. Not if it tells a rate or an amount: then somebody has converted it. */
const currencyBeside = (note: string) =>
  /^(?:\p{L}+ )?(?:in |ist )?(?:US-?Dollar|USD|GBP|CHF|PLN|CZK|SEK|DKK|NOK|\$|£)[.!]*$/iu.test(note.trim())
    ? (currencyIn(note) ?? 'USD')
    : undefined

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
    head.steps.push({
      cause: 'total',
      change: -head.naive,
      by: 'files',
      why: { label: head.party || head.group, rows: head.covers.length },
    })
    for (const e of head.covers) e.section = head.party || head.group
  })
}
