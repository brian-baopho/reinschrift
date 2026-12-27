// What people write next to a booking, as far as a rule can tell. Notes no rule knows are read by the
// language model, if the reader wants that. A note is a reason to look or to ask, never to guess.

import { distance, fold, MONTH_WORD, monthsIn, nearest, parseDate, parseNumber, shiftMonth } from './values.ts'
import { WITH_TAX } from './words.ts'

const w = (words: string) => new RegExp(`\\b(?:${words})\\b`)

/** What a note does to its booking. 'none' means that a rule knows it is harmless. */
export type Signal =
  | 'none'
  | 'cancelled'
  | 'returned'
  | 'cutoff'
  | 'period'
  | 'duplicate'
  | 'gross'
  | 'credit'
  | 'excluded'
  | 'move'
  | 'replaces'
  | 'wrong'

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
  [
    'consignment',
    w(
      '(?:auf|in) kommission|kommissionsware|kommission (?:abrechnung|rechnung|erst|bis|noch)|' +
        '(?:abrechnung|rechnung|berechnung) (?:erst )?nach (?:dem )?(?:ab)?verkauf|' +
        '(?:billed|invoiced?) (?:only )?(?:when|after|once) (?:it is |they are )?sold|konsignation\\w*|' +
        'consignment|on approval|zur ansicht',
    ),
  ],
  ['voucher', w('(?:geschenk)?gutscheine?|gift (?:vouchers?|cards?)|vouchers?')],
  ['prepayment', w('anzahlung\\w*|down payment')],
  [
    'internal',
    w(
      'intercompany|ic (?:umsatz|sales?|lieferung|rechnung)|innenums(?:atz|aetze)|konzernintern\\w*|' +
        'konzernumsatz|interne (?:lieferung|verrechnung|leistungsverrechnung|leistung|bestellung|rechnung)|' +
        'innerbetrieblich\\w*|internal (?:sales?|delivery|supply|order|recharge|charge|invoice)|' +
        '(?:konzern|verwaltungs|zentral)umlage\\w*|umlage (?:der |von (?:der )?)?(?:zentrale|konzern\\w*|' +
        'holding)|management (?:fee|charge)|(?:group|head office|corporate) (?:re)?(?:charge|allocation)',
    ),
  ],
  ['deposit', w('kaution\\w*|mietkaution|security deposit|rental deposit')],
  ['loan', w('tilgung\\w*|darlehen\\w*|kredit(?:rate|raten|tilgung)|loan|loan repayment')],
  [
    'private',
    w('privat|privatentnahme|privatkauf|privatanteil|private (?:expense|purchase|use)|personal (?:expense|purchase)'),
  ],
  ['asset', w('anlagevermoegen|aktivierungspflichtig|capex|fixed asset|capital expenditure')],
  [
    'vat',
    w(
      `ustva|umsatzsteuer ?(?:voranmeldung|zahllast|vorauszahlung)|` +
        `ust ?(?:voranmeldung|zahllast|vorauszahlung)|(?:umsatzsteuer|mehrwertsteuer|ust|mwst|vat)(?: fuer|` +
        ` for)? (?:${MONTH_WORD}|q[1-4]|[1-4] quartal|quarter)|vat (?:payment|return)`,
    ),
  ],
  [
    'trial',
    w(
      'test ?(?:bestellung|buchung|kauf|auftrag|rechnung|zahlung|order|purchase|transaction|payment|booking|' +
        'entry|eintrag)|(?:nur|bloss) (?:ein |zum )?test|(?:only|just) a test',
    ),
  ],
  [
    'transfer',
    w(
      'geldtransit|umbuchung|kontouebertrag|(?:account|internal|cash|bank) (?:transfer|top up)|cash pool\\w*|' +
        'from head office|von (?:der )?zentrale',
    ),
  ],
]

const SIGNALS: [Signal, RegExp][] = [
  ['cancelled', w('(?:ersetzt|abgeloest|korrigiert|neu berechnet) durch|(?:replaced|superseded|corrected) by')],
  ['replaces', w('ersetzt|ersatz fuer|replaces|replacement for|supersedes')],
  [
    'cancelled',
    w(
      'storniert|storno|storn|stornierung|annulliert|cancelled|canceled|cancellation|void|voided|ungueltig|' +
        'hinfaellig|nicht (?:buchen|werten|zaehlen|beruecksichtigen)|bitte loeschen|' +
        'do not (?:book|count|include)|please (?:ignore|delete)|testbuchung|test (?:booking|entry)|' +
        'nur (?:ein )?test|nicht zustande(?: gekommen)?|geplatzt|fell through|called off|' +
        '(?:rechnung|rg|re|invoice|bestellung|auftrag|order) (?:(?:wurde|ist|was|is|' +
        'has been) )?(?:zurueckgezogen|withdrawn|entfaellt|entfallen)',
    ),
  ],
  [
    'move',
    w(
      '(?:falsche|wrong) (?:kostenstelle|kst|cost cent(?:er|re)|abteilung|department|region|filiale)|umbuchen|' +
        'please move|please (?:charge|allocate|assign) to|(?:irrtuemlich|faelschlich|versehentlich|' +
        'aus versehen) (?:bei|auf|in) (?:uns|hier|unserer)|(?:booked|posted|charged) (?:to|with|' +
        'at) us (?:by mistake|in error)|(?:by mistake|in error|mistakenly) (?:booked|posted|charged) (?:to|with|' +
        'at) us|(?:bitte )?(?:der |dem )?(?:\\w+ )?(?:zurechnen|zuordnen|umhaengen)|' +
        '(?:gehoert|belongs) (?:zu|zur|to|in) (?:kostenstelle|kst|cost cent(?:er|re)|abteilung|department|region|' +
        'filiale)|(?:umsatz|erloes|kosten|betrag|revenue|sales?|costs?|amount) (?:bitte |please )?(?:dort|' +
        'dorthin|there)|(?:umsatz|erloes|kosten|betrag|revenue|sales?|costs?|amount) (?:steht|gehoert|gehoeren|' +
        'geht|zaehlt|belongs?|goes|counts?) (?:\\w+ ){0,4}?(?:zu|zur|zum|an|fuer|bei|to|for|with)',
    ),
  ],
  ['gross', w(`brutto\\w*|gross amount|${WITH_TAX}`)],
  [
    'duplicate',
    w(
      'doppelt(?:e|er)?|dublette|duplicate|(?:bereits|schon) (?:(?:in|im|mit)(?: der| dem|' +
        ' den)? \\w+ )?(?:gebucht|erfasst|berechnet|gemeldet|enthalten)|' +
        '(?:bereits|schon) (?:in|im)(?: der| dem)? \\w*(?:meldung|bericht|report|liste|vormonat)|' +
        '(?:im|in) (?:der |dem )?\\w+ (?:bereits |schon )?gemeldet|' +
        'already (?:in|on) (?:the |our )?(?:\\w+ )?(?:report|list)|' +
        'already (?:booked|invoiced|reported|included|counted)|twice|zweimal (?:gebucht|erfasst)',
    ),
  ],
  [
    'returned',
    w(
      'retoure?|retourniert|ruecksendung|rueckgabe|(?:kommt|geht|kam|ging|ware|alles) (?:komplett |' +
        'wieder )?(?:zurueck|retour)|zurueck(?:geschickt|gesendet|gegeben|genommen)|' +
        'goods (?:returned|coming back)|returned|sent back|will be returned|' +
        'gutschrift (?:folgt|kommt|im|in|steht aus)|(?:bekommt|erhaelt) (?:eine )?gutschrift|wird gutgeschrieben|' +
        'credit (?:note )?(?:to follow|follows|pending|will follow|outstanding)|to be credited',
    ),
  ],
  ['credit', w('gutschrift|credit note|credit memo|rueckerstattung|erstattung|refund|refunded|rebate')],
  [
    'wrong',
    w(
      'falsch|falscher|fehler|tippfehler|wrong|typo|incorrect|muss(?:te)? .* (?:heissen|sein)|' +
        'should (?:be|read)|richtig (?:ist|waere)|betrag (?:pruefen|stimmt nicht)|strittig|streitig|reklamation|' +
        'reklamiert|disputed|in klaerung|zu klaeren|ungeklaert|unklar|unclear|under review|' +
        'bitte (?:pruefen|klaeren)|please (?:check|verify)|to be (?:checked|confirmed)',
    ),
  ],
]

// "Nicht storniert", "keine Retoure", "Storno zurückgenommen": the word is there, its meaning is not.
const DENIED = new RegExp(
  '\\b(?:nicht|kein|keine|keinen|keiner|weder|ohne|statt|not|no|never|without|instead of|(?:retoure|' +
    'ruecksendung|gutschrift|return|credit note)(?: wurde| ist| was| is)?) (?:(?:mehr|wirklich|komplett|ganz|' +
    'weitere|als|eine|die|yet|been|be|any|a) )?$',
)
const UNDONE = new RegExp(
  '^ (?:(?!(?:rechnung|rg|re|invoice|auftrag|bestellung|order) )[a-z]+ ){0,2}(?:zurueckgenommen|' +
    'zurueckgezogen|aufgehoben|rueckgaengig|widerrufen|withdrawn|reversed|revoked|undone|eingeloest|' +
    'redeemed)\\b|^ (?:[a-z0-9]+ ){0,4}(?:war|was|ist|is) (?:ein |an? |nur |only )*(?:versehen|irrtum|' +
    'irrtuemlich|fehler|mistake|error|in error|by mistake)\\b',
)
/** "Zürich and back": it was a passenger who returned. */
const TRAVEL = w(
  '\\w*(?:billett?|ticket)e?s?|fahrkarten?|(?:bahn|zug|taxi|rueck)?fahrt|(?:rueck)?flug|bahn|zug|train|' +
    'flight|trip|journey|hin (?:und|u)',
)
/** Something else was cancelled or came back: the insurance, the pallets, an appointment, a reminder to pay. */
const ELSE = w(
  '(?:transport)?versicherung|insurance|express\\w*|termin|appointment|meeting|besichtigung|palett\\w*|' +
    'pallets?|leergut|verpackung\\w*|packaging|empties|kisten|crates|mahnung\\w*|reminder|skonto|rabatt|' +
    'discount',
)
/** "Lieferung Dezember storniert": a later part of the order, and not what this row is about. */
const PIECE =
  '(?:(?:teil|rest|folge|nach)?(?:lieferung|rate|abruf|bestellung|auftrag)|delivery|order|shipment|' +
  'instal?lment|call off)(?:en|s)?'
const LATER = new RegExp(
  `\\b(?:${MONTH_WORD}) (?:${PIECE})\\b|\\b(?:${PIECE}) (?:(?:fuer|im|for|in|of)(?: den)? )?(?:${MONTH_WORD})\\b`,
)
/** The invoice was sent twice, by post and by mail. It is still one invoice. */
const POSTED = new RegExp(
  '\\b(?:doppelt|zweimal|twice|duplicate)\\b.*\\b(?:verschickt|versandt|versendet|gesendet|geschickt|' +
    'zugestellt|gemailt|sent|mailed|posted|emailed)\\b|\\b(?:verschickt|versandt|gesendet|geschickt|sent|' +
    'mailed)\\b.*\\b(?:doppelt|zweimal|twice)\\b',
)
/** Somebody has taken care of it, or it is only a part of something. */
const SETTLED = new RegExp(
  '\\b(?:schon|bereits|already)\\b.*\\b(?:abgezogen|beruecksichtigt|verrechnet|deducted|considered|settled|' +
    'offset)\\b|\\bnur einmal (?:gebucht|erfasst|berechnet|gezaehlt|bezahlt)\\b|' +
    '\\bonly (?:booked|entered|counted|posted|paid) once\\b|\\b(?:haelfte|half|anteil|anteilig|aufgeteilt|split|' +
    'share)\\b',
)
const HARMLESS = w(
  'reverse charge|(?:ohne|excl|plus|zzgl) (?:\\d+ ?% )?(?:ust|mwst|vat|umsatzsteuer)|steuerfrei|tax free|' +
    'vat exempt|nachlass|rabatt|skonto|discount|(?:abzgl|abzueglich|minus|less) \\d+(?: \\d+)? ?%|' +
    'sonderpreis|special price|preis (?:un)?veraendert|price (?:un)?changed|korrigiert|corrected|' +
    '(?:bestell|auftrags|liefer|order|po|delivery) ?(?:nr|nummer|no|number|schein|note) (?:fehlt|folgt|' +
    'missing|follows|to follow)(?: noch)?',
)

/** What rules make of a note. Undefined if none of them knows it. */
export function signalIn(note: string, month: string): Said | undefined {
  // Two cells beside a booking are two notes: "38 pallets" and "wrong cost centre".
  const pieces = note.split(' · ')
  if (pieces.length > 1) {
    const said = pieces.map((piece) => signalIn(piece, month))
    return said.find((s) => s && s.signal !== 'none') ?? said.find(Boolean)
  }
  // The date of an order says nothing about the invoice: "AB 4471 v. 08.12.2025, Abnahme am 25.03."
  const remark = note.replace(
    /(?<!\p{L})(?:AB|Auftrag|Auftragsbestätigung|Bestellung|bestellt|beauftragt|Order|ordered|PO|Angebot|Quote|Vertrag|Contract)(?!\p{L})[^,;]*?(?:v\.|vom|am|of|on|dated|from)\s*\d{1,2}[./]\d{1,2}[./]?(?:\d{2,4})?/giu,
    ' ',
  )
  const text = fold(remark)
  if (!text) return note.trim() ? { signal: 'none' } : undefined
  const topic = EXCLUDED.find(([, list]) => list.test(text))
  const [first, words] = topic
    ? (['excluded', topic[1].exec(text)] as const)
    : (SIGNALS.map(([signal, list]) => [signal, list.exec(text)] as const).find(([, found]) => found) ?? [])
  const [before, after] = words ? [text.slice(0, words.index), text.slice(words.index + words[0].length)] : ['', '']
  const near = [...before.trim().split(' ').slice(-3), ...after.trim().split(' ').slice(0, 2)].join(' ')
  const other =
    ((first === 'cancelled' || first === 'returned' || first === 'credit') && ELSE.test(near)) ||
    (first === 'returned' && TRAVEL.test(text))
  const real =
    words &&
    !DENIED.test(before) &&
    !UNDONE.test(after) &&
    !SETTLED.test(text) &&
    !other &&
    !(first === 'duplicate' && POSTED.test(text))
  if (real && topic) return { signal: 'excluded', topic: topic[0] }
  if (first === 'cancelled' && LATER.test(text) && nearest(monthsIn(LATER.exec(text)![0])[0], month) > month)
    return { signal: 'none' }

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
export const isReturn = (item: string) =>
  /^(?:retouren?|ruecksendung(?:en)?|ruecknahmen?|rueckgaben?|gutschrift(?:en)?|returned|returns?|refunds?|credit notes?)\b(?! (?:freight|shipping|shipments?|transport|trips?|tickets?|flights?|journey|fracht|fahrt|porto|versand|service|labels?|policy))/.test(
    fold(item),
  )
/** These words leave no doubt that the amount goes back. "Return" alone can be a journey or a delivery. */
export const isCredit = (item: string) =>
  /^(?:gutschrift(?:en)?|storno(?:s|rechnung|buchung)?|refunds?|credit (?:notes?|memos?)|rueckerstattung(?:en)?|erstattung(?:en)?)\b/.test(
    fold(item),
  )

/** "Return of the container" on the bill of a haulier is a journey. */
export const isTransport = (text: string) =>
  /\b(?:carriage|freight|haulage|haulier|transport\w*|shipping|courier|logisti\w+|fracht\w*|spedition\w*|kurier\w*|versand\w*|porto|postage|delivery)\b/.test(
    fold(text),
  )
/** "Retoure zu LS-27-0305" beside another number is the booking of what came back, and not the sale. */
export const isReturnOf = (note: string, own: string) =>
  /^(?:teil)?(?:retoure|ruecksendung|ruecknahme|rueckgabe|gutschrift|returned|returned? goods|goods returned|return|credit(?: note)?) (?:zu|zur|zum|von|aus|fuer|of|for|to|from|on)\b/.test(
    fold(note),
  ) &&
  !!own &&
  note.split(/[\s,;:()]+/).some((word) => /\d{3}/.test(word) && fold(word) !== fold(own))
/** "Lieferschein fehlt noch", "invoice not here yet": the booking counts, but its paper is not there. */
export const isWaiting = (note: string) =>
  new RegExp(
    `\\b${PAPER}\\b(?: \\w+){0,2} (?:fehlt|fehlen|folgt|(?:noch )?nicht da|(?:noch )?nicht erhalten|` +
      `liegt (?:noch )?nicht vor|steht (?:noch )?aus|missing|not (?:here|received|in)|outstanding|follows|` +
      `to follow)\\b|\\b(?:missing|no|waiting for|awaiting|warten? auf|noch kein\\w*|` +
      `ohne) (?:the )?${PAPER}\\b(?: (?:yet|noch))?$`,
  ).test(fold(note))
const PAPER =
  '(?:\\w*lieferschein|(?!um|be|an|ver)\\w*rechnung|beleg|unterschrift|abnahmeprotokoll|' +
  '(?:proof of )?delivery(?: note)?|delivery note|invoice|receipt|signature|purchase order)'

/** Does a note name a day? */
export const namesDay = (note: string) =>
  /(?<!\d)\d{1,2}\.\s?\d{1,2}\.(?!\d{3})/.test(note) || new RegExp(`\\b\\d{1,2} ${MONTH_WORD}\\b`).test(fold(note))

/** What the status or the kind of document says. Systems like short codes, and some have a column for each. */
export function statusIn(status: string, month: string): Said | undefined {
  const pieces = status.split(' · ')
  if (pieces.length > 1) {
    // "Refund, refunded" is the refund itself. "Order, refunded" is an order that is over.
    const said = pieces.map((piece) => statusIn(piece, month))
    return said.find((s) => s?.signal === 'credit') ?? said.find((s) => s && s.signal !== 'none') ?? said.find(Boolean)
  }
  const text = fold(status)
  if (/^(?:gu|gs|gut|cn|cm|cr|dg|kg)$/.test(text)) return { signal: 'credit' }
  if (/^(?:entwurf|draft|angebot|offer|quote|quotation)$/.test(text)) return { signal: 'excluded', topic: 'draft' }
  if (/^(?:pending(?: payment)?|on hold|awaiting payment|zahlung ausstehend|wartet auf zahlung)$/.test(text))
    return { signal: 'excluded', topic: 'pending' }
  // An order that was refunded is over. A refund is a booking of its own, with a minus.
  if (
    /^(?:failed|fehlgeschlagen|abgebrochen|aborted|expired|abgelehnt|declined|rejected|(?:fully )?refunded|(?:zurueck|rueck)?erstattet|returned|retourniert|charge ?back)$/.test(
      text,
    )
  )
    return { signal: 'cancelled' }
  return signalIn(status, month)
}

/** The other amount a note names, as in "richtig sind 1.250,00". Only if there is exactly one. */
export function amountIn(note: string, written: number): number | undefined {
  // "Hydraulic oil HLP 46, corrected" names an oil. Money has cents, thousands, a currency, or a word such as "should
  // be" in front.
  const isMoney = (word: string, i: number, all: string[]) =>
    /[.,'’]\d/.test(word) ||
    /^(?:eur|euro|usd|chf|gbp|[€$£])/i.test(all[i + 1] ?? '') ||
    /^(?:richtig|korrekt|statt|sondern|sind|ist|sein|waeren?|nur|auf|be|is|are|instead|correct|only|eur|euro|usd|chf|gbp|[€$£])$/.test(
      fold(all[i - 1] ?? '') || (all[i - 1] ?? ''),
    )
  const words = note
    .replace(/\d{1,2}\.\d{1,2}\.(?:\d{2,4})?/g, ' ')
    .replace(/[€$£]/g, ' $& ')
    .split(/\s+|(?<=\d)[.,;:!?]+(?!\d)/)
    .filter(Boolean)
  const numbers = words
    .map((word, i, all) =>
      /^-?\d/.test(word) && !/^(?:19|20)\d\d$/.test(word) && isMoney(word, i, all) ? parseNumber(word) : undefined,
    )
    .filter((n) => n !== undefined && Math.abs(n) >= 10)
  const [right, more] = [...new Set(numbers.map((n) => Math.abs(n!)))].filter((n) => n !== Math.abs(written))
  return right && !more ? Math.sign(written) * right : undefined
}

/** "Rent March" is about March. "Ordered on 12 March" is not. */
export const isAbout = (text: string, month: string) =>
  new RegExp(
    `(?<!\\d\\.? ?|(?:bestell|auftrag|angebot|order|quote)\\w* (?:vom |of |from |im |` +
      `in )?)(?:${MONTH_WORD})\\b|(?<![\\d.])(?:0?[1-9]|1[0-2]) 20\\d\\d\\b`,
    'g',
  ).exec(fold(text)) !== null && monthsIn(text).some((m) => month.endsWith(m))

/**
 * "Offen" beside "berechnet" is an order without an invoice. Beside "bezahlt" it is an invoice nobody
 * has paid yet, and that counts. Returns the words that stand for orders without an invoice.
 */
export function invoicing(list: string[]): Set<string> | undefined {
  const [done, waiting] = [
    /^(?:berechnet|fakturiert|abgerechnet|in rechnung gestellt|rechnung (?:gestellt|erstellt|versandt|verschickt|geschrieben)|(?:fully )?(?:invoiced|billed)|invoice sent)$/,
    /^(?:offen|open|in (?:arbeit|bearbeitung|produktion|progress)|bestaetigt|confirmed|bestellt|ordered|beauftragt|geplant|planned|angelegt|geliefert|delivered|ausgeliefert|(?:noch )?(?:nicht|zu) (?:berechnet|berechnen|fakturieren|fakturiert)|(?:not (?:yet )?|un|to be )(?:invoiced|billed)|offener auftrag|open order)$/,
  ]
  const words = list.filter(Boolean)
  return words.filter((s) => done.test(fold(s))).length >= words.length / 2
    ? new Set(words.filter((s) => waiting.test(fold(s))))
    : undefined
}

/** One invoice, split between two units on purpose. */
export const isShare = (note: string) => /\b(?:haelfte|half|anteil|anteilig|aufgeteilt|split|share)\b/.test(fold(note))

/** Names people type to try something out. "Test & Mess GmbH" is a company. */
const TRIAL = new RegExp(
  '^(?:test\\w{0,3}(?: \\d+)?|test ?(?:kunde|firma|lieferant|gmbh|ag|customer|supplier|company|buchung|' +
    'booking|entry|eintrag|rechnung|invoice|data|daten)|dummy(?: \\w+)?|demo(?: ?(?:kunde|customer))?|(?:max|' +
    'erika) mustermann|muster ?(?:kunde|firma|lieferant|mann|gmbh|ag)|(?:john|jane) doe|x{3,}|asdf\\w*)$',
)

/** What a booking says about itself: its note, or what it is for. */
export function saidBy(
  e: { remark: string; party: string; item: string; group: string; section: string },
  month: string,
): Said | undefined {
  if (TRIAL.test(fold(e.party)) || (!e.party && TRIAL.test(fold(e.item)))) return { signal: 'excluded', topic: 'trial' }
  // The tax adviser is paid for the VAT return, and does not pay the VAT.
  const isFee =
    /\b(?:steuerberat\w*|stb|\w*kanzlei|wirtschaftspruef\w*|treuhand\w*|buchhaltungs\w*|tax advis\w*|accountants?|accounting|bookkeep\w*|honorar\w*|beratung\w*|fees?)\b/.test(
      fold(`${e.party} ${e.item} ${e.group}`),
    )
  const [note, ...rest] = [e.remark, e.item, e.group, e.section]
    .map((text) => signalIn(text, month))
    .map((said): Said | undefined => (said?.topic === 'vat' && isFee ? { signal: 'none' } : said))
  const thing = rest.find((s) => s?.signal === 'excluded' || s?.signal === 'period' || s?.signal === 'move')
  // "Deposit for an excavator", and the note says that it goes back at the end: it stays a deposit.
  return (
    (note && note.signal !== 'none' && !(note.signal === 'returned' && thing?.signal === 'excluded') ? note : thing) ??
    note
  )
}

// ---- other months ----------------------------------------------------------------------------------

/** Words that tie a booking to the day something was delivered or done. */
const MOVES = new RegExp(
  `\\b(?:nachmeldung|nachtrag|nachbuchung|nachgemeldet|nachgebucht|late (?:booking|posting|entry)|` +
    `lieferung|liefertermin|geliefert|ausgeliefert|leistung|leistungszeitraum|abnahme|delivery|delivered|` +
    `service|shipped|versand|gehoert|gehoert (?:in|zu|zum)|belongs|betrifft|relates|abgrenzung|accrual|` +
    `erbracht|versendet|mietzeit\\w*|mietdauer|rental|hired?|einsatz\\w*|zeitraum|period|nutzung\\w*|` +
    `warenausgang|dispatch\\w*|abhol\\w*|abgeholt|pick ?up|picked up|collect(?:ed|ion)|(?:geht|gehen|ging|` +
    `goes|go|kommt|kommen|leaves?|ships?|wird|werden|erst|only) (?:\\w+ ){0,5}(?:raus|ab|weg|hinaus|out|off|` +
    `warehouse|lager|haus|geliefert|verschickt)|leaves|verlaesst|(?:fuer|` +
    `for)(?: den)?(?: monat)? ${MONTH_WORD})\\b`,
)

/** Another month a remark names, by a day or by its name. */
export function monthNamed(remark: string, month: string): string | undefined {
  const [year] = month.split('-')
  const day = /(?<!\d)(\d{1,2})\.\s?(\d{1,2})\.(\d{4}|\d{2})?(?!\d)/.exec(remark)
  if (day) {
    const near = [day[3], year, String(+year + 1), String(+year - 1)]
      .filter(Boolean)
      .map((y) => parseDate(`${day[1]}.${day[2]}.${y}`))
    const date = day[3]
      ? near[0]
      : near.filter(Boolean).sort((a, b) => distance(a!.slice(0, 7), month) - distance(b!.slice(0, 7), month))[0]
    return date && !date.startsWith(month) && distance(date.slice(0, 7), month) <= 6 ? date.slice(0, 7) : undefined
  }
  const named = monthsIn(remark)[0]
  const full = named && nearest(named, month)
  return full && full !== month && distance(full, month) <= 6 ? full : undefined
}

const ROMAN = ['i', 'ii', 'iii', 'iv']
/** "Bonus for the first half-year" is paid when it is over. */
const AFTERWARDS = new RegExp(
  '\\b(?:\\w*bon(?:us|i)|rueckverguetung|rebate|\\w*abrechnung|nach(?:berechnung|zahlung|belastung)|' +
    'settlement|gutschrift|erstattung|refund)\\b',
)
const SPAN = new RegExp(
  `\\b(?:\\d{1,2} )?(${MONTH_WORD})(?: (20\\d\\d))? (?:bis |to |until |till )?(?:\\d{1,2} )?(${MONTH_WORD})(?: (20\\d\\d))?\\b`,
)

/** Several months a text speaks about: "II. Quartal 2026", "April–Juni", "01.01.–31.12.2026", "2. Halbjahr". */
export function periodIn(note: string, month: string): { from: string; to: string } | undefined {
  const text = fold(note)
  const months = (year: string | undefined, first: number, count: number) => {
    const near = nearest(`${year ?? ''}-${String(first).padStart(2, '0')}`, month)
    const from = !year && near > month && AFTERWARDS.test(text) ? shiftMonth(near, -12) : near
    return { from, to: shiftMonth(from, count - 1) }
  }
  const part =
    /\b(?:([1-4]|iv|i{1,3}) (quartal|quarter|halbjahr|half year)|(quartal|quarter|halbjahr) ([1-4]|iv|i{1,3})|(q|hj)([1-4]))(?: (20\d\d))?\b/.exec(
      text.replace(/\b(q|hj) ([1-4])\b/, '$1$2'),
    )
  if (part) {
    const [n, size] = [part[1] ?? part[4] ?? part[6], /^h/.test(part[2] ?? part[3] ?? part[5]) ? 6 : 3]
    return months(part[7], ((ROMAN.indexOf(n) + 1 || Number(n)) - 1) * size + 1, size)
  }
  const dates =
    /(?<!\d)(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})?\s*(?:-|–|—|bis|to)\s*(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})/.exec(note)
  if (dates) {
    const to = parseDate(`${dates[4]}.${dates[5]}.${dates[6]}`)?.slice(0, 7)
    const from = parseDate(`${dates[1]}.${dates[2]}.${dates[3] ?? dates[6]}`)?.slice(0, 7)
    return from && to && from < to ? { from, to } : undefined
  }
  const [, a, b, c, d] =
    /(?<![\d./])(0?[1-9]|1[0-2])[./](20\d\d)\s*(?:-|–|—|bis|to)\s*(0?[1-9]|1[0-2])[./](20\d\d)(?!\d)/.exec(note) ?? []
  if (a) return { from: `${b}-${a.padStart(2, '0')}`, to: `${d}-${c.padStart(2, '0')}` }
  const named = SPAN.exec(text)
  if (named) {
    const [a, b] = [named[1], named[3]].map((word) => monthsIn(word)[0])
    const year = named[4] ?? named[2]
    const [from, to] = [nearest(`${year ?? ''}${a}`, month), nearest(`${year ?? ''}${b}`, month)]
    return from < to ? { from, to } : from > to ? { from: shiftMonth(from, year ? -12 : 0), to } : undefined
  }
  // A fee for a whole year that has not begun yet.
  const year =
    /\b(?:jahres\w*|annual|yearly|wartung\w*|maintenance|lizenz\w*|licen[cs]es?|abo\w*|subscription|beitrag|membership)\b.*\b(20\d\d)\b/.exec(
      text,
    )
  return year && year[1] > month.slice(0, 4) ? { from: `${year[1]}-01`, to: `${year[1]}-12` } : undefined
}
