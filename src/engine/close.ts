// Closes a month: files in, report out. The same files and the same answers always give the same
// report. Nothing here knows about screens, languages or the network.

import { currencyOf } from './amounts.ts'
import { check } from './check.ts'
import { couldBeAmounts, guessAmounts, isAmount, multiplied, type Table } from './columns.ts'
import { type Desk, type Hints, isKept, keep, leaveOut } from './desk.ts'
import { holds, lastMonth, remember, renames, sentAgain, settleLeftovers, usualAmounts } from './last.ts'
import { accounts, groupParties, groupUnits, nameRows, partnerOf, sameGroups, strangeTitles } from './shares.ts'
import { castParts, isCost, nameUnits, type Part, reportMonth } from './sort.ts'
import { aboutNames } from './story.ts'
import { monthNamed, namesDay } from './remarks.ts'
import { figureIn, isPriceList, isStatement, ratesIn, tablesIn } from './table.ts'
import { type Book, type Cause, type Cents, type Entry, type Note, type Question, worth } from './types.ts'
import { CURRENCIES, fold, rateIn, shiftMonth } from './values.ts'
import { unitKey } from './words.ts'

/** What the app keeps from one month to the next. It is small, readable, and also stored in the Excel file. */
export interface Memory {
  month: string
  /** Answers that hold every month, such as "the invoice date decides". */
  answers: Record<string, string>
  total: Cents
  units: { name: string; total: Cents }[]
  /** Customers with their amounts by unit, and how much they had moved against the month before. */
  parties: { name: string; members: string[]; total: Cents; units: Record<string, Cents>; moved?: Cents }[]
  /** Amounts that did not count, because a credit note or another month will take care of them. */
  left: {
    reason: 'returned' | 'cutoff' | 'period'
    key: string
    id: string
    party: string
    group: string
    unit: string
    amount: Cents
    from?: string
    to?: string
  }[]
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
  /** The cells that say so about last month, or the amounts by unit from the memory. */
  earlier: Entry[]
  last: Record<string, Cents>
}

export interface Report {
  month: string
  previous: string
  measure: 'revenue' | 'cost'
  /** What the names in the rows are. */
  partner: 'customer' | 'supplier' | 'group' | 'item'
  currency: string
  parts: { now: Part[]; before: Part[] }
  /** Every amount cell of this month, whether it counts or not. */
  entries: Entry[]
  naive: Cents
  lines: Line[]
  total: Cents
  /** All totals that are still possible, the most likely first. One, if everything is settled. */
  readonly outcomes: Cents[]
  /** What the total comes to with this answer. */
  totalWith: (q: Question, answer: string) => Cents
  /** An answer is missing without which there is no total, such as an exchange rate. */
  unknown: boolean
  questions: Question[]
  /** Names that look alike, but change nothing the report shows. Nobody has to answer. */
  asides: Question[]
  notes: Note[]
  units: Share[]
  parties: Share[]
  /** Units that were in last month's report and have sent nothing yet. */
  absent: Share[]
  missing: string[]
  /** Only regions that reported in both months, so that a missing file does not look like a loss. */
  comparable: { now: Cents; before: Cents } | undefined
  /**
   * Are both months known customer by customer, and by the same names? Totals alone do not tell who moved the month, and
   * rows without a name would look like a drop.
   */
  detailed: boolean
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
const ORDER: Cause[] = [
  'text',
  'broken',
  'total',
  'summary',
  'version',
  'stale',
  'scale',
  'typo',
  'duplicate',
  'month',
  'cancelled',
  'gross',
  'sign',
  'currency',
  'hidden',
  'credited',
  'carried',
  'cutoff',
  'period',
  'returned',
  'excluded',
  'remark',
  'moved',
  'sum',
  'odd',
  'hand',
]

export const sum = (entries: Entry[], value: (e: Entry) => Cents = worth): Cents =>
  entries.reduce((s, e) => s + value(e), 0)

export function closeMonth({ books, answers = {}, memory, hints = {} }: Input): Report | undefined {
  const notes: Note[] = []
  const columns = new Map<Table, Question>()
  const rates: Desk['texts'] = []
  const usable = books.flatMap((book) => {
    const all = book.sheets.flatMap((sheet) => tablesIn(book, sheet))
    const tables = all.filter((t) => {
      const list = ratesIn(t)
      if (list) rates.push({ file: book.file, text: list.join('\n') })
      const how = list ? 'rates' : isStatement(t) ? 'statement' : isPriceList(t, all) ? 'prices' : undefined
      if (how) notes.push({ kind: 'other_sheet', file: book.file, entries: [], why: { sheet: t.sheet.name, how } })
      return !how
    })
    const figure = tables.length < all.length ? [] : figureIn(book)
    if (figure.length) return figure
    const clear = tables.filter((t) => t.columns.some(isAmount))
    return clear.length
      ? clear
      : tables.filter((t) => multiplied(t) || guessAmounts(t) || columns.has(t) || whichColumn(t, answers, columns))
  })
  const month = reportMonth(usable, memory && shiftMonth(memory.month, 1))
  if (!month) return undefined
  const previous = shiftMonth(month, -1)
  const past = memory?.month === previous ? memory : undefined
  for (const book of books)
    if (!usable.some((t) => t.book === book) && !notes.some((n) => n.file === book.file))
      notes.push({ kind: 'no_table', file: book.file, entries: [], why: {} })

  const { now, before } = castParts(usable, month, notes)
  const views = nameUnits(now, before, past?.units.map((u) => u.name) ?? [], notes)
  const measure = isCost([...now, ...before]) ? 'cost' : 'revenue'
  if (measure === 'cost') accounts([...now, ...before])
  strangeTitles([...now, ...before])

  const desk: Desk = {
    month,
    currency: mainCurrency(now),
    measure,
    now,
    before,
    texts: [...rates, ...textsOf(books)],
    hints,
    answers,
    questions: [],
    notes,
    usual: usualAmounts(now, before, past),
  }
  for (const part of now) {
    const question = columns.get(part.table)
    if (question && desk.questions.push(question)) question.entries.push(...part.entries.filter((e) => !e.covers))
  }
  const entries = now.flatMap((p) => p.entries)
  const hand = byHand(entries, answers)
  check(desk)
  sentAgain(desk, past)
  renames(desk, past)
  desk.questions = [
    ...without(desk.questions, new Set(hand.filter((q) => answers[q.id] === 'out').flatMap((q) => q.entries))),
    ...hand,
  ]
  if (past) entries.push(...settleLeftovers(entries, past, month))
  answer(desk.questions, answers, memory)
  const old = rename(desk, past)

  const same = sameGroups([...now, ...before])
  const partner = partnerOf(now, [...before, ...views], measure)
  nameRows(now, before, partner)
  for (const e of entries) if (e.column < 0) e.name = partner === 'group' ? e.group : e.party
  const { earlier, blind } = lastMonth(now, before, old)
  const priceless = new Set(
    desk.questions
      .filter((q) => q.input === 'rate' && !q.answer)
      .flatMap((q) => q.entries)
      .map((e) => e.unit),
  )
  const doubts = outOfLine(
    entries.filter((e) => !priceless.has(e.unit)),
    earlier,
    old,
  )
  answer(doubts, answers, memory)
  desk.questions.push(...doubts)
  const { parties, questions } = groupParties(
    entries,
    earlier.filter((e) => !blind.has(unitKey(e.unit))),
    { partner, past: old, hints, answers, memory, same: partner === 'group' ? same : [] },
  )
  const units = groupUnits(entries, earlier, old)
  const present = units.filter((u) => counted(u.entries).length)
  const absent = units.filter((u) => u.before !== undefined && !present.includes(u) && !isClosed(u, desk))
  const both = present.filter((u) => u.before !== undefined)

  const all = [...desk.questions, ...questions]
  const asked = all.filter((q) => q.answer || q.matters).sort((a, b) => weight(b) - weight(a))
  const total = sum(entries)
  // Most answers only take an amount in or out. Where another currency, tax, a typed number or a second question
  // has a say as well, adding up is not enough: the month is closed once more with the other answer.
  const [twisted, known] = [twistedIn(now, desk), new Map<string, Cents>()]
  const totalWith = (q: Question, option: string): Cents => {
    if (option === (q.answer ?? q.suggest)) return total
    if (aboutNames(q) || (!q.input && q.kind !== 'column' && !q.entries.some((e) => twisted.has(e))))
      return total + effect(q, option) - effect(q, q.answer ?? q.suggest)
    const key = `${q.id} ${option}`
    if (!known.has(key))
      known.set(key, closeMonth({ books, answers: { ...answers, [q.id]: option }, memory, hints })!.total)
    return known.get(key)!
  }
  let possible: Cents[] | undefined
  const report: Report = {
    month,
    previous,
    measure,
    partner,
    currency: desk.currency,
    parts: { now, before },
    entries,
    naive: sum(entries, (e) => e.naive),
    lines: calculation(entries, asked),
    total,
    get outcomes() {
      return (possible ??= outcomes(total, asked, totalWith))
    },
    totalWith,
    unknown: desk.questions.some((q) => !q.answer && q.input === 'rate'),
    questions: asked,
    asides: all.filter((q) => q.kind === 'same' && !asked.includes(q)),
    notes,
    units: present,
    parties,
    absent,
    missing: absent.map((u) => u.name),
    comparable: both.length
      ? { now: both.reduce((s, u) => s + u.now, 0), before: both.reduce((s, u) => s + u.before!, 0) }
      : undefined,
    detailed:
      both.every((u) => !blind.has(unitKey(u.name))) &&
      weightOf(both.flatMap((u) => u.entries).filter((e) => !e.name)) <=
        weightOf(both.flatMap((u) => u.entries)) * 0.05 &&
      (partner === 'customer' || partner === 'supplier' || sameWords(parties)),
    hints,
    memory: { month, answers: {}, total, units: [], parties: [], left: [] },
  }
  report.memory = remember(report, memory)
  return report
}

/**
 * Kinds of cost that every office calls something else cannot be compared: "Wages" did not fall to nothing, it is
 * "Löhne" now.
 */
export function sameWords(parties: Share[]): boolean {
  const last = (list: Share[]) => list.reduce((s, p) => s + Math.abs(p.before ?? 0), 0)
  return last(parties.filter((p) => p.now)) >= last(parties) / 2
}

/** "The pop-up store closed on 31 December", below last month's report: nobody waits for its file. */
function isClosed(unit: Share, desk: Desk): boolean {
  const words = unitKey(unit.name)
    .split(' ')
    .filter((word) => word.length > 2)
  const [said] = desk.texts.flatMap((t) =>
    t.text
      .split('\n')
      .filter(
        (line) =>
          line.length < 400 &&
          CLOSED.test(fold(line)) &&
          words.every((word) => ` ${unitKey(line)} `.includes(` ${word} `)),
      )
      .map((line) => ({ file: t.file, line })),
  )
  // It closes next month, or in the middle of this one: then its file is still to come.
  const when = said && monthNamed(said.line, desk.month)
  if (said && (when ? when > desk.month : namesDay(said.line))) return false
  if (said) desk.notes.push({ kind: 'closed', file: said.file, entries: [], why: { unit: unit.name, said: said.line } })
  return !!said
}
const CLOSED = new RegExp(
  '\\b(?:(?:miet|pacht)?vertrag (?:endet|endete|laeuft aus|lief aus|gekuendigt|ausgelaufen)|gekuendigt zum|' +
    'letzte[rn]? (?:\\w*monat|\\w*tag)|(?:lease|rent|contract) (?:ends?|ended|expires?|expired|terminated)|' +
    'last (?:month|day)|closing down|geschlossen|schliesst|schloss|aufgeloest|aufgegeben|eingestellt|' +
    'verkauft an|closed|closes|shut down|discontinued|dissolved|sold to)\\b',
)

/** No title and no arithmetic says which column holds the amounts. The likeliest is taken, and the reader is asked. */
function whichColumn(table: Table, answers: Record<string, string>, asked: Map<Table, Question>): boolean {
  const list = couldBeAmounts(table).slice(0, 4)
  if (!list.length) return false
  const [id, options] = [
    `column:${table.book.file}|${table.sheet.name}`,
    list.map(({ column }) => String(column.index)),
  ]
  const chosen = list.find(({ column }) => String(column.index) === answers[id]) ?? list[0]
  chosen.column.role = 'amount'
  const why = Object.fromEntries(
    list.flatMap(({ column, sum }) => [
      [`title ${column.index}`, column.title],
      [`sum ${column.index}`, Math.round(sum * 100)],
    ]),
  )
  asked.set(table, {
    id,
    kind: 'column',
    entries: [],
    options,
    suggest: options[0],
    why: { file: table.book.file, sheet: table.sheet.name, ...why },
    from: 'rule',
    matters: true,
    apply: () => undefined,
  })
  return true
}

/** Four times as much as last month, or a quarter of it: nothing in the file is wrong, but somebody should look. */
function outOfLine(entries: Entry[], earlier: Entry[], past?: Memory): Question[] {
  const last = new Map(past?.units.map((u) => [unitKey(u.name), u.total]))
  for (const [unit, list] of Map.groupBy(earlier, (e) => unitKey(e.unit))) last.set(unit, sum(list))
  const all = [...last.values()].reduce((a, b) => a + b, 0)
  return [...Map.groupBy(counted(entries), (e) => unitKey(e.unit))].flatMap(([unit, list]) => {
    const [now, then] = [sum(list), last.get(unit) ?? 0]
    if (then <= 0 || (now < then * 4 && now > then / 4) || Math.abs(now - then) < all * 0.02) return []
    return [
      {
        id: `odd:${unit}`,
        kind: 'odd',
        entries: list,
        options: ['in', 'out'],
        suggest: 'in',
        why: { unit: list[0].unit, now, before: then },
        from: 'rule',
        matters: true,
        apply: leaveOut('odd'),
      },
    ]
  })
}

/** How much money is at stake, whichever way it goes. */
const weightOf = (entries: Entry[]) => entries.reduce((s, e) => s + Math.abs(worth(e)), 0)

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
  books.flatMap((b) =>
    b.sheets.map((s) => ({
      file: b.file,
      text: s.rows
        .map((r) =>
          r
            .filter((c) => c && c.value !== '')
            .map((c) => c!.value)
            .join(' '),
        )
        .join('\n'),
    })),
  )

// ---- answers -------------------------------------------------------------------------------------------

function answer(questions: Question[], answers: Record<string, string>, memory?: Memory) {
  for (const q of questions) {
    const remembered = holds(q.id) ? memory?.answers[q.id] : undefined
    q.answer = answers[q.id] ?? remembered
    q.by = answers[q.id] ? 'you' : remembered ? 'memory' : undefined
    const does = (o: string, e: Entry) => stepOf(q, o, e)
    q.matters =
      !!q.input ||
      q.kind === 'renamed' ||
      q.kind === 'sender' ||
      q.kind === 'column' ||
      q.options.some((o) => q.entries.some((e) => does(o, e)?.change || does(o, e)?.unit))
    for (const e of [...q.entries, ...(q.also ?? [])]) {
      const { unit, ...step } = does(q.answer ?? q.suggest, e) ?? { change: 0, cause: 'remark' as const }
      if (step.change || unit) e.steps.push({ ...step, by: q.by ?? 'files', question: q.id })
      if (unit) e.unit = unit
    }
  }
}

/** If a unit has got a new name, last month takes it over. A file without a name gets the one of its sender. */
function rename(desk: Desk, past?: Memory): Memory | undefined {
  for (const q of desk.questions.filter((q) => q.kind === 'sender' && (q.answer ?? q.suggest) !== 'new'))
    for (const e of q.entries) e.unit = q.answer ?? q.suggest
  const renamed = new Map(
    desk.questions
      .filter((q) => q.kind === 'renamed' && (q.answer ?? q.suggest) === 'yes')
      .map((q) => [unitKey(String(q.why.a)), String(q.why.b)]),
  )
  if (!renamed.size) return past
  const to = (name: string) => renamed.get(unitKey(name)) ?? name
  for (const e of desk.before.flatMap((p) => p.entries)) e.unit = to(e.unit)
  return (
    past && {
      ...past,
      units: past.units.map((u) => ({ ...u, name: to(u.name) })),
      parties: past.parties.map((p) => ({
        ...p,
        units: Object.fromEntries(Object.entries(p.units).map(([unit, amount]) => [to(unit), amount])),
      })),
    }
  )
}

/** What an answer does to one amount. It cannot take out what a person has decided to count. */
function stepOf(q: Question, answer: string, e: Entry) {
  const now = worth({ ...e, steps: e.steps.filter((s) => s.question !== q.id) })
  const step = q.apply(answer, e, now)
  return step && step.change === -now && isKept(e, step.cause) ? undefined : step
}

/** What an answer does to the total. */
const effect = (q: Question, answer: string): Cents =>
  q.entries.reduce((s, e) => s + (stepOf(q, answer, e)?.change ?? 0), 0)

/** Amounts that more than one thing happens to: another currency, tax, thousands, or two questions. */
function twistedIn(parts: Part[], { currency, questions }: Desk): Set<Entry> {
  const changed = (e: Entry) =>
    (!!e.currency && e.currency !== currency) ||
    e.steps.some((s) => s.cause === 'currency' || s.cause === 'gross' || s.cause === 'scale')
  const twice = Map.groupBy(
    questions.filter((q) => !aboutNames(q)).flatMap((q) => [...new Set(q.entries)]),
    (e) => e,
  )
  return new Set([
    ...parts
      .filter((p) => (currencyOf(p) ?? currency) !== currency || p.entries.some(changed))
      .flatMap((p) => p.entries),
    ...[...twice].filter(([, times]) => times.length > 1).map(([e]) => e),
  ])
}

/** The question that can move the most money comes first, before all of them one without which there is no total. */
function weight(q: Question): number {
  if (q.input === 'rate' || q.kind === 'column') return Number.MAX_SAFE_INTEGER
  if (aboutNames(q)) return q.kind === 'renamed' || q.kind === 'sender' ? 0 : -1
  const effects = q.options.map((o) => effect(q, o))
  return Math.max(0, ...effects) - Math.min(0, ...effects)
}

/** Every total that is possible as long as questions are open. The app's own assumption comes first. */
function outcomes(total: Cents, questions: Question[], totalWith: Report['totalWith']): Cents[] {
  const moves = questions
    .filter((q) => !q.answer && !aboutNames(q))
    .map((q) => [0, ...q.options.map((o) => totalWith(q, o) - total)])
    .filter((by) => new Set(by).size > 1)
  let list = [total]
  for (const by of moves.slice(0, 7)) list = list.flatMap((t) => [...new Set(by)].map((b) => t + b))
  // With more questions than that not every total is worked out, but the lowest and the highest always are.
  const ends = [Math.min, Math.max].map((end) => moves.reduce((t, by) => t + end(...by), total))
  return [...new Set([total, ...list, ...ends])]
}

// ---- the last word -------------------------------------------------------------------------------------

/**
 * A person can take out any cell and any file, or count it whatever the rules say. The answer to "cell:…" or "file:…"
 * is "in" or "out".
 */
function byHand(entries: Entry[], answers: Record<string, string>): Question[] {
  return Object.keys(answers).flatMap((id): Question[] => {
    const [, kind, key] = /^(cell|file):(.+)$/.exec(id) ?? []
    const own = kind ? entries.filter((e) => (kind === 'cell' ? e.key : `${e.file}|${e.sheet}`) === key) : []
    if (!own.length) return []
    for (const e of answers[id] === 'in' ? own : []) {
      keep(e, kind as 'cell' | 'file')
      if (kind === 'cell' && e.covers) [e.covers, e.steps] = [undefined, []]
    }
    return [
      {
        id,
        kind: 'hand',
        entries: own,
        options: ['in', 'out'],
        suggest: 'in',
        why: { file: own[0].file, sheet: own[0].sheet, ...(kind === 'cell' && { cell: key.split('|').at(-1)! }) },
        from: 'rule',
        matters: true,
        apply: leaveOut('hand'),
      },
    ]
  })
}

/**
 * Nobody has to answer a question about an amount that is out anyway, or to choose between two if one of them is out.
 */
const without = (questions: Question[], struck: Set<Entry>) =>
  questions.filter((q) => {
    const left = q.entries.filter((e) => !struck.has(e))
    if (left.length === q.entries.length) return true
    q.entries = left
    const decided = EITHER.includes(q.kind) && q.options.some((o) => left.every((e) => q.apply(o, e, worth(e))))
    return left.length > 0 && !decided
  })
const EITHER: Question['kind'][] = ['unit', 'amounts', 'version']

function calculation(entries: Entry[], questions: Question[]): Line[] {
  const lines = new Map<string, Line>()
  for (const e of entries) {
    for (const s of e.steps) {
      if (!s.change) continue
      const hand = s.cause === 'hand'
      const key = `${s.cause}|${hand ? '' : (s.question ?? '')}|${s.why?.currency ?? ''}`
      const line = lines.get(key) ?? {
        cause: s.cause,
        change: 0,
        entries: [],
        question: hand ? undefined : questions.find((q) => q.id === s.question),
      }
      line.change += s.change
      line.entries.push(e)
      lines.set(key, line)
    }
  }
  return [...lines.values()].sort((a, b) => ORDER.indexOf(a.cause) - ORDER.indexOf(b.cause))
}
