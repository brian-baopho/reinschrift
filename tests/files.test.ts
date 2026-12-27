// The two files the app writes. What another program makes of the formulas is checked in tests/office.

import { strFromU8, unzipSync } from 'fflate'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { kept } from '../src/ai/ask.ts'
import { closeMonth } from '../src/engine/close.ts'
import { pack, unpack } from '../src/engine/memory.ts'
import { readFile } from '../src/engine/read.ts'
import { worth } from '../src/engine/types.ts'
import { parseXml } from '../src/engine/xml.ts'
import { excelOf } from '../src/files/excel.ts'
import { slidesOf } from '../src/files/slides.ts'
import { de } from '../src/words/de.ts'
import { en, headlineOf } from '../src/words/en.ts'
import { formats } from '../src/words/format.ts'
import { book } from './desk.ts'

const load = (month: string) =>
  readdirSync(`samples/${month}`)
    .filter((f) => f.endsWith('.xlsx'))
    .sort()
    .map((f) => readFile(f, new Uint8Array(readFileSync(`samples/${month}/${f}`))))
const first = [...load('2026-10'), ...load('2026-11')]
const hints = { notes: kept.notes }
const open = closeMonth({ books: first, hints })!
const answers = Object.fromEntries(open.questions.map((q) => [q.id, q.suggest]))
const november = closeMonth({ books: first, hints, answers })!
const byHand = closeMonth({
  books: first,
  hints,
  answers: {
    ...answers,
    'cell:Umsatz Nord November 2026.xlsx|November 2026|G12': 'out',
    'cell:Süd_Nov_final.xlsx|Umsatz|G9': 'in',
    'file:Sales Switzerland 11-2026.xlsx|Sales': 'out',
  },
})!
const december = closeMonth({ books: load('2026-12'), hints, memory: november.memory })!
const words = { en: en(formats('en')), de: de(formats('de')) }

describe.each([
  ['November', november],
  ['December', december],
  ['a draft', open],
  ['a month with decisions of its own', byHand],
] as const)('the Excel file of %s', (_, report) => {
  const file = readFile('report.xlsx', excelOf(report, words.en))
  const [page, corrections, clean] = file.sheets
  it('ends with the right number, on the page and in the corrections', () => {
    const total = page.rows.find((r) => r[0]?.value === 'Total')![1]!
    expect([Math.round(Number(total.value) * 100), total.formula]).toEqual([
      report.total,
      expect.stringContaining('SUM'),
    ])
    expect(Math.round(Number(corrections.rows.find((r) => r[2]?.value === 'Total')![1]!.value) * 100)).toBe(
      report.total,
    )
  })
  it('has one row per amount that counts, each a formula on its own cell', () => {
    const head = clean.rows[0].map((c) => c?.value)
    const [amount, written, cell] = ['Amount', 'In the file', 'Cell'].map((title) => head.indexOf(title))
    const rows = clean.rows.slice(1).filter((r) => r.length)
    const entries = [...report.entries, ...[...report.units, ...report.absent].flatMap((u) => u.earlier)].filter((e) =>
      worth(e),
    )
    expect(rows.length).toBe(entries.length)
    rows.forEach((row, i) => {
      expect(Math.round(Number(row[amount]!.value) * 100)).toBe(worth(entries[i]))
      // An invoice that November has moved into December stands in no file of December, but it says where it came from.
      const [file, sheet, place] = entries[i].key.split('|')
      if (entries[i].column < 0)
        return expect([
          row[amount]!.formula,
          row[head.indexOf('File')]!.value,
          row[head.indexOf('Sheet')]!.value,
          row[cell]!.value,
        ]).toEqual([undefined, file, sheet, place])
      expect(row[amount]!.formula).toBeTruthy()
      expect(row[written]!.formula).toMatch(new RegExp(`!${row[cell]!.value}$`))
    })
  })
  it('brings the original files along, unchanged', () => {
    for (const part of report.parts.now) {
      const copy = file.sheets.find((s) => s.name === part.table.book.file.replace('.xlsx', ''))!
      expect(copy.rows.map((r) => r.map((c) => c?.value))).toEqual(
        part.table.sheet.rows.map((r) => r.map((c) => c?.value)),
      )
    }
  })
  it('remembers', () => expect(unpack([file])).toEqual({ books: [], memory: report.memory }))
})

it('says what somebody decided by hand', () => {
  const [, corrections, , , decisions] = readFile('r.xlsx', excelOf(byHand, words.en)).sheets
  const text = (sheet: typeof corrections) => sheet.rows.map((r) => r.map((c) => c?.value ?? '').join(' | ')).join('\n')
  expect(text(corrections)).toMatch(/left out by hand/)
  expect(text(decisions)).toContain('Does this amount count? | G9 in Süd_Nov_final.xlsx | Yes')
  expect(text(decisions)).toContain('Does this file count? | Sales Switzerland 11-2026.xlsx | No')
})

it('carries the signature, and the Excel file takes it back when the total changes', async () => {
  const signed = { name: 'Ada "Test" Muster', on: '2026-12-02' }
  const [plain, named, draft] = [
    excelOf(november, words.en),
    excelOf(november, words.en, undefined, signed),
    excelOf(open, words.en, undefined, signed),
  ].map((b) => readFile('r.xlsx', b).sheets[0].rows[0][4])
  expect([plain?.value, named?.value, draft?.value ?? '']).toEqual([
    'Draft, not approved yet',
    'Checked and approved by Ada "Test" Muster on 2\u00a0December\u00a02026',
    '',
  ])
  expect(named?.formula).toMatch(
    /^IF\(ABS\(SUMSQ\(B6:C\d+\)\/[\d.]+-1\)<1E-12,"Checked .*Ada ""Test"" Muster.*","Changed since it was approved"\)$/,
  )
  expect(
    strFromU8(unzipSync(await slidesOf(november, words.de, undefined, signed))['ppt/slides/slide1.xml']),
  ).toContain('Geprüft und freigegeben von Ada')
})

it('writes the next month the same way, whether the memory comes from the page or from the file', () => {
  const { books, memory } = unpack([...load('2026-12'), readFile('last.xlsx', excelOf(november, words.de))])
  expect(closeMonth({ books, hints, memory })!.total).toBe(december.total)
  expect(closeMonth({ books, hints, memory })!.questions.filter((q) => !q.answer)).toEqual([])
})

it('does not trust a memory somebody changed', () => {
  const file = (text: string) => ({
    ...book('x.xlsx', [['reinschrift'], [text]]),
    sheets: [{ ...book('x.xlsx', [['reinschrift'], [text]]).sheets[0], name: '_reinschrift' }],
  })
  expect(unpack([file('{ broken')])).toEqual({ books: [], memory: undefined })
  expect(unpack([file('{"month":"2026-13","total":1}')]).memory).toBeUndefined()
  const twisted = {
    ...november.memory,
    total: 5,
    answers: { cutoff: 7, returned: 'out' },
    units: [
      { name: 'Nord', total: 'many' },
      { name: 'Ost', total: 1 },
    ],
    parties: [null, { name: 'A', total: 1, members: [] }],
    left: [{ reason: 'returned', key: 'no' }],
  }
  expect(unpack([file(pack(twisted as never)[1])]).memory).toEqual({
    month: '2026-11',
    total: 5,
    answers: { returned: 'out' },
    units: [{ name: 'Ost', total: 1 }],
    parties: [],
    left: [],
  })
})

it.each([
  ['en', november],
  ['de', december],
  ['en', open],
] as const)('writes slides whose charts can be edited (%s)', async (lang, report) => {
  const files = unzipSync(await slidesOf(report, words[lang]))
  const paths = Object.keys(files)
  expect(paths.filter((p) => /slides\/slide\d+\.xml$/.test(p)).length).toBe(5)
  const charts = paths.filter((p) => /charts\/chart\d+\.xml$/.test(p))
  expect(charts.length).toBe(3)
  for (const path of paths.filter((p) => p.endsWith('.xml') || p.endsWith('.rels')))
    expect(() => parseXml(strFromU8(files[path]))).not.toThrow()
  for (const path of charts) {
    // The numbers in the chart and in the small workbook behind it are the same.
    const data = readFile(
      'data.xlsx',
      files[path.replace('charts/chart', 'embeddings/Microsoft_Excel_Worksheet').replace('.xml', '.xlsx')],
    ).sheets[0].rows
    const drawn = [...strFromU8(files[path]).matchAll(/<c:numCache>(.*?)<\/c:numCache>/g)].map((m) =>
      [...m[1].matchAll(/<c:v>([^<]*)<\/c:v>/g)].map((v) => Number(v[1])),
    )
    expect(drawn).toEqual(
      drawn.map((_, i) =>
        data
          .slice(1)
          .flatMap((r) => r[i + 1]?.value ?? [])
          .map(Number),
      ),
    )
  }
  const cover = strFromU8(files['ppt/slides/slide1.xml'])
  expect(cover).toContain(headlineOf(report, words[lang]).replace(/&/g, '&amp;'))
  // The headline stands on the bottom of its box, above the text, so that it can take as many lines as it likes.
  const boxes = [...cover.matchAll(/<a:off x="\d+" y="(\d+)"\/><a:ext cx="\d+" cy="(\d+)"\/>/g)]
    .map((m) => [Number(m[1]), Number(m[1]) + Number(m[2])])
    .slice(1)
  expect(cover).toContain('anchor="b"')
  expect(boxes[0][1]).toBeLessThan(boxes[1][0])
})

it('has no headline with a number while an exchange rate is missing', () => {
  const month = closeMonth({
    books: [
      book('Zürich November 2026.xlsx', [
        ['Datum', 'Kunde', 'Umsatz CHF'],
        ['03.11.2026', 'Alpin AG', 1200],
        ['12.11.2026', 'Bergli GmbH', 800],
      ]),
      book('Kiel November 2026.xlsx', [
        ['Datum', 'Kunde', 'Umsatz EUR'],
        ['04.11.2026', 'Ahoi KG', 1000],
        ['14.11.2026', 'Boje AG', 500],
        ['20.11.2026', 'Cux GmbH', 700],
      ]),
    ],
  })!
  expect(month.unknown).toBe(true)
  const [title] = readFile('r.xlsx', excelOf(month, words.en)).sheets[0].rows[1]
  expect([title?.value, title?.formula]).toEqual(['November\u00a02026 has no total yet', undefined])
})
