// Scores the app on the hidden sets, with rules alone and with the language model on top.
//
//   node tests/blind/score.ts
//
// "Found" means that the planted cells carry a correction of the right kind, or that the app asked
// about them. "False alarm" means a question about cells nothing is wrong with. A total that is not
// right after all questions are answered is wrong silently: that must never happen.

import { fileURLToPath } from 'node:url'
import type { Report } from '../../src/engine/close.ts'
import { nameKey } from '../../src/engine/names.ts'
import { type Entry, type Question, worth } from '../../src/engine/types.ts'
import { close, type Key, load, type Planted, setNames } from './sets.ts'

/** Which corrections and questions count as having found an error of this kind. */
const FITTING: Record<string, string[]> = {
  old_version: ['version'],
  currency: ['currency', 'rate'],
  gross_net: ['gross'],
  total_row: ['total', 'summary'],
  duplicate: ['duplicate', 'unit', 'version'],
  sign: ['sign'],
  cancelled: ['cancelled'],
  other_month: ['month', 'cutoff', 'period'],
  typo_amount: ['typo'],
  hidden: ['hidden', 'version'],
  broken_cell: ['broken'],
  text_note: ['remark', 'cancelled', 'returned', 'cutoff', 'unit', 'period', 'excluded', 'counts', 'move', 'moved'],
  unit_scale: ['scale'],
  number_format: ['text'],
  date_format: ['month', 'cutoff'],
  header: [],
  other: ['remark', 'summary', 'excluded', 'counts', 'move', 'moved'],
  name_variant: ['same'],
  checksum: ['sum'],
  missing_file: [],
}

const cents = (euros: number) => Math.round(euros * 100)
const right = (got: number | undefined, want: number) => got !== undefined && Math.abs(got - cents(want)) <= 1

export function unitOf(r: Report, key: Key, unit: string) {
  const names = [unit, ...(key.unit_aliases?.[unit] ?? [])].map(nameKey)
  return [...r.units, ...r.absent].find((u) => names.includes(nameKey(u.name)))
}

export function partyOf(r: Report, key: Key, party: string) {
  const names = [party, ...(key.aliases?.[party] ?? [])].map(nameKey)
  const found = r.parties.filter((p) => [p.name, ...p.members].some((m) => names.includes(nameKey(m))))
  return found.length === 1 ? found[0] : undefined
}

function found(p: Planted, r: Report, key: Key): boolean {
  if (p.kind === 'missing_file')
    return key.missing_units.every((u) =>
      r.missing.some((m) => [u, ...(key.unit_aliases?.[u] ?? [])].map(nameKey).includes(nameKey(m))),
    )
  const wide = (p as Planted & { scope: string }).scope !== 'rows'
  // Last month's report can have errors, too, such as amounts in thousands.
  const cells = [...r.entries, ...r.parts.before.flatMap((part) => part.entries)].filter(
    (e) => e.file === p.file && (!p.sheet || e.sheet === p.sheet) && (wide || p.rows.includes(e.row + 1)),
  )
  const fits = (cause: string) => (FITTING[p.kind] ?? []).includes(cause)
  if (cells.some((e) => e.steps.some((s) => fits(s.cause)))) return true
  if ([...r.questions, ...r.asides].some((q) => fits(q.kind) && q.entries.some((e) => cells.includes(e)))) return true
  // Some errors leave no trace if they are read correctly: then the numbers behind them have to be right.
  if (p.kind === 'name_variant')
    return (key.aliases ? Object.keys(key.aliases) : []).length > 0 && namesRight(p, r, key)
  if (p.kind === 'checksum') return r.notes.some((n) => /^sum/.test(n.kind) && n.file === p.file)
  if (['total_row'].includes(p.kind)) return !cells.some(worth)
  if (['number_format', 'date_format', 'header', 'other', 'hidden', 'broken_cell', 'currency'].includes(p.kind))
    return unitRight(p, r, key)
  return false
}

/** The names that mean the same are one name in the report: those the key speaks of, or all in that file. */
function namesRight(p: Planted, r: Report, key: Key): boolean {
  const all = Object.entries(key.aliases ?? {})
  const spoken = all.filter(([name]) => p.what.includes(name))
  const used = new Set(r.entries.filter((e) => e.file === p.file).map((e) => nameKey(e.name)))
  const own = spoken.length
    ? spoken
    : all.filter(([name, others]) => [name, ...others].some((n) => used.has(nameKey(n))))
  return (
    own.every(([name]) => partyOf(r, key, name) !== undefined) &&
    Object.keys(key.unit_aliases ?? {}).every((name) => !(name in key.units) || unitOf(r, key, name) !== undefined)
  )
}

function unitRight(p: Planted, r: Report, key: Key): boolean {
  const units = new Set(
    r.entries.filter((e) => e.file === p.file && (!p.sheet || e.sheet === p.sheet)).map((e) => e.unit),
  )
  return [...units].some((name) =>
    Object.entries(key.units).some(([u, v]) => unitOf(r, key, u)?.name === name && right(unitOf(r, key, u)!.now, v)),
  )
}

const planted = (key: Key, e: Entry) =>
  key.planted.some(
    (p) =>
      e.file === p.file &&
      (!p.sheet || e.sheet === p.sheet) &&
      ((p as Planted & { scope: string }).scope !== 'rows' || p.rows.includes(e.row + 1)),
  )
const falseAlarm = (key: Key) => (q: Question) => !q.entries.some((e) => planted(key, e))

export interface Score {
  set: string
  total: boolean
  difference: number
  units: [number, number]
  parties: [number, number]
  before: boolean
  found: [number, number]
  lost: string[]
  questions: number
  open: string[]
  false: string[]
}

export function score(set: string, model: boolean): Score {
  const loaded = load(set)
  const { key } = loaded
  const r = close(loaded, model, loaded.answers)
  const lost = key.planted.filter((p) => !found(p, r, key))
  const units = Object.entries(key.units)
  const parties = Object.entries(key.parties)
  return {
    set,
    total: right(r.total, key.total),
    difference: r.total / 100 - key.total,
    units: [units.filter(([u, v]) => right(unitOf(r, key, u)?.now, v)).length, units.length],
    parties: [parties.filter(([p, v]) => right(partyOf(r, key, p)?.now, v)).length, parties.length],
    before: right(r.comparable?.before, key.previous!.like_for_like_total ?? key.previous!.total),
    found: [key.planted.length - lost.length, key.planted.length],
    lost: lost.map((p) => `${p.id} ${p.kind}`),
    questions: r.questions.length,
    open: r.questions.filter((q) => !q.answer).map((q) => q.id),
    false: r.questions.filter(falseAlarm(key)).map((q) => q.id),
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const model of [false, true]) {
    console.log(model ? '\nRules and language model' : 'Rules alone')
    for (const name of setNames) {
      const s = score(name, model)
      console.log(
        `${s.set}  total ${s.total ? 'right' : `off by ${s.difference.toFixed(2)}`}  units ${s.units.join('/')}  names ${s.parties.join('/')}  last month ${s.before ? 'right' : 'wrong'}  found ${s.found.join('/')}  questions ${s.questions}, false alarms ${s.false.length}${s.open.length ? `, unanswered ${s.open.join(', ')}` : ''}${s.lost.length ? `\n       missed: ${s.lost.join(', ')}` : ''}`,
      )
    }
  }
}
