// What people write next to a booking, as far as a rule can tell. Notes no rule knows are read by the
// language model, if the reader wants that. A note is a reason to look or to ask, never to guess.

import { distance, fold, MONTH_WORD, monthsIn, nearest, parseDate, parseNumber, shiftMonth } from './values.ts'

const w = (words: string) => new RegExp(`\\b(?:${words})\\b`)

/** What a note does to its booking. 'none' means that a rule knows it is harmless. */
export type Signal = 'none' | 'cancelled' | 'returned' | 'cutoff' | 'period' | 'duplicate' | 'gross' | 'credit' | 'excluded' | 'move' | 'replaces' | 'wrong'

export interface Said {
  signal: Signal
  /** The other month a delivery or a service belongs to, or the first and the last one of several. */
  month?: string
  to?: string
  /** What kind of money it is that may not count. */
  topic?: string
}

/** Money or goods that are not a sale or a cost yet, or never will be. */
const EXCLUDED: [string, RegExp][] = [
  ['proforma', w('pro ?forma\\w*|keine rechnung|not an invoice|kein umsatz|no revenue')],
  ['consignment', w('(?:auf|in) kommission|kommissionsware|konsignation\\w*|consignment|on approval|zur ansicht')],
  ['voucher', w('(?:geschenk)?gutscheine?|gift (?:vouchers?|cards?)|vouchers?')],
  ['prepayment', w('anzahlung\\w*|down payment')],
  ['transfer', w('geldtransit|umbuchung|kontouebertrag|(?:account|internal|cash|bank) (?:transfer|top up)|cash pool\\w*|from head office|von (?:der )?zentrale')],
]

const SIGNALS: [Signal, RegExp][] = [
  ['replaces', w('ersetzt|ersatz fuer|replaces|replacement for|supersedes')],
  ['cancelled', w('storniert|storno|stornierung|annulliert|cancelled|canceled|cancellation|void|voided|ungueltig|hinfaellig|nicht (?:buchen|werten|zaehlen|beruecksichtigen)|bitte loeschen|do not (?:book|count|include)|please (?:ignore|delete)|testbuchung|test (?:booking|entry)|nur (?:ein )?test')],
  ['move', w('(?:falsche|wrong) (?:kostenstelle|kst|cost cent(?:er|re)|abteilung|department|region|filiale)|umbuchen|please move|(?:gehoert|belongs) (?:zu|zur|to|in) (?:kostenstelle|kst|cost cent(?:er|re)|abteilung|department|region|filiale)')],
  ['duplicate', w('doppelt(?:e|er)?|dublette|duplicate|bereits (?:gebucht|erfasst|berechnet|gemeldet|enthalten)|schon (?:gebucht|erfasst|gemeldet|enthalten)|already (?:booked|invoiced|reported|included|counted)|twice|zweimal (?:gebucht|erfasst)')],
  ['returned', w('retoure?|retourniert|ruecksendung|rueckgabe|(?:kommt|geht|kam|ging|ware|alles) (?:komplett |wieder )?(?:zurueck|retour)|zurueck(?:geschickt|gesendet|gegeben|genommen)|goods (?:returned|coming back)|returned|sent back|will be returned|gutschrift (?:folgt|kommt|im|in|steht aus)|(?:bekommt|erhaelt) (?:eine )?gutschrift|wird gutgeschrieben|credit (?:note )?(?:to follow|follows|pending|will follow|outstanding)|to be credited')],
  ['gross', w('brutto\\w*|gross amount|inkl (?:\\d+ ?% )?(?:mwst|ust)|incl (?:\\d+ ?% )?vat')],
  ['credit', w('gutschrift|credit note|credit memo|rueckerstattung|erstattung|refund|refunded|rebate')],
  ['wrong', w('falsch|falscher|fehler|tippfehler|wrong|typo|incorrect|muss(?:te)? .* (?:heissen|sein)|should (?:be|read)|richtig (?:ist|waere)|betrag (?:pruefen|stimmt nicht)')],
]

// "Nicht storniert", "keine Retoure", "Storno zurückgenommen": the word is there, its meaning is not.
const DENIED = /\b(?:nicht|kein|keine|keinen|keiner|weder|ohne|statt|not|no|never|without|instead of|(?:retoure|ruecksendung|gutschrift|return|credit note)(?: wurde| ist| was| is)?) (?:(?:mehr|wirklich|komplett|ganz|weitere|als|eine|die|yet|been|be|any|a) )?$/
const UNDONE = /^ (?:[a-z]+ ){0,2}(?:zurueckgenommen|zurueckgezogen|aufgehoben|rueckgaengig|widerrufen|withdrawn|reversed|revoked|undone|eingeloest|redeemed)\b/
/** Something else was cancelled or came back: the insurance, the pallets, an appointment. */
const ELSE = w('(?:transport)?versicherung|insurance|express\\w*|termin|appointment|meeting|besichtigung|palett\\w*|pallets?|leergut|verpackung\\w*|packaging|empties|kisten|crates')
/** Somebody has taken care of it, or it is only a part of something. */
const SETTLED = /\b(?:schon|bereits|already)\b.*\b(?:abgezogen|beruecksichtigt|verrechnet|deducted|considered|settled|offset)\b|\b(?:haelfte|half|anteil|anteilig|aufgeteilt|split|share)\b/
const HARMLESS = w('reverse charge|(?:ohne|excl|plus|zzgl) (?:\\d+ ?% )?(?:ust|mwst|vat|umsatzsteuer)|steuerfrei|tax free|vat exempt|nachlass|rabatt|skonto|discount|sonderpreis|special price|preis (?:un)?veraendert|price (?:un)?changed|korrigiert|corrected|(?:bestell|auftrags|liefer|order|po|delivery) ?(?:nr|nummer|no|number|schein|note) (?:fehlt|folgt|missing|follows|to follow)(?: noch)?')

/** What rules make of a note. Undefined if none of them knows it. */
export function signalIn(note: string, month: string): Said | undefined {
  // The date of an order says nothing about the invoice: "AB 4471 v. 08.12.2025, Abnahme am 25.03."
  const remark = note.replace(/(?<!\p{L})(?:AB|Auftrag|Auftragsbestätigung|Bestellung|Order|PO|Angebot|Quote|Vertrag|Contract)(?!\p{L})[^,;]*?(?:v\.|vom|of|dated|from)\s*\d{1,2}[./]\d{1,2}[./]?(?:\d{2,4})?/giu, ' ')
  const text = fold(remark)
  if (!text) return undefined
  const topic = EXCLUDED.find(([, list]) => list.test(text))
  const [first, words] = topic ? (['excluded', topic[1].exec(text)] as const) : (SIGNALS.map(([signal, list]) => [signal, list.exec(text)] as const).find(([, found]) => found) ?? [])
  const [before, after] = words ? [text.slice(0, words.index), text.slice(words.index + words[0].length)] : ['', '']
  const near = [...before.trim().split(' ').slice(-3), ...after.trim().split(' ').slice(0, 2)].join(' ')
  const real = words && !DENIED.test(before) && !UNDONE.test(after) && !SETTLED.test(text) && !ELSE.test(near)
  if (real && topic) return { signal: 'excluded', topic: topic[0] }

  const span = periodIn(remark, month)
  if (span) return { signal: span.from > month ? 'period' : 'none', month: span.from, to: span.to }
  if (MOVES.test(text) && !w('gutschrift|credit').test(text)) {
    const other = monthNamed(remark, month)
    if (other) return { signal: 'cutoff', month: other }
    if (!words && /\d\d?\.\d\d?\.|\d\/\d/.test(remark)) return { signal: 'none' }
  }
  return real ? { signal: first! } : words || SETTLED.test(text) || HARMLESS.test(text) ? { signal: 'none' } : undefined
}

/** A row about goods that came back, or a credit note, judged by the text of the article. */
export const isReturn = (item: string) => /^(?:retouren?|ruecksendung(?:en)?|ruecknahmen?|rueckgaben?|gutschrift(?:en)?|returned|returns?|refunds?|credit notes?)\b/.test(fold(item))

/** What the status or the kind of document says. Systems like short codes. */
export function statusIn(status: string, month: string): Signal | undefined {
  const text = fold(status)
  if (/^(?:gu|gs|gut|cn|cm|cr|dg|kg)$/.test(text)) return 'credit'
  if (/^(?:entwurf|draft|angebot|offer|quote|quotation)$/.test(text)) return 'excluded'
  if (/^(?:failed|fehlgeschlagen|abgebrochen|aborted|expired|abgelehnt|declined|rejected)$/.test(text)) return 'cancelled'
  return signalIn(status, month)?.signal
}

/** The other amount a note names, as in "richtig sind 1.250,00". Only if there is exactly one. */
export function amountIn(note: string, written: number): number | undefined {
  const words = note.replace(/\d{1,2}\.\d{1,2}\.(?:\d{2,4})?/g, ' ').split(/[\s€$£]+|(?<=\d)[.,;:!?]+(?!\d)/)
  const numbers = words.map((word) => (/^-?\d/.test(word) && !/^(?:19|20)\d\d$/.test(word) ? parseNumber(word) : undefined)).filter((n) => n !== undefined && Math.abs(n) >= 10)
  const [right, more] = [...new Set(numbers.map((n) => Math.abs(n!)))].filter((n) => n !== Math.abs(written))
  return right && !more ? Math.sign(written) * right : undefined
}

/** One invoice, split between two units on purpose. */
export const isShare = (note: string) => /\b(?:haelfte|half|anteil|anteilig|aufgeteilt|split|share)\b/.test(fold(note))

/** What a booking says about itself: its note, or what it is for. */
export function saidBy(e: { remark: string; item: string; group: string; section: string }, month: string): Said | undefined {
  const note = signalIn(e.remark, month)
  if (note && note.signal !== 'none') return note
  return [e.item, e.group, e.section].map((text) => signalIn(text, month)).find((s) => s?.signal === 'excluded' || s?.signal === 'period') ?? note
}

// ---- other months ----------------------------------------------------------------------------------

/** Words that tie a booking to the day something was delivered or done. */
const MOVES = new RegExp(`\\b(?:lieferung|liefertermin|geliefert|ausgeliefert|leistung|leistungszeitraum|abnahme|delivery|delivered|service|shipped|versand|gehoert|gehoert (?:in|zu|zum)|belongs|betrifft|relates|abgrenzung|accrual|erbracht|versendet|warenausgang|(?:fuer|for)(?: den)?(?: monat)? ${MONTH_WORD})\\b`)

/** Another month a remark names, by a day or by its name. */
export function monthNamed(remark: string, month: string): string | undefined {
  const [year] = month.split('-')
  const day = /(?<!\d)(\d{1,2})\.\s?(\d{1,2})\.(\d{4}|\d{2})?(?!\d)/.exec(remark)
  if (day) {
    const near = [day[3], year, String(+year + 1), String(+year - 1)].filter(Boolean).map((y) => parseDate(`${day[1]}.${day[2]}.${y}`))
    const date = day[3] ? near[0] : near.filter(Boolean).sort((a, b) => distance(a!.slice(0, 7), month) - distance(b!.slice(0, 7), month))[0]
    return date && !date.startsWith(month) && distance(date.slice(0, 7), month) <= 6 ? date.slice(0, 7) : undefined
  }
  const named = monthsIn(remark)[0]
  const full = named && nearest(named, month)
  return full && full !== month && distance(full, month) <= 6 ? full : undefined
}

const ROMAN = ['i', 'ii', 'iii', 'iv']
const SPAN = new RegExp(`\\b(?:\\d{1,2} )?(${MONTH_WORD})(?: (20\\d\\d))? (?:bis |to |until |till )?(?:\\d{1,2} )?(${MONTH_WORD})(?: (20\\d\\d))?\\b`)

/** Several months a text speaks about: "II. Quartal 2026", "April–Juni", "01.01.–31.12.2026", "2. Halbjahr". */
export function periodIn(note: string, month: string): { from: string; to: string } | undefined {
  const text = fold(note)
  const months = (year: string | undefined, first: number, count: number) => {
    const from = nearest(`${year ?? ''}-${String(first).padStart(2, '0')}`, month)
    return { from, to: shiftMonth(from, count - 1) }
  }
  const part = /\b(?:([1-4]|iv|i{1,3}) (quartal|quarter|halbjahr|half year)|(quartal|quarter|halbjahr) ([1-4]|iv|i{1,3})|(q|hj)([1-4]))(?: (20\d\d))?\b/.exec(text.replace(/\b(q|hj) ([1-4])\b/, '$1$2'))
  if (part) {
    const [n, size] = [part[1] ?? part[4] ?? part[6], /^h/.test(part[2] ?? part[3] ?? part[5]) ? 6 : 3]
    return months(part[7], ((ROMAN.indexOf(n) + 1 || Number(n)) - 1) * size + 1, size)
  }
  const dates = /(?<!\d)(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})?\s*(?:-|–|—|bis|to)\s*(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})/.exec(note)
  if (dates) {
    const to = parseDate(`${dates[4]}.${dates[5]}.${dates[6]}`)?.slice(0, 7)
    const from = parseDate(`${dates[1]}.${dates[2]}.${dates[3] ?? dates[6]}`)?.slice(0, 7)
    return from && to && from < to ? { from, to } : undefined
  }
  const named = SPAN.exec(text)
  if (named) {
    const [a, b] = [named[1], named[3]].map((word) => monthsIn(word)[0])
    const year = named[4] ?? named[2]
    const [from, to] = [nearest(`${year ?? ''}${a}`, month), nearest(`${year ?? ''}${b}`, month)]
    return from < to ? { from, to } : from > to ? { from: shiftMonth(from, year ? -12 : 0), to } : undefined
  }
  // A fee for a whole year that has not begun yet.
  const year = /\b(?:jahres\w*|annual|yearly|wartung\w*|maintenance|lizenz\w*|licen[cs]es?|abo\w*|subscription|beitrag|membership)\b.*\b(20\d\d)\b/.exec(text)
  return year && year[1] > month.slice(0, 4) ? { from: `${year[1]}-01`, to: `${year[1]}-12` } : undefined
}
