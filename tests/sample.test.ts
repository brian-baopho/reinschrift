// The two months of the sample company, read from the real files and compared with the answer key.

import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { kept } from '../src/ai/ask.ts'
import { matters, unknownNotes } from '../src/ai/notes.ts'
import { closeMonth, type Report } from '../src/engine/close.ts'
import { nameKey } from '../src/engine/names.ts'
import { readFile } from '../src/engine/read.ts'
import { gapsOf, otherwise, reach, shifted, sourcesOf } from '../src/engine/story.ts'
import key from './sample-key.json' with { type: 'json' }

const load = (month: string) =>
  readdirSync(`samples/${month}`)
    .filter((f) => f.endsWith('.xlsx'))
    .sort()
    .map((f) => readFile(f, new Uint8Array(readFileSync(`samples/${month}/${f}`))))
const cents = (euros: number) => Math.round(euros * 100)

const hints = { notes: kept.notes }
const autumn = [...load('2026-10'), ...load('2026-11')]
const open = closeMonth({ books: autumn, hints })!
const answers = Object.fromEntries(
  open.questions.map((q) => [q.id, q.kind === 'same' ? 'yes' : q.kind === 'cutoff' ? 'delivery' : 'out']),
)
const november = closeMonth({ books: autumn, hints, answers })!
const december = closeMonth({ books: load('2026-12'), hints, memory: november.memory })!

describe.each([
  ['November', november, key['2026-11']],
  ['December', december, key['2026-12']],
] as const)('%s', (_, report: Report, truth) => {
  it('adds up what Excel would add up, and what is right', () => {
    expect(report.naive).toBe(cents(truth.naive))
    expect(report.total).toBe(cents(truth.total))
    expect(report.naive + report.lines.reduce((s, l) => s + l.change, 0)).toBe(report.total)
  })
  it('reaches both numbers file by file as well', () => {
    const files = sourcesOf(report)
    expect([files.reduce((s, f) => s + f.naive, 0), files.reduce((s, f) => s + f.counts, 0)]).toEqual([
      report.naive,
      report.total,
    ])
    // In the file from Ost every amount is text, so Excel's SUM is nothing at all.
    const east = files.find((f) => f.units[0] === 'Ost')!
    expect([east.naive, east.counts, east.causes[0]]).toEqual([0, cents(truth.units.Ost), 'text'])
  })
  it('knows every region and every customer', () => {
    for (const [name, amount] of Object.entries(truth.units))
      expect([name, report.units.find((u) => u.name === name)?.now]).toEqual([name, cents(amount as number)])
    for (const [name, amount] of Object.entries(truth.parties)) {
      const party = report.parties.find(
        (p) => p.members.some((m) => nameKey(m) === nameKey(name)) || nameKey(p.name) === nameKey(name),
      )
      expect([name, party?.now]).toEqual([name, cents(amount as number)])
    }
  })
  it('compares with the month before', () => {
    // Regions that have not sent anything yet are left out on both sides.
    const { total, comparable = total } = truth.previous as { total: number; comparable?: number }
    expect(report.comparable).toEqual({ now: cents(truth.total), before: cents(comparable) })
    expect(report.missing).toEqual(truth.missing)
  })
})

it('asks three things in November and nothing in December', () => {
  expect(open.questions.map((q) => q.kind).sort()).toEqual(['cutoff', 'returned', 'same'])
  expect(december.questions.filter((q) => !q.answer)).toEqual([])
})

it('would miss the returned truck without the language model', () => {
  const rules = closeMonth({ books: autumn, answers })!
  expect(rules.questions.map((q) => q.kind).sort()).toEqual(['cutoff', 'same'])
  expect(rules.total - november.total).toBe(cents(26_180))
  // Nobody has to know it: the note stays on the list of those no rule understands.
  expect(unknownNotes(rules).map((n) => n.note)).toContain('NICHT ABGELADEN, LKW WIEDER HIER')
  expect(unknownNotes(rules).every((n) => !n.reading)).toBe(true)
})

it('lets the language model point at notes, but never decide', () => {
  expect(open.questions.find((q) => q.kind === 'returned')).toMatchObject({ from: 'model', by: undefined })
  expect(
    unknownNotes(open)
      .filter(matters)
      .map((n) => n.note),
  ).toEqual(['NICHT ABGELADEN, LKW WIEDER HIER', 'neuer Einkäufer, holt Vergleichsangebote'])
  expect(
    unknownNotes(december)
      .filter(matters)
      .map((n) => n.note),
  ).toEqual(['Rahmenvertrag nicht verlängert'])
})

it('says what the files cannot prove', () => {
  const told = (r: Report) =>
    gapsOf(r).map((g) => [g.kind, g.kind === 'totals' ? g.areas.join() : g.entries.map((e) => e.id).join()])
  expect(told(november)).toEqual([
    ['totals', 'Ost,Schweiz,Süd'],
    ['past', 'S-1185,S-1186'],
    ['paper', '90021843,S-1193'],
  ])
  expect(told(december).map(([kind]) => kind)).toEqual(['totals', 'paper'])
})

it('knows what the other answers would make of it', () => {
  expect(reach(open)!.shares!.map((s) => Math.round(s * 1000) / 10)).toEqual([-7, -2.5])
  expect(reach(november)).toBeUndefined()
  expect(november.questions.map((q) => [q.kind, (otherwise(november, q) ?? november.total) - november.total])).toEqual([
    ['cutoff', cents(38_640)],
    ['returned', cents(26_180)],
    ['same', 0],
  ])
  // Kanzleibedarf Obermoser did not order less: one invoice counts in December, where it is no growth either.
  expect([november, december].map((r) => shifted(r).map((s) => [s.name, s.amount, s.month]))).toEqual([
    [['Kanzleibedarf Obermoser', -cents(38_640), '2026-12']],
    [['Kanzleibedarf Obermoser', cents(38_640), '2026-11']],
  ])
})

it('keeps the cells behind every number', () => {
  for (const share of [...november.units, ...november.parties])
    expect(share.entries.reduce((s, e) => s + e.steps.reduce((t, x) => t + x.change, e.naive), 0)).toBe(share.now)
})
