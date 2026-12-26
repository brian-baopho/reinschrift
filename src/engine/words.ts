// What people call things. German and English, always compared in folded form (see fold in values.ts).
// The list decides most cases. What it does not know is settled by the numbers themselves
// (quantity x price = amount), by the language model, or by a question.

import type { Role } from './types.ts'
import { fold, MONTH_WORD, monthsIn, parseDate } from './values.ts'

const w = (words: string) => new RegExp(`\\b(?:${words})\\b`)

const NOTHING = w('abw|abweichung|diff|differenz|delta|var|variance|veraenderung|change|prozent|percent|anteil|share|quote|marge|margin|db|deckungsbeitrag|rohertrag|provision|commission|kumuliert|kum|ytd|cumulative|cum|aufgelaufen|lfd|lfd nr|pos|pos nr|zeile|vorjahr|vj|py|last year|prior year|previous year|vorjahresmonat|rabatt|discount|skonto|gewicht|weight')
const GROSS = w('brutto|gross|bruttobetrag|bruttoumsatz|bruttowert|(?:inkl|incl|inclusive|including|einschl|mit|with) (?:\\d+ ?%? ?)?(?:mwst|ust|vat|tax|steuer)')
const NET = w('netto|net|nettobetrag|nettoumsatz|nettowert|(?:ohne|exkl|excl|excluding|zzgl|vor|before) (?:\\d+ ?%? ?)?(?:mwst|ust|vat|tax|steuer)')

/** The first line that fits wins, so the order matters: "Rechnungsdatum" is a date before it is a number. */
const ROLES: [Role, RegExp][] = [
  ['plan', w('plan|planwert|budget|soll|forecast|fc|target|ziel|prognose|hochrechnung')],
  ['before', w('vormonat|vm|prior month|previous month|last month|vorperiode|prev')],
  ['gross', GROSS],
  ['amount', NET],
  ['tax', w('mwst|ust|umsatzsteuer|mehrwertsteuer|vat|tax|steuer|steuerbetrag')],
  ['ignore', NOTHING],
  ['delivery', w('liefer ?datum|lieferdat|liefertag|leistungs ?datum|leistungsmonat|leistungszeitraum|delivery date|delivered|service date|service period|ship date|shipped|versanddatum|period')],
  ['date', /datum|\b(?:date|dat|tag|day|posted|gebucht am|buchungstag|belegdat|redat)\b/],
  ['currency', w('waehrung|waehrg|whrg|whg|wkz|currency|curr|cur|ccy')],
  ['party', w('(?:kunden?|customer|client|debitor|debitoren|lieferanten?|supplier|vendor|kreditor) ?name|name (?:des )?(?:kunden|lieferanten)')],
  ['account', w('(?:kd|kunden?|debitoren|debitor|customer|client|lieferanten|kreditoren|kreditor|supplier|vendor|account) ?(?:nr|no|nummer|number|id|code)')],
  ['id', w('(?:re|rg|rechnungs?|rechn|beleg|bel|invoice|inv|document|doc|voucher|auftrags?|order|bestell|buchungs?|vorgangs?|journal|posting|transaction|trx|bon|receipt|ref|referenz|reference) ?(?:nr|no|nummer|number|id|num|code)?|nr|no|nummer|number|id|belegnr|renr|vorgang')],
  ['quantity', w('menge|anzahl|stueck|stueckzahl|stk|qty|quantity|pcs|pieces|units|units sold|stunden|std|hours|hrs|einheiten|absatz|tage|days')],
  ['price', w('(?:einzel|stueck|unit|item|listen|list|verkaufs|e) ?(?:preis|price|cost|kosten)|preis|price|ep|vk|stundensatz|satz|hourly rate|day rate|rate|(?:je|pro|per) (?:stueck|stk|unit|einheit|stunde|hour)|preis je .*')],
  ['group', w('warengruppen?|wgr|wg|produktgruppe|artikelgruppe|sortiment|kategorie|category|product (?:group|line|family)|produktlinie|kostenart|aufwandsart|cost (?:type|category|element)|expense (?:type|category)|type of cost|sachkonto|konto|kontobezeichnung|gl account|gruppe|group|segment|artikel|produkt|product|item|article|bezeichnung|beschreibung|description|leistung|service|position')],
  ['status', w('status|bearbeitungsstand|state|zustand|belegart|vorgangsart|buchungsart|typ|type|art|doc type|kz|kennzeichen')],
  ['remark', w('bemerkung|bemerkungen|bem|notiz|notizen|kommentar|anmerkung|hinweis|vermerk|text|info|infos|remarks?|comments?|notes?|memo|zusatz|buchungstext|verwendungszweck|sonstiges')],
  ['unit', w('region|vertriebsregion|gebiet|vertriebsgebiet|filiale|standort|niederlassung|abteilung|abt|department|dept|kostenstelle|cost cent(?:er|re)|kst|shop|store|outlet|kanal|channel|vertriebskanal|branch|bereich|sparte|gesellschaft|entity|land|country|markt|market|werk|plant|team|verkaufsstelle|business unit|bu|division|location|site')],
  ['party', w('kunde|kunden|customer|client|abnehmer|debitor|account|key account|lieferant|supplier|vendor|kreditor|creditor|haendler|reseller|dealer|partner|geschaeftspartner|empfaenger|payee|firma|company|name|auftraggeber|besteller|buyer|zahlungsempfaenger|verein|patient|mandant|sold to')],
  ['amount', w('betrag|betraege|umsatz|umsaetze|amount|amt|sales|revenue|rev|erloes|erloese|wert|warenwert|value|kosten|costs?|aufwand|aufwendungen|expense|expenses|turnover|total|summe|gesamt|gesamtpreis|gesamtbetrag|ausgaben|spend|spending|einnahmen|income|ist|actual|actuals|eur|teur|t eur|tsd eur|k eur|chf|usd|gbp|\\w+(?:betrag|umsatz|umsaetze|erloese?|aufwand|kosten|wert)')],
]

export function roleOf(title: string): Role | undefined {
  const t = fold(title)
  return t ? ROLES.find(([, words]) => words.test(t))?.[0] : undefined
}

export const isNet = (title: string) => NET.test(fold(title))

const TOTAL = /^(?:zwischen|gesamt|end|teil|monats|netto)?summen?\b|^gesamt(?:umsatz|kosten|betrag|ergebnis)?\b|^(?:sub ?|grand )?totals?\b|^uebertrag\b|^insgesamt\b|^saldo\b|^sum\b|^alle (?:kunden|regionen|filialen|abteilungen)\b/
/** A label such as "Summe Nord" or "Total". "Gesamtschule" is a customer. */
export const isTotalLabel = (text: string) => TOTAL.test(fold(text).replace(/^[\d ]+/, '')) || /^\s*[Σ∑]/.test(text)

/** Thousands or millions, as in "Umsatz in T€", "kEUR", "in 1.000 EUR". */
export function scaleIn(text: string): number {
  if (/\bT ?(?:€|EUR|USD|CHF|GBP)|\bk ?(?:€|EUR|USD|CHF|GBP|\$|£)|\bTsd\b|\bin thousands?\b|['’]000|\bin 1[.,]?000\b|\(k\)/i.test(text)) return 1000
  if (/\bMio\b|\bin millions?\b|\bm ?(?:€|EUR)\b/i.test(text)) return 1e6
  return 1
}

/** "inkl. 19 % MwSt", "VAT 20%": the share of tax, or 0 if the rate is not given, undefined if it is not about tax. */
export function taxIn(text: string): number | undefined {
  const t = fold(text)
  if (!GROSS.test(t)) return undefined
  const rate = /(\d{1,2}(?:[.,]\d)?)\s*%/.exec(text)
  return rate ? Number(rate[1].replace(',', '.')) / 100 : 0
}

// ---- remarks ---------------------------------------------------------------------------------------

export type Signal = 'cancelled' | 'returned' | 'cutoff' | 'duplicate' | 'gross' | 'credit' | 'wrong'

const SIGNALS: [Signal, RegExp][] = [
  ['cancelled', w('storniert|storno|stornierung|annulliert|cancelled|canceled|cancellation|void|voided|ungueltig|hinfaellig|nicht (?:buchen|werten|zaehlen|beruecksichtigen)|bitte loeschen|do not (?:book|count|include)|please (?:ignore|delete)|testbuchung|test (?:booking|entry)|nur (?:ein )?test')],
  ['duplicate', w('doppelt(?:e|er)?|dublette|duplicate|bereits (?:gebucht|erfasst|berechnet|gemeldet|enthalten)|schon (?:gebucht|erfasst|gemeldet|enthalten)|already (?:booked|invoiced|reported|included|counted)|twice|zweimal (?:gebucht|erfasst)')],
  ['returned', w('retoure?|retourniert|ruecksendung|rueckgabe|(?:kommt|geht|kam|ging|ware|alles) (?:komplett |wieder )?(?:zurueck|retour)|zurueck(?:geschickt|gesendet|gegeben|genommen)|goods (?:returned|coming back)|returned|sent back|will be returned|gutschrift (?:folgt|kommt|im|in|steht aus)|(?:bekommt|erhaelt) (?:eine )?gutschrift|wird gutgeschrieben|credit (?:note )?(?:to follow|follows|pending|will follow|outstanding)|to be credited')],
  ['gross', w('brutto|brutto erfasst|gross amount|inkl (?:\\d+ ?% )?(?:mwst|ust)|incl (?:\\d+ ?% )?vat')],
  ['credit', w('gutschrift|credit note|credit memo|rueckerstattung|erstattung|refund|refunded|rebate')],
  ['wrong', w('falsch|falscher|fehler|tippfehler|wrong|typo|incorrect|muss(?:te)? .* (?:heissen|sein)|should (?:be|read)|richtig (?:ist|waere)|betrag (?:pruefen|stimmt nicht)')],
]

// "Nicht storniert", "keine Retoure", "Storno zurückgenommen": the word is there, its meaning is not.
const DENIED = /\b(?:nicht|kein|keine|keinen|keiner|weder|ohne|statt|not|no|never|without|instead of|(?:retoure|ruecksendung|gutschrift|return|credit note)(?: wurde| ist| was| is)?) (?:(?:mehr|wirklich|komplett|ganz|weitere|als|eine|die|yet|been|be|any|a) )?$/
const UNDONE = /^ (?:[a-z]+ ){0,2}(?:zurueckgenommen|zurueckgezogen|aufgehoben|rueckgaengig|widerrufen|withdrawn|reversed|revoked|undone)\b/

/** Rules for the most common remarks. Returns nothing for the many harmless ones. */
export function signalIn(remark: string, month: string): { signal: Signal; month?: string } | undefined {
  const text = fold(remark)
  if (!text) return undefined
  const other = otherMonth(remark, month)
  if (other) return { signal: 'cutoff', month: other }
  for (const [signal, words] of SIGNALS) {
    const found = words.exec(text)
    if (!found) continue
    const [before, after] = [text.slice(0, found.index), text.slice(found.index + found[0].length)]
    return DENIED.test(before) || UNDONE.test(after) ? undefined : { signal }
  }
  return undefined
}

const FOR_MONTH = new RegExp(`\\b(?:fuer|for)(?: den)?(?: monat)? ${MONTH_WORD}\\b`)

/** "Lieferung 02.12." or "Leistung Dezember": the month a remark moves the booking to, if it is another one. */
function otherMonth(remark: string, month: string): string | undefined {
  const text = fold(remark)
  if (!w('lieferung|liefertermin|geliefert|ausgeliefert|leistung|leistungszeitraum|delivery|delivered|service|shipped|versand|gehoert|gehoert (?:in|zu|zum)|belongs|betrifft|relates|abgrenzung|accrual|erbracht|versendet|warenausgang').test(text) && !FOR_MONTH.test(text)) return undefined
  if (w('gutschrift|credit').test(text)) return undefined
  return monthNamed(remark, month)
}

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
  if (!named) return undefined
  const full = named.startsWith('-') ? [+year - 1, +year, +year + 1].map((y) => y + named).sort((a, b) => distance(a, month) - distance(b, month))[0] : named
  return full !== month && distance(full, month) <= 6 ? full : undefined
}

export function distance(a: string, b: string): number {
  const n = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7))
  return Math.abs(n(a) - n(b))
}

// ---- regions, shops, departments ------------------------------------------------------------------

/** Words in file names and titles that say nothing about who sent the file. */
export const FILLER = w(
  'umsatz|umsaetze|umsatzmeldung|umsatzliste|verkauf|verkaeufe|sales|revenue|turnover|kosten|kostenuebersicht|costs?|expenses?|ausgaben|aufwand|spend|bericht|report|reporting|monatsbericht|monatsmeldung|monatsabschluss|monthly|monat|month|meldung|liste|list|export|daten|data|datei|file|tabelle|table|sheet|blatt|csv|auswertung|uebersicht|overview|summary|zusammenfassung|abrechnung|statement|abschluss|closing|final|finale|endgueltig|neu|neue|new|alt|old|kopie|copy|korrigiert|korrektur|corrected|correction|korr|rev|version|v ?\\d+|entwurf|draft|stand|as of|von|vom|der|die|das|den|des|fuer|for|of|and|und|in|im|the|per|by|je|nach|regionen|region|vertriebsregion|gebiete?|filialen?|shops?|stores?|abteilung(?:en)?|departments?|dept|abt|kostenstellen?|cost cent(?:er|re)s?|kst|teams?|standorte?|niederlassung(?:en)?|branch(?:es)?|v|eur|chf|usd|gbp|pln|netto|net|brutto|gross|teur|tsd|t|k|mwst|vat|alle|all|betraege|amounts?|values?|werte|angaben|rechnungen|invoices|rechnungsausgang|buchungen|bookings|kunden?|customers?|lieferanten|suppliers|gmbh|ag|kg|ltd|inc|\\d+',
)

const SAME_UNIT = [
  'nord north', 'sued south', 'ost east', 'west western', 'vertrieb sales', 'personal hr|human resources|personnel', 'einkauf purchasing|procurement', 'produktion production|manufacturing|fertigung',
  'lager warehouse', 'logistik logistics', 'finanzen finance', 'buchhaltung accounting', 'verwaltung administration|admin', 'forschung research', 'entwicklung development', 'kundenservice customer service|kundendienst',
  'instandhaltung maintenance', 'recht legal', 'geschaeftsleitung management|geschaeftsfuehrung', 'qualitaet quality', 'online onlineshop|online shop|webshop|web shop|e commerce|ecommerce|webstore',
].map((line) => {
  const [word, ...rest] = line.split(' ')
  return [word, new RegExp(`\\b(?:${rest.join(' ')})\\b`, 'g')] as const
})

const countries = new Map<string, string>()
for (const lang of ['en', 'de']) {
  const names = new Intl.DisplayNames([lang], { type: 'region' })
  for (const code of 'AT BE BG CH CN CZ DE DK EE ES FI FR GB GR HR HU IE IN IT JP LI LT LU LV MX NL NO PL PT RO RS SE SI SK TR UA US CA AU BR ZA KR SG'.split(' ')) countries.set(fold(names.of(code)!), code)
}
for (const [name, code] of [['uk', 'GB'], ['great britain', 'GB'], ['grossbritannien', 'GB'], ['england', 'GB'], ['usa', 'US'], ['swiss', 'CH'], ['holland', 'NL'], ['tschechien', 'CZ'], ['czech republic', 'CZ']]) countries.set(name, code)

/** "Switzerland" and "Schweiz", "Süd" and "South" get the same key. */
export function unitKey(name: string): string {
  let key = fold(name)
  key = countries.get(key) ?? key
  for (const [word, others] of SAME_UNIT) key = key.replace(others, word)
  return key.toLowerCase()
}
