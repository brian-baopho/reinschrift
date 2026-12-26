// The many ways people write down a month. Every table is drawn as text, next to the total it has to
// give. "== Name" starts a sheet, "in quotes" is text even if it looks like a number.

import { describe, expect, test } from 'vitest'
import type { Book, Cell } from '../src/engine/types.ts'
import { asked, close, day, euros, sheet, units, type Value } from './desk.ts'

const looks = [{ format: '' }, { format: 'dd.mm.yyyy' }, { format: '[$$-409]#,##0.00' }, { format: '#,##0.00 €' }]

function cell(text: string): Value {
  if (!text) return undefined
  const date = /^(\d\d)\.(\d\d)\.(\d{4})$/.exec(text)
  if (date) return day(`${date[3]}-${date[2]}-${date[1]}`)
  if (/^-?\d+(\.\d+)?$/.test(text)) return Number(text)
  if (/^[$€]\d/.test(text)) return { value: Number(text.slice(1)), kind: 'number', look: text[0] === '$' ? 2 : 3 }
  if (/^=/.test(text)) return { value: Number(text.split(' ')[1]), kind: 'number', formula: text.split(' ')[0].slice(1), look: 0 }
  return text.replace(/^"(.*)"$/, '$1')
}

function file(name: string, drawn: string): Book {
  const parts = drawn.split(/^\s*== (.+)$/m)
  const rows = (text: string) => text.replace(/^\n|\n\s*$/g, '').split('\n').map((line) => line.split('|').map((c) => c.trim()))
  if (/\.(csv|txt)$/.test(name)) return { file: name, looks, sheets: [sheet('CSV', rows(drawn).map((r) => r.map((v): Cell | undefined => (v ? { value: v.replace(/^"(.*)"$/, '$1'), kind: 'text', look: 0 } : undefined))))] }
  const sheets = parts.length > 1 ? parts.slice(1).flatMap((text, i) => (i % 2 ? [] : [[text, parts[i + 2]]])) : [['Tabelle1', drawn]]
  return { file: name, looks, sheets: sheets.map(([title, text]) => sheet(title, rows(text).map((r) => r.map(cell)))) }
}

/** A second region in the usual form, so that the odd file has company. Its total is 1,500. */
const SOUTH = file('Süd November 2026.xlsx', `
  Kunde  | Rechnungsnr | Datum      | Umsatz
  Cordes | S-201       | 12.11.2026 | 400.50
  Falke  | S-202       | 16.11.2026 | 350.25
  Hansa  | S-203       | 19.11.2026 | 249.25
  Kern   | S-204       | 24.11.2026 | 500`)

interface Layout {
  name: string
  files: Record<string, string>
  total: number
  units?: Record<string, number>
  answers?: Record<string, string>
  /** The kinds of questions it has to raise. None, if nothing is said. */
  asks?: string[]
  alone?: boolean
}

const several: Layout[] = [
  {
    name: 'one column per region, with a total column and a total row', alone: true, total: 6600, units: { Nord: 1000, Süd: 2600, West: 3000 },
    files: { 'Umsatz November 2026.xlsx': `
      Kunde | Nord | Süd  | West | Gesamt
      Alba  | 100  | 500  | 900  | 1500
      Birk  | 200  | 600  |      | 800
      Falke | 300  | 700  | 1000 | 2000
      Hansa | 400  | 800  | 1100 | 2300
      Summe | 1000 | 2600 | 3000 | 6600` },
  },
  {
    name: 'one column per region and nothing else', alone: true, total: 3600, units: { Nord: 1000, Süd: 2600 },
    files: { 'Umsatz November 2026.xlsx': `
      Kunde | Nord | Süd
      Alba  | 100  | 500
      Birk  | 200  | 600
      Falke | 300  | 700
      Hansa | 400  | 800` },
  },
  {
    name: 'costs with one column per department', alone: true, total: 1710, units: { IT: 460, Personal: 550, Marketing: 700 },
    files: { 'Kosten November 2026.xlsx': `
      Kostenart | IT  | Personal | Marketing | Summe
      Reisen    | 120 | 130      | 140       | 390
      Material  | 150 | 200      | 260       | 610
      Beratung  | 190 | 220      | 300       | 710` },
  },
  {
    name: 'costs with one row per department and one column per kind', alone: true, total: 1710, units: { IT: 390, Personal: 610, Marketing: 710 },
    files: { 'Kosten November 2026.xlsx': `
      Abteilung | Reisen | Material | Beratung | Summe
      IT        | 120    | 130      | 140      | 390
      Personal  | 150    | 200      | 260      | 610
      Marketing | 190    | 220      | 300      | 710
      Summe     | 460    | 550      | 700      | 1710` },
  },
  {
    name: 'one row per month, one column per department', alone: true, total: 660, units: { IT: 210, Personal: 220, Marketing: 230 },
    files: { 'Kosten je Abteilung 2026.xlsx': `
      Monat     | IT  | Personal | Marketing
      September | 100 | 120      | 130
      Oktober   | 200 | 140      | 160
      November  | 210 | 220      | 230` },
  },
  {
    name: 'actual and plan under every region', alone: true, total: 2600, units: { Nord: 600, Süd: 2000 },
    files: { 'Umsatz November 2026.xlsx': `
            | Nord | Nord | Süd | Süd
      Kunde | Ist  | Plan | Ist | Plan
      Alba  | 100  | 150  | 500 | 450
      Birk  | 200  | 150  | 700 | 450
      Falke | 300  | 150  | 800 | 450` },
  },
  {
    name: 'two regions under every month', alone: true, total: 3300, units: { Nord: 1200, Süd: 2100 },
    files: { 'Umsatz 2026.xlsx': `
            | Oktober 2026 | Oktober 2026 | November 2026 | November 2026
      Kunde | Nord         | Süd          | Nord          | Süd
      Alba  | 100          | 200          | 300           | 600
      Birk  | 110          | 210          | 400           | 700
      Falke | 120          | 220          | 500           | 800` },
  },
  {
    name: 'one column per week, with their sum', total: 1500 + 2050,
    files: { 'Nord November 2026.xlsx': `
      Kunde | KW 45 | KW 46 | KW 47 | Summe
      Alba  | 100   | 200   | 0     | 300
      Birk  | 150   | 250   | 300   | 700
      Falke | 350   | 0     | 700   | 1050` },
  },
  {
    name: 'one column per week without a sum', total: 1500 + 2050,
    files: { 'Nord November 2026.xlsx': `
      Kunde | KW 45 | KW 46 | KW 47
      Alba  | 100   | 200   | 0
      Birk  | 150   | 250   | 300
      Falke | 350   | 0     | 700` },
  },
  {
    name: 'one net column per tax rate', total: 1500 + 1350,
    files: { 'Nord November 2026.xlsx': `
      Datum      | Kunde | Umsatz 19 % netto | Umsatz 7 % netto
      10.11.2026 | Alba  | 100               | 200
      12.11.2026 | Birk  | 150               | 250
      16.11.2026 | Falke | 350               | 300` },
  },
  {
    name: 'one net column per tax rate and the net total', total: 1500 + 1350,
    files: { 'Nord November 2026.xlsx': `
      Datum      | Kunde | Netto 19 % | Netto 7 % | Netto gesamt
      10.11.2026 | Alba  | 100        | 200       | 300
      12.11.2026 | Birk  | 150        | 250       | 400
      16.11.2026 | Falke | 350        | 300       | 650` },
  },
  {
    name: 'goods and freight make the amount', total: 1500 + 630,
    files: { 'Nord November 2026.xlsx': `
      Kunde | Nr    | Warenwert | Fracht | Rechnungsbetrag netto
      Alba  | N-101 | 100       | 9      | 109
      Birk  | N-102 | 150       | 10     | 160
      Falke | N-103 | 350       | 11     | 361` },
  },
]

const places: Layout[] = [
  {
    name: 'two tables side by side', alone: true, total: 1650, units: { Nord: 600, Süd: 1050 },
    files: { 'Umsatz November 2026.xlsx': `
      Nord  |        | | Süd   |
      Kunde | Umsatz | | Kunde | Umsatz
      Alba  | 100    | | Falke | 250
      Birk  | 200    | | Hansa | 350
      Cord  | 300    | | Kern  | 450` },
  },
  {
    name: 'two tables below each other', alone: true, total: 1650, units: { Nord: 600, Süd: 1050 },
    files: { 'Umsatz November 2026.xlsx': `
      Region Nord
      Kunde | Umsatz
      Alba  | 100
      Birk  | 200
      Cord  | 300
      Summe | 600

      Region Süd
      Kunde | Umsatz
      Falke | 250
      Hansa | 350
      Kern  | 450
      Summe | 1050` },
  },
  {
    name: 'headings between the rows', alone: true, total: 1650, units: { Nord: 600, Süd: 1050 },
    files: { 'Umsatz November 2026.xlsx': `
      Kunde | Umsatz
      Region Nord
      Alba  | 100
      Birk  | 200
      Cord  | 300
      Region Süd
      Falke | 250
      Hansa | 350
      Kern  | 450` },
  },
  {
    name: 'every block closed by its own total', alone: true, total: 1650, units: { Nord: 600, Süd: 1050 },
    files: { 'Umsatz November 2026.xlsx': `
      Kunde        | Umsatz
      Alba         | 100
      Birk         | 200
      Cord         | 300
      Summe Nord   | 600
      Falke        | 250
      Hansa        | 350
      Kern         | 450
      Summe Süd    | 1050
      Summe gesamt | 1650` },
  },
  {
    name: 'the region only in the first row of its block', alone: true, total: 1650, units: { Nord: 600, Süd: 1050 },
    files: { 'Umsatz November 2026.xlsx': `
      Region | Kunde | Umsatz
      Nord   | Alba  | 100
             | Birk  | 200
             | Cord  | 300
      Süd    | Falke | 250
             | Hansa | 350
             | Kern  | 450` },
  },
  {
    name: 'one sheet per week', total: 1500 + 1500, units: { Nord: 1500 },
    files: { 'Nord November 2026.xlsx': `
      == KW 45
      Kunde | Umsatz
      Alba  | 100
      Birk  | 200
      Cord  | 300
      == KW 46
      Kunde | Umsatz
      Alba  | 200
      Birk  | 300
      Cord  | 400` },
  },
  {
    name: 'one sheet per month and one that adds them up', total: 1500 + 900, units: { Nord: 900 },
    files: { 'Nord Q4 2026.xlsx': `
      == Summe
      Kunde | Umsatz
      Alba  | 300
      Birk  | 500
      Cord  | 700
      == Okt
      Kunde | Umsatz
      Alba  | 100
      Birk  | 200
      Cord  | 300
      == Nov
      Kunde | Umsatz
      Alba  | 200
      Birk  | 300
      Cord  | 400` },
  },
  {
    name: 'one sheet per region and an overview by customer', alone: true, total: 1650, units: { Nord: 600, Süd: 1050 },
    files: { 'Umsatz November 2026.xlsx': `
      == Übersicht
      Kunde | Nord | Süd  | Gesamt
      Alba  | 100  | 250  | 350
      Birk  | 200  | 350  | 550
      Cord  | 300  | 450  | 750
      Summe | 600  | 1050 | 1650
      == Nord
      Datum      | Kunde | Umsatz
      10.11.2026 | Alba  | 100
      12.11.2026 | Birk  | 200
      16.11.2026 | Cord  | 300
      == Süd
      Datum      | Kunde | Umsatz
      11.11.2026 | Alba  | 250
      13.11.2026 | Birk  | 350
      17.11.2026 | Cord  | 450` },
  },
  {
    name: 'a pivot table on its own sheet', total: 1500 + 1500, units: { Nord: 1500 },
    files: { 'Nord November 2026.xlsx': `
      == Pivot
      Zeilenbeschriftungen | Summe von Umsatz
      Alba                 | 500
      Birk                 | 1000
      Gesamtergebnis       | 1500
      == Daten
      Kunde | Datum      | Umsatz
      Alba  | 10.11.2026 | 200
      Birk  | 12.11.2026 | 400
      Alba  | 16.11.2026 | 300
      Birk  | 18.11.2026 | 600` },
  },
  {
    name: 'a pivot table beside the list', total: 1500 + 1500,
    files: { 'Nord November 2026.xlsx': `
      Kunde | Datum      | Umsatz | | Zeilenbeschriftungen | Summe von Umsatz
      Alba  | 10.11.2026 | 200    | | Alba                 | 500
      Birk  | 12.11.2026 | 400    | | Birk                 | 1000
      Alba  | 16.11.2026 | 300    | | Gesamtergebnis       | 1500
      Birk  | 18.11.2026 | 600    | |                      |` },
  },
  {
    name: 'targets on a second sheet', total: 1500 + 600,
    files: { 'Nord November 2026.xlsx': `
      == Umsatz
      Kunde | Umsatz
      Alba  | 100
      Birk  | 200
      Cord  | 300
      == Ziele
      Kunde | Umsatz
      Alba  | 150
      Birk  | 250
      Cord  | 350` },
  },
  {
    name: 'addresses and remarks on other sheets', total: 1500 + 600,
    files: { 'Nord November 2026.xlsx': `
      == Umsatz
      Kunde | Umsatz
      Alba  | 100
      Birk  | 200
      Cord  | 300
      == Hinweise
      Bitte bis 5.12. prüfen
      == Adressen
      Kunde | PLZ   | Telefon
      Alba  | 90402 | 911500100
      Birk  | 90403 | 911500101
      Cord  | 90404 | 911500102` },
  },
  {
    name: 'credit notes on a sheet of their own, without a minus', total: 1500 + 540, asks: ['sign'], units: { Nord: 540 },
    files: { 'Nord November 2026.xlsx': `
      == Rechnungen
      Kunde | Nr    | Umsatz
      Alba  | N-101 | 100
      Birk  | N-102 | 200
      Cord  | N-103 | 300
      == Gutschriften
      Kunde | Nr   | Umsatz
      Alba  | G-11 | 20
      Birk  | G-12 | 40` },
  },
  {
    name: 'the first and the second half of the month in two files', total: 1500 + 1500, units: { Nord: 1500 },
    files: {
      'Nord 01-15 November 2026.xlsx': `
        Kunde | Datum      | Umsatz
        Alba  | 03.11.2026 | 100
        Birk  | 05.11.2026 | 200
        Cord  | 09.11.2026 | 300`,
      'Nord 16-30 November 2026.xlsx': `
        Kunde | Datum      | Umsatz
        Alba  | 17.11.2026 | 200
        Birk  | 20.11.2026 | 300
        Cord  | 27.11.2026 | 400`,
    },
  },
]

const columns: Layout[] = [
  {
    name: 'months side by side, with gaps', total: 1500 + 700,
    files: { 'Nord 2026.xlsx': `
      Kunde | Sep | Okt | Nov
      Alba  | 100 | 110 | 120
      Birk  | 200 |     | 220
      Cord  | 300 | 310 |
      Falke | 330 | 350 | 360` },
  },
  {
    name: 'a year with the months still to come', total: 1500 + 690,
    files: { 'Nord 2026.xlsx': `
      Kunde | 01.09.2026 | 01.10.2026 | 01.11.2026 | 01.12.2026
      Alba  | 100        | 110        | 120        |
      Birk  | 200        | 210        | 220        |
      Cord  | 300        | 310        | 350        |` },
  },
  {
    name: 'this month, last year and the difference', total: 1500 + 690,
    files: { 'Nord November 2026.xlsx': `
      Kunde | Nov 26 | Nov 25 | Abw. %
      Alba  | 120    | 100    | 20
      Birk  | 220    | 200    | 10
      Cord  | 350    | 280    | 25` },
  },
  {
    name: 'the month beside the year so far', total: 1500 + 690,
    files: { 'Nord November 2026.xlsx': `
      Kunde | Umsatz Monat | Umsatz kumuliert
      Alba  | 120          | 1300
      Birk  | 220          | 2400
      Cord  | 350          | 3900` },
  },
  {
    name: 'no header', total: 1500 + 690.5,
    files: { 'Nord November 2026.xlsx': `
      Alba | 120.50
      Birk | 220
      Cord | 350` },
  },
  {
    name: 'a title nobody knows', total: 1500 + 690.5,
    files: { 'Nord November 2026.xlsx': `
      Kunde | Rechnungsnr | NWW
      Alba  | N-101       | 120.50
      Birk  | N-102       | 220
      Cord  | N-103       | 350` },
  },
  {
    name: 'one column for debit and one for credit', alone: true, total: 670 + 300, units: { IT: 670, Personal: 300 },
    files: {
      'Kosten IT November 2026.xlsx': `
        Datum      | Beleg | Text     | Soll | Haben
        04.11.2026 | K-1   | Server   | 120  |
        10.11.2026 | K-2   | Lizenzen | 220  |
        12.11.2026 | K-3   | Lizenzen |      | 20
        17.11.2026 | K-4   | Wartung  | 350  |`,
      'Kosten Personal November 2026.xlsx': `
        Lieferant | Datum      | Kosten
        Alba      | 10.11.2026 | 100
        Birk      | 12.11.2026 | 200`,
    },
  },
  {
    name: 'a letter for debit and credit', alone: true, total: 670 + 300,
    files: {
      'Kosten IT November 2026.xlsx': `
        Datum      | Beleg | Lieferant | Betrag | S/H
        04.11.2026 | K-1   | Cord      | 120    | S
        10.11.2026 | K-2   | Falke     | 220    | S
        12.11.2026 | K-3   | Falke     | 20     | H
        17.11.2026 | K-4   | Hansa     | 350    | S`,
      'Kosten Personal November 2026.xlsx': `
        Lieferant | Datum      | Kosten
        Alba      | 10.11.2026 | 100
        Birk      | 12.11.2026 | 200`,
    },
  },
  {
    name: 'an export for the accountant', total: 1500 + 1490.4,
    files: { 'Buchungen Nord 11-2026.csv': `
      Umsatz (ohne Soll/Haben-Kz) | Soll/Haben-Kennzeichen | WKZ Umsatz | Konto | Belegdatum | Belegfeld 1 | Buchungstext
      1.200,50                    | H                      | EUR        | 8400  | 0911       | RE-101      | Alba
      220,00                      | H                      | EUR        | 8400  | 1211       | RE-102      | Birk
      150,10                      | S                      | EUR        | 8400  | 1311       | RE-103      | Birk
      220,00                      | H                      | EUR        | 8400  | 2011       | RE-104      | Cord` },
  },
  {
    name: 'a list from SAP with its technical names', total: 1500 + 1770.5,
    files: { 'ZSD_NORD_202611.txt': `
      VKORG | KUNNR | NAME1 | VBELN  | FKDAT      | NETWR    | WAERK
      1000  | 10001 | Alba  | 900101 | 09.11.2026 | 1.200,50 | EUR
      1000  | 10002 | Birk  | 900102 | 12.11.2026 | 220,00   | EUR
      1000  | 10003 | Cord  | 900103 | 20.11.2026 | 350,00   | EUR` },
  },
  {
    name: 'a payment service that calls the payout "net"', total: 1500 + 600, asks: ['gross'], answers: { 'gross:online': '0.19' }, units: { Online: 600 },
    files: { 'Online November 2026.xlsx': `
      Datum      | Name | Typ     | Währung | Brutto | Gebühr | Netto
      09.11.2026 | Alba | Zahlung | EUR     | 119    | -4     | 115
      12.11.2026 | Birk | Zahlung | EUR     | 238    | -8     | 230
      20.11.2026 | Cord | Zahlung | EUR     | 357    | -12    | 345` },
  },
  {
    name: 'opening and closing balance around the bookings', alone: true, total: 690 + 300,
    files: {
      'Kosten IT November 2026.xlsx': `
        Datum      | Text         | Betrag
        01.11.2026 | Anfangssaldo | 5000
        04.11.2026 | Server       | 120
        10.11.2026 | Lizenzen     | 220
        17.11.2026 | Wartung      | 350
        30.11.2026 | Endsaldo     | 4310`,
      'Kosten Personal November 2026.xlsx': `
        Lieferant | Datum      | Kosten
        Alba      | 10.11.2026 | 100
        Birk      | 12.11.2026 | 200`,
    },
  },
]

const cells: Layout[] = [
  {
    name: 'one amount formatted in dollars', total: 1500 + 660, asks: ['rate'], answers: { 'rate:USD': '0.85' },
    files: { 'Nord November 2026.xlsx': `
      Kunde | Nr    | Umsatz
      Alba  | N-101 | €140
      Birk  | N-102 | $200
      Cord  | N-103 | €350` },
  },
  {
    name: 'one amount written in dollars', total: 1500 + 1410, asks: ['rate'], answers: { 'rate:USD': '0.85' },
    files: { 'Nord November 2026.xlsx': `
      Kunde | Nr    | Umsatz
      Alba  | N-101 | 40
      Birk  | N-102 | 1.200,00 USD
      Cord  | N-103 | 350` },
  },
  {
    name: 'a note says that one amount is in dollars', total: 1500 + 660, asks: ['rate'], answers: { 'rate:USD': '0.85' },
    files: { 'Nord November 2026.xlsx': `
      Kunde | Nr    | Umsatz | Bemerkung
      Alba  | N-101 | 140    |
      Birk  | N-102 | 200    | Betrag in USD
      Cord  | N-103 | 350    | bezahlt` },
  },
  {
    name: 'the currency only in the name of the file', total: 1500 + 720, asks: ['rate'], answers: { 'rate:GBP': '1.2' },
    files: { 'Sales UK November 2026 GBP.xlsx': `
      Customer | Invoice | Sales
      Alba     | U-101   | 100
      Birk     | U-102   | 200
      Cord     | U-103   | 300` },
  },
  {
    name: 'the exchange rate in every row', total: 1500 + 570,
    files: { 'Export November 2026.xlsx': `
      Kunde | Nr    | Betrag | Währung | Kurs
      Alba  | X-101 | 100    | EUR     | 1
      Birk  | X-102 | 200    | USD     | 0.85
      Cord  | X-103 | 300    | EUR     | 1` },
  },
  {
    name: 'a total per currency', total: 1500 + 700 + 425, asks: ['rate'], answers: { 'rate:USD': '0.85' },
    files: { 'Export November 2026.xlsx': `
      Kunde     | Nr    | Betrag | Währung
      Alba      | X-101 | 300    | EUR
      Birk      | X-102 | 400    | EUR
      Cord      | X-103 | 200    | USD
      Falke     | X-104 | 300    | USD
      Summe EUR |       | 700    |
      Summe USD |       | 500    |` },
  },
  {
    name: 'dates without a year, one of them in October', total: 1500 + 490,
    files: { 'Nord November 2026.xlsx': `
      Datum  | Kunde | Umsatz
      28.10. | Alba  | 200
      04.11. | Birk  | 140
      12.11. | Cord  | 350` },
  },
  {
    name: 'dates in American order', total: 1500 + 690,
    files: { 'north_nov_2026.csv': `
      Customer | Invoice No | Invoice Date | Amount
      Alba     | N-101      | 11/03/2026   | 120.00
      Birk     | N-102      | 11/10/2026   | 220.00
      Cord     | N-103      | 11/24/2026   | 350.00` },
  },
  {
    name: 'a minus as brackets or behind the number', total: 1500 + 1040,
    files: { 'Nord November 2026.xlsx': `
      Kunde | Nr    | Umsatz
      Alba  | N-101 | "1.000,00"
      Birk  | N-102 | (120,00)
      Cord  | N-103 | "350,00"
      Falke | N-104 | "190,00-"` },
  },
  {
    name: 'thousands with a space', total: 1500 + 1570.5,
    files: { 'Nord November 2026.xlsx': `
      Kunde | Nr    | Umsatz
      Alba  | N-101 | 1 200,50
      Birk  | N-102 | 170
      Cord  | N-103 | 200` },
  },
  {
    name: 'an amount that is only roughly known', total: 1500 + 490, asks: ['broken'],
    files: { 'Nord November 2026.xlsx': `
      Kunde | Nr    | Umsatz
      Alba  | N-101 | 140
      Birk  | N-102 | ca. 1.200,00
      Cord  | N-103 | 350` },
  },
  {
    name: 'a note that names the right amount', total: 1500 + 1740, asks: ['remark'],
    files: { 'Nord November 2026.xlsx': `
      Kunde | Nr    | Umsatz | Bemerkung
      Alba  | N-101 | 140    |
      Birk  | N-102 | 125    | Betrag falsch, richtig sind 1.250,00
      Cord  | N-103 | 350    |` },
  },
  {
    name: 'rows added below the total', total: 1500 + 900,
    files: { 'Nord November 2026.xlsx': `
      Kunde    | Nr    | Umsatz
      Alba     | N-101 | 140
      Birk     | N-102 | 210
      Cord     | N-103 | 350
      Summe    |       | =SUM(C2:C4) 700
      Nachtrag |       |
      Falke    | N-104 | 200` },
  },
]

describe.each([['columns that belong together', several], ['tables and sheets', places], ['columns', columns], ['cells', cells]])('%s', (_, layouts) => {
  test.each(layouts)('$name', ({ files, total, answers, asks = [], alone, ...expected }) => {
    const books = Object.entries(files).map(([name, drawn]) => file(name, drawn))
    const report = close(alone ? books : [...books, SOUTH], answers)
    expect(report.month).toBe('2026-11')
    expect(euros(report.total)).toBe(total)
    expect(units(report)).toMatchObject(expected.units ?? {})
    expect(asked(report)).toEqual(asks)
  })
})
