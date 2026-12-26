// Closes a month: files in, report out. The same files and the same answers always give the same
// report. Nothing here knows about screens, languages or the network.

import { check, currencyOf, type Desk, type Hints } from './check.ts'
import { alike, bestSpelling, nameKey } from './names.ts'
import { castParts, isCost, nameUnits, type Part, reportMonth } from './sort.ts'
import { tablesIn } from './table.ts'
import { type Book, type Cause, type Cents, type Entry, type Note, type Question, type Step, worth } from './types.ts'
import { CURRENCIES, fold, rateIn, shiftMonth } from './values.ts'
import { unitKey } from './words.ts'

/** What the app keeps from one month to the next. It is small, readable, and also stored in the Excel file. */
export interface Memory {
  month: string
  /** Answers that hold every month, such as "the invoice date decides". */
  answers: Record<string, string>
  total: Cents
  units: { name: string; total: Cents }[]
  parties: { name: string; total: Cents; before?: Cents; members: string[] }[]
  /** Amounts that did not count, because a credit note or another month will take care of them. */
  left: { reason: 'returned' | 'cutoff'; key: string; id: string; party: string; group: string; unit: string; amount: Cents }[]
}

/** One line of the calculation from Excel's sum to the right one. */
export interface Line {
  cause: Cause
  change: Cents
  entries: Entry[]
  question?: Question
}

/** A region or a customer, this month and last month, with the cells behind both numbers. */
export interface Share {
  name: string
  /** All spellings that were found. */
  members: string[]
  now: Cents
  before?: Cents
  /** How much it had moved the month before, if last month's report is there. */
  moved?: Cents
  entries: Entry[]
  earlier: Entry[]
}

export interface Report {
  month: string
  previous: string
  measure: 'revenue' | 'cost'
  /** What the names in the rows are. */
  partner: 'customer' | 'supplier' | 'item'
  currency: string
  parts: { now: Part[]; before: Part[] }
  /** Every amount cell of this month, whether it counts or not. */
  entries: Entry[]
  naive: Cents
  lines: Line[]
  total: Cents
  /** All totals that are still possible, the most likely first. One, if everything is settled. */
  outcomes: Cents[]
  /** An answer is missing without which there is no total, such as an exchange rate. */
  unknown: boolean
  questions: Question[]
  notes: Note[]
  units: Share[]
  parties: Share[]
  /** Units that were in last month's report and have sent nothing yet. */
  absent: Share[]
  missing: string[]
  /** Only regions that reported in both months, so that a missing file does not look like a loss. */
  comparable: { now: Cents; before: Cents } | undefined
  hints: Hints
  memory: Memory
}

export interface Input {
  books: Book[]
  answers?: Record<string, string>
  memory?: Memory
  hints?: Hints
}

/** The calculation always runs in this order: first what is certain, then what somebody decided. */
const ORDER: Cause[] = ['text', 'broken', 'total', 'summary', 'version', 'scale', 'typo', 'duplicate', 'month', 'cancelled', 'gross', 'sign', 'currency', 'hidden', 'orphan', 'credited', 'carried', 'cutoff', 'returned', 'remark', 'sum']

export const sum = (entries: Entry[], value: (e: Entry) => Cents = worth): Cents => entries.reduce((s, e) => s + value(e), 0)

export function closeMonth({ books, answers = {}, memory, hints = {} }: Input): Report | undefined {
  const tables = books.flatMap((book) => book.sheets.flatMap((sheet) => tablesIn(book, sheet)))
  const usable = tables.filter((t) => t.columns.some((c) => c.role === 'amount' || c.role === 'gross'))
  const month = reportMonth(usable, memory && shiftMonth(memory.month, 1))
  if (!month) return undefined
  const previous = shiftMonth(month, -1)
  const past = memory?.month === previous ? memory : undefined
  const notes: Note[] = []
  for (const book of books) if (!usable.some((t) => t.book === book)) notes.push({ kind: 'no_table', file: book.file, entries: [], why: {} })

  const { now, before } = castParts(usable, month, notes)
  nameUnits(now, before, past?.units.map((u) => u.name) ?? [])

  const desk: Desk = { month, currency: mainCurrency(now), now, before, texts: textsOf(books), hints, questions: [], notes, usual: usualAmounts(before, past) }
  check(desk)
  const entries = now.flatMap((p) => p.entries)
  if (past) entries.push(...settleLeftovers(entries, past, month))
  answer(desk.questions, answers, memory)

  const before_ = before.flatMap((p) => p.entries).filter((e) => !e.covers)
  const { parties, questions } = groupParties(entries, before_, past, hints, answers, memory)
  const all = [...desk.questions, ...questions].filter((q) => q.answer || q.matters)
  const units = groupUnits(entries, before_, past)
  const both = units.filter((u) => u.before !== undefined && counted(u.entries).length)
  const lines = calculation(entries, all)
  const total = sum(entries)
  const measure = isCost([...now, ...before]) ? 'cost' : 'revenue'
  const report: Report = {
    month, previous, measure, partner: !entries.some((e) => e.party && !e.covers) ? 'item' : measure === 'cost' ? 'supplier' : 'customer', currency: desk.currency, parts: { now, before },
    entries, naive: sum(entries, (e) => e.naive), lines, total,
    outcomes: outcomes(total, desk.questions), unknown: desk.questions.some((q) => !q.answer && q.input === 'rate'),
    questions: all, notes, units: units.filter((u) => counted(u.entries).length), parties,
    absent: units.filter((u) => !counted(u.entries).length), missing: units.filter((u) => !counted(u.entries).length).map((u) => u.name),
    comparable: both.length ? { now: both.reduce((s, u) => s + u.now, 0), before: both.reduce((s, u) => s + u.before!, 0) } : undefined,
    hints, memory: { month, answers: {}, total, units: [], parties: [], left: [] },
  }
  report.memory = remember(report, memory)
  return report
}

/** Entries that are part of the total, without the rows a file only used for its own sums. */
export const counted = (entries: Entry[]) => entries.filter((e) => worth(e) !== 0)

/** The currency most files use. A file that brings an exchange rate along is written in a foreign one. */
function mainCurrency(parts: Part[]): string {
  const count = new Map<string, number>()
  for (const part of parts) {
    const own = currencyOf(part)
    if (own && [...CURRENCIES].some((c) => c !== own && rateIn(part.table.around, own, c))) continue
    count.set(own ?? 'EUR', (count.get(own ?? 'EUR') ?? 0) + 1)
  }
  return [...count].sort((a, b) => b[1] - a[1] || Number(b[0] === 'EUR') - Number(a[0] === 'EUR'))[0]?.[0] ?? 'EUR'
}

const textsOf = (books: Book[]) =>
  books.flatMap((b) => b.sheets.map((s) => ({ file: b.file, text: s.rows.map((r) => r.filter((c) => c && c.value !== '').map((c) => c!.value).join(' ')).join('\n') })))

function usualAmounts(before: Part[], past?: Memory) {
  const usual = new Map(past?.units.map((u) => [u.name, u.total]))
  for (const e of before.flatMap((p) => p.entries)) if (!e.covers && !past) usual.set(e.unit, (usual.get(e.unit) ?? 0) + Math.round((e.written ?? 0) * 100))
  return usual
}

// ---- answers -------------------------------------------------------------------------------------------

/** Rules hold every month. Answers about a single cell or file do not. */
const holds = (id: string) => /^(cutoff|returned)$|^(same|gross|hidden|scale|sign):[^|.]*(\|[^.]*)?$/.test(id) && !/\.(xlsx|csv)/.test(id)

function answer(questions: Question[], answers: Record<string, string>, memory?: Memory) {
  for (const q of questions) {
    const remembered = holds(q.id) ? memory?.answers[q.id] : undefined
    q.answer = answers[q.id] ?? remembered
    q.by = answers[q.id] ? 'you' : remembered ? 'memory' : undefined
    q.matters = q.input === 'rate' || q.options.some((o) => q.entries.some((e) => q.apply(o, e, worth(e))?.change)) || q.input === 'amount'
    for (const e of q.entries) {
      const step = q.apply(q.answer ?? q.suggest, e, worth(e))
      if (step?.change) e.steps.push({ ...step, by: q.by ?? 'files', question: q.id })
    }
  }
}

/** Every total that is possible as long as questions are open. The app's own assumption comes first. */
function outcomes(total: Cents, questions: Question[]): Cents[] {
  let list = [total]
  for (const q of questions.filter((q) => !q.answer && q.matters && q.options.length > 1).slice(0, 7)) {
    const effect = (o: string) => q.entries.reduce((s, e) => {
      const without = worth({ ...e, steps: e.steps.filter((x) => x.question !== q.id) })
      return s + (q.apply(o, e, without)?.change ?? 0)
    }, 0)
    const assumed = effect(q.suggest)
    list = list.flatMap((t) => q.options.map((o) => t + effect(o) - assumed))
  }
  return [...new Set([total, ...list])]
}

function calculation(entries: Entry[], questions: Question[]): Line[] {
  const lines = new Map<string, Line>()
  for (const e of entries) {
    for (const s of e.steps) {
      if (!s.change) continue
      const key = `${s.cause}|${s.question ?? ''}`
      const line = lines.get(key) ?? { cause: s.cause, change: 0, entries: [], question: questions.find((q) => q.id === s.question) }
      line.change += s.change
      line.entries.push(e)
      lines.set(key, line)
    }
  }
  return [...lines.values()].sort((a, b) => ORDER.indexOf(a.cause) - ORDER.indexOf(b.cause))
}

// ---- from last month -------------------------------------------------------------------------------------

/** What last month left out: a credit note for it must not count twice, a moved invoice counts now. */
function settleLeftovers(entries: Entry[], past: Memory, month: string): Entry[] {
  const carried: Entry[] = []
  for (const item of past.left) {
    const id = fold(item.id).replace(/ /g, '')
    const mentions = (e: Entry) => !!id && [e.id, e.remark].some((t) => fold(t).replace(/ /g, '').includes(id))
    if (item.reason === 'returned') {
      const credit = entries.find((e) => worth(e) === -item.amount && (mentions(e) || nameKey(e.party) === nameKey(item.party)))
      credit?.steps.push({ cause: 'credited', change: item.amount, by: 'memory', why: { id: item.id, month: past.month } })
    } else if (!entries.some(mentions)) {
      const [file, sheet, cell] = item.key.split('|')
      const step: Step = { cause: 'carried', change: item.amount, by: 'memory', why: { id: item.id, month: past.month } }
      carried.push({ key: item.key, file, sheet, row: Number(cell.replace(/\D/g, '')) - 1, column: -1, unit: item.unit, party: item.party, group: item.group, id: item.id, account: '', currency: '', date: `${month}-01`, remark: '', status: '', section: '', hidden: false, struck: false, naive: 0, steps: [step] })
    }
  }
  return carried
}

function remember(report: Report, memory?: Memory): Memory {
  const answers = { ...memory?.answers }
  for (const q of report.questions) if (q.answer && holds(q.id)) answers[q.id] = q.answer
  // Goods that come back, and bookings that belong to a later month. What belongs to an earlier one is over.
  const left = report.questions.filter((q) => q.kind === 'returned' || q.kind === 'cutoff').flatMap((q) =>
    q.entries.flatMap((e) => {
      const step = e.steps.find((s) => s.question === q.id)
      if (!step || (q.kind === 'cutoff' && String(step.why?.month) < report.month)) return []
      return { reason: q.kind as 'returned' | 'cutoff', key: e.key, id: e.id, party: e.party, group: e.group, unit: e.unit, amount: -step.change }
    }))
  /** Without the regions that are missing this month: their customers did not stop buying. */
  const before = (p: Share) => p.before === undefined ? undefined : p.before - sum(p.earlier.filter((e) => report.missing.includes(e.unit)))
  return {
    month: report.month, answers, total: report.total, left,
    units: report.units.map((u) => ({ name: u.name, total: u.now })),
    parties: report.parties.filter((p) => p.now).map((p) => ({ name: p.name, total: p.now, before: before(p), members: p.members })),
  }
}

// ---- regions and customers ---------------------------------------------------------------------------------

function groupUnits(entries: Entry[], earlier: Entry[], past?: Memory): Share[] {
  const units = new Map<string, Share>()
  const get = (name: string) => {
    const key = unitKey(name)
    if (!units.has(key)) units.set(key, { name, members: [name], now: 0, entries: [], earlier: [] })
    return units.get(key)!
  }
  for (const u of past?.units ?? []) get(u.name).before = u.total
  for (const e of earlier) {
    const u = get(e.unit)
    // The report of last month has the last word. Other files only fill its gaps.
    if (past?.units.some((p) => unitKey(p.name) === unitKey(e.unit))) continue
    u.before = (u.before ?? 0) + worth(e)
    u.earlier.push(e)
  }
  for (const e of entries) {
    if (e.covers && !worth(e)) continue
    const u = get(e.unit)
    u.now += worth(e)
    if (worth(e)) u.entries.push(e)
  }
  return [...units.values()].filter((u) => u.name)
}

export const partyOf = (e: Entry) => e.party || e.group || e.section

function groupParties(entries: Entry[], earlier: Entry[], past: Memory | undefined, hints: Hints, answers: Record<string, string>, memory?: Memory) {
  // Spellings that are certainly the same: equal keys, or the same customer number.
  const parent = new Map<string, string>()
  const root = (key: string): string => (parent.get(key) === key || !parent.has(key) ? key : root(parent.get(key)!))
  const join = (a: string, b: string) => root(a) !== root(b) && parent.set(root(b), root(a))
  const names = new Map<string, Set<string>>()
  const accounts = new Map<string, Set<string>>()
  const now = entries.filter((e) => worth(e) && partyOf(e))
  const old = earlier.filter((e) => worth(e) && partyOf(e) && !past?.units.some((p) => unitKey(p.name) === unitKey(e.unit)))
  const learn = (name: string, account = '') => {
    const key = nameKey(name)
    if (!parent.has(key)) parent.set(key, key)
    names.set(key, (names.get(key) ?? new Set()).add(name))
    if (account) accounts.set(account, (accounts.get(account) ?? new Set()).add(key))
  }
  for (const e of [...now, ...old]) learn(partyOf(e), e.account)
  for (const p of past?.parties ?? []) {
    for (const m of p.members) learn(m)
    for (const m of p.members) join(nameKey(p.members[0]), nameKey(m))
  }
  for (const keys of accounts.values()) for (const key of keys) join([...keys][0], key)
  const numbered = (key: string) => [...accounts].filter(([, keys]) => keys.has(key)).map(([account]) => account)

  // Pairs that could be the same company.
  const keys = [...names.keys()].slice(0, 500)
  const pairs: { a: string; b: string; how: string; from: Question['from'] }[] = []
  keys.forEach((a, i) => keys.slice(i + 1).forEach((b) => {
    if (root(a) === root(b) || (numbered(a).length && numbered(b).length)) return
    const how = [...names.get(a)!].flatMap((x) => [...names.get(b)!].map((y) => alike(x, y))).find(Boolean)
    if (how) pairs.push({ a, b, how, from: 'rule' })
  }))
  for (const [x, y] of hints.same ?? []) {
    const [a, b] = [nameKey(x), nameKey(y)]
    if (names.has(a) && names.has(b) && root(a) !== root(b) && !pairs.some((p) => (p.a === a && p.b === b) || (p.a === b && p.b === a))) pairs.push({ a, b, how: 'model', from: 'model' })
  }

  const shares = () => {
    const map = new Map<string, Share>()
    const get = (name: string) => {
      const key = root(nameKey(name))
      if (!map.has(key)) map.set(key, { name: '', members: [], now: 0, entries: [], earlier: [] })
      const share = map.get(key)!
      if (!share.members.includes(name)) share.members.push(name)
      return share
    }
    for (const e of now) {
      const s = get(partyOf(e))
      s.now += worth(e)
      s.entries.push(e)
    }
    for (const p of past?.parties ?? []) {
      const s = get(p.members[0])
      s.before = (s.before ?? 0) + p.total
      if (p.before !== undefined) s.moved = (s.moved ?? 0) + p.total - p.before
      for (const m of p.members) if (!s.members.includes(m)) s.members.push(m)
    }
    for (const e of old) {
      const s = get(partyOf(e))
      s.before = (s.before ?? 0) + worth(e)
      s.earlier.push(e)
    }
    const list = [...map.values()].map((s) => ({ ...s, name: bestSpelling(s.members) }))
    return list.sort((x, y) => y.now - x.now || (y.before ?? 0) - (x.before ?? 0))
  }
  /** What the report shows about customers: the largest ones, and who moved the result most. */
  const headline = (list: Share[]) => JSON.stringify([list.slice(0, 5).map((s) => [s.members.length, s.now]), [...list].sort((x, y) => Math.abs(y.now - (y.before ?? y.now)) - Math.abs(x.now - (x.before ?? x.now)))[0]?.now])

  const questions: Question[] = []
  for (const { a, b, how, from } of pairs) {
    const id = `same:${[a, b].sort().join('|')}`
    const [x, y] = [bestSpelling([...names.get(a)!]), bestSpelling([...names.get(b)!])]
    const answer = answers[id] ?? memory?.answers[id]
    const plain = headline(shares())
    const saved = new Map(parent)
    join(a, b)
    const matters = headline(shares()) !== plain
    if (answer !== 'yes') {
      parent.clear()
      for (const [k, v] of saved) parent.set(k, v)
    }
    const list = now.filter((e) => [a, b].includes(nameKey(partyOf(e))))
    const amount = (key: string) => sum(now.filter((e) => root(nameKey(partyOf(e))) === root(key) && nameKey(partyOf(e)) === key))
    questions.push({ id, kind: 'same', entries: list, options: ['yes', 'no'], suggest: how === 'typo' || how === 'initials' ? 'yes' : 'no', apply: () => undefined, why: { a: x, b: y, how, amountA: amount(a), amountB: amount(b) }, from, answer, by: answers[id] ? 'you' : answer ? 'memory' : undefined, matters })
  }
  return { parties: shares(), questions }
}
