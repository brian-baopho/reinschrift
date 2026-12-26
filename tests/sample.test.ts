// The two months of the sample company, read from the real files and compared with the answer key.

import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { closeMonth, type Report } from '../src/engine/close.ts'
import { nameKey } from '../src/engine/names.ts'
import { readFile } from '../src/engine/read.ts'
import key from './sample-key.json' with { type: 'json' }

const load = (month: string) => readdirSync(`samples/${month}`).filter((f) => f.endsWith('.xlsx')).sort().map((f) => readFile(f, new Uint8Array(readFileSync(`samples/${month}/${f}`))))
const cents = (euros: number) => Math.round(euros * 100)

const open = closeMonth({ books: [...load('2026-10'), ...load('2026-11')] })!
const answers = Object.fromEntries(open.questions.map((q) => [q.id, q.kind === 'same' ? 'yes' : q.kind === 'cutoff' ? 'invoice' : 'out']))
const november = closeMonth({ books: [...load('2026-10'), ...load('2026-11')], answers })!
const december = closeMonth({ books: load('2026-12'), memory: november.memory })!

describe.each([['November', november, key['2026-11']], ['December', december, key['2026-12']]] as const)('%s', (_, report: Report, truth) => {
  it('adds up what Excel would add up, and what is right', () => {
    expect(report.naive).toBe(cents(truth.naive))
    expect(report.total).toBe(cents(truth.total))
    expect(report.naive + report.lines.reduce((s, l) => s + l.change, 0)).toBe(report.total)
  })
  it('knows every region and every customer', () => {
    for (const [name, amount] of Object.entries(truth.units)) expect([name, report.units.find((u) => u.name === name)?.now]).toEqual([name, cents(amount as number)])
    for (const [name, amount] of Object.entries(truth.parties)) {
      const party = report.parties.find((p) => p.members.some((m) => nameKey(m) === nameKey(name)) || nameKey(p.name) === nameKey(name))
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

it('keeps the cells behind every number', () => {
  for (const share of [...november.units, ...november.parties]) expect(share.entries.reduce((s, e) => s + e.steps.reduce((t, x) => t + x.change, e.naive), 0)).toBe(share.now)
})
