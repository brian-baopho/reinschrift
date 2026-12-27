// Everything the app says in German. Written, not translated: same shape as English, own sentences.

import type { Report } from '../engine/close.ts'
import type { Cause, Entry, Why } from '../engine/types.ts'
import { tell } from '../engine/story.ts'
import { type Asked, type en, facts, named, type Sample, signed } from './en.ts'
import type { Formats } from './format.ts'

const FEW = ['keine', 'eine', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf']
const CURRENCY: Record<string, string> = { CHF: 'Schweizer Franken', USD: 'US-Dollar', GBP: 'britischen Pfund', EUR: 'Euro' }

const CAUSES: Record<Cause, string> = {
  text: 'Text statt Zahl', broken: 'Fehlender Betrag', total: 'Summenzeile', summary: 'Übersicht', version: 'Ältere Fassung', stale: 'Noch einmal der Vormonat', scale: 'Andere Einheit', typo: 'Tippfehler', duplicate: 'Doppelt', month: 'Anderer Monat', cancelled: 'Storniert', gross: 'Brutto', sign: 'Minus fehlt',
  currency: 'Fremdwährung', hidden: 'Ausgeblendete Zeile', credited: 'Gutschrift zum Vormonat', carried: 'Aus dem Vormonat', cutoff: 'Zwischen zwei Monaten', period: 'Für spätere Monate', returned: 'Ware kommt zurück', excluded: 'Nicht gezählt', remark: 'Notiz', moved: 'Umgebucht', sum: 'Summe zählt, Zeilen nicht', odd: 'Zu prüfen', hand: 'Von Hand herausgenommen',
}

export const de: typeof en = (f: Formats, sample: Sample = {}) => {
  const unit = (name: string) => sample.names?.[name] ?? name
  const units = sample.regions ? 'Regionen' : 'Bereiche'
  const few = (n: number) => FEW[n] ?? f.count(n)
  const big = (text: string) => text.replace(/^./, (c) => c.toUpperCase())
  /** Inside a sentence only nouns keep their capital letter. */
  const small = (text: string) => (/^(?:Text|Summe|Übersicht|Tippfehler|Brutto|Minus|Fremdwährung|Gutschrift|Ware|Notiz)/.test(text) ? text : text.replace(/^./, (c) => c.toLowerCase()))
  const some = (n: number, one: string, many: string) => (n === 1 ? one : `${few(n)} ${many}`)
  const row = (e: Entry, n: number) => (e.id ? some(n, 'eine Rechnung', 'Rechnungen') : some(n, 'eine Zeile', 'Zeilen'))
  const quote = (text: string | number) => `„${text}“`
  const partner = (r: Report, many = false) => ({ customer: ['Kunde', 'Kunden'], supplier: ['Lieferant', 'Lieferanten'], group: r.measure === 'cost' ? ['Kostenart', 'Kostenarten'] : ['Warengruppe', 'Warengruppen'], item: ['Position', 'Positionen'] })[r.partner][many ? 1 : 0]
  /** „9 × 128,70 plus 85,00“ */
  const times = (why: Why) => `${f.number(Number(why.quantity))} × ${f.amount(Math.round(Number(why.price) * 100))}${why.extra ? ` ${Number(why.extra) > 0 ? 'plus' : 'minus'} ${f.amount(Math.round(Math.abs(Number(why.extra)) * 100))}` : ''}`
  const span = (why: Why) => `${f.monthName(String(why.from))} bis ${f.month(String(why.to))}`
  /** Money that may not count: one of its kind, and several. */
  const TOPIC: Record<string, [string, string]> = { proforma: ['eine Proformarechnung', 'Proformarechnungen'], draft: ['ein Entwurf', 'Entwürfe'], consignment: ['eine Lieferung auf Kommission', 'Lieferungen auf Kommission'], voucher: ['ein Gutschein', 'Gutscheine'], prepayment: ['eine Anzahlung', 'Anzahlungen'], transfer: ['eine interne Umbuchung', 'interne Umbuchungen'], trial: ['ein Testeintrag', 'Testeinträge'], internal: ['eine Buchung innerhalb der Firma', 'Buchungen innerhalb der Firma'], deposit: ['eine Kaution', 'Kautionen'], loan: ['eine Darlehenszahlung', 'Darlehenszahlungen'], private: ['eine private Ausgabe', 'private Ausgaben'], asset: ['eine Investition', 'Investitionen'], vat: ['eine Umsatzsteuerzahlung', 'Umsatzsteuerzahlungen'], pending: ['eine unbezahlte Bestellung', 'unbezahlte Bestellungen'], order: ['ein Auftrag ohne Rechnung', 'Aufträge ohne Rechnung'] }

  return {
    f,
    unit,
    senders: sample.regions ? 'region' : 'area',
    few,
    quote,
    partner: (kind, r) => partner({ ...r, partner: kind === 'customer' && r.measure === 'cost' ? 'supplier' : kind }),
    language: 'English',
    desk: 'Die Dateien auf dem Tisch',
    title: 'Reinschrift: aus unordentlichen Excel-Dateien wird ein fertiger Monatsbericht',
    description: 'Excel-Dateien eines Monats ablegen. Reinschrift findet die Fehler, fragt nur, wo die Dateien etwas offenlassen, und schreibt den Bericht. Jede Zahl führt zurück zu ihren Zellen.',

    opening: {
      claim: (files, month, grew) => `Zählt man diese ${few(files)} Dateien zusammen, ist der ${f.monthName(month)} um ${f.percent(Math.abs(grew))} ${grew > 0 ? 'gewachsen' : 'geschrumpft'}.`,
      twist: 'Ist er aber nicht.',
      what: 'Reinschrift liest die unordentlichen Excel-Dateien eines Monats, findet die Fehler und schreibt den fertigen Bericht.',
      asks: 'Gefragt wird nur, wo die Dateien etwas offenlassen.',
      sum: (files) => `Das ergibt SUMME in Excel über die ${few(files)} Dateien`,
      start: 'Ins Reine schreiben',
      own: 'oder eigene Dateien ablegen',
      fiction: 'Die Dateien gehören der Karo & Linie GmbH, einem erfundenen Großhandel für Schreibwaren.',
    },

    label: { name: 'Name', study: 'Klasse', studies: 'Studium', seeks: 'Gesucht', job: 'Werkstudentenstelle', short: 'Werkstudentenstelle gesucht', more: 'Über mich', close: 'Schließen', github: 'GitHub', email: 'E-Mail', linkedin: 'LinkedIn', cv: 'Lebenslauf', start: 'Ab', hours: 'Stunden pro Woche' },

    run: {
      title: 'Berichtigung',
      hint: 'Ein Klick auf eine Zeile zeigt ihre Zellen.',
      naive: (files) => (files === 1 ? 'SUMME über die Spalte' : `SUMME über alle ${few(files)} Dateien`),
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
          case 'text': return `${n === 1 ? 'ein Betrag ist' : `${f.count(n)} Beträge sind`} Text. SUMME überspringt ${n === 1 ? 'ihn' : 'sie'}.`
          case 'broken': return n > 1 ? `${amounts} haben gefehlt.` : why.proof === 'product' ? `in der Zelle steht ${quote(why.said || 'nichts')}. Menge mal Preis ergibt den Betrag.` : why.proof === 'total' ? `in der Zelle steht ${quote(why.said || 'nichts')}. Die Summe der Datei ergibt den Betrag.` : 'der fehlende Betrag wurde ergänzt.'
          case 'total': return n > 1 ? `${few(n)} Zeilen sind Summen der Zeilen darüber.` : `${why.label ? `Zeile ${first.row + 1}, ${quote(why.label)},` : `Zeile ${first.row + 1}`} ist die Summe der ${f.count(Number(why.rows))} Zeilen ${first.covers?.[0] && first.covers[0].row > first.row ? 'darunter' : 'darüber'}.`
          case 'summary': return 'diese Übersicht wiederholt nur die anderen Tabellen.'
          case 'version': return why.equal ? 'dieselbe Liste kam zweimal und zählt einmal.' : 'zwei Fassungen liegen vor, die ältere zählt nicht.'
          case 'stale': return `das sind noch einmal die Zahlen vom ${f.monthName(r.previous)}.`
          case 'scale': return `die Beträge stehen in ${Number(why.factor) < 1 ? 'Cent' : 'Tausend'}.`
          case 'typo': return n > 1 ? `in ${few(n)} Beträgen steckt ein Tippfehler.` : why.proof === 'typed' ? `alle anderen Beträge in dieser Spalte sind Formeln, dieser ist überschrieben. ${why.quantity ? times(why) : 'Die Zeile'} ergibt ${f.amount(Math.round(Number(why.right) * 100))}, nicht ${f.amount(Math.round(Number(why.written) * 100))}.` : why.proof === 'copy' ? `${why.quantity ? times(why) : 'die Zeile'} ergibt ${f.amount(Math.round(Number(why.right) * 100))}, nicht ${f.amount(Math.round(Number(why.written) * 100))}. In der anderen Fassung der Liste steht es richtig.` : why.proof === 'total' ? `die Summe der Datei geht nur mit ${f.amount(Math.round(Number(why.right) * 100))} auf, nicht mit ${f.amount(Math.round(Number(why.written) * 100))}.` : why.quantity ? `${times(why)} sind ${f.amount(Math.round(Number(why.right) * 100))}, nicht ${f.amount(Math.round(Number(why.written) * 100))}.` : why.right ? `die anderen Spalten der Zeile ergeben ${f.amount(Math.round(Number(why.right) * 100))}, nicht ${f.amount(Math.round(Number(why.written) * 100))}.` : 'das Komma war verrutscht.'
          case 'duplicate': return why.month ? `${n > 1 ? `${few(n)} Rechnungen standen` : `Rechnung ${first.id} stand`} schon in den Dateien vom ${f.monthName(String(why.month))}.` : n > 1 ? `${few(n)} Zeilen stehen doppelt in der Liste.` : twin && twin.unit !== first.unit ? `${first.id || 'die Zeile'} gehört zu ${unit(twin.unit)} und zählt dort.` : `${first.id ? `Rechnung ${first.id}` : `Zeile ${first.row + 1}`} steht doppelt in der Liste.`
          case 'month': return `${row(first, n)} ${n === 1 ? 'stammt' : 'stammen'} aus ${why.month && l.entries.every((e) => e.date?.slice(0, 7) === why.month) ? `dem ${f.monthName(String(why.month))}` : n === 1 ? 'einem anderen Monat' : 'anderen Monaten'}.`
          case 'cancelled': return n === 1 && why.by ? `${why.id || 'diese Buchung'} ist storniert, ${why.by} ersetzt sie.` : `${some(n, 'eine Buchung', 'Buchungen')} ${n === 1 ? 'ist' : 'sind'} storniert.`
          case 'gross': return `die Beträge enthalten ${why.rate ? `${f.number(Number(why.rate))}\u00a0% ` : ''}Mehrwertsteuer. Der Bericht rechnet netto.`
          case 'sign': return why.side ? `${some(n, 'ein Betrag', 'Beträge')} ${n === 1 ? 'steht' : 'stehen'} im ${why.side === 'debit' ? 'Soll' : 'Haben'} und ${n === 1 ? 'wird' : 'werden'} abgezogen.` : why.all ? `diese Liste schreibt ${r.measure === 'cost' ? 'Kosten' : 'Umsätze'} mit Minus.` : `${some(n, 'eine Gutschrift', 'Gutschriften')} ${n === 1 ? 'steht' : 'stehen'} ohne Minus da.`
          case 'currency': return `${n === 1 ? 'ein Betrag steht' : `${f.count(n)} Beträge stehen`} in ${why.currency}, Kurs ${f.number(Number(why.rate))}\u00a0${r.currency}.`
          case 'hidden': return `${n === 1 ? 'eine ausgeblendete Zeile zählt' : `${few(n)} ausgeblendete Zeilen zählen`} nicht.`
          case 'credited': return `diese Gutschrift gehört zu ${why.id}. Den Umsatz hat schon der ${f.monthName(String(why.month))} weggelassen.`
          case 'carried': return Number(why.months) > 1 ? `${why.id || 'ein Betrag'} aus dem ${f.monthName(String(why.month))} verteilt sich gleichmäßig auf ${few(Number(why.months))} Monate.` : `${why.id || 'ein Betrag'} kommt aus dem ${f.monthName(String(why.month))} hierher.`
          case 'cutoff': return r.measure === 'cost' ? `${n === 1 ? 'eine Buchung gehört' : `${few(n)} Buchungen gehören`} in einen anderen Monat.` : `${n === 1 ? 'eine Lieferung fällt' : `${few(n)} Lieferungen fallen`} in einen anderen Monat.`
          case 'period': return n === 1 ? `eine Rechnung gilt für ${span(why)}.` : `${few(n)} Rechnungen gelten für spätere Monate.`
          case 'excluded': return `${n === 1 ? (TOPIC[why.topic]?.[0] ?? 'eine Buchung') : `${few(n)} ${TOPIC[why.topic]?.[1] ?? 'Buchungen'}`} ${n === 1 ? 'zählt' : 'zählen'} nicht.`
          case 'moved': return `${some(n, 'eine Buchung', 'Buchungen')} ${n === 1 ? 'wurde' : 'wurden'} umgebucht.`
          case 'returned': return `${n === 1 ? 'diese Ware kommt' : `die Ware aus ${few(n)} Lieferungen kommt`} zurück.`
          case 'remark': return `in der Notiz steht ${quote(first.remark)}.`
          case 'sum': return 'es zählt die Summe der Datei, nicht ihre Zeilen.'
          case 'odd': return 'bleibt draußen, bis jemand nachgesehen hat.'
          case 'hand': return `${n === 1 ? 'ein Betrag ist' : `${few(n)} Beträge sind`} von Hand herausgenommen.`
        }
      })()
      // After a colon, a full German sentence starts with a capital letter.
      return big(text)
    },

    result: {
      open: (n, grey) => `${n === 1 ? 'Eine Frage ist' : `${big(few(n))} Fragen sind`} offen.${grey === undefined ? '' : grey ? ` An ${n === 1 ? 'ihr' : 'ihnen'} hängen die grauen Ziffern.` : ` Die Summe hängt nicht ${n === 1 ? 'an ihr' : 'an ihnen'}.`}`,
      done: 'Jede Ziffer steht fest.',
      unknown: 'Ohne Wechselkurs gibt es noch keine Summe.',
      range: (low, high) => `Zwischen ${low} und ${high}`,
      versus: (naive, right, previous, missing) => `${signed(f, right)} gegenüber ${f.monthName(previous)}${missing.length ? `, beide Monate ohne ${f.list(missing.map(unit))}` : ''}. Die Excel-Summe hätte ${signed(f, naive)} ergeben.`,
      single: 'Ohne Fehler zusammengezählt.',
    },

    ask: (q, r): Asked => {
      const { why } = q
      const who = why.party ? named(r, String(why.party)) : ''
      const now = f.monthName(r.month)
      const many = q.entries.length > 1
      const cost = r.measure === 'cost'
      const kind = partner(r)
      const same = r.partner === 'group' ? [`dieselbe ${kind}`, `Dieselbe ${kind}`, `Zwei ${partner(r, true)}`] : { customer: ['derselbe Kunde', 'Derselbe Kunde', 'Zwei Kunden'], supplier: ['derselbe Lieferant', 'Derselbe Lieferant', 'Zwei Lieferanten'], item: ['dasselbe', 'Dasselbe', 'Zwei verschiedene'] }[r.partner]
      switch (q.kind) {
        case 'cutoff': {
          const other = why.posted ? 'Buchung' : 'Lieferung'
          return {
            title: 'Welches Datum entscheidet über den Monat?',
            evidence: many ? `Bei ${few(q.entries.length)} Buchungen liegen Rechnung und ${other} in verschiedenen Monaten.` : `Die Rechnung ${cost ? 'von' : 'an'} ${who} ist vom ${f.day(String(why.date))}, ${why.other ? `${why.posted ? 'gebucht' : 'geliefert'} wurde sie aber am ${f.day(String(why.other))}` : `in der Notiz steht aber ${quote(why.remark)}`}.`,
            options: { invoice: { label: 'Das Rechnungsdatum', effect: many ? 'zählt im Monat der Rechnung' : `zählt im ${f.monthName(String(why.date).slice(0, 7))}` }, delivery: { label: why.posted ? 'Das Buchungsdatum' : 'Das Lieferdatum', effect: !many && why.other ? `zählt im ${f.monthName(String(why.other).slice(0, 7))}` : `zählt im Monat der ${other}` } },
          }
        }
        case 'counts': {
          const text = ({
            proforma: [`Zählt eine Proformarechnung als ${cost ? 'Kosten' : 'Umsatz'}?`, 'erst die echte Rechnung zählt'],
            draft: ['Zählt ein Entwurf?', 'erst die endgültige Fassung zählt'],
            consignment: [`Zählt Kommissionsware als ${cost ? 'Kosten' : 'Umsatz'}?`, cost ? 'erst wenn sie verbraucht ist' : 'erst wenn sie verkauft ist'],
            voucher: ['Zählt ein verkaufter Gutschein als Umsatz?', 'erst wenn ihn jemand einlöst'],
            prepayment: [`Zählt eine Anzahlung als ${cost ? 'Kosten' : 'Umsatz'}?`, 'erst die Schlussrechnung zählt'],
            transfer: [`Zählt eine interne Umbuchung als ${cost ? 'Kosten' : 'Umsatz'}?`, 'das Geld wechselt nur das Konto'],
            trial: [many ? 'Zählen diese Testeinträge?' : 'Zählt dieser Testeintrag?', 'weglassen'],
            internal: [cost ? 'Zählt eine Verrechnung zwischen zwei Bereichen als Kosten?' : 'Zählt ein Verkauf an einen anderen Teil der Firma?', 'das Geld bleibt in der Firma'],
            deposit: [cost ? 'Zählt eine Kaution als Kosten?' : 'Zählt eine Kaution als Umsatz?', 'sie wird zurückgezahlt'],
            loan: [cost ? 'Zählt die Tilgung eines Darlehens als Kosten?' : 'Zählt ein Darlehen als Umsatz?', 'das Geld ist nur geliehen'],
            private: ['Zählt eine private Ausgabe als Kosten?', 'sie gehört nicht zur Firma'],
            asset: [cost ? 'Zählt eine Investition als Kosten?' : 'Zählt der Verkauf von Anlagevermögen als Umsatz?', cost ? 'sie wird über Jahre abgeschrieben' : 'er gehört nicht zum Geschäft'],
            vat: [cost ? 'Zählt eine Umsatzsteuerzahlung als Kosten?' : 'Zählt eine Umsatzsteuererstattung als Umsatz?', 'Umsatzsteuer ist nur ein durchlaufender Posten'],
            pending: ['Zählt eine Bestellung, bevor sie bezahlt ist?', 'erst wenn das Geld da ist'],
            order: ['Zählt ein Auftrag, bevor es eine Rechnung gibt?', 'erst mit der Rechnung'],
          } as Record<string, string[]>)[why.topic]
          return { title: text[0], evidence: `${many ? `${big(few(q.entries.length))} Zeilen, zusammen ${f.amount(Number(why.amount))}` : [who, f.amount(Number(why.amount))].filter(Boolean).join(', ')}: ${quote(why.remark)}`, options: { out: { label: 'Nein', effect: text[1] }, in: { label: 'Ja', effect: `zählt im ${now}` } } }
        }
        case 'period': return {
          title: many ? 'Zählen Rechnungen für spätere Monate schon jetzt?' : 'Zählt eine Rechnung für spätere Monate schon jetzt?',
          evidence: many ? `${big(few(q.entries.length))} Rechnungen, zusammen ${f.amount(Number(why.amount))}, gelten für die Zeit nach dem ${now}.` : `${who}, ${f.amount(Number(why.amount))}: ${quote(why.remark)}`,
          options: { out: { label: 'Nein', effect: many ? 'sie zählen in den Monaten, für die sie gelten' : `sie zählt von ${span(why)}` }, in: { label: 'Ja', effect: `alles im ${now}` } },
        }
        case 'move': return { title: cost ? 'Wohin gehören diese Kosten?' : 'Wohin gehört dieser Umsatz?', evidence: `${who}, ${f.amount(Number(why.amount))}: ${quote(why.remark)}`, options: Object.fromEntries(q.options.map((o) => [o, { label: unit(o), effect: o === why.target ? 'wie in der Notiz' : 'wie in der Datei' }])) }
        case 'renamed': return { title: `Heißt ${unit(String(why.a))} jetzt ${unit(String(why.b))}?`, evidence: `${unit(String(why.a))} steht in den Zahlen vom ${f.monthName(r.previous)} und fehlt jetzt. ${unit(String(why.b))} ist neu.`, options: { yes: { label: 'Ja', effect: 'beide vergleichen' }, no: { label: 'Nein', effect: `${unit(String(why.a))} fehlt noch` } } }
        case 'sender': return { title: `Von wem ist ${why.file}?`, evidence: `Zusammen sind es ${f.amount(Number(why.amount))}, aber ein Name steht nicht dabei. ${f.list(q.options.slice(0, -1).map(unit))} ${q.options.length > 2 ? 'fehlen' : 'fehlt'} noch.`, options: Object.fromEntries(q.options.map((o) => [o, o === 'new' ? { label: 'Neu dabei', effect: 'ohne Vormonat zum Vergleichen' } : { label: unit(o), effect: `im ${f.monthName(r.previous)} ${f.amount(Number(why[`last ${o}`]))}` }])) }
        case 'returned': return { title: 'Zählt ein Umsatz, wenn die Ware zurückkommt?', evidence: `${who}, ${unit(String(why.unit))}: ${quote(why.remark)}`, options: { out: { label: 'Nein', effect: 'weglassen' }, in: { label: 'Ja', effect: 'bis die Gutschrift kommt' } } }
        case 'same': return { title: `Ist das ${same[0]}?`, evidence: why.how === 'initials' || why.how === 'cut' ? `${quote(why.b)} sieht nach einer Kurzform von ${quote(why.a)} aus.` : `${quote(why.a)} und ${quote(why.b)}`, options: { yes: { label: same[1], effect: `zusammen ${f.amount(Number(why.amountA) + Number(why.amountB))}` }, no: { label: same[2], effect: 'getrennt lassen' } } }
        case 'names': return { title: 'Bedeuten diese Namen dasselbe?', evidence: `Jeder Bereich hat seine eigenen Wörter: ${some(Number(why.names), 'ein Name', 'Namen')} für ${why.groups === 1 ? `eine ${kind}` : `${few(Number(why.groups))} ${partner(r, true)}`}.`, options: { yes: { label: 'Ja', effect: 'zusammen zählen' }, no: { label: 'Nein', effect: 'alle getrennt lassen' } } }
        case 'version': return { title: `Welche Datei aus ${unit(String(why.unit))} gilt?`, evidence: 'Beide enthalten fast dieselben Zeilen, und nichts verrät, welche neuer ist.', options: Object.fromEntries(q.options.map((o) => [o, { label: o }])) }
        case 'duplicate': return { title: 'Ist das aus Versehen doppelt?', evidence: `${who}, ${f.amount(Number(why.amount))}: ${why.how === 'number' ? `${why.id} steht zweimal da, mit zwei verschiedenen Daten` : why.how === 'mention' ? `Die Nummer ${why.number} kommt zweimal vor, verschieden geschrieben` : why.how === 'slip' ? `${why.other} und ${why.id} haben denselben Tag und denselben Betrag, und die Nummern sind fast gleich` : why.how === 'name' ? 'derselbe Name und derselbe Betrag in zwei Zeilen' : why.how === 'elsewhere' ? `In der Notiz steht ${quote(why.remark)}, und ${why.other} steht in der Liste von ${unit(String(why.b))}` : why.how === 'included' ? `Das steht in zwei Listen, und in einer davon mit der Notiz ${quote(why.remark)}` : 'gleiches Datum, gleicher Betrag, keine Rechnungsnummer'}.`, options: { out: { label: 'Aus Versehen', effect: 'einmal zählen' }, in: { label: 'Zwei Buchungen', effect: 'beide zählen' } } }
        case 'typo': return { title: 'Welcher Betrag stimmt?', evidence: why.months ? `${who}: In den anderen ${few(Number(why.months))} Monaten sind es etwa ${f.amount(Number(why.other))}.` : why.usual ? `${who}: Hier kostet das Stück ${f.amount(Math.round(Number(why.price) * 100))}, in allen anderen Zeilen ${f.amount(Math.round(Number(why.usual) * 100))}.` : why.quantity ? `${who}: ${times(why)} ergibt nicht ${f.amount(Number(why.written))}. Entweder der Betrag oder die Menge ist vertippt.` : why.note ? `${who}: Im Text steht ${quote(why.note)}.` : why.proof === 'columns' ? `${who}: Die anderen Spalten der Zeile ergeben einen anderen Betrag.` : why.how === 'places' ? `${who}: In der Zelle steht ${f.number(Number(why.said))}. Geldbeträge haben keine dritte Nachkommastelle, gemeint waren also wohl Tausender.` : why.how === 'small' ? `${who}: Das ist viel weniger als alles andere in der Liste, und im ${f.monthName(r.previous)} waren es ${f.amount(Number(why.last))}.` : `${who}: Dieser Betrag liegt weit über allen anderen in der Liste.`, options: { as_is: { label: f.amount(Number(why.written)), effect: why.quantity ? 'wie in der Datei, die Menge ist falsch' : 'wie in der Datei' }, other: { label: f.amount(Number(why.other)), effect: why.usual ? 'mit dem üblichen Preis' : why.quantity ? 'Menge mal Preis' : why.proof === 'columns' ? 'aus den anderen Spalten' : why.how ? 'das Tausendfache' : 'das Komma ist verrutscht' } } }
        case 'cancelled': return { title: 'Ist diese Buchung storniert?', evidence: why.struck ? `${who}, ${f.amount(Number(why.amount))}: Die Zeile ist durchgestrichen.` : `${who}, ${f.amount(Number(why.amount))}: ${quote(why.remark)}`, options: { out: { label: 'Ja', effect: 'zählt nicht' }, in: { label: 'Nein', effect: 'zählt' } } }
        case 'sign': return { title: q.entries.length > 1 ? 'Diese Gutschriften abziehen?' : 'Diese Gutschrift abziehen?', evidence: `${unit(String(why.unit))}: ${quote(why.status || why.remark || '')}, aber der Betrag hat kein Minus.`, options: { minus: { label: 'Ja', effect: 'abziehen' }, plus: { label: 'Nein', effect: 'dazuzählen' } } }
        case 'month': return { title: 'In welchen Monat gehört das?', evidence: `${who}, ${why.id || f.amount(Number(why.amount))}, trägt das Datum ${f.date(String(why.date))}. Die Zeilen darum herum sind aus dem ${now}.`, options: { in: { label: now, effect: 'das Datum ist vertippt' }, out: { label: f.month(String(why.date).slice(0, 7)), effect: 'zählt hier nicht' } } }
        case 'hidden': return { title: 'Zählen die ausgeblendeten Zeilen?', evidence: `${unit(String(why.unit))}: ${big(some(Number(why.count), 'eine Zeile', 'Zeilen'))} ${Number(why.count) === 1 ? 'ist' : 'sind'} ausgeblendet, zusammen ${f.money(Number(why.amount), r.currency)}.`, options: { in: { label: 'Ja', effect: 'mitzählen' }, out: { label: 'Nein', effect: 'weglassen' } } }
        case 'remark': return why.right ? { title: 'Welcher Betrag stimmt?', evidence: `${who}: ${quote(why.remark)}`, options: { note: { label: f.amount(Number(why.right)), effect: 'aus der Notiz' }, in: { label: f.amount(Number(why.amount)), effect: 'aus der Zelle' }, out: { label: 'Keiner', effect: 'weglassen' } } } : { title: 'Zählt dieser Betrag?', evidence: `${who}, ${f.amount(Number(why.amount))}: ${quote(why.remark)}`, options: { in: { label: 'Ja' }, out: { label: 'Nein' } } }
        case 'broken': return { title: 'Welcher Betrag gehört hierher?', evidence: `${who || unit(String(why.unit))}: ${why.said ? `In der Zelle steht ${quote(why.said)}` : 'Die Zelle ist leer'}.`, options: { out: { label: 'Weglassen' } }, unit: r.currency }
        case 'rate': return { title: `Wie viel ${why.to} ist ein ${why.currency}?`, evidence: `${why.file} rechnet in ${CURRENCY[why.currency] ?? why.currency}, aber in keiner Datei steht ein Kurs.`, options: {}, unit: String(why.to) }
        case 'stale': return { title: `Sind das wirklich die Zahlen aus ${unit(String(why.unit))} für ${now}?`, evidence: `Alle ${few(q.entries.length)} Beträge sind auf den Cent dieselben wie im ${f.monthName(r.previous)}, zusammen ${f.amount(Number(why.amount))}.`, options: { out: { label: 'Nein', effect: `${unit(String(why.unit))} fehlt noch` }, in: { label: 'Ja', effect: 'mitzählen' } } }
        case 'amounts': return { title: `Rechnung ${why.id} steht zweimal da. Welcher Betrag stimmt?`, evidence: `${who}: ${f.amount(Number(why.other))} und ${f.amount(Number(why.right))}${why.remark ? `, dazu die Notiz ${quote(why.remark)}` : ''}.`, options: { [q.options[0]]: { label: f.amount(Number(why.right)) }, [q.options[1]]: { label: f.amount(Number(why.other)) }, both: { label: 'Beide', effect: 'sie gehören zu einer Rechnung' } } }
        case 'scale': return { title: `Stehen die Beträge aus ${unit(String(why.unit))} in ${Number(why.factor) < 1 ? 'Cent' : 'Tausend'}?`, evidence: `Zusammen ergeben sie ${f.amount(Number(why.sum))}. ${why.high ? `Die anderen ${units} haben zwischen ${f.amount(Number(why.low))} und ${f.amount(Number(why.high))}.` : `Im Vormonat waren es ${f.amount(Number(why.usual))}.`}`, options: { [q.options[0]]: { label: Number(why.factor) < 1 ? 'In Cent' : 'In Tausend' }, 1: { label: 'Wie geschrieben' } } }
        case 'gross': return { title: 'Wie viel Mehrwertsteuer steckt in diesen Beträgen?', evidence: `${unit(String(why.unit))}: ${quote(why.column ?? why.remark)}. Der Bericht rechnet netto.`, options: { '0.19': { label: '19\u00a0%' }, '0.07': { label: '7\u00a0%' }, 0: { label: 'Keine' } } }
        case 'sum': return { title: 'Was stimmt, die Zeilen oder die Summe?', evidence: `Die Zeilen aus ${unit(String(why.unit))} ergeben ${f.amount(Number(why.rows))}, in der Datei steht aber ${f.amount(Number(why.stated))}.`, options: { rows: { label: 'Die Zeilen', effect: f.amount(Number(why.rows)) }, total: { label: 'Die Summe', effect: f.amount(Number(why.stated)) } } }
        case 'odd': return { title: `Kann das bei ${unit(String(why.unit))} stimmen?`, evidence: `Es sind ${f.money(Number(why.now), r.currency)}, nach ${f.money(Number(why.before), r.currency)} im ${f.monthName(r.previous)}.`, options: { in: { label: 'Ja', effect: 'mitzählen' }, out: { label: 'Nein', effect: 'weglassen, bis es geklärt ist' } } }
        case 'column': return { title: 'In welcher Spalte stehen die Beträge?', evidence: `Aus den Überschriften in ${why.file} geht es nicht hervor.`, options: Object.fromEntries(q.options.map((o) => [o, { label: String(why[`title ${o}`] || `Spalte ${String.fromCharCode(65 + Number(o))}`), effect: `ergibt ${f.amount(Number(why[`sum ${o}`]))}` }])) }
        case 'hand': return { title: why.cell ? 'Zählt dieser Betrag?' : 'Zählt diese Datei?', evidence: `${why.cell ? `${why.cell} in ` : ''}${why.file}`, options: { in: { label: 'Ja' }, out: { label: 'Nein' } } }
        case 'unit': return { title: 'Wohin gehört diese Rechnung?', evidence: `${why.id}, ${who}, steht in beiden Listen.`, options: Object.fromEntries(q.options.map((o) => [o, { label: unit(o) }])) }
      }
    },

    decided: (q, r) => {
      const answer = q.answer ?? q.suggest
      switch (q.kind) {
        case 'cutoff': return `Das ${answer === 'invoice' ? 'Rechnungsdatum' : q.why.posted ? 'Buchungsdatum' : 'Lieferdatum'} entscheidet über den Monat.`
        case 'counts': return `${big(TOPIC[q.why.topic]?.[1] ?? 'Buchungen')} zählen${answer === 'out' ? ' nicht' : ''}.`
        case 'period': return answer === 'out' ? 'Eine Rechnung für spätere Monate zählt in diesen Monaten.' : 'Eine Rechnung für spätere Monate zählt sofort.'
        case 'move': return `${named(r, String(q.why.party))}, ${f.amount(Number(q.why.amount))}, gehört zu ${unit(answer)}.`
        case 'renamed': return answer === 'yes' ? `${unit(String(q.why.a))} heißt jetzt ${unit(String(q.why.b))}.` : `${unit(String(q.why.b))} ist neu, ${unit(String(q.why.a))} fehlt noch.`
        case 'sender': return answer === 'new' ? `${q.why.unit} ist neu dabei.` : `${quote(q.why.unit)} kommt von ${unit(answer)}.`
        case 'rate': return `Ein ${q.why.currency} sind ${f.number(Number(answer))} ${q.why.to}.`
        case 'returned': return answer === 'out' ? 'Ein Umsatz zählt nicht, wenn die Ware zurückkommt.' : 'Ein Umsatz zählt, bis die Gutschrift kommt.'
        case 'same': return answer === 'yes' ? `${q.why.b} ist ${q.why.a}.` : `${q.why.b} ist nicht ${q.why.a}.`
        case 'hand': return `${q.why.cell ? `${q.why.cell} in ` : ''}${q.why.file} zählt${answer === 'out' ? ' nicht' : ''}.`
        case 'names': return answer === 'yes' ? `${big(some(Number(q.why.names), 'ein Name', 'Namen'))} aus den Dateien ${q.why.names === 1 ? 'zählt' : 'zählen'} zu ${q.why.groups === 1 ? `einer ${partner(r)}` : `${few(Number(q.why.groups))} ${partner(r, true)}`}.` : 'Jeder Name in den Dateien steht für sich.'
        default: {
          const text = de(f, sample).ask(q, r)
          return `${text.title} ${text.options[answer]?.label ?? answer}`
        }
      }
    },
    by: { you: 'Von Ihnen entschieden', files: 'In den Dateien belegt', memory: (month) => `Wie im ${f.monthName(month)} entschieden` },
    change: 'Ändern',

    questions: { count: (at, all) => `Frage ${at} von ${all}`, later: 'Nächste', settled: 'Jetzt steht jede Ziffer fest.' },

    report: {
      title: (month) => `Monatsbericht ${f.month(month)}`,
      later: 'Den Bericht und die beiden Dateien gibt es, sobald der Wechselkurs bekannt ist.',
      headline: (r) => {
        const { change } = tell(r)
        if (r.unknown) return `Für ${f.month(r.month)} gibt es noch keine Summe`
        if (!change) return `Der ${f.month(r.month)} schließt mit ${f.whole(r.total, r.currency)}`
        if (Math.abs(change.share) < 0.0005) return `Der ${f.monthName(r.month)} schließt auf dem Stand vom ${f.monthName(r.previous)}`
        return `Der ${f.monthName(r.month)} schließt ${f.percent(Math.abs(change.share))} ${change.cents < 0 ? 'unter' : 'über'} dem ${f.monthName(r.previous)}`
      },
      lead: (r) => {
        const cost = r.measure === 'cost'
        if (!r.comparable) return `${cost ? 'Kosten' : 'Umsatz'} aus ${r.units.length > 1 ? `${few(r.units.length)} ${sample.regions ? 'Regionen' : 'Bereichen'}` : sample.regions ? 'einer Region' : 'einem Bereich'}. Einen Vormonat zum Vergleichen gibt es nicht.`
        const { now, before } = r.comparable
        const move = now < before ? 'gefallen' : now > before ? 'gestiegen' : 'gleich geblieben'
        const text = `${cost ? 'Die Kosten sind' : 'Der Umsatz ist'} von ${f.money(before, r.currency)} auf ${f.money(now, r.currency)} ${move}`
        return r.missing.length ? `${text}. ${f.list(r.missing.map(unit))} ${r.missing.length === 1 ? 'hat' : 'haben'} noch nichts gemeldet und ${r.missing.length === 1 ? 'fehlt' : 'fehlen'} deshalb in beiden Monaten.` : `${text}.`
      },
      units: {
        title: (r) => {
          const s = tell(r)
          if (!r.comparable || !s.far) return r.units.length > 1 ? `Was die ${units} gemeldet haben` : 'Was eingegangen ist'
          if (s.units === 'mixed' || r.units.length < 2) return `${unit(s.far.name)} hat am stärksten ${s.far.now < s.far.before! ? 'verloren' : 'zugelegt'}`
          return `Alle ${few(r.units.length)} ${units} liegen ${s.units === 'fell' ? 'unter' : 'über'} dem ${f.monthName(r.previous)}`
        },
        square: (value, month) => `Ein Kästchen sind ${value}. Der Bleistiftrahmen zeigt den ${f.monthName(month)}.`,
        plain: (value) => `Ein Kästchen sind ${value}.`,
        missing: 'noch nichts eingegangen',
      },
      parties: {
        title: (r) => {
          const { mover, part } = tell(r)
          if (!mover) return ''
          const [name, fell] = [mover.party.name, mover.change < 0]
          if (part === 'whole') return `Der ${fell ? 'Rückgang' : 'Zuwachs'} kommt allein von ${name}`
          if (part === 'most') return `Der größte Teil des ${fell ? 'Rückgangs' : 'Zuwachses'} kommt von ${name}`
          if (part === 'against') return fell ? `${name} verliert, der Rest legt zu` : `${name} legt zu, der Rest verliert`
          return `${name} hat den Monat am stärksten bewegt`
        },
        others: (n, r) => `${f.count(n)} andere ${partner(r, true)}`,
        spellings: (name, n) => `${name} hat in den Dateien ${few(n)} Namen:`,
        foreign: (r) => `Die ${partner(r, true)} heißen anders als im ${f.monthName(r.previous)}. Deshalb vergleicht dieser Bericht sie nicht einzeln.`,
        change: (month) => `Veränderung gegenüber ${f.monthName(month)}`,
      },
      why: (name, r) => {
        const less = tell(r).mover!.change < 0
        const text = r.partner === 'customer' ? `hat ${name} ${less ? 'weniger' : 'mehr'} bestellt` : r.partner === 'supplier' ? `hat ${name} ${less ? 'weniger' : 'mehr'} berechnet` : r.measure === 'cost' ? `hat ${name} ${less ? 'weniger' : 'mehr'} gekostet` : `hat sich ${name} ${less ? 'schlechter' : 'besser'} verkauft`
        return `Warum ${text}? Das steht nicht in den Dateien.`
      },
      decisions: 'Entschieden',
      apart: { title: (n) => (n === 1 ? 'Zwei ähnliche Namen blieben getrennt' : `${big(few(n))} Paare ähnlicher Namen blieben getrennt`), show: 'Anzeigen', join: 'Derselbe Name' },
      missing: {
        title: (name) => `${unit(name)} fehlt noch`,
        text: (before, month) => `Im ${f.monthName(month)} waren es ${before}. Eine Erinnerung liegt bereit:`,
        subject: (name, month) => `${f.month(month)}: Zahlen aus ${unit(name)}`,
        mail: (name, r, before) => `Guten Tag,\n\nder Bericht für ${f.monthName(r.month)} steht, es fehlen nur noch die Zahlen aus ${unit(name)}. Im ${f.monthName(r.previous)} waren es ${before}.\n\nKönnen Sie mir die Datei schicken? Ich trage sie dann gleich nach.\n\nVielen Dank`,
        copy: 'Text kopieren',
        copied: 'Kopiert',
        send: 'Als E-Mail öffnen',
      },
      source: (n) => (n === 1 ? 'Zelle zeigen' : `${f.count(n)} Zellen zeigen`),
    },

    sources: {
      title: 'Was jede Datei beiträgt',
      file: 'Datei', naive: 'SUMME in Excel', counts: 'Zählt', total: 'Zusammen',
      rows: (n, from, column) => `${from.length > 3 ? `${big(few(from.length))} ${units}` : f.list(from.map(unit))}, ${f.count(n)} ${n === 1 ? 'Zeile' : 'Zeilen'}${column ? ` aus der Spalte ${quote(column)}` : ''}.`,
      fixed: (causes) => (causes.length ? `Berichtigt: ${causes.map((c) => small(CAUSES[c])).join(', ')}.` : 'Nichts zu berichtigen.'),
      out: (cause) => `Zählt nicht: ${small(CAUSES[cause])}.`,
      note: ({ kind, why, entries }) => {
        if (kind === 'sum_right') return 'Die Summe in der Datei sagt dasselbe.'
        if (kind === 'gap') return `Die Nummer ${why.id} fehlt in der Liste.`
        if (kind === 'small') return `In Zeile ${why.row} stehen nur ${f.amount(Number(why.amount))}, viel weniger als in jeder anderen Zeile.`
        if (kind === 'twin') return `${why.a} und ${why.b} haben denselben Namen, Tag und Betrag. Beide zählen.`
        if (kind === 'unit_as') return `In der Datei steht ${why.read}, gemeint ist ${why.as}.`
        if (kind === 'hidden_counts') return `${big(some(entries.length, 'eine ausgeblendete Zeile zählt', 'ausgeblendete Zeilen zählen'))} mit, wie in der Summe der Datei.`
        return `Die Summe in der Datei ${{ text: 'übergeht Beträge, die als Text dastehen', hidden: 'übergeht ausgeblendete Zeilen', corrected: 'bestätigt die berichtigten Beträge', later: 'kennt die später ergänzten Zeilen nicht', tax: 'enthält die Umsatzsteuer' }[String(why.by)]}.`
      },
      moved: (month) => `Aus dem Bericht für ${f.monthName(month)}`,
      before: (file, month) => `Zum Vergleich mit ${f.month(month)}: ${file}.`,
      original: 'Herunterladen',
      leave: 'Weglassen',
      take: 'Trotzdem zählen',
      undo: 'Rückgängig',
    },

    approval: {
      by: 'Geprüft und freigegeben von',
      name: 'Ihr Name',
      sign: 'Unterschreiben',
      back: 'Zurücknehmen',
      stays: 'Ihr Name steht nur in den beiden Dateien.',
      done: (name, on) => `Geprüft und freigegeben von ${name} am ${f.date(on)}`,
      none: 'Noch nicht freigegeben',
      changed: 'Seit der Freigabe geändert',
    },

    files: {
      excel: 'Excel',
      excelWhat: 'Jeder Betrag ist eine Formel auf seine Originalzelle.',
      slides: 'PowerPoint',
      slidesWhat: 'Jeder Titel ist eine Aussage, jedes Diagramm lässt sich bearbeiten.',
      draft: (n) => `${n === 1 ? 'Eine Frage ist' : `${big(few(n))} Fragen sind`} noch offen. Das steht auch in beiden Dateien.`,
      making: 'Datei wird geschrieben',
      done: 'Liegt in Ihren Downloads.',
      failed: 'Das hat nicht geklappt. Bitte noch einmal versuchen.',
    },

    excel: {
      sheets: { report: 'Bericht', corrections: 'Berichtigung', data: 'Bereinigte Tabelle', changes: 'Änderungen', decisions: 'Entscheidungen', last: 'Vormonat' },
      tables: { data: 'Bereinigt', changes: 'Aenderungen', last: 'Vormonat' },
      month: 'Monat', unit: sample.regions ? 'Region' : 'Bereich', party: (r) => partner(r), group: 'Gruppe', item: 'Artikel', id: 'Nummer', date: 'Datum',
      written: 'Wie geschrieben', amount: 'Betrag', changed: 'Berichtigt', comparable: 'In beiden Monaten', spelling: 'Name in der Datei', file: 'Datei', sheet: 'Blatt', cell: 'Zelle',
      yes: 'ja', no: 'nein',
      line: 'Zeile', what: 'Was', before: 'Vorher', after: 'Nachher', change: 'Änderung', share: 'Änderung, %', by: 'Wer entschieden hat', open: 'Offen, vorläufig angenommen',
      total: 'Summe', check: 'Abweichung zur bereinigten Tabelle. Hier muss null stehen.',
      kind: 'Art', name: 'Name',
      how: 'Jede Zahl ist eine Formel. Sie führt zur bereinigten Tabelle und von dort zur Zelle in der Datei, aus der sie stammt.',
      moved: (r) => (r.partner === 'item' ? 'Was den Monat bewegt hat' : `${partner(r, true)}, die den Monat bewegt haben`),
      question: 'Frage', evidence: 'Was in den Dateien steht', answer: 'Antwort', assumed: (answer) => `${answer} (angenommen)`,
      rates: 'Wechselkurs', rate: 'Kurs',
      headline: (r, cell) => {
        const [now, then] = [f.monthName(r.month), f.monthName(r.previous)]
        return `IF(ABS(${cell})<0.0005,"Der ${now} schließt auf dem Stand vom ${then}","Der ${now} schließt "&FIXED(ABS(${cell})*100,1)&"\u00a0% "&IF(${cell}<0,"unter","über")&" dem ${then}")`
      },
      stale: 'Die Zahlen haben sich geändert, seit der Kommentar geschrieben wurde.',
      draft: (n) => `Entwurf. ${n === 1 ? 'Eine Frage ist' : `${big(few(n))} Fragen sind`} offen, die Zahlen können sich noch ändern.`,
      causes: CAUSES,
    },

    deck: {
      sources: 'Woher die Zahlen kommen:',
      without: (r) => `Beide Monate ohne ${f.list(r.missing.map(unit))}.`,
      mover: (name, now, before, month) => `${name}: ${now} nach ${before} im ${f.monthName(month)}.`,
      others: (n, amount, change, r) => `Die anderen ${f.count(n)} ${partner(r, true)} zusammen: ${amount} ${change < 0 ? 'weniger' : 'mehr'}.`,
      naive: (r, share) => (Math.abs(share) < 0.0005 ? `Ohne Berichtigung läge der ${f.monthName(r.month)} auf Vormonatsniveau` : `Ohne Berichtigung wäre der ${f.monthName(r.month)} um ${f.percent(Math.abs(share))} ${share > 0 ? 'gewachsen' : 'geschrumpft'}`),
      bridge: 'Von der Excel-Summe zur richtigen Zahl',
      naiveShort: 'SUMME in Excel',
      right: 'Richtige Zahl',
      rest: (n) => `${big(few(n))} kleinere`,
      open: (n) => (n === 1 ? 'Eine Frage ist noch offen' : `${big(few(n))} Fragen sind noch offen`),
      closed: 'Es ist nichts mehr offen',
      waiting: (name, before, month) => `${name} hatte im ${f.monthName(month)} ${before} gemeldet und fehlt in beiden Monaten.`,
    },

    model: {
      worded: (name, date) => (date ? `Formuliert von ${name}, gespeichert am ${f.date(date)}.` : `Gerade eben von ${name} formuliert.`),
      how: 'Wie das geht',
      given: 'Was das Modell bekommen hat',
      wrote: 'Was es geschrieben hat',
      law: 'Beträge und Namen sieht es nie, nur Lücken. Es kann sich also bei keiner Zahl irren. Die App füllt die Lücken, und sie zeigt einen Satz nur, wenn jede Richtung stimmt und nichts über diese Fakten hinausgeht.',
      fault: { gap: 'Diese Lücke gibt es nicht.', number: 'Der Satz enthält eine eigene Zahl.', claim: 'Der Satz behauptet mehr als die Fakten.', direction: 'Die Richtung fehlt oder ist falsch.', owner: 'Der Satz vertauscht, wer sich um wie viel verändert hat.' },
      again: 'Das Modell jetzt noch einmal fragen',
      word: (name) => `Kommentar von ${name} formulieren lassen`,
      gives: 'Das würde an Cloudflare gehen, wo das Modell läuft',
      write: 'Diese Zeilen senden',
      asking: 'Das Modell wird gefragt',
      trouble: { spent: 'Das kostenlose Kontingent des Modells ist für heute aufgebraucht. Alles andere geht auch ohne.', down: 'Das Modell antwortet gerade nicht. Alles andere geht auch ohne.', refused: 'Die neue Antwort hat die Prüfung nicht bestanden, die alte bleibt stehen.' },
      question: (name, says) => `Diese Formulierung kennt keine Regel.${says ? ` ${name} liest sie als ${says}.` : ` ${name} hat sie verstanden.`}`,
      notes: (some) => (some ? `${some === 1 ? 'Eine Notiz' : `${big(few(some))} Notizen`} in den Dateien ${some === 1 ? 'ist' : 'sind'} wichtig` : 'Die Notizen in den Dateien ändern nichts'),
      notesText: (all, name, date) => `${all === 1 ? 'Eine Notiz' : `${big(few(all))} Notizen`} in den Dateien versteht keine Regel. ${name} hat sie gelesen${date ? ` (gespeichert am ${f.date(date)})` : ', gerade eben'}. Das Modell darf nur auf etwas hinweisen. Entscheiden müssen Sie.`,
      effect: (x) => (x.signal !== 'none' ? 'Zu dieser Buchung fragt die App nach.' : x.clue === 'less' ? 'Das könnte ein Grund für weniger Bestellungen sein.' : 'Das könnte ein Grund für mehr Bestellungen sein.'),
      harmless: (n) => (n === 1 ? 'Die andere ändert nichts' : `Die anderen ${few(n)} ändern nichts`),
      hint: (n) => (n === 1 ? 'Eine Notiz könnte ein Hinweis sein:' : `${big(few(n))} Notizen könnten ein Hinweis sein:`),
      sorted: (name) => `${name} hat sie zugeordnet. Ein Klick auf einen Namen nimmt ihn heraus.`,
      alone: 'für sich',
      belongs: (name) => `Wozu ${name} gehört`,
      offer: (notes, names) => `Soll das Sprachmodell ${[notes && `${some(notes, 'eine Notiz', 'Notizen')} lesen`, names && `${some(names, 'einen Namen', 'Namen')} zuordnen`].filter(Boolean).join(' und ')}?`,
      offerNotes: 'Diese Notizen versteht keine Regel. Manche sind vielleicht eine Frage wert.',
      offerNames: (r) => `Keine Regel weiß, dass das andere Wörter für die ${partner(r, true)} im Bericht sind:`,
      offerText: (name, month) => `${name} läuft bei Cloudflare. Genau diese Zeilen und der Monat, ${f.month(month)}, würden dorthin gehen.`,
      heard: (name, questions) => `${name} ist alles durchgegangen. ${questions ? `${big(some(questions, 'eine Frage', 'Fragen'))} ${questions === 1 ? 'hat' : 'haben'} sich daraus ergeben.` : 'Daraus ergibt sich keine Frage.'}`,
      see: (n) => (n === 1 ? 'Zur Frage' : 'Zu den Fragen'),
      send: (n) => (n === 1 ? 'Diese Zeile senden' : `Diese ${few(n)} Zeilen senden`),
      unread: (n) => (n === 1 ? 'Eine Notiz sollten Sie selbst lesen' : `${big(few(n))} Notizen sollten Sie selbst lesen`),
      kept: 'Keine Regel versteht sie, und Sie haben sie hier behalten.',
      offline: 'Keine Regel versteht sie, und hier ist kein Sprachmodell angeschlossen. Alles andere geht auch ohne.',
    },

    fate: {
      cell: (address) => `Zelle ${address}`,
      show: (address) => `Was aus ${address} geworden ist`,
      counts: (amount, name) => `${amount} ${name ? `zählen für ${unit(name)}` : 'zählen'}`,
      out: 'Dieser Betrag zählt nicht',
      nothing: 'In dieser Zelle steht keine Zahl.',
      same: 'Genau so, wie es in der Datei steht.',
      open: 'Darüber entscheidet eine offene Frage.',
      struck: 'Sie haben ihn herausgenommen.',
      kept: 'Sie haben entschieden, dass er zählt.',
      ask: 'Zur Frage',
      strike: 'Herausnehmen',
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
      text: (month, files) => `Die ${few(files)} Dateien für ${f.monthName(month)} sind da, mit neuen Fehlern. Ihre Antworten gelten weiter.`,
      go: (month) => `${f.monthName(month)} ins Reine schreiben`,
      nothing: 'Nichts zu fragen. Ihre Antworten aus dem Vormonat gelten weiter.',
      back: 'Zurück zum ersten Monat',
    },

    own: {
      title: 'Jetzt mit Ihren eigenen Dateien',
      text: 'Excel- oder CSV-Dateien eines Monats, jede mit einer Spalte für Beträge. Diese Seite liest, verbindet und rechnet auf Ihrem Rechner. Hochgeladen wird nichts.',
      choose: 'Dateien auswählen',
      drop: 'Loslassen. Die Dateien bleiben auf Ihrem Rechner.',
      reading: 'Dateien werden gelesen',
      again: 'Zurück zum Beispiel',
      nothing: 'In keiner dieser Dateien steht eine Spalte mit Beträgen, die zu einem Monat gehört.',
      alone: 'Das ist ein fertiger Bericht. Legen Sie ihn zusammen mit den Dateien des nächsten Monats ab.',
      remember: 'Die gespeicherte Excel-Datei merkt sich Ihre Antworten. Legen Sie sie im nächsten Monat einfach zu den neuen Dateien.',
      remembered: (month) => `Ihre Antworten aus dem ${f.monthName(month)} gelten weiter.`,
      refused: (file, why) => ({ too_big: `${file} ist zu groß. Möglich sind bis zu 20 MB und 60.000 Zeilen.`, old_excel: `${file} hat noch das alte Format .xls. Bitte in Excel als .xlsx speichern und noch einmal versuchen.`, locked: `${file} ist mit einem Passwort geschützt. Bitte ohne Passwort speichern und noch einmal versuchen.` })[why] ?? `${file} ist keine Excel- oder CSV-Datei.`,
      skipped: (file) => `In ${file} stehen keine Beträge. Die Datei zählt nicht mit.`,
      other: (file, month) => `In ${file} geht es um ${f.month(month)}. Die Datei zählt nicht mit.`,
      sheet: (file, sheet, how) => `Das Blatt „${sheet}“ in ${file} ${{ plan: 'enthält Planzahlen', statement: 'ist eine Gewinn- und Verlustrechnung', rates: 'enthält Wechselkurse', prices: 'ist eine Preisliste', view: 'teilt den Vormonat nur anders auf' }[how] ?? 'fasst mehrere Monate zusammen'} und zählt nicht mit.`,
      closed: (file, name, said) => `Von ${unit(name)} wird keine Datei mehr erwartet. In ${file} steht: ${quote(said)}`,
      without: (n) => (n === 1 ? 'Die Summe ist ohne diese Datei gerechnet.' : 'Die Summe ist ohne diese Dateien gerechnet.'),
      column: (file, title) => `${file}: Die Beträge stammen aus der Spalte ${quote(title)}.`,
    },

    about: {
      motto: 'Eine Reinschrift macht man, wenn der Entwurf stimmt.',
      fiction: 'Die Karo & Linie GmbH und ihre Zahlen sind erfunden. Wie viele Fehler die App findet und wie oft sie sich irrt, ist an Dateien gemessen, die sie vorher nie gesehen hat.',
      stays: 'Ihre eigenen Dateien bleiben in Ihrem Browser. Das Sprachmodell bekommt nur die Zeilen, die Sie selbst abschicken.',
      code: 'Code, Tests und Ergebnisse auf GitHub',
    },
  }
}
