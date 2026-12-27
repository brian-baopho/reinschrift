// One booking at a time: is it in the files twice, does it belong to this month, and what do its
// status and its note say?

import {
  ask,
  correct,
  type Desk,
  doubtful,
  drop,
  everything,
  follow,
  isSettled,
  leaveOut,
  open,
  readingOf,
  sumOf,
  turn,
  who,
} from './desk.ts'
import { alike, edits, nameKey } from './names.ts'
import {
  amountIn,
  invoicing,
  isAbout,
  isCredit,
  isReturn,
  isReturnOf,
  isShare,
  isTransport,
  monthNamed,
  namesDay,
  saidBy,
  signalIn,
  statusIn,
  type Signal,
} from './remarks.ts'
import { type Part, unitCodes } from './sort.ts'
import { type Entry, type Question, type Why, worth } from './types.ts'
import { cents, distance, fold, sameDay, shiftMonth } from './values.ts'
import { unitKey } from './words.ts'

const bare = (id: string) => fold(id).replace(/ /g, '')
const alikeIn = (a: Entry, b: Entry, keys: ('line' | 'group' | 'item' | 'article' | 'date')[]) =>
  keys.every((k) => !a[k] || !b[k] || fold(a[k]) === fold(b[k]))

// ---- the same booking twice ----------------------------------------------------------------------------

export function duplicates(desk: Desk) {
  for (const parts of [desk.now, desk.before]) sameNumber(desk, parts, parts === desk.now)
  for (const part of desk.now) twoAmounts(desk, part)
  for (const part of desk.now) twoNumbers(desk, part)
  for (const part of desk.now) sameEverything(desk, part)
  sameMention(desk)
  included(desk)
}

/** "VOID, reissued" stands beside the payment that counts. Such a row is no twin of anything. */
const isOut = (desk: Desk, e: Entry) =>
  e.struck ||
  [e.remark && signalIn(e.remark, desk.month), e.status && statusIn(e.status, desk.month)].some(
    (s) => s && s.signal === 'cancelled',
  )

const twice = (desk: Desk, copy: Entry, first: Entry, how: string, more: Why = {}) =>
  ask(desk, {
    id: `duplicate:${copy.key}`,
    kind: 'duplicate',
    entries: [copy],
    options: ['out', 'in'],
    suggest: 'out',
    why: { twin: first.key, amount: worth(copy), party: who(copy), how, ...more },
    apply: leaveOut('duplicate'),
  })

/** Somebody else has written the invoice, or has it in the list. */
const BILLED =
  /rechnung|invoice|faktur|berechnet|billed|abgerechnet|gebucht|booked|enthalten|included|gemeldet|reported/

/** Two units have the same invoice in their lists. It counts in one of them. */
function whose(desk: Desk, entries: Entry[], id: string) {
  const [mine, other] = entries
  // "Already billed by Nord, N-204" leaves it to Nord. "Ordered in the web shop, W-204" does not.
  const theirs = BILLED.test(fold(mine.remark)) && !!other.id && bare(mine.remark).includes(bare(other.id))
  const [a, b] = theirs ? [other.unit, mine.unit] : [mine.unit, other.unit]
  ask(desk, {
    id: `unit:${other.key}`,
    kind: 'unit',
    entries,
    options: [a, b],
    suggest: a,
    why: { id, amount: worth(other), party: who(other) || who(mine), a, b },
    apply: (answer, entry, now) => (entry.unit === answer ? undefined : { cause: 'duplicate', change: -now }),
  })
}

/** The number of an invoice, ours or the supplier's, with the same amount in two places. */
function sameNumber(desk: Desk, parts: Part[], asks: boolean) {
  const shape = (id: string) => id.replace(/\d+/g, '0')
  // S-1187 belongs to the file full of S numbers. That only works where most numbers look the same.
  const usual = new Map(
    parts.map((p) => {
      const ids = p.entries.filter((e) => e.id && !e.covers).map((e) => shape(e.id))
      const [best] = [...Map.groupBy(ids, (s) => s)].sort((a, b) => b[1].length - a[1].length)
      return [
        `${p.table.book.file}|${p.table.sheet.name}`,
        best && best[1].length > ids.length * 0.6 ? best[0] : undefined,
      ]
    }),
  )
  const isHome = (e: Entry) => shape(e.id) === usual.get(`${e.file}|${e.sheet}`)
  // Two lines of one invoice are about different things. Where hardly any number comes twice, a second day or another
  // way to write the number gives the copy away.
  const single = new Set(
    parts
      .filter((p) => {
        const ids = p.entries.filter((e) => e.id && !e.covers).map((e) => bare(e.id))
        return ids.length > 9 && ids.length - new Set(ids).size < ids.length * 0.1
      })
      .map((p) => `${p.table.book.file}|${p.table.sheet.name}`),
  )
  const isLine = (o: Entry, e: Entry) =>
    o.file === e.file &&
    o.sheet === e.sheet &&
    (o.row === e.row ||
      (!alikeIn(o, e, ['line', 'group', 'item', 'article']) &&
        !(single.has(`${e.file}|${e.sheet}`) && (o.date !== e.date || o.id !== e.id))))

  const seen = new Map<string, Entry[]>()
  // Paid twice and paid back once is paid once.
  const all = doubtful(
    parts.flatMap((p) => p.entries),
    'duplicate',
  ).filter((e) => e.written)
  const back = all.filter((e) => worth(e) < 0 && e.id)
  const undone = (e: Entry) =>
    back.some((o, i) => bare(o.id) === bare(e.id) && worth(o) === -worth(e) && !!back.splice(i, 1))
  for (const e of all) {
    if (isOut(desk, e)) continue
    const numbers = [...new Set([bare(e.id), bare(e.ref)])].filter((n) => n.length > 2 && /\d/.test(n))
    const first = numbers
      .flatMap((n) => seen.get(n) ?? [])
      .find((o) => !isSettled(o) && Math.abs(worth(o) - worth(e)) <= 1 && !isLine(o, e))
    if (!first) {
      for (const n of numbers) seen.set(n, [...(seen.get(n) ?? []), e])
      continue
    }
    if (first.unit === e.unit) {
      if (undone(e)) continue
      if (alikeIn(first, e, ['date'])) drop(e, 'duplicate', { twin: first.key, id: e.id })
      else if (asks) twice(desk, e, first, 'number', { id: e.id })
    } else if (isShare(first.remark) || isShare(e.remark)) continue
    else if (bare(first.id) === bare(e.id) && isHome(first) !== isHome(e)) {
      const [mine, copy] = isHome(first) ? [first, e] : [e, first]
      drop(copy, 'duplicate', { twin: mine.key, id: e.id })
      for (const n of numbers) seen.set(n, [...(seen.get(n) ?? []), mine])
    } else if (asks) whose(desk, [first, e], numbers.find((n) => seen.has(n)) === bare(e.id) ? e.id : e.ref || e.id)
  }
}

/** One invoice number with two amounts: somebody corrected the invoice and left the old row in the list. */
function twoAmounts(desk: Desk, part: Part) {
  const rows = doubtful(part.entries, 'duplicate').filter(
    (e) => e.written && bare(e.id).length > 2 && /\d/.test(e.id) && !isOut(desk, e),
  )
  const again = [...Map.groupBy(rows, (e) => bare(e.id)).values()].filter((list) => list.length > 1)
  // Where many numbers come twice, the rows are the lines of invoices.
  if (rows.length < 4 || again.length > Math.max(1, rows.length * 0.1)) return
  for (const [a, b, more] of again) {
    if (
      more ||
      worth(a) === worth(b) ||
      worth(a) * worth(b) < 0 ||
      nameKey(a.party) !== nameKey(b.party) ||
      !alikeIn(a, b, ['line', 'group', 'item', 'article'])
    )
      continue
    const corrected = [b, a].find((e) =>
      /\b(?:korr\w*|berichtigt\w*|corr\w*|neue?r? (?:rechnung|betrag)|new (?:invoice|amount)|final|endgueltig)\b/.test(
        fold(e.remark),
      ),
    )
    // "Compressor" and "Start-up" are two lines of one invoice.
    if (!corrected && fold(a.remark) !== fold(b.remark)) continue
    const right = corrected ?? b
    const other = right === a ? b : a
    ask(desk, {
      id: `amounts:${b.key}`,
      kind: 'amounts',
      entries: [a, b],
      options: [right.key, other.key, 'both'],
      suggest: right.key,
      why: { id: a.id, party: who(a), right: worth(right), other: worth(other), remark: right.remark },
      apply: (answer, e, now) =>
        answer === 'both' || answer === e.key ? undefined : { cause: 'duplicate', change: -now },
    })
  }
}

/**
 * The same customer, day and amount under two numbers are mostly two orders, so that is only said. If one
 * number is the other with a slip, 4471 and 4417, somebody has to look.
 */
function twoNumbers(desk: Desk, part: Part) {
  const rows = doubtful(part.entries, 'duplicate').filter(
    (e) => e.written && e.date && who(e) && bare(e.id).length > 2 && /\d/.test(e.id) && !isOut(desk, e),
  )
  const often = Map.groupBy(rows, worth)
  const signs = (e: Entry) => [...bare(e.id)].sort().join('')
  for (const [a, b, more] of Map.groupBy(rows, (e) => [e.date, nameKey(who(e)), worth(e)].join('|')).values()) {
    if (
      !b ||
      more ||
      bare(a.id) === bare(b.id) ||
      often.get(worth(a))!.length > 2 ||
      !alikeIn(a, b, ['line', 'group', 'item', 'article'])
    )
      continue
    const slip =
      signs(a) === signs(b) || (bare(a.id).length !== bare(b.id).length && edits(bare(a.id), bare(b.id)) === 1)
    if (slip) twice(desk, b, a, 'slip', { id: b.id, other: a.id })
    else desk.notes.push({ kind: 'twin', file: part.table.book.file, entries: [a, b], why: { a: a.id, b: b.id } })
  }
}

/** Without invoice numbers, equal rows prove nothing on their own. A whole block pasted twice does. */
function sameEverything(desk: Desk, part: Part) {
  const undated = doubtful(part.entries, 'duplicate').filter((e) => e.written && who(e))
  if (undated.every((e) => !e.id && !e.date)) {
    // One row for every customer, and one of them is there twice with the same amount.
    const names = [...Map.groupBy(undated, (e) => nameKey(who(e))).values()].filter((list) => list.length > 1)
    if (
      undated.length > 4 &&
      names.length === 1 &&
      names[0].length === 2 &&
      worth(names[0][0]) === worth(names[0][1]) &&
      alikeIn(names[0][0], names[0][1], ['group', 'item', 'article'])
    )
      twice(desk, names[0][1], names[0][0], 'name')
    return
  }
  const plain = doubtful(part.entries, 'duplicate').filter((e) => e.written && !e.id && e.date && !isOut(desk, e))
  const sign = (e: Entry) => [e.date, fold(e.party), fold(e.group), fold(e.item), e.quantity, worth(e)].join('|')
  const at = new Map<string, Entry>()
  const pairs: [Entry, Entry][] = []
  for (const e of plain) {
    const first = at.get(sign(e))
    if (first) pairs.push([first, e])
    else at.set(sign(e), e)
  }
  for (const [first, copy] of pairs) {
    const block = pairs.some(([a, b]) => Math.abs(a.row - first.row) === 1 && b.row - copy.row === a.row - first.row)
    if (block) drop(copy, 'duplicate', { twin: first.key })
    else twice(desk, copy, first, 'row')
  }
}

/**
 * "TM-4471" and "Boiler service, inv TM 4471": one invoice paid twice, or by two units, with its number written in two
 * ways.
 */
function sameMention(desk: Desk) {
  const numbers = (e: Entry) =>
    new Set(`${e.id} ${e.ref} ${e.remark} ${e.item}`.match(/\d{3,}/g)?.filter((n) => !/^(19|20)\d\d$/.test(n)))
  const rows = doubtful(
    desk.now.flatMap((p) => p.entries),
    'duplicate',
  ).filter(
    (e) =>
      e.written &&
      !isOut(desk, e) &&
      !desk.questions.some((q) => (q.kind === 'duplicate' || q.kind === 'unit') && q.entries.includes(e)),
  )
  const count = new Map<string, number>()
  for (const e of rows) for (const n of numbers(e)) count.set(n, (count.get(n) ?? 0) + 1)
  for (const same of Map.groupBy(
    rows.filter((e) => e.party),
    (e) => `${nameKey(e.party)}|${worth(e)}`,
  ).values()) {
    same.slice(1).forEach((copy, i) => {
      const first = same[i]
      const shared = [...numbers(first)].find((n) => numbers(copy).has(n) && count.get(n) === 2)
      // Two lines of one invoice carry the same number on purpose, and so do two different numbers with a common part.
      if (
        !shared ||
        isShare(first.remark) ||
        isShare(copy.remark) ||
        bare(first.id) === bare(copy.id) ||
        (bare(first.id).length > shared.length + 4 && bare(copy.id).length > shared.length + 4)
      )
        return
      if (first.unit === copy.unit) twice(desk, copy, first, 'mention', { number: shared })
      else whose(desk, [first, copy], shared)
    })
  }
}

/**
 * "incl. in-house fair (3 pcs)", and the fair has a file of its own: these pieces are in both. If their
 * number fits, that is proven. "Together with Kassel" says who did the work, and nothing about the amount.
 */
function included(desk: Desk) {
  const words = ({ table }: Part) =>
    fold(`${table.title} ${table.sheet.name} ${table.book.file}`)
      .split(' ')
      .filter((word) => word.length > 4)
  for (const part of desk.now) {
    const own = words(part)
    for (const e of doubtful(part.entries, 'duplicate').filter(
      (e) => e.written && /\b(?:inkl\w*|incl\w*|einschl\w*|enthaelt|enthalten|contains?)\b/.test(fold(e.remark)),
    )) {
      const said = fold(e.remark)
        .split(' ')
        .filter((word) => !own.includes(word))
      const count = Number(/(\d+)\s*(?:st|stk|stck|stueck|stück|pcs?|pieces|x)\b/i.exec(e.remark)?.[1])
      for (const other of desk.now.filter(
        (p) => p.table !== part.table && words(p).some((word) => said.includes(word)),
      )) {
        const twins = doubtful(other.entries, 'duplicate').filter(
          (o) => o.written && who(o) && (nameKey(who(o)) === nameKey(who(e)) || alike(who(o), who(e))),
        )
        if (!twins.length) continue
        const why = { twin: e.key, how: 'included', remark: e.remark, party: who(e), amount: sumOf(twins) }
        if (count && twins.reduce((s, o) => s + (o.quantity ?? NaN), 0) === count)
          for (const o of twins) drop(o, 'duplicate', why)
        else
          ask(desk, {
            id: `duplicate:${twins[0].key}`,
            kind: 'duplicate',
            entries: twins,
            options: ['out', 'in'],
            suggest: 'out',
            why,
            apply: leaveOut('duplicate'),
          })
      }
    }
  }
}

// ---- the right month -------------------------------------------------------------------------------------

export function otherMonths(desk: Desk) {
  /** Bookings between two months: one date says this month, the other one does not. */
  const between = new Map<Entry, { invoice: string; delivery: string; title: string }>()
  for (const part of desk.now) {
    const list = open(part.entries)
    const serial = (e: Entry) => Number(/\d+$/.exec(e.id)?.[0] ?? NaN)
    const second = part.table.columns.find((c) => c.role === 'delivery')?.title ?? ''
    // Nobody mistypes a year that has a column of its own. Those rows are there to compare.
    const typed = !part.table.columns.some((c) => c.role === 'date' && c.year !== undefined)
    list.forEach((e, i) => {
      const booked = e.date ? e.date.slice(0, 7) : desk.month
      const byRule = signalIn(e.remark, booked)
      // A day inside this month is no delivery in another one, whatever it is about.
      const byModel =
        !byRule && readingOf(desk.hints, e.remark)?.signal === 'cutoff'
          ? (monthNamed(e.remark, booked) ?? (namesDay(e.remark) ? undefined : shiftMonth(booked, 1)))
          : undefined
      // "Rent for March, not invoiced until 1 April": the day is just outside, and the words say this month.
      const named =
        booked !== desk.month &&
        distance(booked, desk.month) === 1 &&
        !byRule?.to &&
        isAbout(`${e.item} · ${e.remark}`, desk.month)
      const done =
        e.delivery?.slice(0, 7) ?? (byRule?.signal === 'cutoff' ? byRule.month : named ? desk.month : byModel) ?? booked
      if (booked === desk.month && done === desk.month) return
      if (booked === desk.month || done === desk.month)
        return void between.set(e, { invoice: booked, delivery: done, title: e.delivery ? second : '' })
      // Invoice numbers run in order. If this one stands between two of this month, the date has a slip.
      const [prev, next] = [list[i - 1], list[i + 1]]
      const inside =
        prev?.date?.startsWith(desk.month) &&
        next?.date?.startsWith(desk.month) &&
        serial(prev) < serial(e) &&
        serial(e) < serial(next)
      const slip = typed && (e.date!.slice(5, 7) === desk.month.slice(5, 7) || distance(booked, desk.month) > 11)
      if (!inside && !slip) return drop(e, 'month', { date: e.date!, month: booked })
      const id = `month:${e.key}`
      ask(desk, {
        id,
        kind: 'month',
        entries: [e],
        options: ['in', 'out'],
        suggest: 'in',
        why: { date: e.date!, id: e.id, party: who(e), amount: worth(e) },
        apply: leaveOut('month'),
      })
      if (desk.answers[id] !== 'out') [e.slip, e.date] = [e.date, sameDay(e.date!, desk.month)]
    })
  }
  // The day a cost was posted decides in the books. Between invoice and delivery, somebody has to choose.
  const isPosted = (title: string) => /post|buch/.test(fold(title))
  // "Rented 16 to 30 September, invoice not written until 1 October": the sender has put it into this month and says
  // why.
  const isLate = (e: Entry) => !e.delivery && between.get(e)!.delivery === desk.month
  for (const [id, entries] of Map.groupBy([...between.keys()], (e) =>
    isPosted(between.get(e)!.title) ? 'posting' : isLate(e) ? `late:${e.key}` : 'cutoff',
  )) {
    const [first] = entries
    // A sale counts once the goods are delivered. What belongs to a month that is already closed counts now.
    const late = id === 'cutoff' && entries.some((e) => between.get(e)!.delivery < desk.month)
    ask(desk, {
      id,
      kind: 'cutoff',
      entries,
      options: ['invoice', 'delivery'],
      suggest: late ? 'invoice' : 'delivery',
      from: entries.every((e) => !e.delivery && !signalIn(e.remark, desk.month)) ? 'model' : 'rule',
      why: {
        count: entries.length,
        amount: sumOf(entries),
        party: who(first),
        remark: first.remark,
        date: first.date ?? '',
        other: first.delivery ?? '',
        unit: first.unit,
        ...(id === 'posting' && { posted: between.get(first)!.title }),
      },
      apply: (answer, e, now) => {
        const month = between.get(e)![answer === 'invoice' ? 'invoice' : 'delivery']
        return month === desk.month ? undefined : { cause: 'cutoff', change: -now, why: { month } }
      },
    })
  }
}

/** "AB-4471" between RE-4470 and RE-4472 is the confirmation of an order and no invoice. "AN" is a quote. */
const PAPERS: [string, RegExp][] = [
  ['order', /^(?:ab|auf|so|oc|ls|dn)$/],
  ['draft', /^(?:an|ang|kv|qu|quo)$/],
  ['proforma', /^pf$/],
]
function paperOf(part: Part): (e: Entry) => string | undefined {
  const letters = (e: Entry) => /^[a-z]+/.exec(fold(e.id))?.[0] ?? ''
  const rows = part.entries.filter((e) => !e.covers && e.id)
  const mostly = rows.filter((e) => /^(?:re|rg|rn|r|ar|fa|inv|in|i)$/.test(letters(e))).length > rows.length * 0.6
  return (e) => (mostly ? PAPERS.find(([, words]) => words.test(letters(e)))?.[0] : undefined)
}

// ---- what somebody wrote about it ---------------------------------------------------------------------------

export function statusAndRemarks(desk: Desk) {
  const all = [...everything(desk.now), ...everything(desk.before)]
  /** Several bookings with the same doubt are one question. */
  const groups = new Map<string, { kind: Question['kind']; entries: Entry[]; from: Set<Question['from']>; why: Why }>()
  const spans = new Map<Entry, { from: string; to: string }>()
  const group = (id: string, kind: Question['kind'], e: Entry, from: Question['from'], why: Why) => {
    if (!groups.has(id)) groups.set(id, { kind, entries: [], from: new Set(), why })
    groups.get(id)!.entries.push(e)
    groups.get(id)!.from.add(from)
  }
  const replacing = all.filter((o) => signalIn(o.remark, desk.month)?.signal === 'replaces')
  const numbered = Map.groupBy(
    all.filter((e) => bare(e.id).length > 3 && /\d/.test(e.id)),
    (e) => bare(e.id),
  )
  /** Another booking whose number stands in a note, best the one with the same amount. */
  const mentioned = (e: Entry) => {
    const found = e.remark
      .split(/[\s,;:()]+/)
      .flatMap((word) => numbered.get(bare(word)) ?? [])
      .filter((o) => o !== e)
    return found.find((o) => worth(o) === worth(e)) ?? found[0]
  }
  /** "Ordered in the web shop, W-70343", and the web shop has W-70343 with the same amount. */
  const shared = new Map<string, [Entry, Entry][]>()
  // A cancelled invoice whose counter-booking is in the files, too, is already zero.
  const answered = (e: Entry) =>
    all.some((o) => o !== e && worth(o) === -worth(e) && nameKey(o.party) === nameKey(e.party))

  /** "Niederlassung Süd" buys from "Nord": the customer is another part of the same company. */
  const inside = new Set([...desk.now, ...desk.before].map((p) => unitKey(p.unit)).filter(Boolean))
  /** A list of open items has the payments, too, with a minus. The invoice was the sale. */
  const isPayment = (e: Entry) =>
    desk.measure === 'revenue' &&
    worth(e) < 0 &&
    e.status
      .split(' · ')
      .some((s) => /^(?:zahlung(?:seingang)?|einzahlung|payment(?: received)?|receipt)$/.test(fold(s)))
  const isInsider = (e: Entry) =>
    /^(?:region|niederlassung|filiale|zweigstelle|standort|werk|lager|branch|store|warehouse|plant)\b/.test(
      fold(e.party),
    ) &&
    unitKey(e.party) !== unitKey(e.unit) &&
    inside.has(unitKey(e.party))

  /** Vouchers that do not count this month did not count last month either. */
  const last: [string, Entry][] = []
  /** Where things are rented out, everything comes back. That is no return of something that was sold. */
  const rents =
    desk.measure === 'revenue' &&
    desk.now.some(({ table }) =>
      /miet|verleih|\brent(?:al|als|ed)?\b|\bhire\b/.test(
        fold([table.title, table.sheet.name, table.book.file, ...table.columns.map((c) => c.title)].join(' ')),
      ),
    )
  const codes = unitCodes([...desk.before, ...desk.now])

  for (const part of [...desk.now, ...desk.before]) {
    const isNow = part.month === desk.month
    const paper = desk.measure === 'revenue' ? paperOf(part) : () => undefined
    const asked = credits(desk, part)
    const waiting = desk.measure === 'revenue' && isNow ? invoicing(open(part.entries).map((e) => e.status)) : undefined
    for (const e of open(part.entries)) {
      if (e.written === undefined || !worth(e)) continue
      const why: Why = {
        remark: e.remark || e.item || e.status || e.party,
        party: who(e),
        amount: worth(e),
        id: e.id,
        unit: e.unit,
      }
      // "Prüfung, Umsatz steht Kassel zu" can stand in the text of the booking, too.
      const note = signalIn(e.item, desk.month)?.signal === 'move' ? `${e.item} · ${e.remark}` : e.remark
      const status = statusIn(e.status, desk.month)
      if (status?.signal === 'cancelled') {
        if (!answered(e)) drop(e, 'cancelled', why)
        continue
      }
      const said = isInsider(e)
        ? { signal: 'excluded' as const, topic: 'internal' }
        : isPayment(e)
          ? { signal: 'excluded' as const, topic: 'payment' }
          : (saidBy(e, desk.month) ?? (paper(e) ? { signal: 'excluded' as const, topic: paper(e) } : undefined))
      // Of last month only what is certain is corrected. Nobody asks about it any more.
      if (!isNow) {
        if (said?.signal === 'excluded') last.push([`counts:${unitKey(e.unit)}|${said.topic}`, e])
        continue
      }
      if (said?.topic && said.topic === paper(e)) why.remark = e.id
      const byStatus = !said || said.signal === 'none' ? status : undefined
      const signal: Signal | undefined = byStatus?.signal ?? said?.signal ?? readingOf(desk.hints, e.remark)?.signal
      const from = byStatus || said ? 'rule' : 'model'
      const single = (kind: Question['kind'], options: string[], apply: Question['apply'], more: Why = {}) =>
        ask(desk, {
          id: `${kind}:${e.key}`,
          kind,
          entries: [e],
          options,
          suggest: options[0],
          from,
          why: { ...why, ...more },
          apply,
        })
      const replaced = replacing.some((o) => o !== e && !!e.id && bare(o.remark).includes(bare(e.id)))
      const other = e.remark ? mentioned(e) : undefined
      // "Machine from Fulda, please book it there": the note names another unit and asks for something.
      const target =
        signal === 'move' || ((!signal || signal === 'none') && REQUEST.test(fold(e.remark)))
          ? unitNamed(desk, note, e.unit, codes)
          : undefined

      if (desk.questions.some((q) => q.kind === 'unit' && q.entries.includes(e))) continue
      const twin =
        other &&
        !isSettled(other) &&
        other.unit !== e.unit &&
        worth(other) === worth(e) &&
        worth(e) > 0 &&
        desk.now.some((p) => p.entries.includes(other))
      if (twin && !isShare(e.remark)) {
        const key = `${e.unit}|${bare(other.id)}`
        shared.set(key, [...(shared.get(key) ?? []), [e, other]])
      } else if (waiting?.has(e.status)) {
        group(`counts:${unitKey(e.unit)}|order`, 'counts', e, 'rule', { ...why, topic: 'order', remark: e.status })
      } else if (signal === 'replaces') {
        const old = all.find((o) => o !== e && bare(o.id).length > 2 && bare(e.remark).includes(bare(o.id)))
        if (old && !isSettled(old)) drop(old, 'cancelled', { ...why, by: e.id, id: old.id })
      } else if (e.struck || signal === 'cancelled') {
        if (answered(e)) continue
        // The note is certain if it is short, or if the booking that takes its place is there.
        const instead =
          other && !isOut(desk, other)
            ? other
            : all.find(
                (o) => o !== e && !!e.id && bare(o.id) === bare(e.id) && worth(o) === worth(e) && !isOut(desk, o),
              )
        const certain =
          signal === 'cancelled' && from === 'rule' && (e.struck || !!instead || fold(e.remark).split(' ').length <= 3)
        if (certain || replaced)
          drop(e, 'cancelled', { ...why, ...(instead && instead.id !== e.id && { by: instead.id }) })
        else single('cancelled', ['out', 'in'], leaveOut('cancelled'), e.struck ? { struck: 1 } : {})
      } else if (
        other &&
        other.unit !== e.unit &&
        worth(e) > 0 &&
        worth(other) > 0 &&
        BILLED.test(fold(e.remark)) &&
        desk.now.some((p) => p.entries.includes(other))
      ) {
        single('duplicate', ['out', 'in'], leaveOut('duplicate'), {
          how: 'elsewhere',
          twin: other.key,
          other: other.id,
          b: other.unit,
        })
      } else if (signal === 'excluded') {
        // A voucher is no sale until somebody redeems it, but a gift for the staff is a cost.
        const topic = byStatus?.topic ?? said?.topic ?? 'draft'
        if (topic !== (desk.measure === 'cost' ? 'voucher' : 'private'))
          group(`counts:${unitKey(e.unit)}|${topic}`, 'counts', e, from, { ...why, topic })
      } else if (signal === 'period') {
        spans.set(e, { from: said!.month!, to: said!.to! })
        group('period', 'period', e, from, { ...why, ...spans.get(e) })
      } else if (signal === 'returned' && isReturnOf(e.remark, e.id)) {
        // This row is the return itself. If the files have what it takes back, that is proven.
        const sold = [...numbered]
          .filter(([id]) => id !== bare(e.id) && bare(e.remark).includes(id))
          .flatMap(([, list]) => list)
        if (worth(e) < 0) continue
        if (sold.some((o) => nameKey(o.party) === nameKey(e.party)) && sumOf(sold) >= worth(e))
          correct(e, 'sign', -worth(e), { status: e.remark })
        else single('sign', ['minus', 'plus'], turn)
      } else if (signal === 'returned') {
        if (worth(e) > 0 && !answered(e) && !(rents && !/gutschr|gutgeschr|credit/.test(fold(e.remark))))
          group('returned', 'returned', e, from, why)
      } else if (signal === 'credit') {
        // Nobody is asked twice about one row, or a credit note could be turned around and back.
        if (worth(e) > 0 && !byStatus && !asked.includes(e)) single('sign', ['minus', 'plus'], turn)
      } else if (signal === 'duplicate') {
        if (answered(e)) continue
        const twin = all.find(
          (o) => o !== e && !isSettled(o) && worth(o) === worth(e) && nameKey(o.party) === nameKey(e.party),
        )
        if (twin) drop(e, 'duplicate', { ...why, twin: twin.key })
        else single('remark', ['out', 'in'], leaveOut('remark'))
      } else if (signal === 'move' || target) {
        // "Recharged to R&D, please count there", and R&D has it in its list already.
        const inside = (parts: Part[], amount: number) =>
          !!target &&
          !!amount &&
          everything(parts).find((o) => o !== e && unitKey(o.unit) === unitKey(target) && worth(o) === amount)
        const there = inside(desk.now, worth(e))
        if (there) {
          single('duplicate', ['out', 'in'], leaveOut('duplicate'), {
            how: 'elsewhere',
            twin: there.key,
            other: there.id,
            b: there.unit,
          })
          const last = everything(desk.before).find((o) => o.file === e.file && o.sheet === e.sheet && o.row === e.row)
          if (last && inside(desk.before, worth(last))) follow(desk, `duplicate:${e.key}`, [last])
        } else if (target)
          single(
            'move',
            [target, e.unit],
            (answer, entry) => (answer === entry.unit ? undefined : { cause: 'moved', change: 0, unit: answer }),
            {
              target,
              remark: note.split(' · ').find((part) => signalIn(part, desk.month)?.signal === 'move') ?? why.remark,
            },
          )
        else single('remark', ['in', 'out'], leaveOut('remark'))
      } else if (signal === 'wrong') {
        const right = amountIn(e.remark, e.written)
        single(
          'remark',
          right ? ['note', 'in', 'out'] : ['in', 'out'],
          (answer, _, now) =>
            answer === 'in' ? undefined : { cause: 'remark', change: (answer === 'note' ? cents(right!) : 0) - now },
          right ? { right: cents(right) } : {},
        )
      }
    }
  }
  for (const pairs of shared.values()) whose(desk, pairs.flat(), pairs[0][1].id)
  for (const [id, { kind, entries, from, why }] of groups) {
    ask(desk, {
      id,
      kind,
      entries,
      options: ['out', 'in'],
      suggest: 'out',
      from: from.has('rule') ? 'rule' : 'model',
      why: { ...why, count: entries.length, amount: sumOf(entries) },
      apply:
        kind === 'returned'
          ? leaveOut('returned')
          : (answer, e, now) =>
              answer === 'out'
                ? {
                    cause: kind === 'counts' ? 'excluded' : 'period',
                    change: -now,
                    why: spans.get(e) ?? { topic: why.topic },
                  }
                : undefined,
    })
  }
  for (const [id, e] of last) follow(desk, id, [e])
}

/**
 * Credit notes need a minus. If others in the same file have one, this one has lost it. Returns the rows it had to ask
 * about.
 */
function credits(desk: Desk, part: Part): Entry[] {
  const titled = [part.table.sheet.name, ...part.table.title.split('\n')].some(isReturn)
  // "Return of the dosing unit" from a haulier is a journey, and nobody gives money back.
  const back = (e: Entry) =>
    [e.item, e.group, e.section].some(
      (text) => isCredit(text) || (isReturn(text) && !isTransport(`${e.group} ${e.party}`)),
    )
  const list = open(part.entries).filter(
    (e) => titled || statusIn(e.status, desk.month)?.signal === 'credit' || (e.quantity ?? 0) < 0 || back(e),
  )
  const habit = list.some((e) => worth(e) < 0)
  const surely = (e: Entry) =>
    titled || statusIn(e.status, desk.month)?.signal === 'credit' || [e.item, e.group, e.section].some(isCredit)
  for (const e of list)
    if (worth(e) > 0 && ((e.quantity ?? 0) < 0 || (habit && surely(e))))
      correct(e, 'sign', -worth(e), { status: e.status || e.item })
  const unsure = list.filter((e) => worth(e) > 0)
  if (!unsure.length) return []
  const code = unsure[0].status.split(' · ').find((piece) => statusIn(piece, desk.month)?.signal === 'credit')
  const id = `sign:${unitKey(part.unit || part.table.book.file)}`
  if (part.month === desk.month)
    ask(desk, {
      id,
      kind: 'sign',
      entries: unsure,
      options: ['minus', 'plus'],
      suggest: 'minus',
      why: {
        count: unsure.length,
        amount: sumOf(unsure),
        unit: part.unit,
        status: code || (titled ? part.table.sheet.name : unsure[0].item || unsure[0].group || unsure[0].section),
      },
      apply: turn,
    })
  else follow(desk, id, unsure)
  return unsure
}

const REQUEST = new RegExp(
  '\\b(?:bitte|please|gehoert|belongs|falsch\\w*|wrong|statt|instead|dort|dorthin|there|umbuch\\w*|umgebucht|' +
    'zuordnen|zurechnen|verbuchen|eigentlich|actually|sollte|should)\\b',
)

/** "Please move to 4400 R&D": the unit a note names, by the number of its cost centre or by its name. */
function unitNamed(desk: Desk, note: string, own: string, codes: Map<string, string>): string | undefined {
  const numbers: string[] = note.match(/\b\d{3,6}\b/g) ?? []
  const words = ` ${unitKey(note)} `
  const titles = (p: Part) => `${p.table.title} ${p.table.sheet.name} ${p.table.book.file}`
  const coded = numbers
    .map((n) => codes.get(n) ?? desk.now.find((p) => p.unit && titles(p).includes(n))?.unit)
    .find(Boolean)
  const units = [...new Set(desk.now.flatMap((p) => p.entries.map((e) => e.unit)))].filter(
    (name) => name && name !== own,
  )
  // "It" is a word in most sentences, and "IT" is a department.
  const isNamed = (name: string) => words.includes(` ${unitKey(name)} `) && (name.length > 2 || note.includes(name))
  return units.find((name) => unitKey(name) === unitKey(coded ?? '')) ?? units.find(isNamed)
}
