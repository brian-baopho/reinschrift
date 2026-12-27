// The PowerPoint file. Every title is a conclusion, every chart can be edited, and the notes say
// where the numbers come from.

import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import type PptxGenJS from 'pptxgenjs'
import { cluesFor, meaningOf } from '../ai/notes.ts'
import type { Line, Report } from '../engine/close.ts'
import { blocks } from '../engine/leaves.ts'
import { address } from '../engine/read.ts'
import { gapsOf, moversOf, openOnes, otherwise, shifted, tell } from '../engine/story.ts'
import type { Cents, Entry } from '../engine/types.ts'
import { headlineOf, type Words } from '../words/en.ts'
import { bars, type Chart, type Series } from './chart.ts'
import type { Signed, Worded } from './excel.ts'
import { writeBook } from './xlsx.ts'

const [INK, NAVY, LEAD, SQUARE, MARKER] = ['1F39CF', '141D4B', '565B6C', 'DCE2F6', 'ECFB4E']
const [LEFT, WIDTH] = [0.75, 11.83]
const SIGNED = '+#,##0;\u2212#,##0'

/** `about`: a line on the cover, for the sample. */
export async function slidesOf(
  r: Report,
  w: Words,
  comment?: Worded,
  signed?: Signed,
  about?: string,
): Promise<Uint8Array> {
  const { default: Pptx } = await import('pptxgenjs')
  const { f } = w
  const t = w.deck
  const story = tell(r)
  const open = openOnes(r)
  const [now, before] = [f.month(r.month), f.month(r.previous)]
  // Management reads whole euros. The cents are in the workbook.
  const money = (cents: Cents) => f.whole(cents, r.currency)
  const lead = w.report.lead(r, f.whole)
  const text = { fontFace: 'Calibri', color: NAVY, margin: 0 }

  const deck: PptxGenJS = new Pptx()
  deck.layout = 'LAYOUT_WIDE'
  deck.title = w.report.title(r.month)
  deck.author = 'Reinschrift'
  const title = (options: object) => ({
    placeholder: {
      options: {
        name: 'title',
        type: 'title' as const,
        align: 'left' as const,
        margin: 0,
        bold: true,
        fontFace: 'Calibri',
        ...options,
      },
      text: '',
    },
  })
  deck.defineSlideMaster({
    title: 'Cover',
    background: { color: INK },
    objects: [title({ x: LEFT, y: 0.75, w: 5.9, h: 2.65, fontSize: 46, color: 'FFFFFF', valign: 'bottom' })],
  })
  deck.defineSlideMaster({
    title: 'Paper',
    background: { color: 'FFFFFF' },
    slideNumber: {
      x: 12.08,
      y: 6.93,
      w: 0.5,
      h: 0.3,
      fontSize: 11,
      color: LEAD,
      align: 'right',
      fontFace: 'Calibri',
      margin: 0,
    },
    objects: [
      { rect: { x: 0, y: 0, w: 0.24, h: 7.5, fill: { color: INK } } },
      title({ x: LEFT, y: 0.5, w: WIDTH, h: 0.85, fontSize: 27, color: INK, valign: 'middle' }),
      {
        text: {
          text: w.report.title(r.month),
          options: { ...text, x: LEFT, y: 6.93, w: 8, h: 0.3, fontSize: 11, color: LEAD },
        },
      },
    ],
  })

  const charts: Chart[] = []
  const slide = (heading: string, notes: string[], master = 'Paper') => {
    const s = deck.addSlide({ masterName: master })
    // Only a very long conclusion gets smaller letters instead of a second line. The text itself has to say so: the
    // title box keeps the size of the master.
    const fontSize = master === 'Cover' ? size : heading.length > 65 ? 24 : 27
    s.addText([{ text: heading, options: { fontSize } }], { placeholder: 'title' })
    s.addNotes(notes.join('\n'))
    return s
  }
  const chart = (
    s: PptxGenJS.Slide,
    at: { x: number; y: number; w: number; h: number },
    alt: string,
    c: Omit<Chart, 'from' | 'series'> & { series: Omit<Series, 'from'>[] },
  ) => {
    const last = c.names.length + 1
    charts.push({
      ...c,
      embedded: true,
      from: `Sheet1!$A$2:$A$${last}`,
      series: c.series.map((one, i) => ({ ...one, from: `Sheet1!$${'BCDE'[i]}$2:$${'BCDE'[i]}$${last}` })),
    })
    s.addChart(
      'bar',
      c.series.map((one) => ({ name: one.name, labels: c.names, values: one.values.map((v) => v ?? 0) })),
      { ...at, altText: alt },
    )
  }
  const cell = (value: string, options: object = {}) => ({
    text: value,
    options: {
      ...text,
      fontSize: 14,
      valign: 'middle' as const,
      border: [
        { type: 'none' as const },
        { type: 'none' as const },
        { type: 'solid' as const, pt: 0.75, color: SQUARE },
        { type: 'none' as const },
      ] as [object, object, object, object],
      ...options,
    },
  })
  const right = { align: 'right' as const }

  // ---- 1: what happened
  const headline = headlineOf(r, w)
  const size = headline.length > 70 ? 32 : headline.length > 44 ? 38 : 46
  const cover = slide(
    headline,
    [
      comment ? `${comment.text}\n${comment.by}\n` : lead,
      t.sources,
      ...r.units.map((u) => `${w.unit(u.name)}: ${places(u.entries, w)}`),
    ],
    'Cover',
  )
  // PowerPoint breaks the headline itself. It stands on the bottom of its box, so more lines grow upwards.
  cover.addText(lead, {
    ...text,
    x: LEFT,
    y: 3.62,
    w: 5.7,
    h: 1.9,
    fontSize: 18,
    color: 'FFFFFF',
    valign: 'top',
    lineSpacingMultiple: 1.1,
  })
  if (open.length)
    cover.addText(w.excel.draft(r), {
      ...text,
      x: LEFT,
      y: 5.96,
      w: 6.2,
      h: 0.54,
      fontSize: 13,
      bold: true,
      fill: { color: MARKER },
      margin: 9,
      valign: 'middle',
    })
  else
    cover.addText(signed ? w.approval.done(signed.name, signed.on) : w.approval.none, {
      ...text,
      x: LEFT,
      y: 5.96,
      w: 6.2,
      h: 0.54,
      fontSize: 14,
      bold: !!signed,
      color: signed ? 'FFFFFF' : SQUARE,
      valign: 'middle',
    })
  if (about)
    cover.addText(about, { ...text, x: LEFT, y: 6.86, w: 11.83, h: 0.3, fontSize: 12, color: SQUARE, valign: 'middle' })
  const [px, py, pw, ph] = [7.33, 1, 5.25, 5.5]
  cover.addShape('rect', { x: px, y: py, w: pw, h: ph, fill: { color: 'FFFFFF' } })
  for (let i = 1; i < pw / 0.25; i++)
    cover.addShape('line', { x: px + i * 0.25, y: py, w: 0, h: ph, line: { color: SQUARE, width: 0.5 } })
  for (let i = 1; i < ph / 0.25; i++)
    cover.addShape('line', { x: px, y: py + i * 0.25, w: pw, h: 0, line: { color: SQUARE, width: 0.5 } })
  cover.addText(now, { ...text, x: px + 0.5, y: py + 0.75, w: pw - 1, h: 0.5, fontSize: 18, valign: 'bottom' })
  cover.addText(money(r.total), {
    ...text,
    x: px + 0.5,
    y: py + 1.25,
    w: pw - 1,
    h: 0.95,
    fontSize: 40,
    bold: true,
    color: INK,
    valign: 'middle',
    fit: 'shrink',
  })
  for (const y of [2.32, 2.38])
    cover.addShape('line', { x: px + 0.5, y: py + y, w: pw - 1, h: 0, line: { color: INK, width: 1.5 } })
  if (r.comparable && story.fresh.length) {
    // Some are new, so only the others can be compared.
    const who =
      story.both.length > 3
        ? `${f.count(story.both.length)} ${w.excel.unit}`
        : f.list(story.both.map((u) => w.unit(u.name)))
    cover.addText(t.mover(who, money(r.comparable.now), money(r.comparable.before), r.previous), {
      ...text,
      x: px + 0.5,
      y: py + 2.95,
      w: pw - 1,
      h: 1.6,
      fontSize: 18,
      color: LEAD,
      valign: 'top',
    })
  } else if (r.comparable) {
    cover.addText(before, {
      ...text,
      x: px + 0.5,
      y: py + 2.95,
      w: pw - 1,
      h: 0.4,
      fontSize: 18,
      color: LEAD,
      valign: 'bottom',
    })
    cover.addText(money(r.comparable.before), {
      ...text,
      x: px + 0.5,
      y: py + 3.35,
      w: pw - 1,
      h: 0.7,
      fontSize: 28,
      color: LEAD,
      valign: 'middle',
    })
    if (r.missing.length)
      cover.addText(t.without(r), {
        ...text,
        x: px + 0.5,
        y: py + 4.3,
        w: pw - 1,
        h: 0.45,
        fontSize: 14,
        color: LEAD,
        valign: 'middle',
      })
  }

  // ---- 2: where
  if (r.units.length > 1) {
    const s = slide(w.report.units.title(r), [
      t.sources,
      ...r.units.map((u) => `${w.unit(u.name)}: ${places(u.entries, w)}`),
    ])
    const known = !!r.comparable
    chart(
      s,
      { x: LEFT - 0.1, y: 1.6, w: known ? 6.3 : WIDTH, h: 5 },
      `${w.report.units.title(r)}. ${r.units.map((u) => `${w.unit(u.name)} ${money(u.now)}`).join(', ')}`,
      {
        names: r.units.map((u) => w.unit(u.name)),
        size: 1200,
        legend: known,
        series: [
          { name: now, values: r.units.map((u) => u.now / 100), look: 'hatched', labels: '#,##0' },
          ...(known
            ? [
                {
                  name: before,
                  values: r.units.map((u) => (u.before === undefined ? undefined : u.before / 100)),
                  look: 'outline' as const,
                },
              ]
            : []),
        ],
      },
    )
    if (known) {
      const head = (value: string, options = {}) =>
        cell(value, {
          bold: true,
          color: INK,
          border: [{ type: 'none' }, { type: 'none' }, { type: 'solid', pt: 1.5, color: INK }, { type: 'none' }],
          ...options,
        })
      const sum = {
        bold: true,
        color: INK,
        border: [{ type: 'solid', pt: 1.5, color: INK }, { type: 'none' }, { type: 'none' }, { type: 'none' }],
      }
      const change = (a: Cents, b?: Cents) =>
        b ? `${a > b ? '+' : ''}${f.percent((a - b) / Math.abs(b))}` : a ? w.report.units.fresh : ''
      s.addTable(
        [
          [
            head(w.excel.unit),
            head(f.monthName(r.month), right),
            head(f.monthName(r.previous), right),
            head(w.excel.change, right),
          ],
          ...r.units.map((u) => [
            cell(w.unit(u.name), { bold: true }),
            cell(f.whole(u.now, r.currency), right),
            cell(u.before === undefined ? '' : f.whole(u.before, r.currency), right),
            cell(change(u.now, u.before), right),
          ]),
          ...(story.fresh.length
            ? [
                [
                  cell(w.report.units.comparable),
                  cell(f.whole(r.comparable!.now, r.currency), right),
                  cell(f.whole(r.comparable!.before, r.currency), right),
                  cell(change(r.comparable!.now, r.comparable!.before), right),
                ],
              ]
            : []),
          [
            cell(r.missing.length ? w.report.units.without(r.missing) : w.excel.total, sum),
            cell(f.whole(r.total, r.currency), { ...sum, ...right }),
            ...(story.fresh.length
              ? [cell('', sum), cell('', sum)]
              : [
                  cell(f.whole(r.comparable!.before, r.currency), { ...sum, ...right }),
                  cell(change(r.total, r.comparable!.before), { ...sum, ...right }),
                ]),
          ],
          ...r.absent.map((u) => [
            cell(w.unit(u.name), { color: LEAD }),
            {
              ...cell(w.report.units.missing, { color: LEAD, ...right }),
              options: { ...cell('', { color: LEAD, ...right }).options, colspan: 3 },
            },
          ]),
        ],
        { x: 7.2, y: 2.05, w: 5.38, colW: [1.33, 1.38, 1.38, 1.29], rowH: 0.42 },
      )
    }
  }

  // ---- 3: who
  if (story.mover) {
    const { mover, others } = story
    const all = moversOf(r)
    const movers = all.slice(0, 6)
    // The bars add up to the change of the month.
    const rest = all.slice(6)
    const steps = [
      ...movers.map((m) => ({ name: m.party.name, change: m.change })),
      ...(rest.length
        ? [{ name: w.excel.rest(rest.length, r), change: rest.reduce((sum, m) => sum + m.change, 0) }]
        : []),
    ]
    const clues = cluesFor(r, mover.party, mover.change)
    /** The note as it stands in the file, and what it means if the reader does not know the language. */
    const quoted = (n: (typeof clues)[0]) =>
      [w.quote(n.note), w.quote(meaningOf(n.note, n.reading, f.lang))].filter((text) => text.length > 2).join(', ')
    const paragraph = { fontSize: 16, breakLine: true, paraSpaceAfter: 10 }
    const s = slide(w.report.parties.title(r), [
      t.sources,
      ...movers.map((m) => `${m.party.name}: ${places(m.party.entries, w)}`),
    ])
    chart(
      s,
      { x: LEFT - 0.1, y: 1.6, w: 7.4, h: 5 },
      `${w.report.parties.change(r.previous)}: ${steps.map((s) => `${s.name} ${f.change(s.change, r.currency)}`).join(', ')}`,
      {
        names: steps.map((s) => s.name),
        size: 1200,
        series: [
          {
            name: w.report.parties.change(r.previous),
            values: steps.map((s) => s.change / 100),
            look: 'hatched',
            labels: SIGNED,
          },
        ],
      },
    )
    s.addText(
      [
        {
          text: f.change(mover.change, r.currency),
          options: { fontSize: 32, bold: true, color: INK, breakLine: true, paraSpaceAfter: 4 },
        },
        { text: t.mover(mover.party.name, money(mover.now), money(mover.before), r.previous), options: paragraph },
        ...(others.count
          ? [
              {
                text: t.others(others.count, f.whole(Math.abs(others.change), r.currency), others.change, r),
                options: paragraph,
              },
            ]
          : []),
        ...shifted(r).map((x) => ({ text: w.report.shifted(x, r, f.whole), options: { ...paragraph, fontSize: 14 } })),
        {
          text: `${t.cause}${clues.length ? ` ${w.model.hint(clues.length)} ${f.list(clues.map(quoted))}` : ''}`,
          options: { fontSize: 14, color: LEAD },
        },
      ],
      { ...text, x: 8.6, y: 1.75, w: 3.98, h: 4.6, valign: 'top', lineSpacingMultiple: 1.1 },
    )
  }

  // ---- 4: what was decided and what is still open
  const gaps = gapsOf(r).slice(0, 3)
  const last = slide(open.length ? t.open(r) : t.closed(r), [
    t.sources,
    ...r.questions.map((q) => `${w.ask(q, r).title} ${places(q.entries, w)}`),
    ...gaps.map((g) => `${w.gaps.text(g, r, f.whole)} ${places(g.entries, w)}`),
  ])
  /**
   * What is decided, by whom, and what the total would be with the other answer. The answers that move it most come
   * first.
   */
  const decided = r.questions
    .map((q) => {
      const [ask, by] = [w.ask(q, r), (otherwise(r, q) ?? r.total) - r.total]
      const who = q.answer
        ? q.by === 'memory'
          ? w.by.memory(r.previous)
          : w.by.you
        : w.excel.assumed(ask.options[q.suggest]?.label ?? '')
      return {
        by: Math.abs(by),
        line: [q.answer ? w.decided(q, r) : ask.title, by ? `${who}, ${w.report.otherwise(by, r, f.whole)}` : who],
      }
    })
    .sort((a, b) => b.by - a.by)
    .map((d) => d.line)
  const facts = [...decided, ...r.absent.map((u) => [t.waiting(w.unit(u.name), money(u.before!), r.previous)])]
  const list = facts.length
    ? facts
    : r.lines.map((l) => [`${f.list([...new Set(l.entries.map((e) => w.unit(e.unit)))])}: ${w.line(l, r)}`, w.by.files])
  const room = gaps.length ? 5 : 9
  const shown = list.length > room ? [...list.slice(0, room - 1), [t.more(list.length - room + 1)]] : list
  const row = ([what, how]: string[]) =>
    how
      ? [cell(what, { fontSize: 16 }), cell(how, { color: LEAD, ...right })]
      : [cell(what, { fontSize: 16, colspan: 2 })]
  if (shown.length) last.addTable(shown.map(row), { x: LEFT, y: 1.6, w: WIDTH, colW: [WIDTH - 4.9, 4.9], rowH: 0.5 })
  if (gaps.length) {
    const below =
      1.95 +
      shown.reduce(
        (sum, [what, how]) =>
          sum +
          0.24 +
          0.26 *
            (how ? Math.max(Math.ceil(what.length / 62), Math.ceil(how.length / 52)) : Math.ceil(what.length / 105)),
        0,
      )
    last.addText(
      [
        { text: w.gaps.title, options: { fontSize: 18, bold: true, color: INK, breakLine: true, paraSpaceAfter: 6 } },
        ...gaps.map((g) => ({
          text: w.gaps.text(g, r, f.whole),
          options: { fontSize: 14, breakLine: true, paraSpaceAfter: 6 },
        })),
      ],
      { ...text, x: LEFT, y: below, w: WIDTH, h: 6.75 - below, valign: 'top' },
    )
  }

  // ---- 5, the appendix: what the files got wrong
  if (r.lines.length) {
    const s = slide(r.naive === r.total ? t.bridge : t.naive(r), [
      t.sources,
      ...r.lines.map((l) => `${label(l)}: ${places(l.entries, w)}`),
    ])
    const steps = shortened(r.lines)
    chart(
      s,
      { x: LEFT - 0.1, y: 1.6, w: 7.4, h: 5 },
      `${w.run.title}: ${steps.map((l) => `${l.name} ${f.change(l.change, r.currency)}`).join(', ')}`,
      {
        names: steps.map((l) => l.name),
        size: 1200,
        series: [{ name: w.excel.fix, values: steps.map((l) => l.change / 100), look: 'hatched', labels: SIGNED }],
      },
    )
    const [x, w_] = [8.6, 3.98]
    const sum = (words: string, value: string, y: number, options: object) => {
      s.addText(words, { ...text, x, y, w: w_, h: 0.32, fontSize: 14, ...options })
      s.addText(value, { ...text, x, y: y + 0.3, w: w_, h: 0.55, fontSize: 28, ...options })
    }
    sum(t.naiveShort, money(r.naive), 1.85, { color: LEAD })
    sum(w.run.title, f.change(r.total - r.naive, r.currency), 2.9, {})
    for (const y of [3.95, 4.01]) s.addShape('line', { x, y, w: w_, h: 0, line: { color: INK, width: 1.5 } })
    sum(t.right, money(r.total), 4.2, { color: INK, bold: true })
  }

  return finish((await deck.write({ outputType: 'uint8array' })) as Uint8Array<ArrayBuffer>, charts, f.locale)

  function label(l: Line) {
    return w.excel.causes[l.cause]
  }
  /** At most ten steps fit on the slide. The smallest ones become one. */
  function shortened(lines: Line[]): { name: string; change: Cents }[] {
    const steps = lines.map((l) => ({ name: label(l), change: l.change }))
    if (steps.length <= 10) return steps
    const large = [...steps].sort((a, b) => Math.abs(b.change) - Math.abs(a.change)).slice(0, 9)
    const rest = steps.filter((s) => !large.includes(s))
    return [
      ...steps.filter((s) => large.includes(s)),
      { name: t.rest(rest.length), change: rest.reduce((sum, s) => sum + s.change, 0) },
    ]
  }
}

/** "Ost_Nov26.xlsx E2 to E31", for the notes. */
function places(entries: Entry[], w: Words): string {
  const files = new Map<string, Entry[]>()
  for (const e of entries) if (e.column >= 0) files.set(e.file, [...(files.get(e.file) ?? []), e])
  return [...files]
    .map(([file, list]) => {
      const spots = blocks(list).map(
        (b) => address(b.from, b.column) + (b.to > b.from ? ` ${w.cells.to} ${address(b.to, b.column)}` : ''),
      )
      return `${file} ${spots.slice(0, 6).join(', ')}${spots.length > 6 ? ` ${w.cells.and(spots.length - 6)}` : ''}`
    })
    .join('; ')
}

/** Puts in the app's own charts, each with a small workbook, and the parts in the order the format asks for. */
function finish(bytes: Uint8Array<ArrayBuffer>, charts: Chart[], locale: string): Uint8Array {
  const parts: Record<string, Uint8Array> = Object.fromEntries(
    Object.entries(unzipSync(bytes)).filter(([path]) => !path.endsWith('/')),
  )
  const change = (path: string, edit: (xml: string) => string) => {
    parts[path] = strToU8(edit(strFromU8(parts[path])))
  }
  // The library keeps counting charts from one download to the next, so their real numbers are looked up.
  const numbers = Object.keys(parts)
    .flatMap((path) => /^ppt\/charts\/chart(\d+)\.xml$/.exec(path)?.[1] ?? [])
    .map(Number)
    .sort((a, b) => a - b)
  charts.forEach((chart, i) => {
    parts[`ppt/charts/chart${numbers[i]}.xml`] = strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${bars(chart)}`,
    )
    const rows = [
      ['', ...chart.series.map((s) => s.name)],
      ...chart.names.map((name, k) => [name, ...chart.series.map((s) => s.values[k])]),
    ]
    parts[`ppt/embeddings/Microsoft_Excel_Worksheet${numbers[i]}.xlsx`] = writeBook({
      title: '',
      author: 'Reinschrift',
      sheets: [
        {
          name: 'Sheet1',
          widths: [32, 18, 18, 18, 18],
          rows: rows.map((row) => row.map((value) => (value === undefined ? undefined : { value }))),
        },
      ],
    })
  })
  // PowerPoint checks the spelling in the language the text says it is in.
  for (const path of Object.keys(parts).filter((p) => /^ppt\/(slides|notesSlides)\/\w+\.xml$/.test(p)))
    change(path, (xml) => xml.replace(/lang="en-US"/g, `lang="${locale}"`))
  change('ppt/presentation.xml', (xml) => {
    const notes = /<p:notesMasterIdLst>.*?<\/p:notesMasterIdLst>/s.exec(xml)?.[0] ?? ''
    return xml.replace(notes, '').replace('</p:sldMasterIdLst>', `</p:sldMasterIdLst>${notes}`)
  })
  return zipSync(parts, { level: 6 })
}
