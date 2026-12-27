// Hundreds of made-up months with planted mistakes. The rule for every one of them: the report is
// right, or the app has asked. A wrong total without a question is the one thing that must not happen.

import { expect, it } from 'vitest'
import { closeMonth } from '../src/engine/close.ts'
import { sourcesOf } from '../src/engine/story.ts'
import { makeMonth } from './random.ts'

const MONTHS = 400

it(`never gets a month wrong without asking (${MONTHS} months)`, () => {
  const wrong: string[] = []
  let right = 0
  for (let seed = 1; seed <= MONTHS; seed++) {
    const made = makeMonth(seed)
    const first = closeMonth({ books: made.books })!
    // Questions about rules are answered by somebody who knows the company. For the rest the app's own suggestion
    // stands.
    const answers = Object.fromEntries(first.questions.map((q) => [q.id, made.know(q) || q.suggest]))
    const report = closeMonth({ books: made.books, answers })!
    const settled = Math.abs(report.total / 100 - made.total) < 0.005
    right += Number(settled)
    const asked = first.questions.some((q) => !['same', 'cutoff', 'returned'].includes(q.kind))
    // File by file is another way to the same two numbers.
    const files = sourcesOf(report)
    expect([files.reduce((s, f) => s + f.naive, 0), files.reduce((s, f) => s + f.counts, 0)]).toEqual([
      report.naive,
      report.total,
    ])
    if (!settled && !asked)
      wrong.push(`month ${seed}: ${report.total / 100} instead of ${made.total} (${made.planted.join(', ')})`)
  }
  expect(wrong).toEqual([])
  expect(right).toBeGreaterThan(MONTHS * 0.99)
}, 60_000)
