// What people call things. German and English, always compared in folded form (see fold in values.ts).
// The list decides most cases. What it does not know is settled by the numbers themselves
// (quantity x price = amount), by the language model, or by a question.

import type { Role } from './types.ts'
import { fold, monthsIn, once } from './values.ts'

const w = (words: string) => new RegExp(`\\b(?:${words})\\b`)

const TAX = '(?:mwst|ust|vat|tax|steuer|umsatzsteuer|mehrwertsteuer|mw st|u st|st)'
/** "of 19 %", "der gesetzlichen", between the word and the tax. */
const RATE = '(?:(?:der|die|the|of|jeweils|gesetzl\\w*|german|deutscher?) )*(?:\\d+(?: \\d)? ?%? ?)?(?:gesetzl\\w* )?'
const NET = w(
  `netto|net|nettobetrag|nettoumsatz|nettowert|(?:o|ohne|exkl\\w*|excl\\w*|zzgl|zuzuegl\\w*|plus|vor|` +
    `before|without) ${RATE}${TAX}|${TAX} (?:is |ist )?(?:nicht|not) (?:enthalten|included|inbegriffen)`,
)
/** "inkl. MwSt", "including 19 % VAT", "einschließlich der gesetzlichen Umsatzsteuer", "VAT included". */
export const WITH_TAX =
  `(?:m|inkl\\w*|incl\\w*|einschl\\w*|mit|with|enthaelt|enthalten|contains?) ${RATE}${TAX}|` +
  `${TAX} (?:(?:is|are|ist|sind|bereits|schon|already|\\d+ ?%) )*(?:included|enthalten|inbegriffen|` +
  `inkl\\w*|incl\\w*)`
const GROSS = w(`brutto|gross|bruttobetrag|bruttoumsatz|bruttowert|${WITH_TAX}`)
/** Words behind a price or an amount that only say which one: "EP netto", "Amount in EUR". */
const TAIL = '(?: (?:netto|brutto|net|gross|in|eur|teur|t eur|k eur|tsd eur|usd|chf|gbp))*$'
const NUMBER = '(?:nr|no|nummer|number|id|num|code)'

/** The first line that fits wins, so the order matters: "Rechnungsdatum" is a date before it is a number. */
const ROLES: [Role, RegExp][] = [
  // "Umsatz (ohne Soll/Haben-Kz)" and "WKZ Umsatz" are what accountants' exports call the amount and its currency.
  ['amount', /^umsatz ohne soll haben/],
  ['currency', /^wkz\b/],
  // "Umsatz lfd. Monat" beside "Umsatz kum." and "Umsatz Vorjahr".
  [
    'amount',
    new RegExp(
      '^(?:(?:umsatz|umsaetze|kosten|betrag|sales|revenue|costs?|ist|actuals?) )?(?:(?:lfd|laufender|akt|' +
        'aktueller|current|this|berichts) ?(?:monat|month)|month to date|mtd)(?: (?:ist|actuals?|eur))?$|' +
        '^(?:extended|ext) price|^fee income|\\b(?:betrag|btr|betr|amount|amt|wert|value)\\b.*\\b(?:lc|' +
        'local currency|hw|hauswaehr\\w*)\\b',
    ),
  ],
  ['side', /^(?:s h|soll haben(?: kennzeichen| kz)?|sh ?kz|sh kennzeichen|debit credit|dr cr|d c)$/],
  [
    'plan',
    w(
      'plan|planwert|budget|soll|forecast|fc|target|ziel|prognose|hochrechnung|vorschau|' +
        '(?:plan|ziel|soll|budget)(?:umsatz|umsaetze|kosten|wert|werte|zahl|zahlen|betrag)',
    ),
  ],
  ['before', w('vormonat|vm|prior month|previous month|last month|vorperiode|prev')],
  ['rate', w('(?:wechsel|umrechnungs|devisen|tages|eur|usd|chf|gbp)? ?kurs|exchange rate|fx rate|fx')],
  // What is left after fees is not what was sold.
  [
    'ignore',
    w(
      'fees?|gebuehr(?:en)?|provision|commission|proceeds|payout|auszahlung(?:sbetrag)?|skonto|rabatt|discount|' +
        'balance|saldo|kontostand|ergebnis|gewinn|profit|result|verlust|loss',
    ),
  ],
  [
    'article',
    w(`(?:art|artikel|article|item|product|produkt|material|mat|part|teile) ?${NUMBER}|sku|ean|gtin|asin|isbn`),
  ],
  ['line', w(`(?:pos|position|positions|zeilen?|line) ?${NUMBER}`)],
  ['line', /^(?:pos|zeile|line|line item|order line|belegzeile)$/],
  ['price', /^(?:ep|vk|preis|price) (?:je |pro |per )?(?:stk|stueck|st|unit|einheit|pc|piece|\d+)\b/],
  // When it has to be paid, was typed in or was printed says nothing about the month it belongs to.
  [
    'ignore',
    w(
      'faellig\\w*|due(?: date)?|zahlbar\\w*|(?:zahlungs|zahl|erfassungs|druck|geburts|mahn|valuta)(?:datum|' +
        'ziel|eingang)|payment date|date paid|paid on|bezahlt am|erfasst am|created on|entered on|entry date|' +
        'print(?:ed)? (?:date|on)',
    ),
  ],
  [
    'price',
    w(
      '(?:einzel|stueck|unit|item|listen|list|verkaufs|e) ?(?:preis|price|cost|kosten)|' +
        '(?:je|pro|per) (?:stueck|stk|unit|einheit|stunde|hour|piece)|preis je .*|stundensatz|tagessatz|' +
        'hourly rate|day rate',
    ),
  ],
  [
    'tax',
    w('(?:mwst|ust|mehrwertsteuer|umsatzsteuer|vat|tax) ?(?:satz|rate|code|schluessel|kz)|steuersatz|steuerschluessel'),
  ],
  ['price', new RegExp(`\\b(?:ep|vk|preis|price|satz|rate|a(?= (?:netto|brutto|net|gross)))${TAIL}`)],
  ['gross', GROSS],
  ['amount', NET],
  // "Erlöse o. St. | Erlöse St. | Erlöse m. St."
  ['tax', /^(?:umsatz|umsaetze|erloese?|betrag|rechnung|summe) (?:st|ust|mwst|u st|mw st)$/],
  ['tax', w('mwst|ust|umsatzsteuer|mehrwertsteuer|vat|tax|steuer|steuerbetrag')],
  [
    'ignore',
    w(
      'abw|abweichung|diff|differenz|delta|var|variance|veraenderung|change|prozent|percent|anteil|share|quote|' +
        'marge|margin|db|deckungsbeitrag|rohertrag|kumuliert|kum|ytd|cumulative|cum|aufgelaufen|lfd|lfd nr|' +
        'vorjahr|vj|py|last year|prior year|previous year|vorjahresmonat|gewicht|weight',
    ),
  ],
  [
    'delivery',
    w(
      'liefer ?datum|lieferdat|liefertag|liefertermin|geliefert am|wa datum|warenausgang\\w*|leistungs ?datum|' +
        'leistungsmonat|leistungszeitraum|delivery date|delivered|service date|service period|ship date|shipped|' +
        'versanddatum|period',
    ),
  ],
  [
    'date',
    new RegExp(
      'datum|\\b(?:date|dat|\\w+dat|tag|day|posted|gebucht am|buchungstag|valuta|wertstellung)\\b|' +
        '^(?:monat|buchungsmonat|abrechnungsmonat|month)$',
    ),
  ],
  ['amount', new RegExp(`(?:betrag|betraege|summe|wert|amount|amt|value|total|umsatz)${TAIL}`)],
  // SAP lists carry the technical names of their columns.
  ['currency', w('waehrung|waehrg|whrg|whg|wkz|currency|curr|cur|ccy|waerk|waers')],
  ['amount', w('netwr|wrbtr|dmbtr')],
  ['id', w('vbeln|belnr')],
  ['id', /^belegfeld(?: 1)?$/],
  ['account', w('kunnr|lifnr')],
  ['article', w('matnr')],
  ['party', w('name ?1')],
  ['unit', w('kostl|vkbur|prctr')],
  ['quantity', w('fkimg')],
  ['item', w('sgtxt|arktx|maktx')],
  ['status', w('blart')],
  ['side', w('shkzg')],
  ['ref', w('xblnr|zuonr')],
  ['group', w('hkont|kstar|txt ?(?:20|50)')],
  ['tax', w('mwsbp|mwskz')],
  ['line', w('posnr|buzei')],
  [
    'party',
    w(
      '(?:kunden?|kd|customer|client|debitor|debitoren|lieferanten?|supplier|vendor|kreditor) ?name|' +
        '(?:name|bezeichnung) (?:des )?(?:kunden?|lieferanten)',
    ),
  ],
  [
    'account',
    w(
      `(?:kd|kunden?|debitoren|debitor|customer|client|lieferanten|kreditoren|kreditor|supplier|vendor|account) ?${NUMBER}`,
    ),
  ],
  [
    'ref',
    w(
      `(?:lieferanten?|supplier|vendor|externe?r?|external|ext|fremd|ihre|your) ?(?:re|rg|rechnungs?|beleg|inv|` +
        `invoice|doc|document|ref|referenz|reference) ?${NUMBER}?|` +
        `(?:bestell|auftrags?|order|po|purchase order) ?${NUMBER}|po`,
    ),
  ],
  [
    'id',
    w(
      `(?:re|rg|rechnungs?|rechn|fakturen?|faktura|fakt|beleg|bel|invoice|inv|document|doc|voucher|auftrags?|` +
        `order|bestell|buchungs?|vorgangs?|journal|posting|transaction|trx|bon|receipt|ref|referenz|` +
        `reference) ?${NUMBER}?|${NUMBER}|belegnr|belnr|renr|vorgang`,
    ),
  ],
  [
    'quantity',
    w(
      'menge|mge|anzahl|anz|stueck|stueckzahl|stk|stck|qty|quantity|pcs|pieces|units|units sold|stunden|std|' +
        'hours|hrs|einheiten|absatz|tage|days|\\w+menge',
    ),
  ],
  [
    'group',
    w(
      'warengruppen?|wgr|wg|produktgruppe|artikelgruppe|sortiment|kategorie|category|' +
        'product (?:group|line|family)|produktlinie|kosten(?:art|gruppe|kategorie)|ko ?art|' +
        'aufwands?(?:art|gruppe)|cost (?:type|category|element|group)|expense (?:type|category|group)|' +
        'type of (?:cost|expense)|sachkonto|konto|kontobezeichnung|gl account|gruppe|group|segment|thema|topic',
    ),
  ],
  ['item', /^(?:was|bez|geraet|maschine|machine|equipment)$/],
  [
    'item',
    w(
      'artikel|produkt|product|item|article|bezeichnung|beschreibung|description|leistung|service|position|' +
        'ware|gegenstand|what for|wofuer',
    ),
  ],
  [
    'status',
    w(
      '\\w*status|bearbeitungsstand|state|zustand|belegart|belart|vorgangsart|buchungsart|typ|type|art|' +
        'doc type|kz|kennzeichen',
    ),
  ],
  [
    'remark',
    w(
      'txt|hinweise|freitext|bemerkung|bemerkungen|bem|notiz|notizen|kommentar|anmerkung|hinweis|vermerk|anm|' +
        'anmerkungen|zusatzinfos?|text|info|infos|remarks?|comments?|notes?|memo|zusatz|buchungstext|' +
        'verwendungszweck|details?|sonstiges',
    ),
  ],
  [
    'unit',
    w(
      'region|vertriebsregion|gebiet|vertriebsgebiet|filiale|standort|station|depot|betriebsstaette|bezirk|' +
        'district|territory|niederlassung|abteilung|abt|department|dept|kostenstelle|cost cent(?:er|re)|kst|shop|' +
        'store|outlet|kanal|channel|vertriebskanal|branch|bereich|sparte|gesellschaft|entity|land|country|markt|' +
        'market|werk|plant|team|verkaufsstelle|business unit|bu|division|location|site|nl|verkaufsbuero',
    ),
  ],
  [
    'party',
    w(
      'kunde|kunden|kd|endkunde|kaeufer|rechnungsempfaenger|ship to(?: party)?|bill to(?: party)?|customer|' +
        'client|abnehmer|debitor|account|key account|lieferant|supplier|vendor|kreditor|creditor|haendler|' +
        'reseller|dealer|partner|geschaeftspartner|empfaenger|payee|firma|company|name|auftraggeber|besteller|' +
        'buyer|zahlungsempfaenger|verein|patient|mandant|sold to',
    ),
  ],
  [
    'amount',
    w(
      'betrag|umsatz|umsaetze|amount|wert|value|total|summe|sales|revenue|rev|erloes|erloese|kosten|costs?|' +
        'aufwand|aufwendungen|expenses?|turnover|gesamt|gesamtpreis|ausgaben|spend|spending|\\w*einnahmen?|' +
        'income|honorare?|invoiced|billed|fakturiert|berechnet|ums|btr|betr|ist|actual|actuals|eur|teur|t eur|' +
        'tsd eur|k eur|chf|usd|gbp|\\w+(?:betrag|umsatz|umsaetze|erloese?|aufwand|kosten|wert)',
    ),
  ],
]

/** What pieces are counted in. "Unit" above these is no plant and no shop. */
export const MEASURE = new RegExp(
  '^(?:st(?:ueck|k|ck)?|pcs?|pieces?|ea|each|h|hrs?|hours?|std|stunden?|tage?|days?|kg|g|t|m\\d?|m\\s?\\d|l|' +
    'ltr|liter|paar|pair|pack(?:ung)?|pkg|karton|box|boxes|rolle|roll|psch|pausch\\w*|flat|set|sets|monat|' +
    'months?|km)$',
)

/** What a list can call its rows in a column "Type": kinds of documents and steps of an order, not kinds of cost. */
export const DOCUMENT = new RegExp(
  'rechnung|gutschrift|storn|bestell|auftrag|beleg|buchung|zahlung|erstatt|lieferung|korrektur|verkauf|' +
    'angebot|vertrag|retour|einnahme|ausgabe|\\b(?:invoices?|credits?|debits?|orders?|refunds?|sales?|' +
    'payments?|transfers?|payouts?|adjustments?|fees?|returns?|bookings?|corrections?|accruals?|receipts?|' +
    'income|expenses?|cancel\\w*|new|open|paid|closed|normal|standard|neu|offen|bezahlt|erledigt|fertig|aktiv|' +
    'inaktiv|active|inactive)\\b',
)

export const roleOf = once((title: string): Role | undefined => {
  const t = fold(title)
  return t ? ROLES.find(([, words]) => words.test(t))?.[0] : undefined
})

export const isNet = (title: string) => NET.test(fold(title))
export const isFee = (title: string) => /\b(?:fees?|gebuehr(?:en)?|provision|commission)\b/.test(fold(title))
/** Parts of an invoice, not regions or groups. */
export const COMPONENT = w(
  'ware|waren(?:wert)?|goods|fracht\\w*|freight|versand\\w*|shipping|porto|postage|verpackung\\w*|' +
    'packaging|zuschlag\\w*|surcharge|nebenkosten|netto|net|brutto|gross|steuer|tax|mwst|ust|vat',
)
/** "KW 45", "2. Woche", "03.11." or the date of a day, of which the title keeps year and month. */
export const WEEK = new RegExp(
  '^(?:kw|cw|wk|week|woche|kalenderwoche|calendar week) ?\\d{1,2}\\b|^\\d{1,2} (?:woche|week|kw)\\b|' +
    '^20\\d\\d \\d\\d$|^(?:(?:mo|di|mi|do|fr|sa|so|mon|tue|wed|thu|fri|sat|' +
    'sun) )?\\d{1,2} \\d{1,2}(?: (?:20)?\\d\\d)?$',
)

const TOTAL = new RegExp(
  '^(?:brutto|netto)(?:umsatz|umsaetze|erloese?|kosten|betrag)$|' +
    '^(?:gross|net) (?:sales|revenue|total|costs?)$|^(?:zwischen|gesamt|end|teil|monats|netto)?summen?\\b|' +
    '^gesamt(?:umsatz|kosten|betrag|ergebnis)?\\b|^(?:sub ?|grand )?totals?\\b|^uebertrag\\b|^insgesamt\\b|' +
    '^saldo\\b|^sum\\b|^alle (?:kunden|regionen|filialen|abteilungen)\\b',
)
/** A label such as "Summe Nord" or "Total". "Gesamtschule" is a customer. */
export const isTotalLabel = (text: string) =>
  (TOTAL.test(fold(text).replace(/^[\d ]+/, '')) &&
    !(isCompany(text) && !/^\W*(?:zwischen|gesamt|end)?summe\b/i.test(text))) ||
  /^\s*[Σ∑]/.test(text)

/** A sheet called "Ziele" or "Budget 2026" says what should have been. */
export const isPlan = (title: string) =>
  /^(?:ziele?|plan|planung|plan(?:zahlen|werte|umsatz|umsaetze|kosten)|budgets?|soll|forecast|targets?|prognose|vorschau)\b/.test(
    fold(title),
  ) && !/\b(?:ist|actuals?)\b/.test(fold(title))

/** What was on the account before and after. That is no booking. */
export const isBalance = (text: string) =>
  /^(?:opening|closing|starting|ending) balance\b|^balance (?:brought|carried) forward\b|^(?:anfangs|end|konto|schluss)(?:saldo|bestand|stand)\b|^saldovortrag\b|^(?:alter|neuer) (?:saldo|kontostand)\b/.test(
    fold(text),
  )

/** "abzgl. Boni" with a minus lowers the sales. Tax only comes on top. */
export const isDeduction = (text: string) =>
  /^(?:abzgl|abzueglich|less|minus|erloesschmaelerung\w*)\b(?!.*\b(?:mwst|ust|vat|tax|steuer|umsatzsteuer)\b)/.test(
    fold(text),
  )

/** Lines under a total that work with it: "zzgl. 19 % MwSt.", "19 % MwSt.", "davon Nord", "Vormonat", "Abweichung zum Plan". */
export const isTailLabel = (text: string) =>
  !isCompany(text) &&
  /^(?:[\d ,.%]*(?:mwst|ust|vat|tva|iva|btw|umsatzsteuer|mehrwertsteuer|sales tax)|zzgl|zuzuegl\w*|plus|abzuegl\w*|abzgl|inkl|incl|davon|of which|thereof|umsatzsteuer|mehrwertsteuer|mwst|ust|vat|rechnungsbetrag|zahlbetrag|(?:gesamt|total|summe)? ?(?:brutto|gross)|plan(?:umsatz|kosten|wert|zahl|summe)?|soll|ziel(?:umsatz|wert|vorgabe)?|budget|target|forecast|abweichung\w*|differenz|difference|variance|delta|vormonat|vorjahr(?:esmonat)?|(?:previous|last|prior) (?:month|year)|zum vergleich)\b/.test(
    fold(text),
  )

/** Last month and the difference to it, or the tax: these are never rows of this month, even without a total above. */
export const isCompared = (text: string) =>
  /^(?:[\d ,.%]*(?:mwst|ust|vat|umsatzsteuer|mehrwertsteuer|sales tax)|abweichung\w*|differenz|difference|variance|delta|vormonat|vorjahr(?:esmonat)?|(?:previous|last|prior) (?:month|year))$/.test(
    fold(text),
  )

/** "Total Deutschland GmbH" and "Groß & Söhne" are customers, whatever the first word looks like. */
export const isCompany = (text: string) =>
  /\b(?:gmbh|mbh|ag|kg|kgaa|ohg|gbr|ug|se|eg|e k|ek|ev|e v|ltd|limited|inc|llc|llp|plc|corp|co|bv|b v|nv|sa|s a|sarl|s r o|sro|spa|srl|ab|as|a s|oy|soehne|sohn|partner|bros|sons)\b/.test(
    fold(text),
  ) || /\p{L} & \p{L}/u.test(text)

/** "davon Überstunden" and "of which overtime" are part of the line above them. */
export const isPartOf = (text: string) =>
  /^(?:davon|darunter|hiervon|darin|of which|thereof|including)\b/.test(fold(text))

/** "Durchschnitt" or "Anzahl Rechnungen" beside a number is a figure about the list, wherever it stands. */
export const isStatistic = (text: string) =>
  /^(?:oe|durchschnitt\w*|mittelwert|im schnitt|average|avg|mean|median|anzahl|count|number|minimum|maximum|min|max)(?: (?:je|pro|per|of|der|aller|umsatz|kosten|wert|betrag|rechnungen|kunden|invoices|customers|sales)\b.*)?$/.test(
    fold(text),
  ) || /^\s*[Ø⌀]/.test(text)

/** Thousands or millions, as in "Umsatz in T€", "kEUR", "in 1.000 EUR", or cents, as payment services like them. */
export function scaleIn(text: string): number {
  if (
    /\bT ?(?:€|EUR|USD|CHF|GBP)|\bk ?(?:€|EUR|USD|CHF|GBP|\$|£)|\bTsd\b|\bin thousands?\b|['’]000|\bin 1[.,]?000\b|\(k\)/i.test(
      text,
    )
  )
    return 1000
  if (/\bMio\b|\bin millions?\b|\bm ?(?:€|EUR)\b/i.test(text)) return 1e6
  return /\(c(?:en)?ts?\)|\bin (?:euro)?cents?\b/i.test(text) ? 0.01 : 1
}

/** The first of several titles that says so decides. */
export const scaleOf = (...titles: string[]) => titles.map(scaleIn).find((factor) => factor !== 1) ?? 1

/** "inkl. 19 % MwSt", "VAT 20%": the share of tax, or 0 if the rate is not given, undefined if it is not about tax. */
export function taxIn(text: string): number | undefined {
  const t = fold(text)
  if (!GROSS.test(t)) return undefined
  const rate = /(\d{1,2}(?:[.,]\d)?)\s*%/.exec(text)
  return rate ? Number(rate[1].replace(',', '.')) / 100 : 0
}

// ---- regions, shops, departments ------------------------------------------------------------------

/** Words in file names and titles that say nothing about who sent the file. */
const FILLER = w(
  'ap|ar|gl|status|replaced|superseded|ersetzt|re|aw|wg|fwd?|anhang|attachment|mappe|workbook|unbenannt|' +
    'untitled|zahlen|figures|numbers|pack|umsatz|umsaetze|umsatzmeldung|flash|estimate|prelim\\w*|vorab|' +
    'vorlaeufig|p|per|periode?|pivot|ist|actual|plan|q|hj|quartal|quarter|halbjahr|jahr|year|umsatzliste|' +
    'umsatzjournal|umsatzstatistik|artikelstatistik|statistik|statistics|journal|orders?|faktura|fakturen|' +
    'fakturaliste|actuals?|kontobewegungen|movements|transactions|verkaufsgebiet|verkaufsbuero|zweigstelle|' +
    'verkauf|verkaeufe|sales|revenue|turnover|summen?|zwischensumme|gesamt|total|subtotal|kosten|' +
    'kostenuebersicht|costs?|expenses?|ausgaben|aufwand|spend|bericht|report|reporting|monatsbericht|' +
    'monatsmeldung|monatsabschluss|monthly|monat|month|meldung|liste|list|export|daten|data|datei|file|' +
    'tabelle|table|sheet|blatt|csv|auswertung|uebersicht|overview|summary|zusammenfassung|abrechnung|' +
    'statement|abschluss|closing|final|finale|endgueltig|neu|neue|new|alt|old|kopie|copy|korrigiert|' +
    'korrektur|corrected|correction|korr|rev|version|v ?\\d+|entwurf|draft|stand|as of|von|vom|der|die|das|' +
    'den|des|fuer|for|of|and|und|in|im|the|per|by|je|nach|regionen|region|vertriebsregion|gebiete?|filialen?|' +
    'shops?|stores?|abteilung(?:en)?|departments?|dept|abt|kostenstellen?|cost cent(?:er|re)s?|kst|teams?|' +
    'standorte?|niederlassung(?:en)?|branch(?:es)?|v|eur|chf|usd|gbp|pln|netto|net|brutto|gross|teur|tsd|t|k|' +
    'mwst|vat|alle|all|betraege|amounts?|values?|werte|angaben|rechnungen|invoices|rechnungsausgang|' +
    'rgausgang|rg|ausgang|buchungen|buchung|bookings|details?|druck|gl|opex|ledger|payout|fiscal|financial|' +
    'fy|gj|artikel|produkte?|products?|items?|lieferant|kunden?|customers?|lieferanten|suppliers|gmbh|ag|kg|' +
    'ltd|inc|kw|cw|wk|week|woche|kalenderwoche|seite|page|teil|part|fortsetzung|continued|druckdatum|' +
    'gedruckt|ausgedruckt|ausdruck|erstellt|erzeugt|printed|created|generated|gutschriften?|credit notes?|' +
    'retouren|returns|\\d+',
)

/** German puts words together: "Kostenbuchungen", "Erlösjournal", "Rechnungsliste". None of them is a name. */
const COMPOUND = new RegExp(
  '^\\w*(?:liste|bericht|journal|buchungen|uebersicht|aufstellung|auswertung|abrechnung|meldung|statistik|' +
    'rechnungen|umsaetze|umsatz|kosten|erloese|export|report)$',
)

const SAME_UNIT = [
  'ssc shared service cent(?:er|re)|shared services?',
  'nord north|northern',
  'sued south|southern',
  'ost east|eastern',
  'west western',
  'mitte central|centre|center',
  'vertrieb sales',
  'personal hr|human resources|personnel|people culture|people and culture',
  'einkauf purchasing|procurement',
  'produktion production|manufacturing|fertigung',
  'lager warehouse',
  'logistik logistics',
  'finanzen finance',
  'buchhaltung accounting',
  'verwaltung administration|admin',
  'it edv|information technology',
  'fue f e|r d|forschung und entwicklung|forschung entwicklung|research and development|research development',
  'forschung research',
  'entwicklung development',
  'kundenservice customer service|kundendienst',
  'gebaeude facilities|facility management|facility|liegenschaften|gebaeudemanagement',
  'instandhaltung maintenance',
  'recht legal',
  'geschaeftsleitung management|geschaeftsfuehrung',
  'qualitaet quality',
  'zentrale headquarters|hq|head office',
  'online onlineshop|online shop|webshop|web shop|e commerce|ecommerce|webstore|online store',
  'grosshandel wholesale',
  'einzelhandel retail',
  'marktplatz marketplaces?|marktplaetze',
].map((line) => {
  const [word, ...rest] = line.split(' ')
  return [word, new RegExp(`\\b(?:${rest.join(' ')})\\b`, 'g')] as const
})

const countries = new Map<string, string>()
for (const lang of ['en', 'de']) {
  const names = new Intl.DisplayNames([lang], { type: 'region' })
  for (const code of 'AT BE BG CH CN CZ DE DK EE ES FI FR GB GR HR HU IE IN IT JP LI LT LU LV MX NL NO PL PT RO RS SE SI SK TR UA US CA AU BR ZA KR SG'.split(
    ' ',
  ))
    countries.set(fold(names.of(code)!), code)
}
for (const [name, code] of [
  ['uk', 'GB'],
  ['great britain', 'GB'],
  ['grossbritannien', 'GB'],
  ['england', 'GB'],
  ['usa', 'US'],
  ['swiss', 'CH'],
  ['holland', 'NL'],
  ['tschechien', 'CZ'],
  ['czech republic', 'CZ'],
])
  countries.set(name, code)

/** "Switzerland" and "Schweiz", "Süd" and "South", "F&E" and "R&D" get the same key. */
export const unitKey = once((name: string): string => {
  let key = fold(name).replace(
    /^(?:region|gebiet|vertriebsgebiet|verkaufsgebiet|niederlassung|filiale|zweigstelle|standort|abteilung|department|dept|branch|store|shop) (?=\S)/,
    '',
  )
  key = countries.get(key) ?? key
  for (const [word, others] of SAME_UNIT) key = key.replace(others, word)
  return key.toLowerCase()
})

/** Names that are always a place, a country or a department. */
const PLACES = new Set([
  ...SAME_UNIT.map(([word]) => word),
  'marketing',
  'controlling',
  'support',
  'service',
  'treasury',
  'compliance',
])
export const isUnitName = (name: string) => PLACES.has(unitKey(name)) || countries.has(fold(name))

/** "Werk 3" and "Filiale 12" are names, too, but the 11 in "Werk 11-2026" is a month. */
const NUMBERED = new RegExp(
  '(?<!\\p{L})(Werk|Filiale|Markt|Shop|Store|Branch|Plant|Site|Standort|Niederlassung|Lager|Halle|Team|' +
    'Region|Gebiet|Kostenstelle|KST|Abteilung|Department|Dept|Cost Cent(?:er|re))[ _#-]*(?:Nr\\.?|' +
    'No\\.?)?[ _#-]*(\\d{1,5})(?![\\d]|[./_ -]+(?:20)?\\d\\d(?!\\d))',
  'iu',
)

/** What is left of "Umsatz Nord November 2026.xlsx" without everything that is not a name: "Nord". */
export function nameIn(text: string, common = new Set<string>(), costs = false): string {
  const words = text
    .replace(/\.(xlsx|csv|tsv|txt)$/i, '')
    .replace(/(\p{L})(\d)/gu, '$1 $2')
    .replace(/(\d)(\p{L})/gu, '$1 $2')
    .split(/[^\p{L}\d&-]+|(?<!\p{L})-|-(?!\p{L})/u)
    .filter(Boolean)
  const kept = words.filter((word) => {
    const f = fold(word)
    if (!f || common.has(f) || monthsIn(word).length || /^\d+$/.test(f)) return false
    if (costs && /^(sales|verkauf|einkauf)$/.test(f)) return true
    return !f
      .split(' ')
      .every((piece) => COMPOUND.test(piece) || (FILLER.test(piece) && piece.replace(FILLER, '') === ''))
  })
  const numbered = NUMBERED.exec(text)
  if (numbered && kept.every((word) => fold(word) === fold(numbered[1]))) return `${numbered[1]} ${numbered[2]}`
  return kept.length && kept.length <= 4 ? kept.join(' ') : ''
}
