// Looks for everything that is wrong or unclear, from whole tables down to single cells, and back up
// to the totals. The order matters: what one check has settled, the next one leaves alone.

import { checkAmounts, currencies, inFile, shorter, written } from './amounts.ts'
import { duplicates, otherMonths, statusAndRemarks } from './bookings.ts'
import { ask, type Desk, doubtful, drop, isSettled, leaveOut, open, sumOf } from './desk.ts'
import { newer, overlap, type Part } from './sort.ts'
import { RATES } from './columns.ts'
import { type Entry, type Note, type Why, worth } from './types.ts'
import { cents, fold, near } from './values.ts'
import { unitKey } from './words.ts'

export function check(desk: Desk) {
  olderCopies(desk)
  checkAmounts(desk)
  overviews(desk)
  duplicates(desk)
  otherMonths(desk)
  statusAndRemarks(desk)
  for (const part of desk.now) {
    hiddenRows(desk, part)
    totals(desk, part)
  }
  currencies(desk)
  summaries(desk)
  gaps(desk)
}

/** The days two files were saved on, if they differ. */
const saved = (old: Part, fresh: Part): Why => {
  const [was, is] = [old, fresh].map((p) => p.table.book.modified?.slice(0, 10) ?? '')
  return was && is && was < is ? { was, is } : {}
}

// ---- whole tables ------------------------------------------------------------------------------------

function olderCopies(desk: Desk) {
  desk.now.forEach((a, i) =>
    desk.now.slice(i + 1).forEach((b) => {
      if (!a.unit || a.unit !== b.unit || a.table === b.table || overlap(a, b) < 0.5) return
      const age = newer(a, b)
      const same = open(a.entries).length === open(b.entries).length && overlap(a, b) === 1
      // "Export (1).csv" is the second download of "Export.csv".
      const isCopy = (p: Part) => /\(\d+\)\.\w+$|\b(?:kopie|copy)\b/i.test(p.table.book.file)
      const [fresh, old] = (same && isCopy(a) !== isCopy(b) ? isCopy(b) : age >= 0) ? [a, b] : [b, a]
      const name = (p: Part) => (a.table.book === b.table.book ? p.table.sheet.name : p.table.book.file)
      const row = (e: Entry) => `${fold(e.id)}|${fold(e.party)}|${e.written}`
      const known = new Set(old.entries.map(row))
      const why = {
        newer: name(fresh),
        older: name(old),
        added: open(fresh.entries).filter((e) => !known.has(row(e))).length,
        ...saved(old, fresh),
      }
      const equal = !why.added && open(fresh.entries).length === open(old.entries).length
      if (equal) for (const e of open(old.entries)) drop(e, 'version', { ...why, equal: 1 })
      else if (Math.abs(age) >= 2) for (const e of open(old.entries)) drop(e, 'version', why)
      else {
        ask(desk, {
          id: `version:${unitKey(a.unit)}`,
          kind: 'version',
          entries: [...open(a.entries), ...open(b.entries)],
          options: [name(fresh), name(old)],
          suggest: name(fresh),
          why: { ...why, unit: a.unit },
          apply: (answer, e, now) =>
            (e.file === fresh.table.book.file && e.sheet === fresh.table.sheet.name) === (answer === name(fresh))
              ? undefined
              : { cause: 'version', change: -now },
        })
      }
    }),
  )
}

/**
 * "Kiel 500, Husum 430", and in the same file a sheet for Kiel and one for Husum: an overview, even if one of its
 * figures is from last week.
 */
function overviews(desk: Desk) {
  for (const part of desk.now) {
    const rows = doubtful(part.entries, 'summary').filter((e) => e.written)
    const others = desk.now.filter(
      (o) => o.table !== part.table && o.table.book === part.table.book && open(o.entries).length > 1,
    )
    const sheets = rows.map((e) =>
      others.find((o) =>
        [o.table.sheet.name, o.unit].some(
          (name) => name && [e.unit, e.party, e.item, e.group].some((said) => said && unitKey(said) === unitKey(name)),
        ),
      ),
    )
    if (rows.length < 2 || new Set(sheets).size < rows.length || !sheets.every((s) => !!s)) continue
    const sums = sheets.map((s) => sumOf(open(s.entries)))
    const old = rows.filter((e, i) => Math.abs(worth(e) - sums[i]) > 100)
    if (old.length === rows.length) continue
    for (const e of old)
      desk.notes.push({
        kind: 'old_figure',
        file: e.file,
        entries: [e],
        why: { name: sheets[rows.indexOf(e)]!.table.sheet.name, stated: worth(e), sum: sums[rows.indexOf(e)] },
      })
    for (const e of doubtful(part.entries, 'summary')) drop(e, 'summary')
  }
}

/** A sheet or file that only repeats what the others add up to. */
function summaries(desk: Desk) {
  const alive = desk.now
    .map((part) => ({ part, entries: doubtful(part.entries, 'summary') }))
    .filter((p) => p.entries.length)
  // "=Kiel!C30": an overview takes its numbers from the other sheets, whatever they add up to.
  for (const { part, entries } of alive) {
    const { sheet, book } = part.table
    const sheets = new Set(
      alive
        .filter((o) => o.part.table.book === book && o.part.table !== part.table)
        .map((o) => o.part.table.sheet.name),
    )
    const taken = entries.filter((e) =>
      sheets.has(
        /^=?\+?(?:'([^']+)'|([^'!+*/()-]+))!\$?[A-Z]{1,3}\$?\d+$/
          .exec(sheet.rows[e.row]?.[e.column]?.formula ?? '')
          ?.slice(1)
          .find(Boolean) ?? '',
      ),
    )
    if (taken.length && taken.length >= entries.filter((e) => e.written).length * 0.7)
      for (const e of entries) drop(e, 'summary')
  }
  // The same total twice, for one region or in one file: the table with fewer details is the summary.
  const details = (list: Entry[]) => list.length + list.filter((e) => e.id || e.date).length
  for (const { part, entries } of alive) {
    const sum = sumOf(entries)
    if (
      sum &&
      alive.some(
        (o) =>
          o.part.table !== part.table &&
          (o.part.unit === part.unit || o.part.table.book === part.table.book) &&
          sumOf(open(o.entries)) === sum &&
          details(o.entries) > details(entries),
      ) &&
      !entries.some((e) => e.id)
    )
      for (const e of entries) drop(e, 'summary')
  }
  for (const { part, entries } of alive) {
    const others = alive.filter((o) => o.part !== part)
    if (others.length < 2 || entries.length < 2) continue
    // An amount in thousands is only as exact as its last digit.
    const room = (e: Entry) =>
      Math.max(
        100,
        (Math.abs(worth(e) / (e.written || 1)) / 10 ** (String(e.written).split('.')[1]?.length ?? 0)) * 0.51,
      )
    const stated = (o: Part) => o.entries.filter((t) => t.covers?.length && t.written).map((t) => cents(t.written!))
    const repeats = (e: Entry) =>
      others.some(
        (o) =>
          (o.entries.length > 1 ||
            [e.unit, e.party, e.item].some((name) => name && unitKey(name) === unitKey(o.part.unit))) &&
          [sumOf(o.entries), cents(written(o.entries)), ...stated(o.part)].some(
            (s) => Math.abs(s - worth(e)) <= (worth(e) === cents(e.written!) ? 100 : room(e)),
          ),
      )
    const repeated = entries.filter((e) => worth(e) && repeats(e))
    if (repeated.length >= 2 && repeated.length >= entries.length * 0.5) for (const e of entries) drop(e, 'summary')
  }
  // Nobody needs the amount that is missing in an overview.
  desk.questions = desk.questions.filter((q) => q.kind !== 'broken' || !q.entries.every(isSettled))
}

/** Invoice 4418 is missing between 4417 and 4419. Was it cancelled, or has somebody forgotten it? */
function gaps(desk: Desk) {
  const known = new Set(
    [...desk.now, ...desk.before].flatMap((p) => p.entries.flatMap((e) => [fold(e.id), fold(e.ref)])),
  )
  for (const part of desk.now) {
    const rows = part.entries.filter((e) => !e.covers && /\d{3,}$/.test(e.id))
    const [[prefix, same] = ['', []]] = [...Map.groupBy(rows, (e) => e.id.replace(/\d+$/, ''))].sort(
      (a, b) => b[1].length - a[1].length,
    )
    const inOrder = [...new Map(same.map((e) => [Number(/\d+$/.exec(e.id)![0]), e]))].sort(([a], [b]) => a - b)
    const holes = inOrder.flatMap(([n, e], i) =>
      i && n - inOrder[i - 1][0] === 2 ? [{ number: n - 1, between: [inOrder[i - 1][1], e] }] : [],
    )
    const jumps = inOrder.filter(([n], i) => i && n - inOrder[i - 1][0] > 2).length
    // Only where the numbers run without a gap otherwise.
    if (jumps || !holes.length || holes.length > inOrder.length * 0.1) continue
    for (const { number, between } of holes) {
      const id = prefix + String(number).padStart(/\d+$/.exec(between[0].id)![0].length, '0')
      if (!known.has(fold(id)))
        desk.notes.push({ kind: 'gap', file: part.table.book.file, entries: between, why: { id, unit: part.unit } })
    }
  }
}

// ---- the totals a file brings along ----------------------------------------------------------------------

/** How a total in a file comes about, if one of the usual ways leads to it. */
function explain(
  sum: Entry,
): { by: 'rows' | 'text' | 'hidden' | 'corrected' | 'later' | 'tax'; list: Entry[] } | undefined {
  const all = sum.covers!
  const visible = all.filter((e) => !e.hidden)
  const room = 0.02 + all.length * 0.006
  const makes = (list: Entry[], value: (e: Entry) => number, factor = 1) =>
    near(list.reduce((s, e) => s + value(e), 0) * factor, sum.written!, room)
  const plain = (e: Entry) => written([e])
  const summed = (e: Entry) => e.naive / 100
  const right = (e: Entry) => (isSettled(e) && e.steps[0]?.cause !== 'version' ? 0 : inFile(e))
  if (makes(all, plain)) return { by: 'rows', list: all }
  if (makes(visible, plain)) return { by: 'hidden', list: visible }
  if (makes(all, summed)) return { by: 'text', list: all }
  if (makes(all, right) || makes(all, inFile)) return { by: 'corrected', list: all }
  if (makes(visible, summed) || makes(visible, right) || makes(visible, inFile)) return { by: 'hidden', list: visible }
  // Somebody added rows at the end and did not touch the total, or it only closes the last block.
  for (const list of [
    ...shorter(all),
    ...shorter(visible),
    ...shorter([...all].reverse()).map((l) => [...l].reverse()),
  ])
    if (makes(list, plain) || makes(list, inFile)) return { by: 'later', list }
  return RATES.some((rate) => makes(all, plain, 1 + rate) || makes(all, inFile, 1 + rate))
    ? { by: 'tax', list: all }
    : undefined
}

function hiddenRows(desk: Desk, part: Part) {
  const hidden = open(part.entries).filter((e) => e.hidden && e.written)
  if (!hidden.length) return
  // SUBTOTAL leaves out what a filter hides, whether somebody wanted that or has forgotten the filter.
  const isBlind = (t: Entry) =>
    /SUBTOTAL|AGGREGATE|TEILERGEBNIS/i.test(part.table.sheet.rows[t.row]?.[t.column]?.formula ?? '')
  const sum = part.entries.find(
    (t) =>
      t.covers?.includes(hidden[0]) &&
      t.written !== undefined &&
      explain(t) &&
      !(isBlind(t) && !explain(t)!.list.includes(hidden[0])),
  )
  if (sum && !part.table.sheet.hidden) {
    // The person who made the file has counted them, or not.
    if (explain(sum)!.list.includes(hidden[0]))
      desk.notes.push({
        kind: 'hidden_counts',
        file: sum.file,
        entries: hidden,
        why: { total: cents(sum.written!), unit: part.unit },
      })
    else for (const e of hidden) drop(e, 'hidden', { proof: 'total', total: cents(sum.written!) })
    return
  }
  ask(desk, {
    id: `hidden:${unitKey(part.unit || part.table.sheet.name)}`,
    kind: 'hidden',
    entries: hidden,
    options: ['in', 'out'],
    suggest: 'in',
    why: {
      count: hidden.length,
      amount: sumOf(hidden),
      unit: part.unit,
      sheet: part.table.sheet.hidden ? part.table.sheet.name : '',
    },
    apply: leaveOut('hidden'),
  })
}

/** Compares the totals a file brings along with what its rows really add up to. */
function totals(desk: Desk, part: Part) {
  for (const sum of part.entries.filter(
    (e) => e.covers?.length && e.written !== undefined && e.steps[0]?.cause === 'total',
  )) {
    const covered = sum.covers!
    const found = explain(sum)
    const note = (kind: Note['kind'], why: Why = {}) =>
      desk.notes.push({
        kind,
        file: sum.file,
        entries: [sum],
        why: { total: cents(sum.written!), rows: covered.length, ...why },
      })
    if (found) note(found.by === 'rows' ? 'sum_right' : 'sum_explained', found.by === 'rows' ? {} : { by: found.by })
    else if (open(covered).length && covered.every((e) => e.written !== undefined || inFile(e))) {
      const rows = cents(covered.reduce((s, e) => s + inFile(e), 0))
      const lone = covered.find((e) => near(inFile(e), rows / 100 - sum.written!))
      ask(desk, {
        id: `sum:${sum.key}`,
        kind: 'sum',
        entries: [sum],
        options: ['rows', 'total'],
        suggest: 'rows',
        why: {
          stated: cents(sum.written!),
          rows,
          gap: cents(sum.written!) - rows,
          unit: part.unit,
          ...(lone && { row: lone.key }),
        },
        apply: (answer) => (answer === 'total' ? { cause: 'sum', change: cents(sum.written!) - rows } : undefined),
      })
    }
  }
}
