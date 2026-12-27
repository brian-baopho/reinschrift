// Everything the app says in German. Written, not translated: same shape as English, own sentences.

import { type Report, sum } from '../engine/close.ts'
import type { Cause, Entry, Why } from '../engine/types.ts'
import { nameKey } from '../engine/names.ts'
import { openOnes, otherwise, reach, tell } from '../engine/story.ts'
import { type Asked, type en, facts, foreign, named, type Sample, signed, typed } from './en.ts'
import type { Formats } from './format.ts'

const FEW = ['keine', 'eine', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf']
const CURRENCY: Record<string, string> = {
  CHF: 'Schweizer Franken',
  USD: 'US-Dollar',
  GBP: 'britischen Pfund',
  EUR: 'Euro',
}

const CAUSES: Record<Cause, string> = {
  text: 'Als Text gespeichert',
  broken: 'Fehlender Betrag',
  total: 'Summenzeile',
  summary: 'Übersicht',
  version: 'Ältere Fassung',
  stale: 'Vormonatszahlen',
  scale: 'Andere Einheit',
  typo: 'Tippfehler',
  duplicate: 'Doppelt',
  month: 'Anderer Monat',
  cancelled: 'Storniert',
  gross: 'Brutto',
  sign: 'Minus fehlt',
  currency: 'Fremdwährung',
  hidden: 'Ausgeblendete Zeilen',
  credited: 'Gutschrift zum Vormonat',
  carried: 'Übertrag aus dem Vormonat',
  cutoff: 'Periodenabgrenzung',
  period: 'Für spätere Monate',
  returned: 'Ware zurück',
  excluded: 'Nicht gezählt',
  remark: 'Bemerkung',
  moved: 'Umgebucht',
  sum: 'Summe zählt, Zeilen nicht',
  odd: 'Zu prüfen',
  hand: 'Von Hand weggelassen',
}

export const de: typeof en = (f: Formats, sample: Sample = {}) => {
  const unit = (name: string) => sample.names?.[name] ?? name
  const [units, ofUnits] = sample.regions ? ['Regionen', 'Regionen'] : ['Bereiche', 'Bereichen']
  /** „Region West“: außerhalb der Firma weiß niemand, was „West“ allein ist. */
  const area = (names: string[]) =>
    !sample.regions ? f.list(names.map(unit)) : `${names.length > 1 ? 'Regionen' : 'Region'} ${f.list(names.map(unit))}`
  const theArea = (names: string[]) => `${sample.regions ? 'die ' : ''}${area(names)}`
  /** „aus dem Bereich IT“ */
  const from = (name: string | number) => `aus ${sample.regions ? 'der Region' : 'dem Bereich'} ${unit(String(name))}`
  const few = (n: number) => FEW[n] ?? f.count(n)
  const big = (text: string) => text.replace(/^./, (c) => c.toUpperCase())
  /** Inside a sentence only nouns keep their capital letter. */
  const small = (text: string) =>
    /^(?:Summe|Übersicht|Übertrag|Vormonatszahlen|Tippfehler|Brutto|Minus|Fremdwährung|Gutschrift|Periodenabgrenzung|Ware|Bemerkung)/.test(
      text,
    )
      ? text
      : text.replace(/^./, (c) => c.toLowerCase())
  const some = (n: number, one: string, many: string) => (n === 1 ? one : `${few(n)} ${many}`)
  const row = (e: Entry, n: number) => (e.id ? some(n, 'eine Rechnung', 'Rechnungen') : some(n, 'eine Zeile', 'Zeilen'))
  const quote = (text: string | number) => `„${text}“`
  const partner = (r: Report, many = false) =>
    ({
      customer: ['Kunde', 'Kunden'],
      supplier: ['Lieferant', 'Lieferanten'],
      group: r.measure === 'cost' ? ['Kostenart', 'Kostenarten'] : ['Warengruppe', 'Warengruppen'],
      item: ['Artikel', 'Artikel'],
    })[r.partner][many ? 1 : 0]
  /** „einen Kunden“, „einem Kunden“, but „eine Warengruppe“. */
  const ein = (r: Report, dative = false) =>
    r.partner === 'group' ? `eine${dative ? 'r' : ''} ${partner(r)}` : `eine${dative ? 'm' : 'n'} ${partner(r, true)}`
  /** „9 × 128,70 plus 85,00“ */
  const times = (why: Why) =>
    `${f.number(Number(why.quantity))} × ${f.amount(Math.round(Number(why.price) * 100))}${why.extra ? ` ${Number(why.extra) > 0 ? 'plus' : 'minus'} ${f.amount(Math.round(Math.abs(Number(why.extra)) * 100))}` : ''}`
  const span = (why: Why) => `${f.monthName(String(why.from))} bis ${f.month(String(why.to))}`
  /** Money that may not count: one of its kind, and several. */
  const TOPICS: Record<string, [string, string]> = {
    proforma: ['eine Proformarechnung', 'Proformarechnungen'],
    draft: ['ein Entwurf', 'Entwürfe'],
    consignment: ['eine Lieferung auf Kommission', 'Lieferungen auf Kommission'],
    voucher: ['ein Gutschein', 'Gutscheine'],
    prepayment: ['eine Anzahlung', 'Anzahlungen'],
    payment: ['ein Zahlungseingang', 'Zahlungseingänge'],
    transfer: ['eine interne Umbuchung', 'interne Umbuchungen'],
    trial: ['ein Testeintrag', 'Testeinträge'],
    internal: ['eine interne Verrechnung', 'interne Verrechnungen'],
    deposit: ['eine Kaution', 'Kautionen'],
    loan: ['eine Darlehenszahlung', 'Darlehenszahlungen'],
    private: ['eine private Ausgabe', 'private Ausgaben'],
    asset: ['eine Investition', 'Investitionen'],
    vat: ['eine Umsatzsteuerzahlung', 'Umsatzsteuerzahlungen'],
    pending: ['eine unbezahlte Bestellung', 'unbezahlte Bestellungen'],
    order: ['ein Auftrag ohne Rechnung', 'Aufträge ohne Rechnung'],
  }
  const SALES: typeof TOPICS = {
    asset: ['ein Anlagenverkauf', 'Anlagenverkäufe'],
    vat: ['eine Umsatzsteuererstattung', 'Umsatzsteuererstattungen'],
  }
  const topic = (name: string | number, r: Report) =>
    (r.measure === 'cost' ? undefined : SALES[name]) ?? TOPICS[name] ?? ['eine Buchung', 'Buchungen']

  const late = (r: Report, money = f.money) => {
    const list = tell(r).late
    if (!list.length) return ''
    const amount = money(
      list.reduce((s, u) => s + u.before!, 0),
      r.currency,
    )
    return `Im ${f.monthName(r.previous)} ${list.length === 1 ? 'zählt' : 'zählen'} jetzt auch ${theArea(list.map((u) => u.name))} mit ${amount}. ${list.length === 1 ? 'Diese Datei kam' : 'Diese Dateien kamen'} erst später.`
  }

  return {
    f,
    unit,
    senders: sample.regions ? 'region' : 'area',
    few,
    quote,
    partner: (kind, r) => partner({ ...r, partner: kind === 'customer' && r.measure === 'cost' ? 'supplier' : kind }),
    language: 'English',
    desk: 'Die Dateien auf dem Tisch',
    title: 'Reinschrift: Aus unordentlichen Excel-Dateien wird ein fertiger Monatsbericht',
    description:
      'Excel-Dateien eines Monats auswählen. Reinschrift findet die Fehler, fragt nur dort nach, wo die Dateien etwas offenlassen, und schreibt den Bericht. Jede Zahl lässt sich bis zur Zelle zurückverfolgen.',

    opening: {
      claim: (month, grew) =>
        `Laut Excel ist der Umsatz im ${f.monthName(month)} ${grew > 0 ? 'gestiegen' : 'gesunken'}.`,
      twist: 'Er ist gefallen.',
      what: 'Reinschrift liest die unordentlichen Excel-Dateien eines Monats, findet die Fehler und schreibt den fertigen Bericht.',
      asks: 'Gefragt wird nur dort, wo die Dateien etwas offenlassen.',
      sum: (files) => `Excel-Summe der ${few(files)} Dateien, als wäre alles in Euro`,
      start: 'Fehler finden',
      own: 'oder eigene Dateien auswählen',
      fiction: 'Die Dateien gehören der Karo & Linie GmbH, einem erfundenen Großhandel für Schreibwaren.',
    },

    label: {
      name: 'Gemacht von',
      study: 'Studium',
      studies: 'Studium',
      seeks: 'Gesucht',
      job: 'Werkstudentenstelle in',
      field: 'Reporting, Controlling',
      by: 'von',
      short: 'M.Sc. an der FAU, sucht eine\nWerkstudentenstelle: Reporting\noder Controlling',
      more: 'Über mich',
      close: 'Schließen',
      github: 'GitHub',
      linkedin: 'LinkedIn',
      cv: 'Lebenslauf',
      start: 'Ab',
      hours: 'Stunden pro Woche',
    },

    run: {
      title: 'Berichtigung',
      hint: 'Ein Klick auf eine Zeile zeigt ihre Zellen.',
      naive: (files, r) =>
        `${files === 1 ? 'Excel-Summe der Spalte' : `Excel-Summe aller ${few(files)} Dateien`}${foreign(r).length ? `, ${f.list(foreign(r))} wie ${r.currency} gezählt` : ''}`,
      skip: 'Überspringen',
      again: 'Noch einmal ansehen',
      show: (n) => (n === 1 ? 'Zelle zeigen' : `${f.count(n)} Zellen zeigen`),
    },

    line: (l, r) => {
      const { n, first, why } = facts(l)
      const twin = why.twin ? r.entries.find((e) => e.key === why.twin) : undefined
      const amounts = some(n, 'ein Betrag', 'Beträge')
      const text = (() => {
        switch (l.cause) {
          case 'text':
            return `${n === 1 ? 'ein Betrag ist' : `${few(n)} Beträge sind`} Text, Excel zählt ${n === 1 ? 'ihn' : 'sie'} nicht mit.`
          case 'broken':
            return n > 1
              ? `${amounts} haben gefehlt.`
              : why.proof === 'product'
                ? `${why.said ? `in der Zelle steht ${quote(why.said)}` : 'die Zelle ist leer'}. Menge mal Preis ergibt den Betrag.`
                : why.proof === 'total'
                  ? `${why.said ? `in der Zelle steht ${quote(why.said)}` : 'die Zelle ist leer'}. Der Betrag ergibt sich aus der Summe der Datei.`
                  : 'der fehlende Betrag wurde ergänzt.'
          case 'total':
            return n > 1
              ? `${few(n)} Zeilen sind Summen der Zeilen darüber.`
              : `${why.label ? `Zeile ${first.row + 1}, ${quote(why.label)},` : `Zeile ${first.row + 1}`} ist die Summe der ${few(Number(why.rows))} Zeilen ${first.covers?.[0] && first.covers[0].row > first.row ? 'darunter' : 'darüber'}.`
          case 'summary':
            return 'diese Übersicht wiederholt nur die anderen Tabellen.'
          case 'version':
            return why.equal
              ? 'dieselbe Liste kam zweimal und zählt einmal.'
              : why.was
                ? `die Fassung vom ${f.short(String(why.was))} wurde am ${f.short(String(why.is))} ersetzt.`
                : 'zwei Fassungen liegen vor, die ältere zählt nicht.'
          case 'stale':
            return `das sind noch einmal die Zahlen vom ${f.monthName(r.previous)}.`
          case 'scale':
            return `die Beträge sind in ${Number(why.factor) < 1 ? 'Cent' : 'Tausend'} angegeben.`
          case 'typo':
            return n > 1
              ? `in ${few(n)} Beträgen steckt ein Tippfehler.`
              : why.proof === 'typed'
                ? `${why.quantity ? `${times(why)} sind` : 'die Zeile ergibt'} ${f.amount(Math.round(Number(why.right) * 100))}, nicht ${f.amount(Math.round(Number(why.written) * 100))}. Hier wurde eine Formel überschrieben.`
                : why.proof === 'copy'
                  ? `${why.quantity ? times(why) : 'die Zeile'} ergibt ${f.amount(Math.round(Number(why.right) * 100))}, nicht ${f.amount(Math.round(Number(why.written) * 100))}. In der anderen Fassung der Liste steht es richtig.`
                  : why.proof === 'total'
                    ? `die Summe der Datei geht nur mit ${f.amount(Math.round(Number(why.right) * 100))} auf, nicht mit ${f.amount(Math.round(Number(why.written) * 100))}.`
                    : why.quantity
                      ? `${times(why)} sind ${f.amount(Math.round(Number(why.right) * 100))}, nicht ${f.amount(Math.round(Number(why.written) * 100))}.`
                      : why.right
                        ? `die anderen Spalten der Zeile ergeben ${f.amount(Math.round(Number(why.right) * 100))}, nicht ${f.amount(Math.round(Number(why.written) * 100))}.`
                        : 'das Komma war verrutscht.'
          case 'duplicate':
            return why.month
              ? `${n > 1 ? `${few(n)} Rechnungen standen` : `Rechnung ${first.id} stand`} schon in den Dateien vom ${f.monthName(String(why.month))}.`
              : n > 1
                ? `${few(n)} Zeilen stehen doppelt in der Liste.`
                : twin && twin.unit !== first.unit
                  ? `${first.id || 'die Zeile'} zählt schon bei ${unit(twin.unit)}.`
                  : first.id
                    ? `Rechnung ${first.id} steht doppelt in der Liste.`
                    : `Zeile ${first.row + 1} wiederholt eine andere Zeile.`
          case 'month':
            return `${row(first, n)} ${n === 1 ? 'stammt' : 'stammen'} aus ${why.month && l.entries.every((e) => e.date?.slice(0, 7) === why.month) ? `dem ${f.monthName(String(why.month))}` : n === 1 ? 'einem anderen Monat' : 'anderen Monaten'}.`
          case 'cancelled':
            return n === 1 && why.by
              ? `${why.id || 'diese Buchung'} ist storniert, ${why.by} ersetzt sie.`
              : `${some(n, 'eine Buchung', 'Buchungen')} ${n === 1 ? 'ist' : 'sind'} storniert.`
          case 'gross':
            return `die Beträge enthalten ${why.rate ? `${f.number(Number(why.rate))}\u00a0% ` : ''}Umsatzsteuer. Der Bericht rechnet netto.`
          case 'sign':
            return why.side
              ? `${some(n, 'ein Betrag', 'Beträge')} ${n === 1 ? 'steht' : 'stehen'} im ${why.side === 'debit' ? 'Soll' : 'Haben'} und ${n === 1 ? 'wird' : 'werden'} abgezogen.`
              : why.all
                ? `in dieser Liste stehen ${r.measure === 'cost' ? 'Kosten' : 'Umsätze'} mit Minus.`
                : `${some(n, 'eine Gutschrift', 'Gutschriften')} ${n === 1 ? 'steht' : 'stehen'} ohne Minus da.`
          case 'currency':
            return `${n === 1 ? 'ein Betrag steht' : `${few(n)} Beträge stehen`} in ${why.currency}, ${n === 1 ? '' : 'zeilenweise '}zum Kurs ${f.number(Number(why.rate))} umgerechnet.`
          case 'hidden':
            return `${n === 1 ? 'eine ausgeblendete Zeile zählt' : `${few(n)} ausgeblendete Zeilen zählen`} nicht.`
          case 'credited':
            return `diese Gutschrift gehört zu ${why.id}. Der Umsatz dazu zählte schon im ${f.monthName(String(why.month))} nicht.`
          case 'carried':
            return Number(why.months) > 1
              ? `${why.id || 'ein Betrag'} aus dem ${f.monthName(String(why.month))} verteilt sich gleichmäßig auf ${few(Number(why.months))} Monate.`
              : `${why.id || 'ein Betrag'} wurde aus dem ${f.monthName(String(why.month))} übertragen.`
          case 'cutoff':
            return r.measure === 'cost'
              ? `${n === 1 ? 'eine Buchung gehört' : `${few(n)} Buchungen gehören`} in einen anderen Monat.`
              : `${n === 1 ? 'eine Lieferung fällt' : `${few(n)} Lieferungen fallen`} in einen anderen Monat.`
          case 'period':
            return n === 1 ? `eine Rechnung betrifft ${span(why)}.` : `${few(n)} Rechnungen betreffen spätere Monate.`
          case 'excluded':
            return `${n === 1 ? topic(why.topic, r)[0] : `${few(n)} ${topic(why.topic, r)[1]}`} ${n === 1 ? 'zählt' : 'zählen'} nicht.`
          case 'moved':
            return `${some(n, 'eine Buchung', 'Buchungen')} ${n === 1 ? 'wurde' : 'wurden'} umgebucht.`
          case 'returned':
            return r.measure === 'cost'
              ? `die Ware ging zurück, ${n === 1 ? 'der Betrag zählt' : `${few(n)} Beträge zählen`} nicht.`
              : `die Ware kam zurück, ${n === 1 ? 'der Umsatz zählt' : `${few(n)} Umsätze zählen`} nicht.`
          case 'remark':
            return `in der Bemerkung steht ${quote(first.remark)}.`
          case 'sum':
            return 'es zählt die Summe der Datei, nicht ihre Zeilen.'
          case 'odd':
            return 'bleibt draußen, bis jemand nachgesehen hat.'
          case 'hand':
            return `${n === 1 ? 'ein Betrag wurde' : `${few(n)} Beträge wurden`} von Hand weggelassen.`
        }
      })()
      // After a colon, a full German sentence starts with a capital letter.
      return big(text)
    },

    result: {
      open: (n, grey) =>
        `${n === 1 ? 'Eine Frage ist' : `${big(few(n))} Fragen sind`} offen${grey === undefined ? '' : grey ? ', die grauen Ziffern sind noch unsicher' : ', an der Summe ändert sich dadurch nichts'}.`,
      reach: (r) => {
        const { totals, shares } = reach(r) ?? {}
        return totals
          ? `Möglich ${shares ? 'sind' : 'ist alles von'} ${(shares ?? totals).map((v) => (shares ? signed(f, v) : f.money(v, r.currency))).join(' bis ')}.`
          : ''
      },
      done: (missing) =>
        missing.length
          ? `Keine offenen Fragen. Die Zahlen bleiben vorläufig, bis ${theArea(missing)} gemeldet ${missing.length === 1 ? 'hat' : 'haben'}.`
          : 'Keine offenen Fragen.',
      unknown: 'Ohne Wechselkurs gibt es noch keine Summe.',
      range: (low, high) => `Zwischen ${low} und ${high}`,
      versus: (right, previous) => `${signed(f, right)} gegenüber ${f.monthName(previous)}.`,
      without: (missing, fresh, previous) =>
        [
          missing.length &&
            `${big(theArea(missing))} ${missing.length === 1 ? 'fehlt noch und ist' : 'fehlen noch und sind'} aus beiden Monaten herausgerechnet.`,
          fresh.length &&
            `Für ${theArea(fresh)} gibt es keine Zahlen aus dem ${f.monthName(previous)}, der Vergleich lässt ${fresh.length === 1 && !sample.regions ? 'diesen Bereich' : 'sie'} aus.`,
        ]
          .filter(Boolean)
          .join(' '),
      single: 'Ohne Fehler zusammengezählt.',
    },

    ask: (q, r): Asked => {
      const { why } = q
      const who = why.party ? named(r, String(why.party)) : ''
      const now = f.monthName(r.month)
      const many = q.entries.length > 1
      const cost = r.measure === 'cost'
      const kind = partner(r)
      const same =
        r.partner === 'group'
          ? [`dieselbe ${kind}`, `Dieselbe ${kind}`, `Zwei ${partner(r, true)}`]
          : {
              customer: ['derselbe Kunde', 'Derselbe Kunde', 'Zwei Kunden'],
              supplier: ['derselbe Lieferant', 'Derselbe Lieferant', 'Zwei Lieferanten'],
              item: ['derselbe Artikel', 'Derselbe Artikel', 'Zwei Artikel'],
            }[r.partner]
      switch (q.kind) {
        case 'cutoff': {
          return {
            title: 'Welches Datum bestimmt den Monat?',
            evidence: many
              ? `Bei ${few(q.entries.length)} Buchungen liegen ${why.posted ? 'Rechnungsdatum und Buchungsdatum' : 'Rechnung und Lieferung'} in verschiedenen Monaten.`
              : `Die Rechnung ${cost ? 'von' : 'an'} ${who} ist vom ${f.day(String(why.date))}, ${why.other ? `${why.posted ? 'gebucht' : 'geliefert'} wurde aber am ${f.day(String(why.other))}` : `in der Bemerkung steht aber ${quote(why.remark)}`}.${why.posted ? '' : q.suggest === 'invoice' ? ' Der Monat der Lieferung ist schon abgeschlossen.' : cost ? ' In der Buchhaltung gehören Kosten in den Monat der Lieferung.' : ' Umsatz gilt erst mit der Lieferung als realisiert.'}`,
            options: {
              invoice: {
                label: 'Rechnungsdatum',
                effect: many ? 'zählt im Rechnungsmonat' : `zählt im ${f.monthName(String(why.date).slice(0, 7))}`,
              },
              delivery: {
                label: why.posted ? 'Buchungsdatum' : 'Lieferdatum',
                effect:
                  !many && why.other
                    ? `zählt im ${f.monthName(String(why.other).slice(0, 7))}`
                    : `zählt im ${why.posted ? 'Buchungsmonat' : 'Liefermonat'}`,
              },
            },
          }
        }
        case 'counts': {
          const text = (
            {
              proforma: [
                `Zählt eine Proformarechnung als ${cost ? 'Kosten' : 'Umsatz'}?`,
                'erst die echte Rechnung zählt',
              ],
              draft: ['Zählt ein Entwurf?', 'erst die endgültige Fassung zählt'],
              consignment: [
                `Zählt Kommissionsware als ${cost ? 'Kosten' : 'Umsatz'}?`,
                cost ? 'erst wenn sie verbraucht ist' : 'erst wenn sie verkauft ist',
              ],
              payment: ['Mindert ein Zahlungseingang den Umsatz?', 'er begleicht nur die Rechnung'],
              voucher: ['Zählt ein verkaufter Gutschein als Umsatz?', 'erst wenn ihn jemand einlöst'],
              prepayment: [`Zählt eine Anzahlung als ${cost ? 'Kosten' : 'Umsatz'}?`, 'erst die Schlussrechnung zählt'],
              transfer: [
                `Zählt eine interne Umbuchung als ${cost ? 'Kosten' : 'Umsatz'}?`,
                'das Geld wechselt nur das Konto',
              ],
              trial: [many ? 'Zählen diese Testeinträge?' : 'Zählt dieser Testeintrag?', 'weglassen'],
              internal: [
                cost ? 'Zählt eine Verrechnung zwischen zwei Bereichen als Kosten?' : 'Zählt ein Innenumsatz?',
                'das Geld bleibt in der Firma',
              ],
              deposit: [
                cost ? 'Zählt eine Kaution als Kosten?' : 'Zählt eine Kaution als Umsatz?',
                'sie wird zurückgezahlt',
              ],
              loan: [
                cost ? 'Zählt die Tilgung eines Darlehens als Kosten?' : 'Zählt ein Darlehen als Umsatz?',
                'das Geld ist nur geliehen',
              ],
              private: ['Zählt eine private Ausgabe als Kosten?', 'sie gehört nicht zur Firma'],
              asset: [
                cost ? 'Zählt eine Investition als Kosten?' : 'Zählt der Verkauf von Anlagevermögen als Umsatz?',
                cost ? 'sie wird über Jahre abgeschrieben' : 'er gehört nicht zum Geschäft',
              ],
              vat: [
                cost ? 'Zählt eine Umsatzsteuerzahlung als Kosten?' : 'Zählt eine Umsatzsteuererstattung als Umsatz?',
                'Umsatzsteuer ist nur ein durchlaufender Posten',
              ],
              pending: ['Zählt eine Bestellung, bevor sie bezahlt ist?', 'erst wenn das Geld da ist'],
              order: ['Zählt ein Auftrag, bevor es eine Rechnung gibt?', 'erst mit der Rechnung'],
            } as Record<string, string[]>
          )[why.topic]
          return {
            title: text[0],
            evidence: `${many ? `${big(few(q.entries.length))} Zeilen, zusammen ${f.amount(Number(why.amount))}` : [who, f.amount(Number(why.amount))].filter(Boolean).join(', ')}${many || nameKey(String(why.remark)) !== nameKey(who) ? `: ${quote(why.remark)}` : ''}`,
            options: { out: { label: 'Nein', effect: text[1] }, in: { label: 'Ja', effect: `zählt im ${now}` } },
          }
        }
        case 'period':
          return {
            title: many
              ? 'Zählen Rechnungen für spätere Monate schon jetzt?'
              : 'Zählt eine Rechnung für spätere Monate schon jetzt?',
            evidence: many
              ? `${big(few(q.entries.length))} Rechnungen, zusammen ${f.amount(Number(why.amount))}, betreffen die Zeit nach dem ${now}.`
              : `${who}, ${f.amount(Number(why.amount))}: ${quote(why.remark)}`,
            options: {
              out: {
                label: 'Nein',
                effect: many ? 'sie zählen in den Monaten, die sie betreffen' : `sie zählt von ${span(why)}`,
              },
              in: { label: 'Ja', effect: `alles im ${now}` },
            },
          }
        case 'move':
          return {
            title: cost ? 'Wohin gehören diese Kosten?' : 'Wohin gehört dieser Umsatz?',
            evidence: `${who}, ${f.amount(Number(why.amount))}: ${quote(why.remark)}`,
            options: Object.fromEntries(
              q.options.map((o) => [
                o,
                { label: unit(o), effect: o === why.target ? 'wie in der Bemerkung' : 'wie in der Datei' },
              ]),
            ),
          }
        case 'renamed':
          return {
            title: `Heißt ${unit(String(why.a))} jetzt ${unit(String(why.b))}?`,
            evidence: `${unit(String(why.a))} steht in den Zahlen vom ${f.monthName(r.previous)} und fehlt jetzt. ${unit(String(why.b))} ist neu.`,
            options: {
              yes: { label: 'Ja', effect: 'beide vergleichen' },
              no: { label: 'Nein', effect: `${unit(String(why.a))} fehlt noch` },
            },
          }
        case 'sender':
          return {
            title: `Von wem ist ${why.file}?`,
            evidence: `Zusammen sind es ${f.amount(Number(why.amount))}, aber es steht kein Name dabei. ${f.list(q.options.slice(0, -1).map(unit))} ${q.options.length > 2 ? 'fehlen' : 'fehlt'} noch.`,
            options: Object.fromEntries(
              q.options.map((o) => [
                o,
                o === 'new'
                  ? { label: 'Neu dabei', effect: 'ohne Vormonat zum Vergleichen' }
                  : { label: unit(o), effect: `im ${f.monthName(r.previous)} ${f.amount(Number(why[`last ${o}`]))}` },
              ]),
            ),
          }
        case 'returned':
          return {
            title: 'Zählt ein Umsatz, wenn die Ware zurückkommt?',
            evidence: `${who}, ${unit(String(why.unit))}: ${quote(why.remark)}`,
            options: {
              out: { label: 'Nein', effect: 'weglassen' },
              in: { label: 'Ja', effect: 'bis die Gutschrift kommt' },
            },
          }
        case 'same':
          return {
            title: `Ist das ${same[0]}?`,
            evidence:
              why.how === 'initials' || why.how === 'cut'
                ? `${quote(why.b)} mit ${f.amount(Number(why.amountB))} sieht nach einer Kurzform von ${quote(why.a)} mit ${f.amount(Number(why.amountA))} aus.`
                : `${quote(why.b)} mit ${f.amount(Number(why.amountB))} und ${quote(why.a)} mit ${f.amount(Number(why.amountA))}`,
            options: {
              yes: { label: same[1], effect: `zusammen ${f.amount(Number(why.amountA) + Number(why.amountB))}` },
              no: { label: same[2], effect: 'getrennt lassen' },
            },
          }
        case 'names':
          return {
            title: 'Bedeuten diese Namen dasselbe?',
            evidence: `Jeder Bereich hat eigene Bezeichnungen: ${few(Number(why.names))} für ${why.groups === 1 ? ein(r) : `${few(Number(why.groups))} ${partner(r, true)}`}.`,
            options: {
              yes: { label: 'Ja', effect: 'zusammen zählen' },
              no: { label: 'Nein', effect: 'alle getrennt lassen' },
            },
          }
        case 'version':
          return {
            title: `Welche Datei ${from(why.unit)} gilt?`,
            evidence: 'Beide enthalten fast dieselben Zeilen, und nichts verrät, welche neuer ist.',
            options: Object.fromEntries(q.options.map((o) => [o, { label: o }])),
          }
        case 'duplicate':
          return {
            title: 'Ist das aus Versehen doppelt?',
            evidence: `${who}, ${f.amount(Number(why.amount))}: ${why.how === 'number' ? `${why.id} steht zweimal da, mit unterschiedlichem Datum` : why.how === 'mention' ? `Die Nummer ${why.number} kommt zweimal vor, verschieden geschrieben` : why.how === 'slip' ? `${why.other} und ${why.id} haben dasselbe Datum und denselben Betrag, und die Nummern sind fast gleich` : why.how === 'name' ? 'derselbe Name und derselbe Betrag in zwei Zeilen' : why.how === 'elsewhere' ? `In der Bemerkung steht ${quote(why.remark)}, und ${why.other || 'derselbe Betrag'} steht in der Liste ${from(why.b)}` : why.how === 'included' ? `Das steht in zwei Listen, und in einer davon mit der Bemerkung ${quote(why.remark)}` : 'gleiches Datum, gleicher Betrag, keine Rechnungsnummer'}.`,
            options: {
              out: { label: 'Ja', effect: 'einmal zählen' },
              in: { label: 'Nein', effect: 'beide zählen' },
            },
          }
        case 'typo':
          return {
            title: 'Welcher Betrag stimmt?',
            evidence: why.months
              ? `${who}: In den anderen ${few(Number(why.months))} Monaten sind es etwa ${f.amount(Number(why.other))}.`
              : why.usual
                ? `${who}: Hier kostet das Stück ${f.amount(Math.round(Number(why.price) * 100))}, ${why.where ? 'in den anderen Listen' : 'in allen anderen Zeilen'} ${f.amount(Math.round(Number(why.usual) * 100))}.`
                : why.quantity
                  ? `${who}: ${times(why)} ergibt nicht ${f.amount(Number(why.written))}. Entweder der Betrag oder die Menge ist vertippt.`
                  : why.note
                    ? `${who}: In der Bemerkung steht ${quote(why.note)}.`
                    : why.proof === 'columns'
                      ? `${who}: Die anderen Spalten der Zeile ergeben einen anderen Betrag.`
                      : why.how === 'places'
                        ? `${who}: In der Zelle steht ${f.number(Number(why.said))}. Geldbeträge haben keine dritte Nachkommastelle, gemeint waren also wohl Tausender.`
                        : why.how === 'small'
                          ? `${who}: Das ist viel weniger als alles andere in der Liste, und im ${f.monthName(r.previous)} waren es ${f.amount(Number(why.last))}.`
                          : `${who}: Dieser Betrag liegt weit über allen anderen in der Liste.`,
            options: {
              as_is: {
                label: f.amount(Number(why.written)),
                effect: why.quantity ? 'wie in der Datei, die Menge ist falsch' : 'wie in der Datei',
              },
              other: {
                label: f.amount(Number(why.other)),
                effect: why.usual
                  ? 'mit dem üblichen Preis'
                  : why.quantity
                    ? 'Menge mal Preis'
                    : why.proof === 'columns'
                      ? 'aus den anderen Spalten'
                      : why.how
                        ? 'das Tausendfache'
                        : 'das Komma ist verrutscht',
              },
            },
          }
        case 'cancelled':
          return {
            title: 'Ist diese Buchung storniert?',
            evidence: why.struck
              ? `${who}, ${f.amount(Number(why.amount))}: Die Zeile ist durchgestrichen.`
              : `${who}, ${f.amount(Number(why.amount))}: ${quote(why.remark)}`,
            options: { out: { label: 'Ja', effect: 'zählt nicht' }, in: { label: 'Nein', effect: 'zählt' } },
          }
        case 'sign':
          return {
            title: q.entries.length > 1 ? 'Diese Gutschriften abziehen?' : 'Diese Gutschrift abziehen?',
            evidence: `${unit(String(why.unit))}: ${quote(why.status || why.remark || '')}, aber ${many ? 'die Beträge haben' : 'der Betrag hat'} kein Minus.`,
            options: { minus: { label: 'Ja', effect: 'abziehen' }, plus: { label: 'Nein', effect: 'dazuzählen' } },
          }
        case 'month':
          return {
            title: `In welchen Monat gehört ${why.id || 'diese Buchung'}?`,
            evidence: `${who}, ${why.id || f.amount(Number(why.amount))}, trägt das Datum ${f.date(String(why.date))}. Die Zeilen davor und danach sind aus dem ${f.month(r.month)}.`,
            options: {
              in: { label: f.month(r.month), effect: 'das Datum ist vertippt' },
              out: { label: f.month(String(why.date).slice(0, 7)), effect: 'zählt hier nicht' },
            },
          }
        case 'hidden':
          return {
            title: Number(why.count) === 1 ? 'Zählt die ausgeblendete Zeile?' : 'Zählen die ausgeblendeten Zeilen?',
            evidence: `${unit(String(why.unit))}: ${big(some(Number(why.count), 'eine Zeile', 'Zeilen'))} ${Number(why.count) === 1 ? 'ist' : 'sind'} ausgeblendet, ${Number(why.count) === 1 ? 'mit' : 'zusammen'} ${f.money(Number(why.amount), r.currency)}.`,
            options: { in: { label: 'Ja', effect: 'mitzählen' }, out: { label: 'Nein', effect: 'weglassen' } },
          }
        case 'remark':
          return why.right
            ? {
                title: 'Welcher Betrag stimmt?',
                evidence: `${who}: ${quote(why.remark)}`,
                options: {
                  note: { label: f.amount(Number(why.right)), effect: 'aus der Bemerkung' },
                  in: { label: f.amount(Number(why.amount)), effect: 'aus der Zelle' },
                  out: { label: 'Keiner', effect: 'weglassen' },
                },
              }
            : {
                title: 'Zählt dieser Betrag?',
                evidence: `${who}, ${f.amount(Number(why.amount))}: ${quote(why.remark)}`,
                options: { in: { label: 'Ja' }, out: { label: 'Nein' } },
              }
        case 'broken':
          return {
            title: 'Welcher Betrag gehört hierher?',
            evidence: `${who || unit(String(why.unit))}: ${why.said ? `In der Zelle steht ${quote(why.said)}` : 'Die Zelle ist leer'}${why.right ? `, in der Bemerkung ${quote(why.remark)}` : ''}.`,
            options: {
              out: { label: 'Keiner', effect: 'weglassen' },
              note: { label: f.amount(Number(why.right)), effect: 'aus der Bemerkung' },
            },
            unit: `${{ 1000: 'Tsd. ', 1e6: 'Mio. ' }[Number(why.factor)] ?? ''}${why.currency}`,
          }
        case 'rate':
          return {
            title: `Welcher Kurs gilt für ${why.currency}?`,
            evidence: `${why.file} rechnet in ${CURRENCY[why.currency] ?? why.currency}, aber in keiner Datei steht ein Kurs.`,
            options: {},
            unit: String(why.to),
          }
        case 'stale':
          return {
            title: `Sind das wirklich die Zahlen ${from(why.unit)} für ${now}?`,
            evidence: `Alle ${few(q.entries.length)} Beträge sind auf den Cent dieselben wie im ${f.monthName(r.previous)}, zusammen ${f.amount(Number(why.amount))}.`,
            options: {
              out: { label: 'Nein', effect: `${unit(String(why.unit))} fehlt noch` },
              in: { label: 'Ja', effect: 'mitzählen' },
            },
          }
        case 'amounts':
          return {
            title: `Rechnung ${why.id} steht zweimal da. Welcher Betrag stimmt?`,
            evidence: `${who}: ${f.amount(Number(why.other))} und ${f.amount(Number(why.right))}${why.remark ? `, dazu die Bemerkung ${quote(why.remark)}` : ''}.`,
            options: {
              [q.options[0]]: { label: f.amount(Number(why.right)) },
              [q.options[1]]: { label: f.amount(Number(why.other)) },
              both: { label: 'Beide', effect: 'sie gehören zu einer Rechnung' },
            },
          }
        case 'scale':
          return {
            title: `Sind die Beträge ${from(why.unit)} in ${Number(why.factor) < 1 ? 'Cent' : 'Tausend'} angegeben?`,
            evidence: `Zusammen ergeben sie ${f.amount(Number(why.sum))}. ${why.high ? `Die anderen ${units} liegen zwischen ${f.amount(Number(why.low))} und ${f.amount(Number(why.high))}.` : `Im Vormonat waren es ${f.amount(Number(why.usual))}.`}`,
            options: {
              [q.options[0]]: { label: Number(why.factor) < 1 ? 'In Cent' : 'In Tausend' },
              1: { label: 'Wie geschrieben' },
            },
          }
        case 'gross':
          return {
            title: 'Wie viel Umsatzsteuer steckt in diesen Beträgen?',
            evidence: `${unit(String(why.unit))}: ${quote(why.column ?? why.remark)}. Der Bericht rechnet netto.`,
            options: { '0.19': { label: '19\u00a0%' }, '0.07': { label: '7\u00a0%' }, 0: { label: 'Keine' } },
          }
        case 'sum':
          return {
            title: 'Was stimmt, die Zeilen oder die Summe?',
            evidence: `Die Zeilen ${from(why.unit)} ergeben ${f.amount(Number(why.rows))}, in der Datei steht aber ${f.amount(Number(why.stated))}.`,
            options: {
              rows: { label: 'Die Zeilen', effect: f.amount(Number(why.rows)) },
              total: { label: 'Die Summe', effect: f.amount(Number(why.stated)) },
            },
          }
        case 'odd':
          return {
            title: `Kann das bei ${unit(String(why.unit))} stimmen?`,
            evidence: `Es sind ${f.money(Number(why.now), r.currency)}, nach ${f.money(Number(why.before), r.currency)} im ${f.monthName(r.previous)}.`,
            options: {
              in: { label: 'Ja', effect: 'mitzählen' },
              out: { label: 'Nein', effect: 'weglassen, bis es geklärt ist' },
            },
          }
        case 'column':
          return {
            title: 'In welcher Spalte stehen die Beträge?',
            evidence: `Aus den Überschriften in ${why.file} geht es nicht hervor.`,
            options: Object.fromEntries(
              q.options.map((o) => [
                o,
                {
                  label: String(why[`title ${o}`] || `Spalte ${String.fromCharCode(65 + Number(o))}`),
                  effect: `ergibt ${f.amount(Number(why[`sum ${o}`]))}`,
                },
              ]),
            ),
          }
        case 'hand':
          return {
            title: why.cell ? 'Zählt dieser Betrag?' : 'Zählt diese Datei?',
            evidence: `${why.cell ? `${why.cell} in ` : ''}${why.file}`,
            options: { in: { label: 'Ja' }, out: { label: 'Nein' } },
          }
        case 'unit':
          return {
            title: 'Wohin gehört diese Rechnung?',
            evidence: `${why.id}, ${who}, steht in beiden Listen.`,
            options: Object.fromEntries(q.options.map((o) => [o, { label: unit(o) }])),
          }
      }
    },

    decided: (q, r) => {
      const answer = q.answer ?? q.suggest
      switch (q.kind) {
        case 'cutoff':
          return answer === 'invoice'
            ? 'Das Rechnungsdatum bestimmt den Monat.'
            : q.why.posted
              ? 'Das Buchungsdatum bestimmt den Monat.'
              : 'Das Lieferdatum bestimmt den Monat, wo eines dabeisteht.'
        case 'counts':
          return `${big(topic(q.why.topic, r)[1])} zählen${answer === 'out' ? ' nicht' : ''}.`
        case 'period':
          return answer === 'out'
            ? 'Eine Rechnung für spätere Monate zählt in diesen Monaten.'
            : 'Eine Rechnung für spätere Monate zählt sofort.'
        case 'move':
          return `${named(r, String(q.why.party))}, ${f.amount(Number(q.why.amount))}, gehört zu ${unit(answer)}.`
        case 'renamed':
          return answer === 'yes'
            ? `${unit(String(q.why.a))} heißt jetzt ${unit(String(q.why.b))}.`
            : `${unit(String(q.why.b))} ist neu, ${unit(String(q.why.a))} fehlt noch.`
        case 'sender':
          return answer === 'new'
            ? `${q.why.unit} ist neu dabei.`
            : `${quote(q.why.unit)} gehört zu ${quote(unit(answer))}.`
        case 'rate':
          return `1 ${q.why.currency} = ${f.number(Number(answer))} ${q.why.to}.`
        case 'returned':
          return answer === 'out'
            ? 'Ein Umsatz zählt nicht, wenn die Ware zurückkommt.'
            : 'Ein Umsatz zählt, bis die Gutschrift kommt.'
        case 'same':
          return answer === 'yes' ? `${q.why.b} ist ${q.why.a}.` : `${q.why.b} ist nicht ${q.why.a}.`
        case 'hand':
          return `${q.why.cell ? `${q.why.cell} in ` : ''}${q.why.file} zählt${answer === 'out' ? ' nicht' : ''}.`
        case 'names':
          return answer === 'yes'
            ? `${big(some(Number(q.why.names), 'ein Name', 'Namen'))} aus den Dateien ${q.why.names === 1 ? 'zählt' : 'zählen'} zu ${q.why.groups === 1 ? ein(r, true) : `${few(Number(q.why.groups))} ${partner(r, true).replace(/^Artikel$/, 'Artikeln')}`}.`
            : 'Jeder Name in den Dateien steht für sich.'
        default: {
          const text = de(f, sample).ask(q, r)
          return `${text.title} ${text.options[answer]?.label ?? (q.input ? `${typed(f, q, answer)} ${text.unit}` : answer)}`
        }
      }
    },
    by: {
      you: 'Von Hand entschieden',
      files: 'In den Dateien belegt',
      memory: (month) => `Wie im ${f.monthName(month)} entschieden`,
      past: (month) => `Laut Datum, ${f.monthName(month)} nicht geprüft`,
    },
    change: 'Ändern',

    questions: {
      count: (at, all) => `Frage ${at} von ${all}`,
      later: 'Nächste',
      assumed: 'gilt vorläufig',
      total: (amount) => `Summe ${amount}`,
      leave: 'Nicht sicher? Die Frage kann offen bleiben. Der Bericht weist dann darauf hin.',
      rate: 'Ohne den Kurs gibt es keine Summe.',
      turn: 'Andersherum',
    },

    report: {
      title: (month) => `Monatsbericht ${f.month(month)}`,
      later: 'Den Bericht und die beiden Dateien gibt es, sobald der Wechselkurs bekannt ist.',
      headline: (r) => {
        const now = f.monthName(r.month)
        const what = r.measure === 'cost' ? 'Kosten' : 'Umsatz'
        const apart = r.missing.length
          ? `, ${r.missing.length > 2 ? `${few(r.missing.length)} ${units}` : area(r.missing)} ${r.missing.length === 1 ? 'fehlt' : 'fehlen'} noch`
          : ''
        return {
          none: `Für ${f.month(r.month)} gibt es noch keine Summe`,
          total: [`${what} im ${f.month(r.month)}: `, apart],
          level: `${what} im ${now} auf Vormonatsniveau${apart}`,
          change: [`${what} im ${now} `, ` unter Vormonat${apart}`, ` über Vormonat${apart}`],
        }
      },
      lead: (r, money = f.money) => {
        const cost = r.measure === 'cost'
        if (!r.comparable)
          return `${cost ? 'Kosten' : 'Umsatz'} aus ${r.units.length > 1 ? `${few(r.units.length)} ${ofUnits}` : sample.regions ? 'einer Region' : 'einem Bereich'}. Vergleichszahlen aus dem Vormonat fehlen.`
        const { now, before } = r.comparable
        const { both, fresh } = tell(r)
        const text =
          now === before
            ? `mit ${money(now, r.currency)} gleich geblieben`
            : `von ${money(before, r.currency)} auf ${money(now, r.currency)} ${now < before ? 'gesunken' : 'gestiegen'}`
        return [
          fresh.length
            ? `Vergleichbar ${both.length === 1 ? 'ist' : 'sind'} nur ${both.length > 3 ? `${few(both.length)} ${units}` : f.list(both.map((u) => unit(u.name)))}: Dort ${cost ? 'sind die Kosten' : 'ist der Umsatz'} ${text}.`
            : `${cost ? 'Die Kosten sind' : 'Der Umsatz ist'} ${text}.`,
          late(r, money),
          fresh.length &&
            `Für ${f.list(fresh.map((u) => unit(u.name)))} gibt es keine Zahlen aus dem ${f.monthName(r.previous)}.`,
          r.missing.length &&
            `${f.list(r.missing.map(unit))} ${r.missing.length === 1 ? 'hat' : 'haben'} noch nichts gemeldet und ${r.missing.length === 1 ? 'ist' : 'sind'} aus beiden Monaten herausgerechnet.`,
        ]
          .filter(Boolean)
          .join(' ')
      },
      units: {
        title: (r) => {
          const { both, fresh, far, units: way } = tell(r)
          if (!far)
            return r.units.length > 1
              ? `Was ${sample.regions ? 'jede Region' : 'jeder Bereich'} beiträgt`
              : 'Was eingegangen ist'
          const by = far.now - far.before!
          const move = by < 0 ? 'Rückgang' : r.measure === 'cost' ? 'Anstieg' : 'Zuwachs'
          if (both.length > 1 && way !== 'mixed')
            return `${move} in ${both.length === 2 ? 'beiden' : `allen ${few(both.length)}`} ${fresh.length ? 'vergleichbaren ' : ''}${ofUnits}${!fresh.length && r.missing.length ? ', die gemeldet haben' : ''}`
          return `${unit(far.name)}${both.length > 1 ? ` mit dem größten ${move}:` : `: ${move} um`} ${f.whole(Math.abs(by), r.currency)}`
        },
        square: (value, month) =>
          `Eine Kästchenlänge entspricht ${value}. Der Bleistiftrahmen zeigt den ${f.monthName(month)}.`,
        plain: (value) => `Eine Kästchenlänge entspricht ${value}.`,
        missing: 'noch nichts eingegangen',
        fresh: 'neu',
        comparable: 'Vergleichbar',
        total: 'Summe',
        without: (names) => `Summe ohne ${f.list(names.map(unit))}`,
      },
      parties: {
        title: (r) => {
          const { mover, part } = tell(r)
          if (!mover) return ''
          const { name } = mover.party
          const [down, up] = ['Rückgang', r.measure === 'cost' ? 'Anstieg' : 'Zuwachs']
          const move = mover.change < 0 ? down : up
          if (part === 'whole') return `Der ${move} ist allein auf ${name} zurückzuführen`
          if (part === 'most') return `Der ${move} ist größtenteils auf ${name} zurückzuführen`
          if (part === 'against') return `${move} bei ${name}, ${move === down ? up : down} bei den übrigen`
          return `Die größte Veränderung kommt von ${name}`
        },
        others: (n, r) =>
          `${f.count(n)} ${n === 1 && r.partner !== 'group' ? 'anderer' : 'andere'} ${partner(r, n !== 1)}`,
        spellings: (name, n) => `${name} hat in den Dateien ${few(n)} Namen:`,
        foreign: (r) =>
          `Die ${partner(r, true)} heißen anders als im ${f.monthName(r.previous)}. Deshalb vergleicht dieser Bericht sie nicht einzeln.`,
        change: (month) => `Veränderung gegenüber ${f.monthName(month)}`,
      },
      late,
      why: (name, r) => {
        const less = tell(r).mover!.change < 0
        const text =
          r.partner === 'customer'
            ? `hat ${name} ${less ? 'weniger' : 'mehr'} bestellt`
            : r.partner === 'supplier'
              ? `hat ${name} ${less ? 'weniger' : 'mehr'} berechnet`
              : r.measure === 'cost'
                ? `hat ${name} ${less ? 'weniger' : 'mehr'} gekostet`
                : `hat sich ${name} ${less ? 'schlechter' : 'besser'} verkauft`
        return `Warum ${text}? Das steht nicht in den Dateien.`
      },
      shifted: ({ name, change, amount, all, month }, r, money = f.money) =>
        `Bei ${name} sind es ${money(Math.abs(change), r.currency)} ${change < 0 ? 'weniger' : 'mehr'}, ${all ? 'aber nur' : 'vor allem'} wegen des Datums: ${money(Math.abs(amount), r.currency)} ${amount > 0 ? 'kommen aus dem' : month > r.month ? 'zählen erst im' : 'gehören in den'} ${f.monthName(month)}.`,
      decisions: 'Entscheidungen',
      otherwise: (by, r, money = f.money) => `sonst ${money(Math.abs(by), r.currency)} ${by > 0 ? 'mehr' : 'weniger'}`,
      apart: {
        title: (n) =>
          n === 1 ? 'Zwei ähnliche Namen blieben getrennt' : `${big(few(n))} Paare ähnlicher Namen blieben getrennt`,
        show: 'Anzeigen',
        join: 'Derselbe Name',
      },
      missing: {
        title: (name) => `${unit(name)} fehlt noch`,
        text: (before, month) => `Im ${f.monthName(month)} waren es ${before}. Eine Erinnerung liegt bereit:`,
        subject: (name, month) => `${f.month(month)}: Zahlen ${from(name)}`,
        mail: (name, r, before) =>
          `Guten Tag,\n\nder Bericht für ${f.monthName(r.month)} steht, es fehlen nur noch die Zahlen ${from(name)}. Im ${f.monthName(r.previous)} waren es ${before}.\n\nKönnen Sie mir die Datei bis morgen schicken? Ich trage sie dann gleich nach.\n\nVielen Dank und freundliche Grüße`,
        copy: 'Text kopieren',
        copied: 'Kopiert',
        send: 'Als E-Mail öffnen',
      },
      source: (n) => (n === 1 ? 'Zelle zeigen' : `${f.count(n)} Zellen zeigen`),
    },

    sources: {
      title: 'Was jede Datei beiträgt',
      file: 'Datei',
      naive: 'Excel-Summe',
      counts: 'Im Bericht',
      total: 'Summe',
      rows: (n, from, column) =>
        `${from.length > 3 ? `${big(few(from.length))} ${units}` : f.list(from.map(unit))}, ${f.count(n)} ${n === 1 ? 'Zeile' : 'Zeilen'}${column ? ` aus der Spalte ${quote(column)}` : ''}.`,
      fixed: (causes, slips) =>
        causes.length || slips
          ? `Berichtigt: ${[...causes.map((c) => small(CAUSES[c])), ...(slips ? ['Datum'] : [])].join(', ')}.`
          : 'Nichts zu berichtigen.',
      out: (cause) => `Zählt nicht: ${small(CAUSES[cause])}.`,
      note: ({ kind, why, entries }) => {
        if (kind === 'sum_right') return 'Die Summe in der Datei stimmt damit überein.'
        if (kind === 'gap') return `Die Nummer ${why.id} fehlt in der Liste.`
        if (kind === 'small')
          return `In Zeile ${why.row} stehen nur ${f.amount(Number(why.amount))}, viel weniger als in jeder anderen Zeile.`
        if (kind === 'twin')
          return `${why.a} und ${why.b} haben denselben Namen, dasselbe Datum und denselben Betrag. Beide zählen.`
        if (kind === 'unit_as') return `In der Datei steht ${why.read}, gemeint ist ${why.as}.`
        if (kind === 'old_figure')
          return `Für ${why.name} stehen dort ${f.amount(Number(why.stated))}, das Blatt selbst ergibt ${f.amount(Number(why.sum))}.`
        if (kind === 'hidden_counts')
          return `${big(some(entries.length, 'eine ausgeblendete Zeile zählt', 'ausgeblendete Zeilen zählen'))} mit, wie in der Summe der Datei.`
        return `Die Summe in der Datei ${{ text: 'übergeht Beträge, die als Text gespeichert sind', hidden: 'übergeht ausgeblendete Zeilen', corrected: 'bestätigt die berichtigten Beträge', later: 'enthält die später ergänzten Zeilen nicht', tax: 'enthält die Umsatzsteuer' }[String(why.by)]}.`
      },
      moved: (month) => `Aus dem Bericht für ${f.monthName(month)}`,
      before: (file, month) => `Zum Vergleich mit ${f.month(month)}: ${file}.`,
      original: 'Herunterladen',
      leave: 'Weglassen',
      take: 'Trotzdem zählen',
      undo: 'Rückgängig',
    },

    gaps: {
      title: 'Was sich nicht prüfen ließ',
      basis: 'Nicht prüfbar',
      text: (g, r, money = f.money) => {
        if (g.kind === 'totals')
          return `In ${g.files.length > 4 ? `${few(g.files.length)} Dateien` : g.areas.length && g.areas.length < 5 ? `${g.files.length === 1 ? 'der Datei' : 'den Dateien'} von ${f.list(g.areas.map((a) => (sample.regions ? unit(a) : quote(unit(a)))))}` : f.list(g.files)} steht keine Summe. Ob alle Zeilen da sind, ist deshalb nicht belegt.`
        const [n, amount] = [
          g.entries.length,
          money(sum(g.entries, g.kind === 'past' ? (e) => e.naive : undefined), r.currency),
        ]
        const what = `${big(row(g.entries[0], n))} über ${n === 1 ? '' : 'zusammen '}${amount}`
        if (g.kind === 'nameless') {
          const cost = r.measure === 'cost'
          const [name, names] = {
            customer: cost ? ['Lieferantennamen', 'Lieferanten'] : ['Kundennamen', 'Kunden'],
            supplier: ['Lieferantennamen', 'Lieferanten'],
            group: cost ? ['Kostenart', 'Kostenarten'] : ['Warengruppe', 'Warengruppen'],
            item: ['Artikelnamen', 'Artikel'],
          }[r.partner]
          return `${what} ${n === 1 ? 'steht' : 'stehen'} ohne ${name} in den Dateien. In der Summe ${n === 1 ? 'zählt sie' : 'zählen sie'} mit${r.comparable && !r.detailed ? `, aber einzelne ${names} lassen sich so nicht vergleichen` : ''}.`
        }
        if (g.kind === 'paper')
          return `${what} ${n === 1 ? 'zählt' : 'zählen'} mit, obwohl laut Bemerkung noch ein Beleg fehlt: ${quote(g.note)}.`
        return `${what} ${n === 1 ? 'stammt' : 'stammen'} aus dem ${f.monthName(r.previous)} und ${n === 1 ? 'zählt' : 'zählen'} hier nicht. ${g.listed ? `In den Dateien vom ${f.monthName(r.previous)} ${n === 1 ? 'steht sie' : 'stehen sie'} auch nicht.` : `Im Bericht für ${f.monthName(r.previous)} stehen nur Summen. Ob sie dort enthalten ${n === 1 ? 'ist' : 'sind'}, lässt sich nicht erkennen.`}`
      },
    },

    approval: {
      by: 'Geprüft und freigegeben von',
      name: 'Ihr Name',
      sign: 'Freigeben',
      back: 'Zurücknehmen',
      stays: 'Bis dahin ist der Bericht ein Entwurf. Ihr Name steht nur in den beiden Dateien.',
      done: (name, on) => `Geprüft und freigegeben von ${name} am ${f.date(on)}`,
      none: 'Entwurf, noch nicht freigegeben',
      changed: 'Seit der Freigabe geändert',
    },

    files: {
      excel: 'Excel',
      excelWhat: 'Jeder Betrag ist per Formel mit seiner Originalzelle verknüpft.',
      slides: 'PowerPoint',
      slidesWhat: 'Jeder Titel ist eine Aussage, jedes Diagramm lässt sich bearbeiten.',
      draft: (n) =>
        `${n === 1 ? 'Eine Frage ist' : `${big(few(n))} Fragen sind`} noch offen. Das steht auch in der Excel-Datei und auf den Folien.`,
      making: 'Datei wird geschrieben',
      done: 'Liegt in Ihren Downloads.',
      failed: 'Das hat nicht geklappt. Bitte noch einmal versuchen.',
    },

    excel: {
      sheets: {
        report: 'Bericht',
        corrections: 'Überleitung',
        data: 'Bereinigte Tabelle',
        changes: 'Berichtigungen',
        decisions: 'Entscheidungen',
        last: 'Vormonat',
      },
      tables: { data: 'Bereinigt', changes: 'Berichtigungen', last: 'Vormonat' },
      month: 'Monat',
      unit: sample.regions ? 'Region' : 'Bereich',
      party: (r) => partner(r),
      item: 'Artikel',
      id: 'Nummer',
      date: 'Datum',
      written: 'Laut Datei',
      amount: 'Betrag',
      changed: 'Berichtigt',
      comparable: 'In beiden Monaten',
      spelling: 'Name in der Datei',
      file: 'Datei',
      sheet: 'Blatt',
      cell: 'Zelle',
      yes: 'ja',
      no: 'nein',
      line: 'Zeile',
      what: 'Grund',
      before: 'Vorher',
      after: 'Nachher',
      change: 'Veränderung',
      fix: 'Berichtigung',
      share: 'in %',
      by: 'Grundlage',
      open: 'Offen, vorläufig',
      total: 'Summe',
      check: 'Abweichung zur bereinigten Tabelle. Hier muss null stehen.',
      kind: 'Art',
      name: 'Name',
      how: 'Jede Summe ist eine Formel. Sie führt zur bereinigten Tabelle und von dort zu den Zellen in den Dateien.',
      amounts: (currency) => `Beträge in ${currency}`,
      moved: (r) => `${partner(r, true)} mit der größten Veränderung`,
      question: 'Frage',
      evidence: 'Was in den Dateien steht',
      answer: 'Antwort',
      assumed: (answer) => `${answer} (vorläufig)`,
      rates: 'Wechselkurs',
      rate: 'Kurs',
      stated: 'Wo er steht',
      stale: 'Die Zahlen haben sich geändert, seit der Kommentar geschrieben wurde.',
      draft: (r) => {
        const n = openOnes(r).length
        const result = de(f, sample).result.reach(r)
        return `Entwurf. ${n === 1 ? 'Eine Frage ist' : `${big(few(n))} Fragen sind`} offen${result ? `. ${result}` : ', die Zahlen können sich noch ändern.'}`
      },
      other: 'Mit der anderen Antwort',
      rest: (n, r) => `${f.count(n)} weitere${n === 1 && r.partner !== 'group' ? 'r' : ''} ${partner(r, n !== 1)}`,
      without: (name) => `Summe ohne ${name}`,
      memory: (sheet) =>
        `Das ausgeblendete Blatt ${quote(sheet)} merkt sich diese Entscheidungen für den nächsten Monat. Zum Ansehen mit der rechten Maustaste auf ein Blattregister klicken und „Einblenden“ wählen.`,
      causes: CAUSES,
    },

    deck: {
      sources: 'Woher die Zahlen kommen:',
      without: (r) => `Beide Monate ohne ${theArea(r.missing)}`,
      mover: (name, now, before, month) => `${name}: ${now} nach ${before} im ${f.monthName(month)}.`,
      others: (n, amount, change, r) =>
        `${n === 1 ? `${r.partner === 'group' ? 'Die' : 'Der'} andere ${partner(r)}` : `Die anderen ${f.count(n)} ${partner(r, true)} zusammen`}: ${amount} ${change < 0 ? 'weniger' : 'mehr'}.`,
      naive: (r) =>
        `Anhang: Ohne Berichtigung ${f.whole(Math.abs(r.naive - r.total), r.currency)} zu ${r.naive > r.total ? 'viel' : 'wenig'}`,
      bridge: 'Anhang: Von der Excel-Summe zur berichtigten Summe',
      cause: 'Die Ursache ist noch offen.',
      naiveShort: 'Excel-Summe',
      right: 'Berichtigte Summe',
      rest: (n) => `Sonstige (${f.count(n)})`,
      more: (n) => `${big(few(n))} weitere ${n === 1 ? 'steht' : 'stehen'} in der Excel-Datei.`,
      open: (r) => {
        const [n, shares] = [openOnes(r).length, reach(r)?.shares]
        if (shares && shares[0] * shares[1] > 0)
          return `${shares[0] < 0 ? 'Rückgang' : r.measure === 'cost' ? 'Anstieg' : 'Zuwachs'} in jedem Fall: ${shares
            .map(Math.abs)
            .sort((a, b) => a - b)
            .map(f.percent)
            .join(' bis ')
            .replace(/\u00a0%/, '')}`
        return n === 1 ? 'Eine Frage ist noch offen' : `${big(few(n))} Fragen sind noch offen`
      },
      closed: (r) => {
        const by = r.questions.flatMap((q) => otherwise(r, q) ?? []).map((t) => Math.abs(t - r.total))
        const missing = r.missing.length
          ? `${r.missing.length > 2 ? `${few(r.missing.length)} ${units}` : area(r.missing)} ${r.missing.length === 1 ? 'fehlt' : 'fehlen'} noch`
          : ''
        if (!by.length) return big(missing) || 'Keine offenen Fragen'
        return `${by.length === 1 ? 'Eine Entscheidung macht' : `${big(few(by.length))} Entscheidungen machen`} ${f.whole(
          by.reduce((a, b) => a + b),
          r.currency,
        )} aus${missing && `, ${missing}`}`
      },
      waiting: (name, before, month) =>
        `${name} hat noch nichts gemeldet und ist aus beiden Monaten herausgerechnet (${f.monthName(month)}: ${before}).`,
    },

    model: {
      worded: (name, date) =>
        `Formuliert von einer KI (${name} von Google)${date ? `, gespeichert am ${f.date(date)}` : ', gerade eben'}. Die Zahlen hat die App eingesetzt.`,
      how: 'Wie das geht',
      reporting: 'gemeldeten',
      gaps: {
        TOTAL: 'Summe',
        CHANGE: 'Veränderung',
        COUNT: 'Anzahl',
        AREA: sample.regions ? 'Region' : 'Bereich',
        AREA_CHANGE: sample.regions ? 'Veränderung der Region' : 'Veränderung des Bereichs',
        NAME: 'Name',
        NAME_CHANGE: 'Veränderung dazu',
        OTHERS: 'Zahl der übrigen',
        OTHERS_CHANGE: 'Veränderung der übrigen',
        MISSING: 'wer fehlt',
      },
      given: 'Was die KI bekommen hat',
      wrote: 'Was sie geschrieben hat',
      law: 'Beträge und Namen sieht sie nie, nur Platzhalter. Sie kann sich also bei keiner Zahl irren. Die App setzt die Werte ein und zeigt einen Satz nur, wenn jede Richtung stimmt und nichts über diese Fakten hinausgeht.',
      fault: {
        gap: 'Diesen Platzhalter gibt es nicht.',
        number: 'Der Satz enthält eine eigene Zahl.',
        claim: 'Der Satz behauptet mehr als die Fakten.',
        direction: 'Die Richtung fehlt oder ist falsch.',
        owner: 'Der Satz vertauscht, wer sich um wie viel verändert hat.',
        wording: 'Der Satz stimmt, ist aber schief formuliert.',
      },
      again: 'Die KI jetzt noch einmal fragen',
      word: (name) => `Kommentar von einer KI (${name}) formulieren lassen`,
      gives: 'Das würde an Cloudflare gehen, wo die KI läuft',
      write: 'Diese Zeilen senden',
      asking: 'Die KI wird gefragt',
      trouble: {
        spent: 'Das kostenlose Kontingent der KI ist für heute aufgebraucht. Alles andere geht auch ohne sie.',
        down: 'Die KI antwortet gerade nicht. Alles andere geht auch ohne sie.',
        refused: 'Die neue Antwort hat die Prüfung nicht bestanden, die alte bleibt stehen.',
      },
      question: (name, says) =>
        `Diese Formulierung kennt die App nicht. ${says ? `Eine KI (${name}) versteht sie so: ${says}.` : `Eine KI (${name}) hält sie für wichtig.`}`,
      notes: (some) =>
        some
          ? `${some === 1 ? 'Eine Bemerkung' : `${big(few(some))} Bemerkungen`} in den Dateien ${some === 1 ? 'ist' : 'sind'} wichtig`
          : 'Die Bemerkungen in den Dateien ändern nichts',
      notesText: (all, name, date) =>
        `Für ${all === 1 ? 'eine Bemerkung' : `${few(all)} Bemerkungen`} in den Dateien gibt es keine Regel. Eine KI (${name}) hat sie gelesen${date ? `, gespeichert am ${f.date(date)}` : ', gerade eben'}. Sie darf nur auf etwas hinweisen. Entscheiden müssen Sie.`,
      effect: (x) =>
        x.signal !== 'none'
          ? 'Zu dieser Buchung fragt die App nach.'
          : x.clue === 'less'
            ? 'Das könnte ein Grund für weniger Bestellungen sein.'
            : 'Das könnte ein Grund für mehr Bestellungen sein.',
      harmless: (n) => (n === 1 ? 'Die andere ändert nichts' : `Die anderen ${few(n)} ändern nichts`),
      hint: (n) =>
        n === 1 ? 'Eine Bemerkung könnte ein Hinweis sein:' : `${big(few(n))} Bemerkungen könnten ein Hinweis sein:`,
      sorted: (name) => `Eine KI (${name}) hat sie zugeordnet. Ein Klick auf einen Namen nimmt ihn heraus.`,
      alone: 'für sich',
      belongs: (name) => `Wozu ${name} gehört`,
      offer: (notes, names) =>
        `Soll eine KI ${[notes && `${some(notes, 'eine Bemerkung', 'Bemerkungen')} lesen`, names && `${some(names, 'einen Namen', 'Namen')} zuordnen`].filter(Boolean).join(' und ')}?`,
      offerWhy: 'Dafür gibt es keine Regel. Bisher wurde nichts gesendet.',
      choose: 'Zeilen auswählen',
      offerNotes: 'Manche dieser Bemerkungen sind vielleicht eine Frage wert.',
      offerNames: (r) => `Diese Namen stehen vielleicht für ${partner(r, true)} aus dem letzten Bericht:`,
      offerText: (name, month) =>
        `Nur die angekreuzten Zeilen und der Monat, ${f.month(month)}, gehen an ${name} bei Cloudflare.`,
      tick: 'Alle ankreuzen',
      heard: (name, questions) =>
        `${name} ist alles durchgegangen. ${questions ? `${big(some(questions, 'eine Frage', 'Fragen'))} ${questions === 1 ? 'hat' : 'haben'} sich daraus ergeben.` : 'Daraus ergibt sich keine Frage.'}`,
      see: (n) => (n === 1 ? 'Zur Frage' : 'Zu den Fragen'),
      send: (n) =>
        !n ? 'Zeilen zum Senden ankreuzen' : n === 1 ? 'Diese Zeile senden' : `Diese ${few(n)} Zeilen senden`,
      unread: (n) =>
        n === 1 ? 'Eine Bemerkung sollten Sie selbst lesen' : `${big(few(n))} Bemerkungen sollten Sie selbst lesen`,
      kept: 'Dafür gibt es keine Regel. Gesendet haben Sie nichts.',
      offline: 'Dafür gibt es keine Regel, und hier ist keine KI angeschlossen. Alles andere geht auch ohne.',
    },

    fate: {
      cell: (address) => `Zelle ${address}`,
      show: (address) => `Was aus ${address} geworden ist`,
      counts: (amount, name) => `${amount} ${name ? `zählen für ${unit(name)}` : 'zählen'}`,
      out: 'Dieser Betrag zählt nicht',
      nothing: 'In dieser Zelle steht keine Zahl.',
      same: 'Genau so, wie es in der Datei steht.',
      open: 'Das hängt von einer offenen Frage ab.',
      struck: 'Sie haben ihn weggelassen.',
      kept: 'Sie haben entschieden, dass er zählt.',
      ask: 'Zur Frage',
      strike: 'Weglassen',
      count: 'Trotzdem zählen',
      undo: 'Rückgängig',
      up: 'Darüber',
      down: 'Darunter',
      close: 'Schließen',
    },

    cells: {
      count: (n) => (n === 1 ? '1 Zelle' : `${f.count(n)} Zellen`),
      to: 'bis',
      and: (n) => `und ${f.count(n)} weitere`,
    },

    next: {
      title: 'Einen Monat später',
      text: (month, files) =>
        `Die ${few(files)} Dateien für ${f.monthName(month)} sind da, mit neuen Fehlern. Ihre Entscheidungen gelten weiter.`,
      go: (month) => `Weiter zum ${f.monthName(month)}`,
      nothing: 'Keine offenen Fragen. Ihre Entscheidungen aus dem Vormonat gelten weiter.',
      back: 'Zurück zum ersten Monat',
    },

    own: {
      title: 'Jetzt mit Ihren eigenen Dateien',
      text: 'Excel- oder CSV-Dateien eines Monats, jede mit einer Spalte für Beträge. Eingelesen, zusammengeführt und gerechnet wird auf Ihrem Rechner, und keine Datei verlässt ihn. Könnte eine KI bei einer Bemerkung helfen, sehen Sie vorher genau diese Zeile und entscheiden selbst.',
      choose: 'Dateien auswählen',
      drop: 'Loslassen. Die Dateien bleiben auf Ihrem Rechner.',
      reading: 'Dateien werden gelesen',
      again: 'Zurück zu den Beispieldateien',
      nothing: 'In keiner dieser Dateien steht eine Spalte mit Beträgen, die zu einem Monat gehört.',
      alone: 'Das ist ein fertiger Bericht. Ziehen Sie ihn zusammen mit den Dateien des nächsten Monats hierher.',
      remember:
        'Die gespeicherte Excel-Datei enthält Ihre Entscheidungen. Ziehen Sie sie im nächsten Monat zusammen mit den neuen Dateien hierher.',
      remembered: (month) => `Ihre Entscheidungen aus dem ${f.monthName(month)} gelten weiter.`,
      refused: (file, why) =>
        ({
          too_big: `${file} ist zu groß. Möglich sind bis zu 20 MB und 60.000 Zeilen.`,
          old_excel: `${file} hat noch das alte Format .xls. Bitte in Excel als .xlsx speichern und noch einmal versuchen.`,
          locked: `${file} ist mit einem Passwort geschützt. Bitte ohne Passwort speichern und noch einmal versuchen.`,
        })[why] ?? `${file} ist keine Excel- oder CSV-Datei.`,
      skipped: (file) => `In ${file} stehen keine Beträge. Die Datei zählt nicht mit.`,
      other: (file, month) => `In ${file} geht es um ${f.month(month)}. Die Datei zählt nicht mit.`,
      sheet: (file, sheet, how, month) =>
        `Das Blatt „${sheet}“ in ${file} ${{ month: `betrifft ${month && f.month(month)}`, plan: 'enthält Planzahlen', statement: 'ist eine Gewinn- und Verlustrechnung', rates: 'enthält Wechselkurse', prices: 'ist eine Preisliste', view: 'teilt den Vormonat nur anders auf' }[how] ?? 'fasst mehrere Monate zusammen'} und zählt nicht mit.`,
      closed: (file, name, said) =>
        `Von ${unit(name)} wird keine Datei mehr erwartet. In ${file} steht: ${quote(said)}`,
      without: (n) =>
        n === 1 ? 'Die Summe ist ohne diese Datei gerechnet.' : 'Die Summe ist ohne diese Dateien gerechnet.',
      column: (file, title) => `${file}: Die Beträge stammen aus der Spalte ${quote(title)}.`,
    },

    about: {
      file: (name) =>
        `Die Firma und ihre Zahlen sind erfunden. Geschrieben hat diese Datei Reinschrift, eine App von ${name}.`,
      motto: 'Eine Reinschrift macht man, wenn der Entwurf stimmt.',
      fiction:
        'Die Karo & Linie GmbH und ihre Zahlen sind erfunden. In drei Monaten mit Dateien, die die App nie zuvor gesehen hatte, fand sie 56 von 60 versteckten Fehlern. Vier hat sie übersehen, ohne es zu merken. Deshalb bleibt jeder Bericht ein Entwurf, bis ein Mensch ihn freigibt.',
      stays: 'Ihre eigenen Dateien bleiben in Ihrem Browser. Die KI bekommt nur die Zeilen, die Sie selbst senden.',
      code: 'Code, Tests und Ergebnisse auf GitHub',
    },
  }
}
