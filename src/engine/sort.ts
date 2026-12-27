// Sorts the pile on the desk: which month is it about, who sent which table, which table is last
// month's, which one is an older copy of another.

import { amountColumns, isAmount, type Table, text } from './columns.ts'
import { datesOf, entriesOf } from './table.ts'
import type { Column, Entry, Note } from './types.ts'
import { edits } from './names.ts'
import { fold, monthsIn, near, nearest, shiftMonth } from './values.ts'
import { isPlan, isUnitName, nameIn, unitKey } from './words.ts'

/** A table that says something about this month or the one before. */
export interface Part {
  table: Table
  column: Column
  month: string
  /** Who sent it. Empty if every row names its own region. */
  unit: string
  /** Neither the file nor the table says who sent it. What is left of the name of the file has to do. */
  nameless?: boolean
  entries: Entry[]
}

const mode = <T>(list: T[]): T | undefined => {
  const count = new Map<T, number>()
  for (const v of list) count.set(v, (count.get(v) ?? 0) + 1)
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0]
}

/** An export of two months is about the later one. A few late rows of the next month do not make it one. */
const latest = (months: string[]): string | undefined => {
  const often = mode(months)
  const count = (m: string) => months.filter((o) => o === m).length
  return [...new Set(months)]
    .filter((m) => m >= often! && count(m) >= count(often!) / 2)
    .sort()
    .at(-1)
}

const place = (t: Table) => `${t.title}\n${t.sheet.name}\n${t.book.file}`

/** The months a table is about: columns named after months, else its title, else its dates. */
function monthsOf(
  table: Table,
  year: string,
  all: Table[],
): { wide: string[]; named: string[]; dated?: string; dates: string[] } {
  const months = table.columns.filter((c) => c.month && isAmount(c))
  const [amount] = [...amountColumns(table, ''), ...amountColumns(table, months[0]?.month ?? '')]
  const dates = amount ? datesOf(table, amount, `${/20\d\d/.exec(place(table))?.[0] ?? year}-06`) : []
  // One row per month: the last one is what the table is about. Otherwise the month most rows are from.
  const dated =
    dates.every((d) => d.endsWith('-01')) && new Set(dates).size === dates.length
      ? dates.sort().at(-1)?.slice(0, 7)
      : latest(dates.map((d) => d.slice(0, 7)))
  const own = /20\d\d/.exec(place(table))?.[0] ?? dated?.slice(0, 4) ?? year
  // "Oktober" above one block of a sheet and "November" above the next: the title decides, whatever the file is called.
  const titled = all
    .filter((t) => t.sheet === table.sheet)
    .map((t) => monthsIn(t.title))
    .filter((m) => m.length === 1)
  const places =
    monthsIn(table.title).length === 1 && new Set(titled.flat()).size > 1
      ? [table.title]
      : [table.title, table.sheet.name, table.book.file]
  const named = [...new Set(places.flatMap(monthsIn).map((m) => (m.startsWith('-') ? own + m : m)))]
  // A column called "Dez" in a file about January belongs to the year before.
  const full = (m: string) => (named.length ? nearest(m, named[0]) : m.startsWith('-') ? own + m : m)
  return { wide: months.map((c) => (c.month = full(c.month!))), named, dated, dates }
}

export function reportMonth(tables: Table[], expected?: string): string | undefined {
  const year =
    mode(tables.flatMap((t) => [...place(t).matchAll(/20\d\d/g)].map((m) => m[0]))) ??
    tables.map((t) => t.book.modified?.slice(0, 4)).find(Boolean) ??
    String(new Date().getFullYear())
  const votes = new Map<string, Set<string>>()
  for (const table of tables) {
    const { wide, named, dated } = monthsOf(table, year, tables)
    const speaks = named.length === 1 ? named : wide.length ? wide : named.length || !dated ? named : [dated]
    for (const m of speaks) votes.set(m, (votes.get(m) ?? new Set()).add(table.book.file))
  }
  const best = [...votes].sort(
    (a, b) => b[1].size - a[1].size || Number(b[0] === expected) - Number(a[0] === expected) || (a[0] < b[0] ? 1 : -1),
  )
  return best[0]?.[0]
}

/** Gives every table its part: this month, last month, both, or none. */
export function castParts(tables: Table[], month: string, notes: Note[]): { now: Part[]; before: Part[] } {
  const previous = shiftMonth(month, -1)
  const result = { now: [] as Part[], before: [] as Part[] }
  for (const table of tables) {
    const { wide, named, dated, dates } = monthsOf(table, month.slice(0, 4), tables)
    // Next to sheets for October and November, a sheet without a month adds them up. And a plan is no result.
    const siblings = new Set(
      tables.filter((t) => t.book === table.book && t.sheet !== table.sheet).flatMap((t) => monthsIn(t.sheet.name)),
    )
    const adds = siblings.size > 1 && !wide.length && !named.length && !dated
    if (adds || (tables.length > 1 && [table.sheet.name, ...table.title.split('\n')].some(isPlan))) {
      notes.push({
        kind: 'other_sheet',
        file: table.book.file,
        entries: [],
        why: { sheet: table.sheet.name, how: adds ? 'months' : 'plan' },
      })
      continue
    }
    const own = named.includes(month)
      ? month
      : named.includes(previous)
        ? previous
        : dated === month || dated === previous
          ? dated
          : (named[0] ?? dated ?? month)
    const add = (m: string, columns: Column[], rows = (list: Entry[]) => list) => {
      const parts = columns.map((column): Part => {
        const entries = rows(entriesOf(table, column, m))
        // Quantities, notes and dates in the row are about the month of the file, not about the column beside it.
        if (m !== own && !amountColumns(table, own).includes(column))
          for (const e of entries)
            Object.assign(e, {
              quantity: undefined,
              price: undefined,
              delivery: undefined,
              date: undefined,
              remark: '',
              status: '',
            })
        return { table, column, month: m, unit: '', entries }
      })
      // A sheet without a single amount still says who has not reported yet.
      const kept = parts.filter((p) => p.entries.length || m === month)
      result[m === month ? 'now' : 'before'].push(...kept)
      return kept.length > 0
    }
    const now = add(month, amountColumns(table, month, own))
    const listed = amountColumns(table, previous, own)
    const before = add(
      previous,
      listed.length || own !== month ? listed : table.columns.filter((c) => c.role === 'before').slice(0, 1),
    )
    // An export of several months has last month in the same rows, if it covers the whole of it.
    if (now && !before && dates.some((d) => d.startsWith(previous))) {
      add(previous, amountColumns(table, month, own), (list) => {
        const days = list.filter((e) => !e.covers && e.date?.startsWith(previous))
        const span = days.map((e) => Number(e.date!.slice(8))).sort((a, b) => a - b)
        const monthly = list.every((e) => !e.date || e.date.endsWith('-01'))
        return (days.length > 9 && span[0] <= 5 && span[span.length - 1] >= 25) || monthly ? days : []
      })
    }
    if (!now && !before)
      notes.push(
        siblings.size
          ? {
              kind: 'other_sheet',
              file: table.book.file,
              entries: [],
              why: { sheet: table.sheet.name, how: 'month', month: wide.at(-1) ?? own },
            }
          : { kind: 'other_file', file: table.book.file, entries: [], why: { month: wide.at(-1) ?? own } },
      )
  }
  return result
}

// ---- who sent it -------------------------------------------------------------------------------------

/** "Lindwerth Filiale Hamburg" and "Region Süd – März" say who it is, whatever the file is called. */
const LABELLED = new RegExp(
  '(?<!\\p{L})(?:Filiale|Region|Verkaufsgebiet|Vertriebsgebiet|Gebiet|Niederlassung|Standort|Zweigstelle|' +
    'Verkaufsbüro|Abteilung|Bereich|Branch|Store|Office|Department):?\\s+(\\p{Lu}[\\p{L}&-]*(?:\\s+(?:(?:am|' +
    'an der|im|bei|&|und|and)\\s+)?\\p{Lu}[\\p{L}&-]*){0,2})',
  'u',
)

/** Names typed without capitals, as in "facilities_reading.csv", get theirs. */
const proper = (name: string) =>
  name === name.toLowerCase()
    ? name.replace(/(?<!\p{L})(?!(?:und|and|of|am|an|der|im|bei)(?!\p{L}))\p{L}+/gu, (w) =>
        /^(?:it|hr|rd|qm|pr|edv|uk|usa?)$/.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1),
      )
    : name

/**
 * Finds out who reports in which part. Returns the parts that only show last month from another side, by customer or by
 * kind of cost.
 */
export function nameUnits(now: Part[], before: Part[], known: string[], notes: Note[]): Part[] {
  const all = [...now, ...before]
  const files = [...new Set(all.map((p) => p.table.book.file))]
  // A word in every file name is the company, not the region.
  const counts = new Map<string, number>()
  for (const f of files) for (const word of new Set(fold(f).split(' '))) counts.set(word, (counts.get(word) ?? 0) + 1)
  const common = new Set([...counts].filter(([, n]) => files.length > 2 && n === files.length).map(([word]) => word))
  const costs = isCost(all)
  const name = (text: string) => nameIn(text, common, costs)

  const spelled = new Map<string, string>()
  const spell = (name: string) => {
    const key = unitKey(name)
    if (!spelled.has(key)) spelled.set(key, proper(name))
    return spelled.get(key)!
  }
  known.forEach(spell)
  const isUnit = (name: string) => isUnitName(name) || spelled.has(unitKey(name))
  const codes = unitCodes(before)
  for (const part of all) nameBlocks(part, isUnit)
  // Last month first: a hand-made report often lists all regions, and that is how they are called here.
  // Then the files of one sender each, and at the end those whose rows name several senders.
  const alone = new Set(now.map((p) => p.table)).size === 1
  const own = (p: Part) => {
    const names = [...new Set(p.entries.filter((e) => !e.covers && e.unit).map((e) => e.unit))]
    // Cost centres 100, 110 and 120 in one of several files are no units of the report.
    return alone || names.some((n) => /\p{L}/u.test(n) || spelled.has(unitKey(n))) ? names : []
  }
  /** "Telford opex.xlsx" is "Plant Telford" or "Telford (UK)", if no other plant has Telford in its name. */
  const knownIn = (text: string) => {
    const words = [...spelled.values()].map((name) => ({
      name,
      words: unitKey(name.replace(/\(.*?\)/g, ' ').trim() || name).split(' '),
    }))
    const often = (word: string) => words.filter((o) => o.words.includes(word)).length > 1
    const said = ` ${unitKey(text)} `
    return words
      .map((o) => ({ ...o, words: o.words.filter((word) => word.length > 1 && !often(word)) }))
      .filter((o) => o.words.length && o.words.every((word) => said.includes(` ${word} `)))
      .sort((a, b) => b.words.length - a.words.length)[0]?.name
  }
  // Last month by region, and on the next sheet the same total by customer. That is no other region.
  const total = (p: Part) => p.entries.reduce((s, e) => s + (e.covers ? 0 : (e.written ?? 0)), 0)
  const views = before.filter(
    (p) =>
      !own(p).length &&
      before.some(
        (o) => o.table !== p.table && o.table.book === p.table.book && own(o).length > 1 && near(total(o), total(p)),
      ),
  )
  for (const view of views) {
    before.splice(before.indexOf(view), 1)
    all.splice(all.indexOf(view), 1)
    notes.push({
      kind: 'other_sheet',
      file: view.table.book.file,
      entries: [],
      why: { sheet: view.table.sheet.name, how: 'view' },
    })
  }
  const rank = (p: Part) => (before.includes(p) ? 0 : own(p).length > 1 ? 2 : 1)
  /** The names of last month's report, as soon as all of it is read. */
  let last: Set<string> | undefined
  for (const part of all.sort((a, b) => rank(a) - rank(b))) {
    if (!before.includes(part)) last ??= new Set(spelled.keys())
    const { table, column } = part
    const listed = own(part)
    // Several tables in one file: the name is on the sheet or above the table, not on the file.
    const others = all.filter((p) => p.table !== table && p.table.book === table.book && p.month === part.month)
    const titles = table.title.split('\n')
    const inside = others.some((p) => p.table.sheet === table.sheet)
      ? [...titles, table.sheet.name]
      : [table.sheet.name, ...titles]
    const isKnown = (s: string) =>
      codeIn(s, codes) ??
      [...spelled.values()].find(
        (n) => ` ${fold(s)} `.includes(` ${fold(n)} `) || unitKey(name(s) || '?') === unitKey(n),
      ) ??
      knownIn(s)
    // Sheets called after customers, or a hidden one called "Parked": last month knows the file, and none of them.
    const customer = others.some(
      (p) =>
        p.table.columns.some((c) => c.role === 'party' && !c.by) &&
        p.entries.some((e) => fold(e.party) === fold(table.sheet.name)),
    )
    const stranger =
      customer ||
      (!inside.some(isKnown) &&
        !inside.some((s) => isUnitName(name(s)) || LABELLED.test(s)) &&
        (last?.has(unitKey(isKnown(table.book.file) ?? '')) || (table.sheet.hidden && isKnown(table.book.file))))
    const sources = !others.length
      ? [table.book.file, ...titles, table.sheet.name]
      : inside.some(name) && !stranger
        ? inside
        : [table.book.file]
    if (customer) for (const e of part.entries) if (!e.covers) e.party ||= table.sheet.name
    const found = name(LABELLED.exec(table.title)?.[1] ?? '') || (sources.map(name).find(Boolean) ?? '')
    const known = sources.map(isKnown).find(Boolean)
    const match = listed.filter((u) => spelled.has(unitKey(u))).length
    // "Shared Services", and in its rows Finance, HR and IT, who have sent nothing themselves: teams of one department.
    const teams =
      listed.length > 1 &&
      isUnitName(found) &&
      now.some((p) => p.table === table) &&
      !listed.some((u) =>
        all.some((p) => p.table.book !== table.book && ` ${unitKey(place(p.table))} `.includes(` ${unitKey(u)} `)),
      )
    if (column.part && !listed.length) {
      // "Nord | Süd" are regions. "Paper | Pens" in the file of one region are product groups.
      const names = table.columns.flatMap((c) => c.part || [])
      if (names.some(isUnit) || alone || !(known ?? found)) {
        part.unit = spell(column.part)
        for (const e of part.entries) e.unit = part.unit
        continue
      }
    }
    if (column.part) for (const e of part.entries) e.group ||= column.part
    if (
      listed.length > 1 &&
      !teams &&
      (before.includes(part) || !(known ?? found) || match >= listed.length / 2 || alone)
    ) {
      for (const e of part.entries) e.unit = e.unit && !e.covers ? spell(e.unit) : ''
    } else {
      const named = known ?? (found || (listed.length === 1 ? listed[0] : others.length ? table.sheet.name : ''))
      if (!named) part.nameless = true
      part.unit = spell(named || leftOf(table.book.file))
      for (const e of part.entries) e.unit = part.unit
    }
  }
  for (const part of now) unitTypos(part, notes)
  shortForms(now, before, known, notes)
  return views
}

/** "orders_export_2027-03.csv" without the month: "orders export". */
const leftOf = (file: string) => {
  const name = file.replace(/\.\w+$/, '')
  return (
    name
      .split(/[\s_]+/)
      .filter((word) => !/^[\d.-]+$/.test(word) && !monthsIn(word).length)
      .join(' ') || name
  )
}

/** "1100 | Plant Görlitz" in last month's report: numbers that stand for one unit each. */
export function unitCodes(parts: Part[]): Map<string, string> {
  const codes = new Map<string, string>()
  for (const { table } of parts) {
    const unit = table.columns.find((c) => c.role === 'unit')
    for (const c of unit ? table.columns.filter((c) => c !== unit && !isAmount(c)) : []) {
      const pairs = table.sheet.rows
        .slice(table.from, table.to + 1)
        .map((r) => [text(r[c.index]), text(r[unit!.index])])
        .filter(([code, name]) => CODE.test(code) && /\p{L}{2}/u.test(name))
      const names = Map.groupBy(pairs, ([code]) => code)
      const distinct = new Set(pairs.map((p) => p.join('|'))).size
      if (names.size > 1 && distinct === names.size && distinct === new Set(pairs.map(([, name]) => name)).size)
        for (const [code, name] of pairs) codes.set(code, name)
    }
  }
  return codes
}
/** Not the number of a year. */
const CODE = /^(?!(?:19|20)\d\d$)\d{3,6}$/
const codeIn = (text: string, codes: Map<string, string>) =>
  text
    .split(/\D+/)
    .map((n) => codes.get(n))
    .find(Boolean)

/** "EF_Journal.xlsx" and "Erfurt" in last month's report, or the other way round. Only if no other name fits. */
function shortForms(now: Part[], before: Part[], known: string[], notes: Note[]) {
  const names = (parts: Part[]) =>
    new Map(
      parts.flatMap((p) => p.entries.filter((e) => !e.covers && e.unit).map((e) => [unitKey(e.unit), e.unit] as const)),
    )
  const [today, report] = [names(now), names(before)]
  const last = new Map([...known.map((n) => [unitKey(n), n] as const), ...report])
  const isShort = (short: string, long: string) =>
    /^[a-z]{2,4}$/.test(short) &&
    !isUnitName(short) &&
    short.length < long.length &&
    short[0] === long[0] &&
    [...short].reduce((at, letter) => (at < 0 ? at : long.indexOf(letter, at) + 1 || -1), 0) >= 0
  const pairs = [...today]
    .filter(([key]) => !last.has(key))
    .flatMap(([key, name]) =>
      [...last]
        .filter(([old]) => !today.has(old) && (isShort(key, old) || isShort(old, key)))
        .map(([old, was]) => ({ key, name, old, was })),
    )
  for (const { key, name, old, was } of pairs) {
    if (pairs.some((p) => (p.key === key) !== (p.old === old))) continue
    // The long name is the one to read. What the memory calls a unit cannot be changed here.
    const [read, as, parts] = key.length > old.length && report.has(old) ? [was, name, before] : [name, was, now]
    for (const part of parts) {
      if (unitKey(part.unit) === unitKey(read)) part.unit = as
      for (const e of part.entries) if (unitKey(e.unit) === unitKey(read)) e.unit = as
    }
    notes.push({
      kind: 'unit_as',
      file: parts.find((p) => p.unit === as || p.entries.some((e) => e.unit === as))?.table.book.file ?? '',
      entries: [],
      why: { read, as },
    })
  }
}

/** One row from "Nrod" in a list full of "Nord". */
function unitTypos(part: Part, notes: Note[]) {
  const rows = Map.groupBy(
    part.entries.filter((e) => !e.covers && e.unit),
    (e) => unitKey(e.unit),
  )
  for (const [key, few] of rows) {
    const [right] =
      [...rows].find(
        ([other, many]) =>
          key.length > 3 &&
          many.length > few.length &&
          few.length < 3 &&
          key[0] === other[0] &&
          !/\d/.test(key + other) &&
          edits(key, other) === 1,
      ) ?? []
    if (!right) continue
    const name = rows.get(right)![0].unit
    notes.push({ kind: 'unit_as', file: part.table.book.file, entries: few, why: { read: few[0].unit, as: name } })
    for (const e of few) e.unit = name
  }
}

/** "Region Nord" above a block of rows, or "Summe Nord" below it, says who sent them. */
function nameBlocks({ entries }: Part, isUnit: (name: string) => boolean) {
  const rows = entries.filter((e) => !e.covers)
  if (rows.some((e) => e.unit)) return
  const name = (text: string) => {
    const left = nameIn(text)
    return left && (isUnit(left) || LABELLED.test(text)) ? left : ''
  }
  const found = new Map(rows.map((e) => [e, name(e.section)]))
  for (const sum of entries)
    if (sum.covers?.length && sum.covers.length < rows.length && name(sum.party))
      for (const e of sum.covers) found.set(e, found.get(e) || name(sum.party))
  if (new Set(found.values()).size > 1 && [...found.values()].every(Boolean))
    for (const [e, unit] of found) e.unit = unit
}

export const isCost = (parts: Part[]) => {
  const words = parts
    .map((p) => fold(`${place(p.table)} ${p.column.title} ${p.table.columns.map((c) => c.title).join(' ')}`))
    .join(' ')
  const count = (r: RegExp) => (words.match(r) ?? []).length
  return (
    count(
      /\b(\w*kosten\w*|costs?|expenses?|aufwand|ausgaben|spend\w*|lieferant\w*|supplier\w*|vendor\w*|kreditor\w*)\b/g,
    ) >
    count(/\b(\w*umsatz\w*|\w*umsaetze|sales|revenue|turnover|erloes\w*|kunden?\w*|customers?|verkauf\w*|verkaeufe)\b/g)
  )
}

// ---- older copies ------------------------------------------------------------------------------------

const rowKey = (e: Entry) =>
  [
    fold(e.id || e.article),
    e.line,
    ...(e.id || e.article ? [] : [e.date ?? '', fold(e.party), fold(e.group), fold(e.item)]),
  ].join('|')

/** The week or the days a table is about: "KW 45", "01.-15.11.". Two of them are no copies of each other. */
const weekIn = ({ table }: Part) =>
  /(?:kw|cw|week|woche) ?(\d{1,2})\b|\b(\d{1,2}) woche\b/
    .exec(fold(`${table.sheet.name} ${table.title} ${table.book.file}`))
    ?.slice(1)
    .find(Boolean)

/** The share of the rows of the smaller table that the other one has, too. */
export function overlap(a: Part, b: Part): number {
  if (weekIn(a) !== weekIn(b)) return 0
  const [x, y] = [a, b].map((p) => p.entries.filter((e) => !e.covers).map(rowKey))
  const [few, many] = x.length <= y.length ? [x, new Set(y)] : [y, new Set(x)]
  return few.length ? few.filter((k) => many.has(k)).length / few.length : 0
}

/** How much speaks for `a` being the newer of two copies. Negative: `b` is newer. */
export function newer(a: Part, b: Part): number {
  const latest = (p: Part) =>
    p.entries
      .map((e) => e.date ?? '')
      .sort()
      .pop() ?? ''
  const said = (p: Part) =>
    /stand[: ]+(?:vom )?(\d{1,2})\.(\d{1,2})\.(\d{4})/i
      .exec(p.table.around)
      ?.slice(1)
      .reverse()
      .map((s) => s.padStart(2, '0'))
      .join('') ?? ''
  const word = (p: Part) => {
    const name = ` ${fold(`${p.table.book.file} ${p.table.sheet.name}`.replace(/([a-z])(\d)/gi, '$1 $2'))} `
    return (
      Number(/ (neu|neue|new|korr\w*|corr\w*|aktuell|final\w*|endgueltig|update\w*|rev|v 2|v 3|2) /.test(name)) -
      2 *
        Number(
          / (alt|old|entwurf|draft|flash|estimate|prelim\w*|vorab|vorlaeufig|kopie|copy|backup|sicherung|obsolet\w*|v 1|v 0) /.test(
            name,
          ),
        ) -
      3 * Number(p.table.sheet.hidden)
    )
  }
  const compare = (x: string | number, y: string | number) => (x && y && x !== y ? (x > y ? 1 : -1) : 0)
  return (
    compare(said(a), said(b)) * 3 +
    compare(a.table.book.modified ?? '', b.table.book.modified ?? '') * 2 +
    compare(latest(a), latest(b)) +
    compare(a.entries.length, b.entries.length) +
    (word(a) - word(b))
  )
}
