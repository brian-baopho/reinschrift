// Last month: what it was, what it left behind for this month, and what this month leaves for the next.

import type { Memory, Report } from './close.ts'
import { ask, type Desk, sumOf } from './desk.ts'
import { alike, nameKey } from './names.ts'
import { distance } from './remarks.ts'
import type { Part } from './sort.ts'
import { type Cents, type Entry, worth } from './types.ts'
import { cents, fold } from './values.ts'
import { scaleIn, unitKey } from './words.ts'
import { moversOf } from './story.ts'

/** What every unit usually reports, to notice an amount in the wrong size. A table is no witness for itself. */
export function usualAmounts(now: Part[], before: Part[], past?: Memory): Map<string, Cents> {
  const usual = new Map(past?.units.map((u) => [unitKey(u.name), Math.abs(u.total)]))
  for (const part of past ? [] : before.filter((p) => !now.some((n) => n.table === p.table))) {
    const factor = Math.max(scaleIn(part.column.title), scaleIn(part.table.title))
    for (const [unit, list] of Map.groupBy(part.entries.filter((e) => !e.covers), (e) => unitKey(e.unit))) {
      usual.set(unit, Math.max(usual.get(unit) ?? 0, Math.abs(cents(list.reduce((s, e) => s + (e.written ?? 0), 0) * factor))))
    }
  }
  return usual
}

/**
 * Last month can be written down in several places: in its own report, in a second table there, in a
 * column of this month's files. Every unit takes the best one, so that nothing counts twice.
 */
export function lastMonth(now: Part[], before: Part[], past?: Memory): { earlier: Entry[]; blind: Set<string> } {
  const known = new Set(past?.units.map((u) => unitKey(u.name)))
  const lists = new Map(before.map((p) => [p, new Set(p.entries.map((e) => e.unit)).size > 1]))
  // A list of all units first, then a file about one unit, then a column in this month's file.
  const rank = (p: Part) => 2 * Number(lists.get(p)) + Number(!now.some((n) => n.table === p.table))
  const earlier: Entry[] = []
  const blind = new Set<string>()
  const rows = before.flatMap((part) => part.entries.filter((e) => !e.covers).map((e) => ({ part, e })))
  for (const [unit, list] of Map.groupBy(rows, ({ e }) => unitKey(e.unit))) {
    if (known.has(unit)) continue
    const sources = [...Map.groupBy(list, ({ part }) => part)].map(([part, own]) => {
      const entries = own.map(({ e }) => e)
      return { rank: rank(part), entries, sum: Math.abs(sumOf(entries)), named: entries.every((e) => e.name || !worth(e)) }
    }).sort((a, b) => b.rank - a.rank || b.sum - a.sum)
    // Of two sources with the same total, the one that also names the customers says more.
    const detailed = sources.filter((s) => s.named && Math.abs(s.sum - sources[0].sum) <= sources[0].sum * 0.002).sort((a, b) => b.entries.length - a.entries.length)[0]
    earlier.push(...(detailed ?? sources[0]).entries)
    if (!detailed) blind.add(unit)
  }
  return { earlier, blind }
}

/** A unit that is new this month could be an old one under another name. */
export function renames(desk: Desk, past?: Memory) {
  const listed = (parts: Part[]) => new Map(parts.flatMap((p) => p.entries.filter((e) => !e.covers && e.unit).map((e) => [unitKey(e.unit), e.unit] as const)))
  const [today, last] = [listed(desk.now), new Map([...listed(desk.before), ...(past?.units ?? []).map((u) => [unitKey(u.name), u.name] as const)])]
  if (!last.size) return
  const [fresh, gone] = [[...today].filter(([key]) => !last.has(key)), [...last].filter(([key]) => !today.has(key))]
  for (const [key, name] of fresh) {
    const words = key.split(' ').filter((w) => w.length > 1)
    const near = gone.filter(([old, text]) => old.split(' ').some((w) => words.includes(w)) || alike(name, text))
    const [match] = near.length ? near : fresh.length === 1 && gone.length === 1 ? gone : []
    if (!match) continue
    ask(desk, {
      id: `renamed:${match[0]}|${key}`, kind: 'renamed', entries: desk.now.flatMap((p) => p.entries).filter((e) => !e.covers && unitKey(e.unit) === key), options: ['yes', 'no'], suggest: near.length ? 'yes' : 'no',
      why: { a: match[1], b: name }, apply: () => undefined,
    })
  }
}

/** What last month left out: a credit note for it must not count twice, a moved invoice counts now. */
export function settleLeftovers(entries: Entry[], past: Memory, month: string): Entry[] {
  const carried: Entry[] = []
  for (const item of past.left) {
    const id = fold(item.id).replace(/ /g, '')
    const mentions = (e: Entry) => !!id && [e.id, e.remark].some((t) => fold(t).replace(/ /g, '').includes(id))
    if (item.reason === 'returned') {
      const credit = entries.find((e) => worth(e) === -item.amount && (mentions(e) || nameKey(e.party) === nameKey(item.party)))
      credit?.steps.push({ cause: 'credited', change: item.amount, by: 'memory', why: { id: item.id, month: past.month } })
      continue
    }
    const { from, to } = item
    if (entries.some(mentions) || (from && to && (month < from || month > to))) continue
    // An invoice for April to June counts a third in each of them, and June takes the odd cent.
    const months = from && to ? distance(from, to) + 1 : 1
    const part = Math.round(item.amount / months)
    const change = month === to ? item.amount - part * (months - 1) : part
    const [file, sheet, cell] = item.key.split('|')
    carried.push({
      key: item.key, file, sheet, row: Number(cell.replace(/\D/g, '')) - 1, column: -1, unit: item.unit, party: item.party, name: '', group: item.group, item: '', id: item.id, ref: '', line: '', article: '', account: '', currency: '',
      date: `${month}-01`, remark: '', status: '', section: '', hidden: false, struck: false, naive: 0, steps: [{ cause: 'carried', change, by: 'memory', why: { id: item.id, month: past.month, months } }],
    })
  }
  return carried
}

/** Rules hold every month. Answers about a single cell or file do not. */
export const holds = (id: string) => /^(cutoff|posting|returned|period)$|^(same|renamed|gross|hidden|scale|sign|counts):[^|.]*(\|[^.]*)?$/.test(id) && !/\.(xlsx|csv)/.test(id)

export function remember(report: Report, memory?: Memory): Memory {
  const answers = { ...memory?.answers }
  for (const q of [...report.questions, ...report.asides]) if (q.answer && holds(q.id)) answers[q.id] = q.answer
  // Goods that come back, and bookings that belong to a later month. What belongs to an earlier one is over.
  const left = report.questions.flatMap((q) => (q.kind !== 'returned' && q.kind !== 'cutoff' && q.kind !== 'period' ? [] : q.entries.flatMap((e) => {
    const step = e.steps.find((s) => s.question === q.id)
    if (!step || (q.kind === 'cutoff' && String(step.why?.month) < report.month)) return []
    return { reason: q.kind as Memory['left'][0]['reason'], key: e.key, id: e.id, party: e.party, group: e.group, unit: e.unit, amount: -step.change, ...(q.kind === 'period' && { from: String(step.why!.from), to: String(step.why!.to) }) }
  })))
  // An invoice for several months stays here until the last of them.
  const longer = memory?.left.filter((l) => l.to && l.to > report.month) ?? []
  const moved = new Map(report.detailed ? moversOf(report).map((m) => [m.party, m.change]) : [])
  const byUnit = (list: Entry[]) => Object.fromEntries([...Map.groupBy(list, (e) => e.unit)].map(([unit, own]) => [unit, sumOf(own)]))
  return {
    month: report.month, answers, total: report.total, left: [...left, ...longer],
    units: report.units.map((u) => ({ name: u.name, total: u.now })),
    parties: report.parties.filter((p) => p.now).map((p) => ({ name: p.name, total: p.now, units: byUnit(p.entries), members: p.members, ...(moved.has(p) && { moved: moved.get(p) }) })),
  }
}
