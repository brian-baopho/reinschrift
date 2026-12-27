// Runs the drawn months in tests/cases: layouts first, then things that go wrong.

import { describe, expect, test } from 'vitest'
import { booksOf, layouts } from './cases/layouts.ts'
import { booksOf as troubled, trouble } from './cases/trouble.ts'
import type { Report } from '../src/engine/close.ts'
import { asked, close, euros, units } from './desk.ts'

describe.each(Object.entries(layouts))('%s', (_, list) => {
  test.each(list)('$name', (layout) => {
    const report = close(booksOf(layout), layout.answers)
    expect(report.month).toBe('2026-11')
    expect(euros(report.total)).toBe(layout.total)
    expect(units(report)).toMatchObject(layout.units ?? {})
    expect(asked(report)).toEqual(layout.asks ?? [])
    expect(neverReported(report)).toEqual([])
  })
})

describe('a month with one thing wrong', () => {
  test.each(trouble)('%s', (...month) => {
    const [, worth, , asks = []] = month
    const report = close(troubled(month))
    expect(euros(report.total)).toBe(Math.round((worth + 1500) * 100) / 100)
    expect(asked(report)).toEqual(asks)
    expect(neverReported(report)).toEqual([])
  })
})

/** Only somebody whose numbers are known from last month can be missing. */
function neverReported(report: Report) {
  return report.absent.filter((u) => u.before === undefined).map((u) => u.name)
}
