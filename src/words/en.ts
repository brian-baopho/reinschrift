// Everything the app says in English. German has the same shape, so nothing can be missing.

import type { Reading } from '../engine/desk.ts'
import { type Line, type Report, sum } from '../engine/close.ts'
import { bestSpelling, nameKey } from '../engine/names.ts'
import { type Gap, openOnes, otherwise, reach, type shifted, tell } from '../engine/story.ts'
import type { Cause, Entry, Note, Question, Why } from '../engine/types.ts'
import type { Formats } from './format.ts'

const FEW = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
const CURRENCY: Record<string, string> = { CHF: 'Swiss francs', USD: 'US dollars', GBP: 'British pounds', EUR: 'euros' }

/** Every reason for a correction in a word or two. */
const CAUSES: Record<Cause, string> = {
  text: 'Amounts stored as text',
  broken: 'Missing amount',
  total: 'Total row',
  summary: 'Overview',
  version: 'Older version',
  stale: 'Last month again',
  scale: 'Other unit',
  typo: 'Typing error',
  duplicate: 'Listed twice',
  month: 'Other month',
  cancelled: 'Cancelled',
  gross: 'With VAT',
  sign: 'Minus missing',
  currency: 'Foreign currency',
  hidden: 'Hidden rows',
  credited: 'Credit note for last month',
  carried: 'Moved from last month',
  cutoff: 'Between two months',
  period: 'For later months',
  returned: 'Returned goods',
  excluded: 'Not counted',
  remark: 'Note',
  moved: 'Moved',
  sum: 'Total counts, rows do not',
  odd: 'To be checked',
  hand: 'Left out by hand',
}

/** A question in words: what is open, what the files say, and what each answer means. */
export interface Asked {
  title: string
  evidence: string
  options: Record<string, { label: string; effect?: string }>
  /** For answers that are typed in: euros, or euros per franc. */
  unit?: string
}

/** The headline in pieces: numbers go in between, in the Excel file as formulas. */
export interface Headline {
  /** There is no total yet. */
  none: string
  /** Around the total. */
  total: [string, string]
  /** Nothing has changed. */
  level: string
  /** Before the per cent, and after them: below, above. */
  change: [string, string, string]
}

/** A name from the rows, the way the report writes it. */
export const named = (r: Report, name: string) =>
  r.parties.find((p) => p.members.includes(name))?.name ?? bestSpelling([name])

/** Currencies that Excel's SUM adds up as if they were the one of the report. */
export const foreign = (r: Report) => [
  ...new Set(
    r.lines
      .filter((l) => l.cause === 'currency')
      .flatMap((l) => l.entries.map((e) => String(e.steps.find((s) => s.cause === 'currency')!.why?.currency))),
  ),
]

/** What an explanation needs to know about a line: how many cells, from whom, and the proof. */
export const facts = (line: Pick<Line, 'cause' | 'entries'>) => {
  const why: Why = line.entries[0]?.steps.find((s) => s.cause === line.cause)?.why ?? {}
  return {
    n: line.entries.length,
    first: line.entries[0],
    why,
    units: [...new Set(line.entries.map((e) => e.unit).filter(Boolean))],
  }
}

/** For the sample: names the reader's language has a word for, and what the senders are. */
export interface Sample {
  names?: Record<string, string>
  regions?: boolean
}

export const en = (f: Formats, sample: Sample = {}) => {
  const unit = (name: string) => sample.names?.[name] ?? name
  const [unitWord, units] = sample.regions ? ['region', 'regions'] : ['area', 'areas']
  /** "West region": nobody outside the company knows what "West" alone is. */
  const area = (names: string[]) =>
    !sample.regions
      ? f.list(names.map(unit))
      : names.length > 1
        ? `regions ${f.list(names.map(unit))}`
        : `${unit(names[0])} region`
  const theArea = (names: string[]) => `${sample.regions ? 'the ' : ''}${area(names)}`
  const few = (n: number) => FEW[n] ?? f.count(n)
  const Few = (n: number) => big(few(n))
  const some = (n: number, one: string, many = `${one}s`) =>
    n === 1 ? `${/^[aeiou]/.test(one) ? 'an' : 'a'} ${one}` : `${few(n)} ${many}`
  const row = (e: Entry) => (e.id ? 'invoice' : 'row')
  const quote = (text: string | number) => `“${text}”`
  const kinds = (r: Report) => ({
    customer: r.measure === 'cost' ? 'supplier' : 'customer',
    supplier: 'supplier',
    group: r.measure === 'cost' ? 'cost type' : 'product group',
    item: 'item',
  })
  const party = (r: Report, many = false) => kinds(r)[r.partner] + (many ? 's' : '')
  const big = (text: string) => text.replace(/^./, (c) => c.toUpperCase())
  const small = (text: string) => text.replace(/^./, (c) => c.toLowerCase())
  /** "9 × 128.70 plus 85.00" */
  const times = (why: Why) =>
    `${f.number(Number(why.quantity))} × ${f.amount(Math.round(Number(why.price) * 100))}${why.extra ? ` ${Number(why.extra) > 0 ? 'plus' : 'less'} ${f.amount(Math.round(Math.abs(Number(why.extra)) * 100))}` : ''}`
  const span = (why: Why) => `${f.monthName(String(why.from))} to ${f.month(String(why.to))}`
  /** Money that may not count, by the word a rule found. */
  const topic = (name: string | number, n: number, r: Report) => {
    const sales: Record<string, string[]> = { asset: ['sale of an asset', 'sales of assets'], vat: ['VAT refund'] }
    const [one, many] = (r.measure === 'cost' ? undefined : sales[name]) ??
      {
        proforma: ['pro forma invoice'],
        draft: ['draft'],
        consignment: ['delivery on consignment', 'deliveries on consignment'],
        voucher: ['gift voucher'],
        prepayment: ['payment in advance', 'payments in advance'],
        payment: ['payment from a customer', 'payments from customers'],
        transfer: ['transfer within the company', 'transfers within the company'],
        trial: ['test entry', 'test entries'],
        internal: ['booking within the company', 'bookings within the company'],
        deposit: ['deposit'],
        loan: ['loan payment'],
        private: ['private expense'],
        asset: ['investment'],
        vat: ['VAT payment'],
        pending: ['unpaid order'],
        order: ['order without an invoice', 'orders without an invoice'],
      }[name] ?? ['booking']
    return some(n, one, many)
  }

  /** "November now includes the West region": its file came after that month's report. */
  const late = (r: Report, money = f.money) => {
    const list = tell(r).late
    if (!list.length) return ''
    const amount = money(
      list.reduce((s, u) => s + u.before!, 0),
      r.currency,
    )
    return `${f.monthName(r.previous)} now includes ${theArea(list.map((u) => u.name))} with ${amount}. ${list.length === 1 ? 'That file' : 'Those files'} came late.`
  }

  return {
    f,
    unit,
    /** What the senders of the files are: regions, or just parts of a company. */
    senders: (sample.regions ? 'region' : 'area') as 'region' | 'area',
    few,
    quote,
    /** What to call a name in the rows, whatever the report counts. */
    partner: (kind: Report['partner'], r: Report) => big(kinds(r)[kind]),
    language: 'Deutsch',
    desk: 'The files on the desk',
    title: 'Reinschrift: from messy Excel files to a finished monthly report',
    description:
      'Drop the Excel files of a month. Reinschrift finds what is wrong, asks only when the files leave something open, and writes the report. Every number leads back to its cells.',

    opening: {
      claim: (month: string, grew: number) =>
        `Excel says sales ${grew > 0 ? 'grew' : 'fell'} in ${f.monthName(month)}.`,
      twist: 'They fell.',
      what: 'Reinschrift reads the messy Excel files of a month, finds what is wrong and writes the finished report.',
      asks: 'It asks only when the files leave something open.',
      sum: (files: number) => `Excel’s SUM over the ${few(files)} files, as if all of it were in euros`,
      start: 'Find the mistakes',
      own: 'or use your own files',
      fiction: 'The files belong to Karo & Linie GmbH, a stationery wholesaler that does not exist.',
    },

    label: {
      name: 'Made by',
      study: 'Class',
      studies: 'Studies',
      seeks: 'Looking for',
      job: 'Werkstudent role in',
      field: 'reporting, controlling',
      by: 'by',
      short: 'M.Sc. student at FAU, seeks a\nWerkstudent role in reporting\nor controlling',
      more: 'About me',
      close: 'Close',
      github: 'GitHub',
      linkedin: 'LinkedIn',
      cv: 'CV',
      start: 'From',
      hours: 'Hours per week',
    },

    run: {
      title: 'Corrections',
      hint: 'Click a line to see its cells.',
      naive: (files: number, r: Report) =>
        `${files === 1 ? 'Excel’s SUM over the column' : `Excel’s SUM over all ${few(files)} files`}${foreign(r).length ? `, with ${f.list(foreign(r))} counted as ${r.currency}` : ''}`,
      skip: 'Skip',
      again: 'Watch again',
      show: (n: number) => (n === 1 ? 'Show the cell' : `Show the ${f.count(n)} cells`),
    },

    /** One line of the calculation: who, and what is wrong there. */
    line: (l: Pick<Line, 'cause' | 'entries'>, r: Report): string => {
      const { n, first, why } = facts(l)
      const twin = why.twin ? r.entries.find((e) => e.key === why.twin) : undefined
      const amounts = some(n, 'amount')
      switch (l.cause) {
        case 'text':
          return `${n === 1 ? 'one amount is' : `${few(n)} amounts are`} stored as text, so SUM skips ${n === 1 ? 'it' : 'them'}.`
        case 'broken':
          return n > 1
            ? `${amounts} were missing.`
            : why.proof === 'product'
              ? `${why.said ? `the cell says ${quote(why.said)}` : 'the cell is empty'}. Quantity times price gives the amount.`
              : why.proof === 'total'
                ? `${why.said ? `the cell says ${quote(why.said)}` : 'the cell is empty'}. The total of the file gives the amount.`
                : 'the missing amount was filled in.'
        case 'total':
          return n > 1
            ? `${few(n)} rows are totals of the rows above them.`
            : `${why.label ? `row ${first.row + 1}, ${quote(why.label)},` : `row ${first.row + 1}`} is the total of the ${few(Number(why.rows))} rows ${first.covers?.[0] && first.covers[0].row > first.row ? 'below' : 'above'} it.`
        case 'summary':
          return 'this overview only repeats the other tables.'
        case 'version':
          return why.equal
            ? 'the same list arrived twice and counts once.'
            : why.was
              ? `the list of ${f.short(String(why.was))} was replaced on ${f.short(String(why.is))}.`
              : 'two versions arrived, and the older one does not count.'
        case 'stale':
          return `these are the numbers of ${f.monthName(r.previous)} again.`
        case 'scale':
          return `the amounts are written in ${Number(why.factor) < 1 ? 'cents' : 'thousands'}.`
        case 'typo':
          return n > 1
            ? `${amounts} have a slip.`
            : why.proof === 'typed'
              ? `${why.quantity ? times(why) : 'the row'} makes ${f.amount(Math.round(Number(why.right) * 100))}, not ${f.amount(Math.round(Number(why.written) * 100))}. Somebody typed over the formula.`
              : why.proof === 'copy'
                ? `${why.quantity ? times(why) : 'the row'} makes ${f.amount(Math.round(Number(why.right) * 100))}, not ${f.amount(Math.round(Number(why.written) * 100))}, and the other copy of the list has it right.`
                : why.proof === 'total'
                  ? `the total of the file only works out with ${f.amount(Math.round(Number(why.right) * 100))}, not with ${f.amount(Math.round(Number(why.written) * 100))}.`
                  : why.quantity
                    ? `${times(why)} is ${f.amount(Math.round(Number(why.right) * 100))}, not ${f.amount(Math.round(Number(why.written) * 100))}.`
                    : why.right
                      ? `the other columns of the row give ${f.amount(Math.round(Number(why.right) * 100))}, not ${f.amount(Math.round(Number(why.written) * 100))}.`
                      : 'the decimal point had slipped.'
        case 'duplicate':
          return why.month
            ? `${n > 1 ? `${few(n)} invoices were` : `invoice ${first.id} was`} already in the files of ${f.monthName(String(why.month))}.`
            : n > 1
              ? `${few(n)} rows are in the list twice.`
              : twin && twin.unit !== first.unit
                ? `${first.id || 'this row'} already counts for ${unit(twin.unit)}.`
                : first.id
                  ? `invoice ${first.id} is in the list twice.`
                  : `row ${first.row + 1} repeats another row.`
        case 'month':
          return `${some(n, row(first))} ${n === 1 ? 'is' : 'are'} from ${why.month && l.entries.every((e) => e.date?.slice(0, 7) === why.month) ? f.monthName(String(why.month)) : n === 1 ? 'another month' : 'other months'}.`
        case 'cancelled':
          return n === 1 && why.by
            ? `${why.id || 'this booking'} is cancelled, ${why.by} replaces it.`
            : `${some(n, 'booking')} ${n === 1 ? 'is' : 'are'} cancelled.`
        case 'gross':
          return `the amounts include ${why.rate ? `${f.number(Number(why.rate))}% ` : ''}VAT. The report counts net.`
        case 'sign':
          return why.side
            ? `${amounts} ${n === 1 ? 'is' : 'are'} on the ${why.side} side and ${n === 1 ? 'is' : 'are'} subtracted.`
            : why.all
              ? `this list writes ${r.measure === 'cost' ? 'costs' : 'sales'} with a minus.`
              : `${some(n, 'credit note')} ${n === 1 ? 'is' : 'are'} written without a minus.`
        case 'currency':
          return `${n === 1 ? 'one amount is' : `${few(n)} amounts are`} in ${why.currency}, converted ${n === 1 ? '' : 'row by row '}at ${f.number(Number(why.rate))}.`
        case 'hidden':
          return `${n === 1 ? 'a hidden row does' : `${few(n)} hidden rows do`} not count.`
        case 'credited':
          return `this credit note is for ${why.id}. ${f.monthName(String(why.month))} already left that sale out.`
        case 'carried':
          return Number(why.months) > 1
            ? `${why.id || 'one amount'} from ${f.monthName(String(why.month))} counts in equal parts over ${few(Number(why.months))} months.`
            : `${why.id || 'one amount'} was moved here from ${f.monthName(String(why.month))}.`
        case 'cutoff':
          return r.measure === 'cost'
            ? `${n === 1 ? 'one booking belongs' : `${few(n)} bookings belong`} to another month.`
            : `${n === 1 ? 'one delivery falls' : `${few(n)} deliveries fall`} into another month.`
        case 'period':
          return n === 1 ? `one invoice is for ${span(why)}.` : `${few(n)} invoices are for later months.`
        case 'excluded':
          return `${topic(why.topic, n, r)} ${n === 1 ? 'does' : 'do'} not count.`
        case 'moved':
          return `${some(n, 'booking')} ${n === 1 ? 'was' : 'were'} moved.`
        case 'returned':
          return r.measure === 'cost'
            ? `the goods went back, so ${n === 1 ? 'the cost does' : `${few(n)} costs do`} not count.`
            : `the goods came back, so ${n === 1 ? 'the sale does' : `${few(n)} sales do`} not count.`
        case 'remark':
          return `the note says ${quote(first.remark)}.`
        case 'sum':
          return 'the total in the file counts, not its rows.'
        case 'odd':
          return `left out until somebody has checked ${n === 1 ? 'it' : 'them'}.`
        case 'hand':
          return `${n === 1 ? 'one amount was' : `${few(n)} amounts were`} left out by hand.`
      }
    },

    result: {
      /** Without a total nobody can say what depends on it. */
      open: (n: number, grey?: boolean) =>
        `${n === 1 ? 'One question is' : `${Few(n)} questions are`} open${grey === undefined ? '' : grey ? ', so the grey digits may still change' : ', but the total stays the same'}.`,
      /** What the open questions can still make of it. */
      reach: (r: Report) => {
        const { totals, shares } = reach(r) ?? {}
        return totals
          ? `It can be anything from ${(shares ?? totals).map((v) => (shares ? signed(f, v) : f.money(v, r.currency))).join(' to ')}.`
          : ''
      },
      done: (missing: string[]) =>
        missing.length
          ? `No open questions. The numbers stay provisional until ${theArea(missing)} ${missing.length === 1 ? 'reports' : 'report'}.`
          : 'No open questions.',
      unknown: 'Without an exchange rate there is no total yet.',
      range: (low: string, high: string) => `Between ${low} and ${high}`,
      versus: (right: number, previous: string) => `${signed(f, right)} against ${f.monthName(previous)}.`,
      /** Why some are left out: no file this month, or no numbers from the month before. */
      without: (missing: string[], fresh: string[], previous: string) =>
        [
          missing.length &&
            `${big(theArea(missing))} ${missing.length === 1 ? 'is' : 'are'} still missing and left out of both months.`,
          fresh.length &&
            `${big(theArea(fresh))} ${fresh.length === 1 ? 'has' : 'have'} no numbers for ${f.monthName(previous)} and ${fresh.length === 1 ? 'is' : 'are'} left out here.`,
        ]
          .filter(Boolean)
          .join(' '),
      single: 'Added up without mistakes.',
    },

    ask: (q: Question, r: Report): Asked => {
      const { why } = q
      const who = why.party ? named(r, String(why.party)) : ''
      const now = f.monthName(r.month)
      const many = q.entries.length > 1
      const cost = r.measure === 'cost'
      switch (q.kind) {
        case 'cutoff': {
          const other = why.posted ? 'posting' : 'delivery'
          return {
            title: 'Which date decides the month?',
            evidence: many
              ? `${Few(q.entries.length)} bookings have an invoice date in one month and ${why.posted ? 'a posting date' : 'a delivery'} in another.`
              : `The invoice ${cost ? 'from' : 'for'} ${who} is dated ${f.day(String(why.date))}, but ${why.other ? `${why.posted ? 'was posted' : 'was delivered'} on ${f.day(String(why.other))}` : `the note says ${quote(why.remark)}`}.${why.posted ? '' : q.suggest === 'invoice' ? ' The month of the delivery is already closed.' : cost ? ' In accounting, costs belong to the month of the delivery.' : ' In accounting, a sale counts when the goods are delivered.'}`,
            options: {
              invoice: {
                label: 'The invoice date',
                effect: many
                  ? 'they count in the month of the invoice'
                  : `it counts in ${f.monthName(String(why.date).slice(0, 7))}`,
              },
              delivery: {
                label: `The ${other} date`,
                effect: many
                  ? `they count in the month of ${other}`
                  : why.other
                    ? `it counts in ${f.monthName(String(why.other).slice(0, 7))}`
                    : `it counts in the month of ${other}`,
              },
            },
          }
        }
        case 'counts': {
          const text = (
            {
              proforma: [
                `Does a pro forma invoice count as a ${cost ? 'cost' : 'sale'}?`,
                'not until the real invoice arrives',
              ],
              draft: ['Does a draft count?', 'not until it is final'],
              consignment: [
                cost ? 'Do goods on consignment count as a cost?' : 'Do goods on consignment count as sold?',
                cost ? 'not until they are used' : 'not until the shop sells them',
              ],
              payment: ['Does a payment lower the sales?', 'the sale is the invoice it pays'],
              voucher: ['Does selling a gift voucher count as a sale?', 'not until somebody redeems it'],
              prepayment: [
                `Does a payment in advance count as a ${cost ? 'cost' : 'sale'}?`,
                'not until the final invoice',
              ],
              transfer: [
                `Does a transfer within the company count as a ${cost ? 'cost' : 'sale'}?`,
                'the money only changes the account',
              ],
              trial: [
                many ? 'Do these test entries count?' : 'Does this test entry count?',
                many ? 'leave them out' : 'leave it out',
              ],
              internal: [
                cost
                  ? 'Does a charge between two parts of the company count as a cost?'
                  : 'Does a sale to another part of the company count?',
                'the money stays in the company',
              ],
              deposit: [
                cost ? 'Does a deposit count as a cost?' : 'Does a deposit count as a sale?',
                'it will be paid back',
              ],
              loan: [
                cost ? 'Does paying back a loan count as a cost?' : 'Does a loan count as a sale?',
                'the money is only borrowed',
              ],
              private: ['Does a private expense count as a cost?', 'it is not the company’s'],
              asset: [
                cost ? 'Does an investment count as a cost?' : 'Does selling an asset count as a sale?',
                cost ? 'it is written off over the years' : 'it is not what the company sells',
              ],
              vat: [
                cost ? 'Does a VAT payment count as a cost?' : 'Does a VAT refund count as a sale?',
                'VAT only passes through',
              ],
              pending: ['Does an order count before it is paid?', 'not until the money arrives'],
              order: ['Does an order count before there is an invoice?', 'not until it is invoiced'],
            } as Record<string, string[]>
          )[why.topic]
          return {
            title: text[0],
            evidence: `${many ? `${Few(q.entries.length)} rows, together ${f.amount(Number(why.amount))}` : [who, f.amount(Number(why.amount))].filter(Boolean).join(', ')}${many || nameKey(String(why.remark)) !== nameKey(who) ? `: ${quote(why.remark)}` : ''}`,
            options: { out: { label: 'No', effect: text[1] }, in: { label: 'Yes', effect: `count it in ${now}` } },
          }
        }
        case 'period':
          return {
            title: many ? 'Do invoices for later months count now?' : 'Does an invoice for later months count now?',
            evidence: many
              ? `${Few(q.entries.length)} invoices, together ${f.amount(Number(why.amount))}, are for months after ${now}.`
              : `${who}, ${f.amount(Number(why.amount))}: ${quote(why.remark)}`,
            options: {
              out: {
                label: 'No',
                effect: many ? 'they count in the months they are for' : `it counts from ${span(why)}`,
              },
              in: { label: 'Yes', effect: `all of it in ${now}` },
            },
          }
        case 'move':
          return {
            title: `Where does this ${cost ? 'cost' : 'sale'} belong?`,
            evidence: `${who}, ${f.amount(Number(why.amount))}: ${quote(why.remark)}`,
            options: Object.fromEntries(
              q.options.map((o) => [
                o,
                { label: unit(o), effect: o === why.target ? 'as the note asks' : 'as in the file' },
              ]),
            ),
          }
        case 'renamed':
          return {
            title: `Is ${unit(String(why.b))} the new name of ${unit(String(why.a))}?`,
            evidence: `${unit(String(why.a))} was in the figures for ${f.monthName(r.previous)} and is missing now. ${unit(String(why.b))} is new.`,
            options: {
              yes: { label: 'Yes', effect: 'compare the two' },
              no: { label: 'No', effect: `${unit(String(why.a))} is still missing` },
            },
          }
        case 'sender':
          return {
            title: `Who sent ${why.file}?`,
            evidence: `It adds up to ${f.amount(Number(why.amount))}, and there is no name in it. ${f.list(q.options.slice(0, -1).map(unit))} ${q.options.length > 2 ? 'are' : 'is'} still missing.`,
            options: Object.fromEntries(
              q.options.map((o) => [
                o,
                o === 'new'
                  ? { label: 'Somebody new', effect: 'no month before to compare with' }
                  : { label: unit(o), effect: `${f.amount(Number(why[`last ${o}`]))} in ${f.monthName(r.previous)}` },
              ]),
            ),
          }
        case 'returned':
          return {
            title: 'Does a sale count if the goods are returned?',
            evidence: `${who}, ${unit(String(why.unit))}: ${quote(why.remark)}`,
            options: {
              out: { label: 'No', effect: 'leave it out' },
              in: { label: 'Yes', effect: 'until the credit note arrives' },
            },
          }
        case 'same':
          return {
            title: `Are these the same ${party(r)}?`,
            evidence: `${quote(why.b)} with ${f.amount(Number(why.amountB))}${why.how === 'initials' || why.how === 'cut' ? ' looks like a short form of ' : ' and '}${quote(why.a)} with ${f.amount(Number(why.amountA))}.`,
            options: {
              yes: {
                label: `The same ${party(r)}`,
                effect: `${f.amount(Number(why.amountA) + Number(why.amountB))} together`,
              },
              no: { label: `Two ${party(r, true)}`, effect: 'keep them apart' },
            },
          }
        case 'names':
          return {
            title: 'Do these names mean the same?',
            evidence: `Every office has its own words: ${some(Number(why.names), 'name')} for ${some(Number(why.groups), party(r))}.`,
            options: {
              yes: { label: 'Yes', effect: 'count them together' },
              no: { label: 'No', effect: 'keep all of them apart' },
            },
          }
        case 'version':
          return {
            title: `Which file from ${unit(String(why.unit))} is the right one?`,
            evidence: 'Both hold mostly the same rows, and nothing says which one is newer.',
            options: Object.fromEntries(q.options.map((o) => [o, { label: o }])),
          }
        case 'duplicate':
          return {
            title: 'Is this in the files twice by mistake?',
            evidence: `${who}, ${f.amount(Number(why.amount))}: ${why.how === 'number' ? `${why.id} is there twice, with two dates` : why.how === 'mention' ? `the number ${why.number} is there twice, written in two ways` : why.how === 'slip' ? `${why.other} and ${why.id} have the same day and the same amount, and their numbers almost match` : why.how === 'name' ? `two rows with the same ${party(r)} and the same amount` : why.how === 'elsewhere' ? `the note says ${quote(why.remark)}, and ${why.other || 'the same amount'} is in the list of ${unit(String(why.b))}` : why.how === 'included' ? `it is in two lists, and a note in one of them says ${quote(why.remark)}` : 'the same date, the same amount, no invoice number'}.`,
            options: {
              out: { label: 'Yes', effect: 'count it once' },
              in: { label: 'No', effect: 'count both' },
            },
          }
        case 'typo':
          return {
            title: 'Which amount is right?',
            evidence: why.months
              ? `${who}: in the other ${few(Number(why.months))} months it is about ${f.amount(Number(why.other))}.`
              : why.usual
                ? `${who}: the price is ${f.amount(Math.round(Number(why.price) * 100))} here and ${f.amount(Math.round(Number(why.usual) * 100))} in ${why.where ? 'the other lists' : 'all other rows'}.`
                : why.quantity
                  ? `${who}: ${times(why)} does not make ${f.amount(Number(why.written))}. Either the amount or the quantity has a slip.`
                  : why.note
                    ? `${who}: the text says ${quote(why.note)}.`
                    : why.proof === 'columns'
                      ? `${who}: the other columns of the row give another amount.`
                      : why.how === 'places'
                        ? `${who}: the cell holds ${f.number(Number(why.said))}. Money has no third decimal place, so this is probably a whole number of thousands.`
                        : why.how === 'small'
                          ? `${who}: this is far less than anything else in the list, and ${f.monthName(r.previous)} had ${f.amount(Number(why.last))}.`
                          : `${who}: this amount is far above everything else in the list.`,
            options: {
              as_is: {
                label: f.amount(Number(why.written)),
                effect: why.quantity ? 'as in the file, the quantity is wrong' : 'as in the file',
              },
              other: {
                label: f.amount(Number(why.other)),
                effect: why.usual
                  ? 'with the usual price'
                  : why.quantity
                    ? 'quantity times price'
                    : why.proof === 'columns'
                      ? 'from the other columns'
                      : why.how
                        ? 'a thousand times as much'
                        : 'the decimal point slipped',
              },
            },
          }
        case 'cancelled':
          return {
            title: 'Is this booking cancelled?',
            evidence: why.struck
              ? `${who}, ${f.amount(Number(why.amount))}: the row is crossed out.`
              : `${who}, ${f.amount(Number(why.amount))}: ${quote(why.remark)}`,
            options: { out: { label: 'Yes', effect: 'it does not count' }, in: { label: 'No', effect: 'it counts' } },
          }
        case 'sign':
          return {
            title:
              q.entries.length > 1
                ? 'Should these credit notes be subtracted?'
                : 'Should this credit note be subtracted?',
            evidence: `${unit(String(why.unit))}: ${quote(why.status || why.remark || '')}, but ${many ? 'the amounts have' : 'the amount has'} no minus.`,
            options: {
              minus: { label: 'Yes', effect: many ? 'subtract them' : 'subtract it' },
              plus: { label: 'No', effect: many ? 'add them' : 'add it' },
            },
          }
        case 'month':
          return {
            title: `Which month does ${why.id || 'this booking'} belong to?`,
            evidence: `${who}, ${why.id || f.amount(Number(why.amount))}, is dated ${f.date(String(why.date))}. The rows around it are from ${now}.`,
            options: {
              in: { label: f.month(r.month), effect: 'the date has a typing error' },
              out: { label: f.month(String(why.date).slice(0, 7)), effect: 'it does not count here' },
            },
          }
        case 'hidden':
          return {
            title: Number(why.count) === 1 ? 'Does the hidden row count?' : 'Do the hidden rows count?',
            evidence: `${unit(String(why.unit))}: ${some(Number(why.count), 'row')} ${Number(why.count) === 1 ? 'is' : 'are'} hidden, worth ${f.money(Number(why.amount), r.currency)}.`,
            options: { in: { label: 'Yes', effect: 'count' }, out: { label: 'No', effect: 'leave out' } },
          }
        case 'remark':
          return why.right
            ? {
                title: 'Which amount is right?',
                evidence: `${who}: ${quote(why.remark)}`,
                options: {
                  note: { label: f.amount(Number(why.right)), effect: 'from the note' },
                  in: { label: f.amount(Number(why.amount)), effect: 'from the cell' },
                  out: { label: 'Neither', effect: 'leave it out' },
                },
              }
            : {
                title: 'Does this amount count?',
                evidence: `${who}, ${f.amount(Number(why.amount))}: ${quote(why.remark)}`,
                options: { in: { label: 'Yes' }, out: { label: 'No' } },
              }
        case 'broken':
          return {
            title: 'Which amount belongs here?',
            evidence: `${who || unit(String(why.unit))}: ${why.said ? `the cell says ${quote(why.said)}` : 'the cell is empty'}${why.right ? `, and the note says ${quote(why.remark)}` : ''}.`,
            options: {
              out: { label: 'None', effect: 'leave it out' },
              note: { label: f.amount(Number(why.right)), effect: 'from the note' },
            },
            unit: `${{ 1000: 'thousand ', 1e6: 'million ' }[Number(why.factor)] ?? ''}${why.currency}`,
          }
        case 'rate':
          return {
            title: `Which exchange rate applies to ${why.currency}?`,
            evidence: `${why.file} is written in ${CURRENCY[why.currency] ?? why.currency}, and no file names a rate.`,
            options: {},
            unit: String(why.to),
          }
        case 'stale':
          return {
            title: `Are these really the numbers of ${unit(String(why.unit))} for ${now}?`,
            evidence: `All ${few(q.entries.length)} amounts are the same as in ${f.monthName(r.previous)}, to the cent. Together ${f.amount(Number(why.amount))}.`,
            options: {
              out: { label: 'No', effect: `${unit(String(why.unit))} is still missing` },
              in: { label: 'Yes', effect: 'count them' },
            },
          }
        case 'amounts':
          return {
            title: `Invoice ${why.id} is there twice. Which amount is right?`,
            evidence: `${who}: ${f.amount(Number(why.other))} and ${f.amount(Number(why.right))}${why.remark ? `, with the note ${quote(why.remark)}` : ''}.`,
            options: {
              [q.options[0]]: { label: f.amount(Number(why.right)) },
              [q.options[1]]: { label: f.amount(Number(why.other)) },
              both: { label: 'Both', effect: 'they belong to one invoice' },
            },
          }
        case 'scale':
          return {
            title: `Are the amounts from ${unit(String(why.unit))} in ${Number(why.factor) < 1 ? 'cents' : 'thousands'}?`,
            evidence: `They add up to ${f.amount(Number(why.sum))}. ${why.high ? `The other ${units} have between ${f.amount(Number(why.low))} and ${f.amount(Number(why.high))}.` : `Last month it was ${f.amount(Number(why.usual))}.`}`,
            options: {
              [q.options[0]]: { label: Number(why.factor) < 1 ? 'In cents' : 'In thousands' },
              1: { label: 'As written' },
            },
          }
        case 'gross':
          return {
            title: 'How much VAT is in these amounts?',
            evidence: `${unit(String(why.unit))}: ${quote(why.column ?? why.remark)}. The report counts net.`,
            options: { '0.19': { label: '19%' }, '0.07': { label: '7%' }, 0: { label: 'None' } },
          }
        case 'sum':
          return {
            title: 'Which one is right, the rows or the total?',
            evidence: `The rows from ${unit(String(why.unit))} add up to ${f.amount(Number(why.rows))}, but the file says ${f.amount(Number(why.stated))}.`,
            options: {
              rows: { label: 'The rows', effect: f.amount(Number(why.rows)) },
              total: { label: 'The total', effect: f.amount(Number(why.stated)) },
            },
          }
        case 'odd':
          return {
            title: `Can this be right for ${unit(String(why.unit))}?`,
            evidence: `It comes to ${f.money(Number(why.now), r.currency)}, after ${f.money(Number(why.before), r.currency)} in ${f.monthName(r.previous)}.`,
            options: {
              in: { label: 'Yes', effect: 'count it' },
              out: { label: 'No', effect: 'leave it out until it is checked' },
            },
          }
        case 'column':
          return {
            title: 'Which column holds the amounts?',
            evidence: `No title in ${why.file} says so.`,
            options: Object.fromEntries(
              q.options.map((o) => [
                o,
                {
                  label: String(why[`title ${o}`] || `Column ${String.fromCharCode(65 + Number(o))}`),
                  effect: `adds up to ${f.amount(Number(why[`sum ${o}`]))}`,
                },
              ]),
            ),
          }
        case 'hand':
          return {
            title: why.cell ? 'Does this amount count?' : 'Does this file count?',
            evidence: `${why.cell ? `${why.cell} in ` : ''}${why.file}`,
            options: { in: { label: 'Yes' }, out: { label: 'No' } },
          }
        case 'unit':
          return {
            title: 'Where does this invoice belong?',
            evidence: `${why.id}, ${who}, is in both lists.`,
            options: Object.fromEntries(q.options.map((o) => [o, { label: unit(o) }])),
          }
      }
    },

    /** The answer as a rule, for the list of decisions. */
    decided: (q: Question, r: Report): string => {
      const answer = q.answer ?? q.suggest
      switch (q.kind) {
        case 'cutoff':
          return answer === 'invoice'
            ? 'The invoice date decides the month.'
            : q.why.posted
              ? 'The posting date decides the month.'
              : 'The delivery date decides the month, where there is one.'
        case 'counts':
          return `${big(topic(q.why.topic, 2, r).replace(/^\S+ /, ''))} ${answer === 'out' ? 'do not count' : 'count'}.`
        case 'period':
          return answer === 'out'
            ? 'An invoice for later months counts in those months.'
            : 'An invoice for later months counts right away.'
        case 'move':
          return `${named(r, String(q.why.party))}, ${f.amount(Number(q.why.amount))}, belongs to ${unit(answer)}.`
        case 'renamed':
          return answer === 'yes'
            ? `${unit(String(q.why.b))} is the new name of ${unit(String(q.why.a))}.`
            : `${unit(String(q.why.b))} is new, ${unit(String(q.why.a))} is still missing.`
        case 'sender':
          return answer === 'new' ? `${q.why.unit} is new.` : `${quote(q.why.unit)} comes from ${unit(answer)}.`
        case 'rate':
          return `1 ${q.why.currency} is ${f.number(Number(answer))} ${q.why.to}.`
        case 'returned':
          return answer === 'out'
            ? 'A sale does not count if the goods are returned.'
            : 'A sale counts until the credit note arrives.'
        case 'same':
          return answer === 'yes' ? `${q.why.b} is ${q.why.a}.` : `${q.why.b} is not ${q.why.a}.`
        case 'hand':
          return `${q.why.cell ? `${q.why.cell} in ` : ''}${q.why.file} ${answer === 'out' ? 'does not count' : 'counts'}.`
        case 'names':
          return answer === 'yes'
            ? `${big(some(Number(q.why.names), 'name'))} from the files ${q.why.names === 1 ? 'counts' : 'count'} under ${some(Number(q.why.groups), party(r))}.`
            : 'Every name in the files stays on its own.'
        default: {
          const text = en(f, sample).ask(q, r)
          return `${text.title} ${text.options[answer]?.label ?? (q.input ? `${typed(f, q, answer)} ${text.unit}` : answer)}`
        }
      }
    },
    by: {
      you: 'Decided by hand',
      files: 'Proven by the files',
      memory: (month: string) => `As decided in ${f.monthName(month)}`,
      /** An invoice of last month, left out here. Nobody can see whether that month counted it. */
      past: (month: string) => `Proven by its date, ${f.monthName(month)} not checked`,
    },
    change: 'Change',

    questions: {
      count: (at: number, all: number) => `Question ${at} of ${all}`,
      later: 'Next one',
      assumed: 'used for now',
      total: (amount: string) => `Total ${amount}`,
      leave: 'Not sure? Leave it open. The report will say so.',
      rate: 'Without the rate there is no total.',
      turn: 'The other way round',
    },

    report: {
      title: (month: string) => `Monthly report ${f.month(month)}`,
      later: 'The report and both files follow as soon as the exchange rate is known.',
      /** In pieces, because the Excel file puts its own numbers between them. */
      headline: (r: Report): Headline => {
        const [now, then] = [f.monthName(r.month), f.monthName(r.previous)]
        const what = r.measure === 'cost' ? 'costs' : 'sales'
        const apart = r.missing.length
          ? `, ${r.missing.length > 2 ? `${few(r.missing.length)} ${units}` : area(r.missing)} still missing`
          : ''
        return {
          none: `${f.month(r.month)} has no total yet`,
          total: [`${f.month(r.month)}: ${what} of `, apart],
          level: `${now} ${what} are level with ${then}${apart}`,
          change: [`${now} ${what} are `, ` below ${then}${apart}`, ` above ${then}${apart}`],
        }
      },
      /** `money`: the slides round to whole euros. */
      lead: (r: Report, money = f.money) => {
        const what = r.measure === 'cost' ? 'Costs' : 'Sales'
        if (!r.comparable)
          return `${what} from ${r.units.length > 1 ? `${few(r.units.length)} ${units}` : `one ${unitWord}`}. There is no month before to compare with.`
        const { now, before } = r.comparable
        const { both, fresh } = tell(r)
        const text =
          now === before
            ? `stayed at ${money(now, r.currency)}`
            : `${now < before ? 'fell' : 'rose'} from ${money(before, r.currency)} to ${money(now, r.currency)}`
        return [
          fresh.length
            ? `Only ${both.length > 3 ? `${few(both.length)} ${units}` : f.list(both.map((u) => unit(u.name)))} can be compared: there, ${small(what)} ${text}.`
            : `${what} ${text}.`,
          late(r, money),
          fresh.length &&
            `${f.list(fresh.map((u) => unit(u.name)))} ${fresh.length === 1 ? 'has' : 'have'} no figures for ${f.monthName(r.previous)}.`,
          r.missing.length &&
            `${f.list(r.missing.map(unit))} ${r.missing.length === 1 ? 'has' : 'have'} not reported yet and ${r.missing.length === 1 ? 'is' : 'are'} left out of both months.`,
        ]
          .filter(Boolean)
          .join(' ')
      },
      units: {
        title: (r: Report) => {
          const { both, fresh, far, units: way } = tell(r)
          const what = r.measure === 'cost' ? 'Costs' : 'Sales'
          if (!far) return r.units.length > 1 ? `What each ${unitWord} adds` : 'What came in'
          const by = far.now - far.before!
          if (both.length > 1 && way !== 'mixed')
            return `${what} ${way === 'fell' ? 'fell' : 'rose'} in ${both.length === 2 ? 'both' : `all ${few(both.length)}`} ${units}${fresh.length ? ` that can be compared` : r.missing.length ? ' that reported' : ''}`
          return `${unit(far.name)} ${by < 0 ? 'fell' : 'grew'}${both.length > 1 ? ' the most,' : ''} by ${f.whole(Math.abs(by), r.currency)}`
        },
        square: (value: string, month: string) =>
          `One square along a bar is ${value}. The pencil outline is ${f.monthName(month)}.`,
        plain: (value: string) => `One square along a bar is ${value}.`,
        missing: 'nothing received yet',
        fresh: 'new',
        comparable: 'Comparable',
        total: 'Total',
        without: (names: string[]) => `Total without ${f.list(names.map(unit))}`,
      },
      parties: {
        title: (r: Report) => {
          const { mover, part } = tell(r)
          if (!mover) return ''
          const [name, fell] = [mover.party.name, mover.change < 0]
          if (part === 'whole') return `The ${fell ? 'drop' : 'growth'} comes from ${name} alone`
          if (part === 'most') return `Most of the ${fell ? 'drop' : 'growth'} comes from ${name}`
          if (part === 'against')
            return `${name} ${fell ? 'fell' : 'grew'} while the others together ${fell ? 'grew' : 'fell'}`
          return `The largest change comes from ${name}`
        },
        others: (n: number, r: Report) => `${n === 1 ? 'The' : f.count(n)} other ${party(r, n !== 1)}`,
        spellings: (name: string, n: number) => `${name} has ${few(n)} names in the files:`,
        foreign: (r: Report) =>
          `The ${party(r, true)} have other names than in ${f.monthName(r.previous)}, so nothing here compares them one by one.`,
        change: (month: string) => `Change against ${f.monthName(month)}`,
      },
      late,
      why: (name: string, r: Report) => {
        const less = tell(r).mover!.change < 0
        const text =
          r.partner === 'customer'
            ? `did ${name} order ${less ? 'less' : 'more'}`
            : r.partner === 'supplier'
              ? `did ${name} charge ${less ? 'less' : 'more'}`
              : `did ${r.measure === 'cost' ? 'the costs for' : 'sales of'} ${name} ${less ? 'fall' : 'rise'}`
        return `Why ${text}? The files do not say.`
      },
      /** A customer whose drop or growth is no news, only another month. */
      shifted: ({ name, change, amount, all, month }: ReturnType<typeof shifted>[0], r: Report, money = f.money) =>
        `${name} is ${change < 0 ? 'down' : 'up'} ${money(Math.abs(change), r.currency)}, ${all ? 'but only' : 'mostly'} because of a date: ${money(Math.abs(amount), r.currency)} ${amount > 0 ? 'comes from' : month > r.month ? 'counts in' : 'belongs to'} ${f.monthName(month)}.`,
      decisions: 'Decisions',
      /** What the total would be with the other answer. */
      otherwise: (by: number, r: Report, money = f.money) =>
        `otherwise ${money(Math.abs(by), r.currency)} ${by > 0 ? 'more' : 'less'}`,
      apart: {
        title: (n: number) =>
          n === 1 ? 'Two similar names were kept apart' : `${Few(n)} pairs of similar names were kept apart`,
        show: 'Show them',
        join: 'Same name',
      },
      missing: {
        title: (name: string) => `${unit(name)} is still missing`,
        text: (before: string, month: string) => `It reported ${before} in ${f.monthName(month)}. A reminder is ready:`,
        subject: (name: string, month: string) => `${f.month(month)}: figures from ${unit(name)}`,
        mail: (name: string, r: Report, before: string) =>
          `Hello,\n\nthe report for ${f.monthName(r.month)} is written, only the figures from ${unit(name)} are missing. In ${f.monthName(r.previous)} they came to ${before}.\n\nCould you send me the file by tomorrow? I will add it right away.\n\nThank you and best regards`,
        copy: 'Copy the text',
        copied: 'Copied',
        send: 'Open as email',
      },
      source: (n: number) => (n === 1 ? 'Show the cell' : `Show the ${f.count(n)} cells`),
    },

    sources: {
      title: 'What each file adds',
      file: 'File',
      naive: 'Excel’s SUM',
      counts: 'In the report',
      total: 'Total',
      rows: (n: number, from: string[], column?: string) =>
        `${from.length > 3 ? `${Few(from.length)} ${units}` : f.list(from.map(unit))}, ${f.count(n)} ${n === 1 ? 'row' : 'rows'}${column ? ` from the column ${quote(column)}` : ''}.`,
      fixed: (causes: Cause[], slips: boolean) =>
        causes.length || slips
          ? `Corrected: ${[...causes.map((c) => small(CAUSES[c])), ...(slips ? ['date'] : [])].join(', ')}.`
          : 'Nothing to correct.',
      out: (cause: Cause) => `Does not count: ${small(CAUSES[cause])}.`,
      note: ({ kind, why, entries }: Note): string => {
        if (kind === 'sum_right') return 'The total in the file says the same.'
        if (kind === 'gap') return `The number ${why.id} is missing in the list.`
        if (kind === 'small')
          return `Row ${why.row} says only ${f.amount(Number(why.amount))}, far less than any other row.`
        if (kind === 'twin') return `${why.a} and ${why.b} have the same name, day and amount. Both count.`
        if (kind === 'unit_as') return `The file says ${why.read} and means ${why.as}.`
        if (kind === 'old_figure')
          return `It says ${f.amount(Number(why.stated))} for ${why.name}, and the sheet itself adds up to ${f.amount(Number(why.sum))}.`
        if (kind === 'hidden_counts')
          return `${Few(entries.length)} hidden ${entries.length === 1 ? 'row counts' : 'rows count'}, as in the total of the file.`
        return `The total in the file ${{ text: 'skips amounts stored as text', hidden: 'skips hidden rows', corrected: 'confirms the corrected amounts', later: 'does not include the rows that were added later', tax: 'includes VAT' }[String(why.by)]}.`
      },
      moved: (month: string) => `From the report for ${f.monthName(month)}`,
      before: (file: string, month: string) => `To compare with ${f.month(month)}: ${file}.`,
      original: 'Download',
      leave: 'Leave it out',
      take: 'Count it anyway',
      undo: 'Undo',
    },

    gaps: {
      title: 'What could not be checked',
      basis: 'Cannot be checked',
      text: (g: Gap, r: Report, money = f.money): string => {
        // Areas if the files name them, or else the files themselves.
        if (g.kind === 'totals')
          return `There is no total in ${g.files.length > 4 ? `${few(g.files.length)} files` : g.areas.length && g.areas.length < 5 ? `the ${g.files.length === 1 ? 'file' : 'files'} from ${f.list(g.areas.map(unit))}` : f.list(g.files)}, so nothing proves that all rows are here.`
        const [n, amount] = [
          g.entries.length,
          money(sum(g.entries, g.kind === 'past' ? (e) => e.naive : undefined), r.currency),
        ]
        const what = `${big(some(n, row(g.entries[0])))} for ${amount}${n === 1 ? '' : ' together'}`
        if (g.kind === 'nameless')
          return `${what} ${n === 1 ? 'names' : 'name'} no ${party(r)}. ${n === 1 ? 'It is' : 'They are'} in the total${r.comparable && !r.detailed ? `, but the report cannot compare single ${party(r, true)}` : ''}.`
        if (g.kind === 'paper')
          return `${what} ${n === 1 ? 'counts' : 'count'}, although a document is still missing: ${quote(g.note)}.`
        return `${what} ${n === 1 ? 'is' : 'are'} from ${f.monthName(r.previous)} and ${n === 1 ? 'does' : 'do'} not count here. ${g.listed ? `The files for ${f.monthName(r.previous)} do not list ${n === 1 ? 'it' : 'them'} either.` : `The report for ${f.monthName(r.previous)} has only totals, so it does not show whether ${n === 1 ? 'it is' : 'they are'} in it.`}`
      },
    },

    approval: {
      by: 'Checked and approved by',
      name: 'Your name',
      sign: 'Sign',
      back: 'Take it back',
      stays: 'Until then the report is a draft. Your name only goes into the two files.',
      done: (name: string, on: string) => `Checked and approved by ${name} on ${f.date(on)}`,
      none: 'Draft, not approved yet',
      changed: 'Changed since it was approved',
    },

    files: {
      excel: 'Excel',
      excelWhat: 'Every amount leads back to its cell, by formula.',
      slides: 'PowerPoint',
      slidesWhat: 'Every title is a conclusion, every chart can be edited.',
      draft: (n: number) =>
        `${n === 1 ? 'One question is' : `${Few(n)} questions are`} still open. The Excel file and the slides say so.`,
      making: 'Writing the file',
      done: 'Saved in your downloads.',
      failed: 'That did not work. Please try again.',
    },

    excel: {
      sheets: {
        report: 'Report',
        corrections: 'Reconciliation',
        data: 'Clean table',
        changes: 'Corrections',
        decisions: 'Decisions',
        last: 'Last month',
      },
      /** Names of the tables, as formulas and Power BI use them. */
      tables: { data: 'Clean', changes: 'Corrections', last: 'LastMonth' },
      month: 'Month',
      unit: unitWord.replace(/^./, (c) => c.toUpperCase()),
      party: (r: Report) => big(party(r)),
      item: 'Item',
      id: 'Number',
      date: 'Date',
      written: 'In the file',
      amount: 'Amount',
      changed: 'Corrected',
      comparable: 'In both months',
      spelling: 'Name in the file',
      file: 'File',
      sheet: 'Sheet',
      cell: 'Cell',
      yes: 'yes',
      no: 'no',
      line: 'Line',
      what: 'Reason',
      before: 'Before',
      after: 'After',
      change: 'Change',
      fix: 'Correction',
      share: 'in %',
      by: 'Based on',
      open: 'Open, provisional',
      total: 'Total',
      check: 'Difference to the clean table. It has to be zero.',
      kind: 'Kind',
      name: 'Name',
      how: 'Every total is a formula. It leads to the clean table, and from there to the cells in the files.',
      amounts: (currency: string) => `amounts in ${currency}`,
      moved: (r: Report) => `${big(party(r, true))} with the largest changes`,
      question: 'Question',
      evidence: 'What the files say',
      answer: 'Answer',
      assumed: (answer: string) => `${answer} (provisional)`,
      rates: 'Exchange rate',
      rate: 'Rate',
      stated: 'Where it is stated',
      stale: 'The numbers have changed since the comment was written.',
      draft: (r: Report) => {
        const n = openOnes(r).length
        const result = en(f, sample).result.reach(r)
        return `Draft. ${n === 1 ? 'One question is' : `${Few(n)} questions are`} open${result ? `. ${result}` : ', and the numbers can still change.'}`
      },
      other: 'With the other answer',
      rest: (n: number, r: Report) => `${f.count(n)} more ${party(r, n !== 1)}`,
      without: (name: string) => `Total without ${name}`,
      memory: (sheet: string) =>
        `The hidden sheet ${quote(sheet)} keeps these decisions for next month. To see it, right-click a sheet tab and choose Unhide.`,
      causes: CAUSES,
    },

    deck: {
      sources: 'Where the numbers come from:',
      without: (r: Report) => `Both months without ${theArea(r.missing)}`,
      mover: (name: string, now: string, before: string, month: string) =>
        `${name}: ${now} after ${before} in ${f.monthName(month)}.`,
      others: (n: number, amount: string, change: number, r: Report) =>
        `${n === 1 ? `The other ${party(r)}` : `The other ${f.count(n)} ${party(r, true)} together`}: ${amount} ${change < 0 ? 'less' : 'more'}.`,
      naive: (r: Report) =>
        `Appendix: uncorrected, the total is ${f.whole(Math.abs(r.naive - r.total), r.currency)} too ${r.naive > r.total ? 'high' : 'low'}`,
      bridge: 'Appendix: from Excel’s sum to the corrected total',
      cause: 'The cause is still open.',
      naiveShort: 'Excel’s SUM',
      right: 'Corrected total',
      rest: (n: number) => `${Few(n)} smaller ones`,
      more: (n: number) => `${Few(n)} more ${n === 1 ? 'is' : 'are'} in the workbook.`,
      open: (r: Report) => {
        const [n, shares] = [openOnes(r).length, reach(r)?.shares]
        if (shares && shares[0] * shares[1] > 0)
          return `${shares[0] < 0 ? 'A decline' : 'Growth'} either way: ${shares
            .map(Math.abs)
            .sort((a, b) => a - b)
            .map(f.percent)
            .join(' to ')}`
        return n === 1 ? 'One question is still open' : `${Few(n)} questions are still open`
      },
      /** How much money the answers have moved, one way or the other. */
      closed: (r: Report) => {
        const by = r.questions.flatMap((q) => otherwise(r, q) ?? []).map((t) => Math.abs(t - r.total))
        const missing = r.missing.length
          ? `${r.missing.length > 2 ? `${few(r.missing.length)} ${units}` : theArea(r.missing)} ${r.missing.length === 1 ? 'is' : 'are'} still missing`
          : ''
        if (!by.length) return big(missing) || 'No open questions'
        return `${by.length === 1 ? 'One decision moves' : `${Few(by.length)} decisions move`} ${f.whole(
          by.reduce((a, b) => a + b),
          r.currency,
        )}${missing && `, and ${missing}`}`
      },
      waiting: (name: string, before: string, month: string) =>
        `${name} has not reported yet and is left out of both months (${f.monthName(month)}: ${before}).`,
    },

    model: {
      worded: (name: string, date?: string) =>
        `Worded by an AI model (${name} by Google)${date ? `, saved on ${f.date(date)}` : ' just now'}. The app put in the numbers.`,
      how: 'See how',
      reporting: 'reporting',
      gaps: {
        TOTAL: 'total',
        CHANGE: 'change',
        COUNT: 'how many',
        AREA: unitWord,
        AREA_CHANGE: `change of the ${unitWord}`,
        NAME: 'name',
        NAME_CHANGE: 'change of the name',
        OTHERS: 'number of others',
        OTHERS_CHANGE: 'change of the others',
        MISSING: 'who is missing',
      } as Record<string, string>,
      given: 'What the model was given',
      wrote: 'What it wrote',
      law: 'It never sees an amount or a name, only gaps, so it cannot get a number wrong. The app fills the gaps, and it shows a sentence only if every direction is right and nothing goes beyond these facts.',
      fault: {
        gap: 'It uses a gap that does not exist.',
        number: 'It contains a number of its own.',
        claim: 'It says more than the facts.',
        direction: 'The direction is wrong or missing.',
        owner: 'It mixes up who changed by how much.',
        wording: 'It is true, but badly worded.',
      },
      again: 'Ask the model again now',
      word: (name: string) => `Let an AI model (${name}) word a comment`,
      gives: 'This would go to Cloudflare, where the model runs',
      write: 'Send these lines',
      asking: 'Asking the model',
      trouble: {
        spent: 'The free allowance of the model is used up for today. Everything else works without it.',
        down: 'The model does not answer at the moment. Everything else works without it.',
        refused: 'The new answer did not pass the check, so the old one stays.',
      },
      question: (name: string, says: string) =>
        `No rule knows this wording. ${says ? `An AI model (${name}) reads it as ${says}.` : `An AI model (${name}) thinks it matters.`}`,
      notes: (some: number) =>
        some
          ? `${Few(some)} ${some === 1 ? 'note' : 'notes'} in the files ${some === 1 ? 'matters' : 'matter'}`
          : 'The notes in the files change nothing',
      notesText: (all: number, name: string, date?: string) =>
        `There is no rule for ${all === 1 ? 'one note' : `${few(all)} notes`} in the files, so an AI model (${name}) read ${all === 1 ? 'it' : 'them'}${date ? `, saved on ${f.date(date)}` : ' just now'}. It may only point at something. You decide.`,
      effect: (x: Reading): string =>
        x.signal !== 'none'
          ? 'The app asks you about this booking.'
          : x.clue === 'less'
            ? 'It could be a reason for fewer orders.'
            : 'It could be a reason for more orders.',
      harmless: (n: number) => (n === 1 ? 'The other one changes nothing' : `The other ${few(n)} change nothing`),
      hint: (n: number) => (n === 1 ? 'One note could be a hint:' : `${Few(n)} notes could be a hint:`),
      sorted: (name: string) => `An AI model (${name}) sorted them. Click a name to take it out.`,
      alone: 'on its own',
      belongs: (name: string) => `Where ${name} belongs`,
      offer: (notes: number, names: number) =>
        `Should an AI model ${[notes && `read ${some(notes, 'note')}`, names && `sort ${some(names, 'name')}`].filter(Boolean).join(' and ')}?`,
      offerWhy: 'There is no rule for them. Nothing has been sent so far.',
      choose: 'Choose the lines',
      offerNotes: 'Some of these notes may be worth a question.',
      offerNames: (r: Report) => `These ${party(r, true)} may be the ones in last month’s report under another name:`,
      offerText: (name: string, month: string) =>
        `Only the lines you tick go to ${name} at Cloudflare, and the month, ${f.month(month)}.`,
      tick: 'Tick all',
      heard: (name: string, questions: number) =>
        `${name} has gone through them. ${questions ? `${questions === 1 ? 'One question' : `${Few(questions)} questions`} came of it.` : 'Nothing in them needs a question.'}`,
      see: (n: number): string => (n === 1 ? 'See the question' : 'See the questions'),
      send: (n: number) => (!n ? 'Tick the lines to send' : n === 1 ? 'Send this line' : `Send these ${few(n)} lines`),
      unread: (n: number) => (n === 1 ? 'One note needs your eyes' : `${Few(n)} notes need your eyes`),
      kept: 'There is no rule for them, and you kept them here.',
      offline: 'There is no rule for them, and no AI model is connected here. Everything else works without it.',
    },

    /** What became of a single amount somebody clicked. */
    fate: {
      cell: (address: string) => `Cell ${address}`,
      show: (address: string) => `What became of ${address}`,
      counts: (amount: string, name: string) => `${amount} ${name ? `counts for ${unit(name)}` : 'counts'}`,
      out: 'This amount does not count',
      nothing: 'There is no number in this cell.',
      same: 'Exactly as written in the file.',
      open: 'An open question decides about it.',
      struck: 'You left it out.',
      kept: 'You decided that it counts.',
      ask: 'Go to the question',
      strike: 'Leave it out',
      count: 'Count it anyway',
      undo: 'Undo',
      up: 'Row above',
      down: 'Row below',
      close: 'Close',
    },

    cells: {
      count: (n: number) => (n === 1 ? '1 cell' : `${f.count(n)} cells`),
      to: 'to',
      and: (n: number) => `and ${f.count(n)} more`,
    },

    next: {
      title: 'A month later',
      text: (month: string, files: number) =>
        `The ${few(files)} files for ${f.monthName(month)} are here, with new mistakes. Your answers still hold.`,
      go: (month: string) => `On to ${f.monthName(month)}`,
      nothing: 'No open questions. Your answers from last month still hold.',
      back: 'Back to the first month',
    },

    own: {
      title: 'Now your own files',
      text: 'Excel or CSV files of one month, each with a column of amounts. This page reads, merges and calculates them on your computer. A file never leaves it. If an AI model could help with a note, you see the exact line first and decide.',
      choose: 'Choose files',
      drop: 'Let go. The files stay on your computer.',
      reading: 'Reading the files',
      again: 'Back to the sample',
      nothing: 'None of these files has a column of amounts that belongs to a month.',
      alone: 'This is a finished report. Drop it in together with the files of the next month.',
      remember: 'The Excel file you save keeps your answers. Drop it in next month, together with the new files.',
      remembered: (month: string) => `Your answers from ${f.monthName(month)} are in use.`,
      refused: (file: string, why: string) =>
        ({
          too_big: `${file} is too large. Up to 20 MB and 60,000 rows work.`,
          old_excel: `${file} is in the old .xls format. Save it as .xlsx in Excel and try again.`,
          locked: `${file} is protected with a password. Save it without one and try again.`,
        })[why] ?? `${file} is not an Excel or CSV file.`,
      skipped: (file: string) => `${file} has no amounts and was left out.`,
      other: (file: string, month: string) => `${file} is about ${f.month(month)} and was left out.`,
      sheet: (file: string, sheet: string, how: string, month?: string) =>
        `The sheet “${sheet}” in ${file} ${{ month: `is about ${month && f.month(month)}`, plan: 'holds a plan', statement: 'is an income statement', rates: 'lists exchange rates', prices: 'is a price list', view: 'only splits last month in another way' }[how] ?? 'adds up several months'} and is not part of the total.`,
      closed: (file: string, name: string, said: string) =>
        `No file is expected from ${unit(name)}. ${file} says: ${quote(said)}`,
      without: (n: number): string =>
        n === 1 ? 'The total is without this file.' : 'The total is without these files.',
      column: (file: string, title: string) => `${file}: the amounts were taken from the column ${quote(title)}.`,
    },

    about: {
      /** In the files of the sample, which may travel without this page. */
      file: (name: string) =>
        `The company and its numbers are made up. This file was written by Reinschrift, an app by ${name}.`,
      motto: 'A Reinschrift is the clean copy you write once the draft is right.',
      fiction:
        'Karo & Linie GmbH and its numbers are made up. In three months of files the app had never seen, it found 56 of 60 hidden mistakes. It missed four without noticing. That is why every report stays a draft until a person approves it.',
      stays: 'Your own files stay in your browser. The AI model only gets the lines you send.',
      code: 'Code, tests and results on GitHub',
    },
  }
}

export type Words = ReturnType<typeof en>

/** The headline with its number. It says how the month went, or what it came to if there is too little to compare. */
export function headlineOf(r: Report, w: Words): string {
  const [t, { change, main }] = [w.report.headline(r), tell(r)]
  if (r.unknown) return t.none
  if (!change || !main) return t.total.join(w.f.whole(r.total, r.currency))
  if (Math.abs(change.share) < 0.0005) return t.level
  return `${t.change[0]}${w.f.percent(Math.abs(change.share))}${t.change[change.cents < 0 ? 1 : 2]}`
}

/** A missing amount as somebody typed it: 1,872.50, or 9.4 where the file counts in thousands */
export const typed = (f: Formats, q: Question, answer: string) =>
  Number(q.why.factor) > 1 ? f.number(Number(answer)) : f.amount(Math.round(Number(answer) * 100))

/** +8.4% */
export const signed = (f: Formats, value: number) => `${value > 0 ? '+' : ''}${f.percent(value)}`
