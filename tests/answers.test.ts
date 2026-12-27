// Next to every answer stands the total it leads to, and an open month says between which results it can end.
// Both are checked against the truth: the month closed once more with that answer.

import { expect, it } from 'vitest'
import { closeMonth, type Input } from '../src/engine/close.ts'
import { aboutNames, isVague, openOnes } from '../src/engine/story.ts'
import { load } from './blind/sets.ts'
import { makeMonth } from './random.ts'

const months = Array.from({ length: 90 }, (_, i): Input => ({ books: makeMonth(i + 1).books }))
const really = (input: Input, answers: Record<string, string>) =>
  closeMonth({ ...input, answers: { ...input.answers, ...answers } })!.total

it('writes the right total next to every answer', () => {
  // Hard months with francs, dollars, crowns, tax and numbers that somebody had to type in.
  const hard = ['set-5', 'set-11', 'set-14', 'set-16'].map((name): Input => load(name))
  let told = 0
  for (const input of [...months, ...hard]) {
    const report = closeMonth(input)!
    for (const q of report.questions)
      for (const answer of q.options) {
        told++
        expect([q.id, answer, report.totalWith(q, answer)]).toEqual([q.id, answer, really(input, { [q.id]: answer })])
      }
  }
  expect(told).toBeGreaterThan(200)
}, 90_000)

it('never ends outside the range it gives', () => {
  let ranges = 0
  for (const input of months) {
    const report = closeMonth(input)!
    const open = openOnes(report).filter((q) => !aboutNames(q))
    if (open.length < 2 || open.length > 4 || isVague(report)) continue
    const all = open
      .reduce<Record<string, string>[]>(
        (list, q) => list.flatMap((answers) => q.options.map((o) => ({ ...answers, [q.id]: o }))),
        [{}],
      )
      .map((answers) => really(input, answers))
    expect([Math.min(...report.outcomes), Math.max(...report.outcomes)]).toEqual([Math.min(...all), Math.max(...all)])
    ranges++
  }
  expect(ranges).toBeGreaterThan(20)
}, 90_000)
