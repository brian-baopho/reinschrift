// The Excel file. The files as they arrived come along as sheets, and every amount in the clean
// table is a formula on its original cell. Whoever changes a cell there changes the report.

import type { Report } from '../engine/close.ts'
import { blocks, type Leaf, leavesOf } from '../engine/leaves.ts'
import { MEMORY_SHEET, pack } from '../engine/memory.ts'
import { groupNames } from '../engine/names.ts'
import { address, columnLetter } from '../engine/read.ts'
import { gapsOf, moversOf, otherwise, shifted, tell } from '../engine/story.ts'
import { type Cell, type Entry, type Role, worth } from '../engine/types.ts'
import { cents, dateToSerial, isRegular, type NumberStyle, parseNumber, rateIn, styleIn } from '../engine/values.ts'
import { headlineOf, type Words } from '../words/en.ts'
import { bars } from './chart.ts'
import { at, type OutCell, type OutSheet, sheetName, type Style, writeBook } from './xlsx.ts'

const INK = '#1F39CF'
const LEAD = '#565B6C'
const TITLE: Style = { bold: true, size: 20, color: INK }
const HEAD: Style = { bold: true, color: INK, bottom: 'medium', wrap: true }
const SOFT: Style = { color: LEAD }
const LINK: Style = { color: INK }
const AMOUNT = '#,##0.00'
const CHANGE = '+#,##0.00;-#,##0.00;0.00'

/** Who approved the report, and on which day: "2026-12-26". */
export interface Signed {
  name: string
  on: string
}

/** The comment of the language model as plain text, and a line that says so. */
export interface Worded {
  text: string
  by: string
}

/** `about`: a line at the end, for the sample. */
export function excelOf(r: Report, w: Words, comment?: Worded, signed?: Signed, about?: string): Uint8Array {
  const t = w.excel
  const { unit } = w
  const names = Object.values(t.sheets)
  /** Month names in the language of the report, whatever language Excel speaks. */
  const [MONTH, DAY] =
    w.f.lang === 'de' ? ['[$-407]mmmm yyyy', 'dd.mm.yyyy'] : ['[$-809]mmmm yyyy', '[$-809]dd mmm yyyy']
  const month = (iso: string) => dateToSerial(`${iso}-01`)
  const [now, before] = [month(r.month), month(r.previous)]

  // ---- the files as they arrived
  const leaves = leavesOf(r)
  const copies = new Map(
    leaves.map((leaf) => {
      const base = leaf.book.file.replace(/\.\w+$/, '')
      const name = sheetName(leaf.book.sheets.length > 1 ? `${base} ${leaf.sheet.name}` : base, names)
      names.push(name)
      return [leaf.key, { leaf, name }]
    }),
  )
  const home = (e: Entry) => copies.get(`${e.file}|${e.sheet}`)
  const touched = new Map<string, boolean>()
  for (const e of r.entries) if (e.steps.some((s) => s.change)) touched.set(e.key, !worth(e))

  // ---- the clean table: one row per amount that counts, this month and last month
  const shares = new Map<string, string>()
  for (const p of r.parties) for (const m of p.members) shares.set(m, p.name)
  const both = new Set(r.units.filter((u) => u.before !== undefined).map((u) => u.name))
  const rates: Record<string, number> = {}
  const partner = t.party(r)
  // If the report counts product groups, the customers get the second column.
  const byGroup = r.partner === 'group'
  const items = r.entries.some((e) => e.item && worth(e))
  const columns = [
    t.month,
    t.unit,
    partner,
    w.partner(byGroup ? 'customer' : 'group', r),
    ...(items ? [t.item] : []),
    t.id,
    t.date,
    t.written,
    t.amount,
    t.changed,
    t.comparable,
    t.spelling,
    t.file,
    t.sheet,
    t.cell,
  ]
  const WRITTEN = columns.indexOf(t.written)
  const earlier = new Set([...r.units, ...r.absent].flatMap((u) => u.earlier))
  const clean = [...r.entries, ...earlier].filter(worth)
  const group = groupNames(clean.map((e) => e.group).filter(Boolean))
  const data: OutSheet['rows'] = [columns.map((value) => ({ value, style: HEAD }))]
  for (const e of clean) {
    const copy = home(e)
    const cell = copy?.leaf.sheet.rows[e.row]?.[e.column]
    const source = copy && cell && at(copy.name, e.row, e.column)
    data.push([
      { value: earlier.has(e) ? before : now, style: { format: MONTH, align: 'left' } },
      { value: unit(e.unit) },
      { value: shares.get(e.name) ?? e.name },
      { value: byGroup ? e.party : group(e.group) },
      ...(items ? [{ value: e.item }] : []),
      { value: e.id },
      e.date ? { value: dateToSerial(e.date), style: { format: DAY } } : undefined,
      source
        ? {
            formula: source,
            value: cell.value,
            style: { align: 'right', format: typeof cell.value === 'number' ? '#,##0.00##' : undefined },
          }
        : undefined,
      { ...amountOf(e, address(data.length, WRITTEN), copy?.leaf, copy?.name, rates), style: { format: AMOUNT } },
      {
        value: [
          ...new Set([...e.steps.filter((s) => s.change).map((s) => t.causes[s.cause]), ...(e.slip ? [t.date] : [])]),
        ].join(', '),
        style: { indent: 1 },
      },
      { value: both.has(e.unit) ? t.yes : t.no },
      { value: e.name },
      { value: e.file },
      { value: e.sheet },
      { value: e.key.split('|').at(-1)!, link: source || undefined, style: source ? LINK : undefined },
    ])
  }

  // ---- every change, with who decided it. Before and after are formulas on the original cell, too.
  const afterSteps = (e: Entry, count: number): OutCell => {
    const [copy, sofar] = [home(e), { ...e, steps: e.steps.slice(0, count) }]
    return !worth(sofar) && count
      ? { value: 0 }
      : amountOf(sofar, copy ? at(copy.name, e.row, e.column) : '', copy?.leaf, copy?.name, rates)
  }
  const you = signed ? `${w.by.you}: ${signed.name}, ${w.f.date(signed.on)}` : w.by.you
  const unproven = new Set(gapsOf(r).flatMap((g) => (g.kind === 'past' ? g.entries : [])))
  const changes: OutSheet['rows'] = [
    [t.line, t.what, t.unit, partner, t.id, t.date, t.before, t.after, t.fix, t.by, t.file, t.sheet, t.cell].map(
      (value) => ({ value, style: HEAD }),
    ),
  ]
  r.lines.forEach((line, i) => {
    for (const e of line.entries) {
      const step = e.steps.findIndex(
        (s) =>
          s.cause === line.cause &&
          s.change &&
          (s.cause === 'hand' || (s.question ?? '') === (line.question?.id ?? '')),
      )
      const row = changes.length
      const { by, change } = e.steps[step]
      const copy = home(e)
      changes.push([
        { value: i + 1 },
        { value: t.causes[line.cause] },
        { value: unit(e.unit) },
        { value: e.name || e.party },
        { value: e.id },
        e.date ? { value: dateToSerial(e.date), style: { format: DAY } } : undefined,
        { ...afterSteps(e, step), style: { format: AMOUNT } },
        { ...afterSteps(e, step + 1), style: { format: AMOUNT } },
        { formula: `${address(row, 7)}-${address(row, 6)}`, value: change / 100, style: { format: CHANGE } },
        {
          value:
            line.question && !line.question.answer
              ? t.open
              : by === 'files'
                ? line.cause === 'month' && unproven.has(e)
                  ? w.by.past(r.previous)
                  : w.by.files
                : by === 'you'
                  ? you
                  : w.by.memory(r.previous),
        },
        { value: e.file },
        { value: e.sheet },
        {
          value: e.key.split('|').at(-1)!,
          link: copy && at(copy.name, e.row, e.column),
          style: copy ? LINK : undefined,
        },
      ])
    }
  })

  // ---- from Excel's sum to the right one
  const sums = leaves
    .filter((l) => !l.earlier)
    .flatMap((leaf) =>
      blocks(r.entries.filter((e) => `${e.file}|${e.sheet}` === leaf.key && e.column >= 0)).map(
        (b) => `${at(copies.get(leaf.key)!.name, b.from, b.column)}:${address(b.to, b.column)}`,
      ),
    )
  // Every amount is rounded to whole cents. If that adds up to another cent, the formula says so.
  const exact = r.entries.reduce((sum, e) => {
    const v = home(e)?.leaf.sheet.rows[e.row]?.[e.column]?.value
    return typeof v === 'number' ? sum + v : sum
  }, 0)
  const cent = cents(r.naive / 100 - cents(exact) / 100)
  const files = new Set(r.parts.now.map((p) => p.table.book.file)).size
  const figure = { format: AMOUNT, size: 12 }
  const first = 4
  const last = first + r.lines.length
  const corrections: OutSheet['rows'] = [
    [{ value: t.sheets.corrections, style: TITLE }],
    [{ value: w.f.month(r.month), style: SOFT }],
    [],
    [undefined, { value: r.currency, style: { ...HEAD, align: 'right' } }, { style: HEAD }],
    [
      undefined,
      {
        formula:
          sums.length > 200
            ? undefined
            : `ROUND(SUM(${sums.join(',')}),2)${cent ? `${cent < 0 ? '' : '+'}${cent / 100}` : ''}`,
        value: r.naive / 100,
        style: { ...figure, color: LEAD },
      },
      { value: w.run.naive(files, r), style: { ...SOFT, indent: 1 } },
    ],
    ...r.lines.map((line, i): OutCell[] => [
      { value: i + 1, style: { ...SOFT, align: 'center' } },
      {
        formula: `SUMIFS(${t.tables.changes}[${t.fix}],${t.tables.changes}[${t.line}],A${first + i + 2})`,
        value: line.change / 100,
        style: { ...figure, format: CHANGE },
      },
      {
        value: `${w.f.list([...new Set(line.entries.map((e) => unit(e.unit)))])}: ${w.line(line, r)}`,
        style: { indent: 1 },
      },
    ]),
    [
      undefined,
      {
        formula: `SUM(B${first + 1}:B${last + 1})`,
        value: r.total / 100,
        style: { ...figure, bold: true, size: 14, color: INK, top: 'double' },
      },
      { value: t.total, style: { bold: true, color: INK, top: 'double', indent: 1 } },
    ],
    [
      undefined,
      {
        formula: `ROUND(B${last + 2}-SUMIFS(${t.tables.data}[${t.amount}],${t.tables.data}[${t.month}],${at(t.sheets.report, 4, 1, true)}),2)`,
        value: 0,
        style: { format: '0.00', color: LEAD },
      },
      { value: t.check, style: { ...SOFT, indent: 1 } },
    ],
  ]

  const gaps = gapsOf(r).map((g) => w.gaps.text(g, r))
  if (gaps.length)
    corrections.push(
      [],
      [undefined, undefined, { value: w.gaps.title, style: { bold: true, color: INK, indent: 1 } }],
      ...gaps.map((value): OutCell[] => [{}, {}, { value, style: { wrap: true, indent: 1, vertical: 'top' } }]),
    )

  // ---- what last month's report said, if only its totals are known
  const past =
    r.units.some((u) => u.before !== undefined && !u.earlier.length) ||
    (!r.parts.before.length && r.parties.some((p) => p.before))
  const memory: OutSheet['rows'] = [
    [t.kind, t.name, t.unit, t.amount, t.comparable].map((value) => ({ value, style: HEAD })),
  ]
  const recall = (kind: string, name: string, from: string, amount: number) =>
    amount &&
    memory.push([
      { value: kind },
      { value: name },
      { value: unit(from) },
      { value: amount / 100, style: { format: AMOUNT } },
      { value: both.has(from) ? t.yes : t.no },
    ])
  if (past) {
    for (const u of [...r.units, ...r.absent])
      recall(t.unit, unit(u.name), u.name, (u.before ?? 0) - u.earlier.reduce((sum, e) => sum + worth(e), 0))
    for (const p of r.parties)
      for (const [from, amount] of Object.entries(p.last)) recall(partner, p.name, from, amount)
  }

  // ---- the report page
  const story = tell(r)
  const D = t.tables.data
  const amounts = (column: string, monthCell: string, nameCell: string, kind: string, comparable = false) =>
    `SUMIFS(${D}[${t.amount}],${D}[${t.month}],${monthCell},${D}[${column}],${nameCell}${comparable ? `,${D}[${t.comparable}],"${t.yes}"` : ''})${past && monthCell === '$C$5' ? `+SUMIFS(${t.tables.last}[${t.amount}],${t.tables.last}[${t.kind}],"${kind}",${t.tables.last}[${t.name}],${nameCell}${comparable ? `,${t.tables.last}[${t.comparable}],"${t.yes}"` : ''})` : ''}`
  const line = (
    n: number,
    name: string,
    formulas: [string, string],
    values: [number, number | undefined],
    style: Style = {},
  ): OutCell[] => [
    { value: name, style: { bold: true, ...style } },
    { formula: formulas[0], value: values[0] / 100, style: { format: AMOUNT, ...style } },
    values[1] === undefined
      ? { style }
      : { formula: formulas[1], value: values[1] / 100, style: { format: AMOUNT, ...style } },
    values[1] === undefined
      ? { style }
      : { formula: `B${n}-C${n}`, value: (values[0] - values[1]) / 100, style: { format: CHANGE, ...style } },
    values[1]
      ? {
          formula: `D${n}/ABS(C${n})`,
          value: (values[0] - values[1]) / Math.abs(values[1]),
          style: { format: '+0.0%;-0.0%;0.0%', ...style },
        }
      : { value: r.comparable && values[0] ? w.report.units.fresh : undefined, style: { align: 'right', ...style } },
  ]
  const open = r.questions.filter((q) => !q.answer).length
  // The first four rows are texts about the numbers below, so they come last.
  const page: OutSheet['rows'] = [
    [],
    [],
    [],
    [],
    [
      { value: t.unit, style: HEAD },
      { value: now, style: { ...HEAD, format: MONTH, align: 'right' } },
      { value: before, style: { ...HEAD, format: MONTH, align: 'right' } },
      { value: t.change, style: { ...HEAD, align: 'right' } },
      { value: t.share, style: { ...HEAD, align: 'right' } },
    ],
  ]
  const top = page.length + 1
  for (const u of r.units) {
    const n = page.length + 1
    page.push(
      line(
        n,
        unit(u.name),
        [amounts(t.unit, '$B$5', `$A${n}`, t.unit), amounts(t.unit, '$C$5', `$A${n}`, t.unit)],
        [u.now, u.before],
      ),
    )
  }
  const bottom = page.length
  // Whoever has no number for last month is left out of the comparison, which then has a line of its own.
  const apart = r.comparable && story.fresh.length > 0
  if (apart)
    page.push(
      line(
        bottom + 1,
        w.report.units.comparable,
        [`SUMPRODUCT((C${top}:C${bottom}<>"")*B${top}:B${bottom})`, `SUM(C${top}:C${bottom})`],
        [r.comparable!.now, r.comparable!.before],
        { color: LEAD },
      ),
    )
  const sum = page.length + 1
  const style: Style = { bold: true, color: INK, top: 'double' }
  const totals = line(
    sum,
    t.total,
    [`SUM(B${top}:B${bottom})`, `SUM(C${top}:C${bottom})`],
    [r.total, apart ? undefined : r.comparable?.before],
    style,
  )
  page.push(apart ? [...totals.slice(0, 4), { style }] : totals)
  for (const u of r.absent)
    page.push([
      { value: unit(u.name), style: SOFT },
      undefined,
      {
        formula: amounts(t.unit, '$C$5', `$A${page.length + 1}`, t.unit),
        value: u.before! / 100,
        style: { format: AMOUNT, color: LEAD },
      },
      undefined,
      { value: w.report.units.missing, style: { ...SOFT, align: 'right' } },
    ])

  const movers = story.mover ? moversOf(r).slice(0, 8) : []
  /** Rows with a sentence that needs the whole width. */
  const notes = [3]
  const start = page.length + 3
  if (movers.length) {
    page.push(
      [],
      [],
      [
        { value: t.moved(r), style: HEAD },
        ...[1, 2, 3, 4].map((c) => ({ ...page[4][c]!, ...(c < 3 && { formula: `${columnLetter(c)}5` }) })),
      ],
    )
    for (const m of movers) {
      const n = page.length + 1
      page.push(
        line(
          n,
          m.party.name,
          [amounts(partner, '$B$5', `$A${n}`, partner, true), amounts(partner, '$C$5', `$A${n}`, partner, true)],
          [m.now, m.before],
        ),
      )
    }
    const [all, end, rest] = [r.comparable!, start + movers.length, moversOf(r).slice(movers.length)]
    const whole = end + (rest.length ? 2 : 1)
    const less = (from: string, first: number, to: number) =>
      [`B${from}-SUM(B${first}:B${to})`, `C${from}-SUM(C${first}:C${to})`] as [string, string]
    const total = (list: typeof rest) =>
      [list.reduce((s, m) => s + m.now, 0), list.reduce((s, m) => s + m.before, 0)] as [number, number]
    if (rest.length) page.push(line(end + 1, t.rest(rest.length, r), less(String(whole), start + 1, end), total(rest)))
    page.push(
      line(
        whole,
        apart ? w.report.units.comparable : t.total,
        [`B${apart ? sum - 1 : sum}`, `C${apart ? sum - 1 : sum}`],
        [all.now, all.before],
        style,
      ),
    )
    if (movers.length > 1)
      page.push(
        line(
          whole + 1,
          t.without(movers[0].party.name),
          less(String(whole), start + 1, start + 1),
          total([...movers, ...rest].slice(1)),
          { color: LEAD },
        ),
      )
    for (const s of shifted(r)) {
      page.push([], [{ value: w.report.shifted(s, r), style: { color: '#4D5679', wrap: true, vertical: 'top' } }])
      notes.push(page.length)
    }
  }
  // These texts were written for these numbers. If one of them changes, the texts say so instead of being wrong.
  const print = page
    .slice(top - 1)
    .flatMap((row) => [row[1]?.value, row[2]?.value])
    .reduce<number>((s, v) => (typeof v === 'number' ? s + v * v : s), 0)
  const numbers = `SUMSQ(B${top}:C${page.length})/${Number(print.toPrecision(15))}`
  const whileTrue = (text: string, otherwise: string): OutCell => ({
    value: text,
    ...(print && { formula: `IF(ABS(${numbers}-1)<1E-12,${quoted(text)},${quoted(otherwise)})` }),
  })
  const text = open ? t.draft(r) : (comment?.text ?? w.report.lead(r))
  page[0] = [
    { value: `${w.report.title(r.month)}, ${t.amounts(r.currency)}`, style: { size: 12, color: LEAD } },
    undefined,
    undefined,
    undefined,
    signed && !open
      ? {
          ...whileTrue(w.approval.done(signed.name, signed.on), w.approval.changed),
          style: { color: INK, bold: true, align: 'right' },
        }
      : { value: open ? '' : w.approval.none, style: { ...SOFT, align: 'right' } },
  ]
  page[1] = [
    { value: headlineOf(r, w), style: TITLE, formula: headlineFormula(r, w, `B${sum}`, `E${apart ? sum - 1 : sum}`) },
  ]
  page[2] = [{ ...(open ? { value: text } : whileTrue(text, t.stale)), style: { color: '#4D5679', wrap: true } }]
  if (comment && !open) page[3] = [{ value: comment.by, style: { ...SOFT, size: 9, vertical: 'top' } }]
  page.push([], [], [{ value: t.how, style: SOFT }], ...(about ? [[{ value: about, style: SOFT }]] : []))
  const here = (column: string, a: number, b: number) => `'${t.sheets.report}'!$${column}$${a}:$${column}$${b}`
  const charts = [
    {
      from: [6, 3] as [number, number],
      to: [14, Math.max(16, sum + 2)] as [number, number],
      xml: bars({
        names: r.units.map((u) => unit(u.name)),
        from: here('A', top, bottom),
        legend: !!r.comparable,
        series: [
          {
            name: w.f.month(r.month),
            from: here('B', top, bottom),
            values: r.units.map((u) => u.now / 100),
            look: 'hatched',
            labels: '#,##0',
          },
          ...(r.comparable
            ? [
                {
                  name: w.f.month(r.previous),
                  from: here('C', top, bottom),
                  values: r.units.map((u) => (u.before === undefined ? undefined : u.before / 100)),
                  look: 'outline' as const,
                },
              ]
            : []),
        ],
      }),
    },
  ]
  if (movers.length)
    charts.push({
      from: [6, Math.max(16, sum + 2) + 1],
      to: [14, Math.max(16, sum + 2) + 16],
      xml: bars({
        names: movers.map((m) => m.party.name),
        from: here('A', start + 1, start + movers.length),
        series: [
          {
            name: t.change,
            from: here('D', start + 1, start + movers.length),
            values: movers.map((m) => m.change / 100),
            look: 'hatched',
            labels: '+#,##0;-#,##0;0',
          },
        ],
      }),
    })

  // ---- decisions, rates, and the memory for next month
  const decisions: OutSheet['rows'] = [
    [{ value: t.sheets.decisions, style: TITLE }],
    [],
    [t.question, t.evidence, t.answer, t.by, t.other].map((value) => ({ value, style: HEAD })),
  ]
  for (const q of r.questions) {
    const text = w.ask(q, r)
    const wrap: Style = { wrap: true }
    const answer = text.options[q.answer ?? q.suggest]?.label ?? q.answer ?? ''
    const other = otherwise(r, q)
    decisions.push([
      { value: text.title, style: wrap },
      { value: text.evidence, style: wrap },
      { value: q.answer ? answer : t.assumed(answer), style: wrap },
      { value: q.answer ? (q.by === 'memory' ? w.by.memory(r.previous) : you) : t.open, style: wrap },
      other === undefined ? undefined : { value: (other - r.total) / 100, style: { format: CHANGE, vertical: 'top' } },
    ])
  }
  decisions.push([], [{ value: t.memory(MEMORY_SHEET), style: SOFT }])
  const defined: Record<string, string> = {}
  if (Object.keys(rates).length) {
    decisions.push(
      [],
      [t.rates, t.rate, t.stated].map((value) => ({ value, style: HEAD })),
    )
    for (const [name, rate] of Object.entries(rates)) {
      defined[name] = at(t.sheets.decisions, decisions.length, 1, true)
      const currency = name.replace(/^\w+?_/, '')
      decisions.push([
        { value: currency },
        { value: rate, style: { format: '0.0000', align: 'left' } },
        statedIn(currency, rate) ?? { value: you },
      ])
    }
  }

  /** The cell in which a file states an exchange rate. */
  function statedIn(currency: string, rate: number): OutCell | undefined {
    for (const { leaf, name } of copies.values())
      for (const [row, cells] of leaf.sheet.rows.entries())
        for (const [column, cell] of (cells ?? []).entries())
          if (cell?.kind === 'text' && rateIn(String(cell.value), currency, r.currency) === rate)
            return { value: `${leaf.book.file}, ${address(row, column)}`, link: at(name, row, column), style: LINK }
    return undefined
  }

  return writeBook({
    title: w.report.title(r.month),
    author: 'Reinschrift',
    names: defined,
    sheets: [
      {
        name: t.sheets.report,
        rows: page,
        widths: [34, 17, 17, 16, 14, 3],
        charts,
        grid: false,
        tab: '1F39CF',
        wide: true,
        single: true,
        height: 18,
        heights: {
          1: 32,
          2: 15.5 * Math.ceil(text.length / 104) + 2,
          3: 26,
          ...Object.fromEntries(notes.slice(1).map((n) => [n - 1, 34])),
        },
        merges: notes.map((n) => `A${n}:E${n}`),
      },
      {
        name: t.sheets.corrections,
        rows: corrections,
        widths: [5, 19, 90],
        grid: false,
        tab: '1F39CF',
        height: 20,
        heights: {
          0: 32,
          [last + 1]: 26,
          ...Object.fromEntries(gaps.map((text, i) => [last + 5 + i, 15.5 * Math.ceil(text.length / 96) + 4])),
        },
        wide: true,
      },
      {
        name: t.sheets.data,
        rows: data,
        widths: [16, 14, 28, byGroup ? 28 : 14, ...(items ? [30] : []), 14, 12, 15, 15, 26, 12, 30, 30, 18, 8],
        frozen: 1,
        table: { name: t.tables.data, from: 0, to: data.length - 1, columns: columns.length },
        tab: '1F39CF',
        wide: true,
      },
      ...(changes.length > 1
        ? [
            {
              name: t.sheets.changes,
              rows: changes,
              widths: [7, 32, 14, 28, 14, 12, 15, 15, 15, 34, 30, 18, 8],
              frozen: 1,
              table: { name: t.tables.changes, from: 0, to: changes.length - 1, columns: 13 },
              tab: '1F39CF',
              wide: true,
            },
          ]
        : []),
      {
        name: t.sheets.decisions,
        rows: decisions,
        widths: [42, 60, 34, 30, 24],
        grid: false,
        tab: '1F39CF',
        heights: { 0: 28 },
        wide: true,
      },
      ...(past
        ? [
            {
              name: t.sheets.last,
              rows: memory,
              widths: [14, 34, 18, 16, 18],
              frozen: 1,
              table: { name: t.tables.last, from: 0, to: memory.length - 1, columns: 5 },
              tab: '1F39CF',
            },
          ]
        : []),
      ...[...copies.values()].map(({ leaf, name }) => copyOf(leaf, name, touched)),
      { name: MEMORY_SHEET, rows: pack(r.memory).map((value) => [{ value }]), hidden: 'hidden' as const },
    ],
  })
}

/** A text inside a formula. Excel allows 255 characters between two quotation marks. */
const quoted = (text: string) =>
  (text.match(/[^]{1,250}/g) ?? ['']).map((part) => `"${part.replace(/"/g, '""')}"`).join('&')

/** The headline with its number taken from the page, so that it follows every change. */
function headlineFormula(r: Report, w: Words, total: string, change: string): string | undefined {
  const [t, story] = [w.report.headline(r), tell(r)]
  if (r.unknown) return undefined
  if (!story.change || !story.main) {
    const [before, after] = w.f.whole(0, r.currency).split('0')
    return r.total < 0 ? undefined : `${quoted(t.total[0] + before)}&FIXED(${total},0)&${quoted(after + t.total[1])}`
  }
  const sign = quoted(w.f.percent(0).replace(/^[\d.,]+/, ''))
  return `IF(ABS(${change})<0.0005,${quoted(t.level)},${quoted(t.change[0])}&FIXED(ABS(${change})*100,1)&${sign}&IF(${change}<0,${quoted(t.change[1])},${quoted(t.change[2])}))`
}

/** A formula that turns the cell as written into the amount that counts. */
function amountOf(
  e: Entry,
  written: string,
  leaf: Leaf | undefined,
  sheet: string | undefined,
  rates: Record<string, number>,
): OutCell {
  const goal = worth(e) / 100
  const raw = leaf?.sheet.rows[e.row]?.[e.column]
  if (!raw || !leaf || !sheet) return { value: goal }
  let [formula, value] = typeof raw.value === 'number' ? [written, raw.value] : [`N(${written})`, 0]
  const place = (role: Role, read: number | undefined) => {
    const column = leaf.columns.find((c) => c.role === role)?.index
    return column === undefined ? undefined : asNumber(leaf.sheet.rows[e.row][column], at(sheet, e.row, column), read)
  }
  const round = (v: number) => cents(v) / 100
  const plain = raw.kind === 'text' && asNumber(raw, written, e.written)
  if (plain) [formula, value] = [plain, e.written!]
  const [quantity, price] = [place('quantity', e.quantity), place('price', e.price)]
  for (const { cause, change, why = {} } of e.steps) {
    if (!change) continue
    if (cause === 'scale') [formula, value] = [`ROUND(${formula}*${why.factor},2)`, round(value * Number(why.factor))]
    else if (cause === 'currency') {
      const name = `Rate_${why.currency}`
      rates[name] ??= Number(why.rate)
      ;[formula, value] = [
        `ROUND(${formula}*${rates[name] === Number(why.rate) ? name : why.rate},2)`,
        round(value * Number(why.rate)),
      ]
    } else if (cause === 'gross' && why.rate)
      [formula, value] = [`ROUND(${formula}/(1+${why.rate}%),2)`, round(value / (1 + Number(why.rate) / 100))]
    else if (cause === 'sign') [formula, value] = [`-${formula}`, -value]
    else if ((cause === 'typo' || cause === 'broken') && e.quantity && e.price && quantity && price)
      [formula, value] = [`ROUND(${quantity}*${price},2)`, round(e.quantity * e.price)]
  }
  // More than two decimals in the file: the report counts whole cents.
  if (cents(value) === cents(goal))
    return {
      formula: formula === written && Math.abs(value - goal) > 1e-9 ? `ROUND(${written},2)` : formula,
      value: goal,
    }
  // Anything else is written as the cell plus its correction, so that it is still plain to see.
  const rest = round(goal - (typeof raw.value === 'number' ? raw.value : 0))
  return { formula: `ROUND(N(${written})${rest ? `${rest < 0 ? '' : '+'}${rest}` : ''},2)`, value: goal }
}

/** A cell as a number: its address, or a formula that turns its text into the number the app has read. */
function asNumber(cell: Cell | undefined, address: string, read: number | undefined): string | undefined {
  if (cell?.kind !== 'text') return cell?.kind === 'number' ? address : undefined
  const text = String(cell.value)
  const style = styleIn(text) ?? (['de', 'en'] as const).find((s) => parseNumber(text, s) === read)
  return style && isRegular(text) && parseNumber(text, style) === read ? numberIn(text, address, style) : undefined
}

/** Turns text such as "1.242,00-", "(120,00)" or "Fr. 1'242.00" into a number, the way a formula can. */
export function numberIn(text: string, cell: string, style: NumberStyle): string {
  // Whatever is not part of the number is taken out: currencies, brackets, apostrophes, a sign at the end.
  const noise = [...new Set(text.match(/\p{L}+\.?|[.,]-+|[^\d.,\s]|[\u00a0\u2009\u202f]/gu))]
  const bare = noise.reduce((inner, n) => `SUBSTITUTE(${inner},"${n.replace(/"/g, '""')}","")`, cell)
  return `${parseNumber(text, style)! < 0 ? '-' : ''}_xlfn.NUMBERVALUE(${bare},${style === 'de' ? '",","."' : '".",","'})`
}

/** A sheet as it arrived. Amounts that were corrected are marked, those that do not count are struck out. */
function copyOf(leaf: Leaf, name: string, touched: Map<string, boolean>): OutSheet {
  const { sheet, book, key } = leaf
  return {
    name,
    widths: Array.from(
      { length: Math.max(1, ...sheet.rows.map((r) => r.length)) },
      (_, c) => Math.round((sheet.widths[c] ?? 11) * 100) / 100 || 9,
    ),
    rows: sheet.rows.map((row, r) =>
      Array.from(row, (cell, c): OutCell | undefined => {
        if (!cell) return undefined
        const { format, bold, strike, size, color, fill, align } = book.looks[cell.look] ?? {}
        const mark = touched.get(`${key}|${address(r, c)}`)
        const look: Style = {
          ...(format && !/^General$/i.test(format) && { format }),
          ...(bold && { bold }),
          ...((strike || mark) && { strike: true }),
          ...(size && size !== 11 && { size }),
          ...(color && { color }),
          ...((mark !== undefined || fill) && { fill: mark !== undefined ? '#ECFB4E' : fill }),
          ...(align && /^(left|center|right)$/.test(align) && { align }),
        }
        return { value: cell.value, ...(Object.keys(look).length && { style: look }) }
      }),
    ),
    merges: sheet.merges
      .filter(([a, b, c, d]) => c > a || d > b)
      .map(([a, b, c, d]) => `${address(a, b)}:${address(c, d)}`),
  }
}
