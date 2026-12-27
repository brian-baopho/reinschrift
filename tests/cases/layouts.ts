// The many ways people write down a month. Every table is drawn as text, next to the total it has to give.

import type { Book } from '../../src/engine/types.ts'
import { draw } from '../desk.ts'

/** A second region in the usual form, so that the odd file has company. Its total is 1,500. */
export const SOUTH = draw(
  'Süd November 2026.xlsx',
  `
  Kunde   | Rechnungsnr | Datum      | Umsatz
  Eiche   | S-201       | 12.11.2026 | 400.50
  Farn    | S-202       | 16.11.2026 | 350.25
  Ginster | S-203       | 19.11.2026 | 249.25
  Hasel   | S-204       | 24.11.2026 | 500`,
)

export interface Layout {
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
    name: 'totals of blocks whose formulas have skipped the amounts stored as text',
    alone: true,
    total: 1500 + 2100,
    asks: [],
    files: {
      'Leeds cost report 2026.xlsx': `
      Area              | Cost type | November
      Machining         | Energy    | 400
      Machining         | Tools     | "300,00"
      Machining         | Waste     | 200
      Total Machining   |           | 600
      Assembly          | Energy    | 100
      Assembly          | Packaging | "700,00"
      Assembly          | Freight   | 400
      Total Assembly    |           | 500
      Total plant       |           | 1100`,
      'Kosten Personal November 2026.xlsx': `
      Lieferant | Datum      | Kosten
      Ahorn     | 10.11.2026 | 1000
      Birke     | 12.11.2026 | 500`,
    },
  },
  {
    name: 'teams of one department are no units of the report',
    alone: true,
    total: 1500 + 2100,
    units: { SSC: 2100, Personal: 1500 },
    files: {
      'SSC cost overview 2026.xlsx': `
      Shared Services – cost overview 2026
      Team    | Cost type | October | November
      Finance | Audit     | 380     | 400
      Finance | Travel    | 310     | 300
      Payroll | Software  | 1190    | 1200
      Payroll | Training  | 210     | 200`,
      'Kosten Personal November 2026.xlsx': `
      Lieferant | Datum      | Kosten
      Ahorn     | 10.11.2026 | 1000
      Birke     | 12.11.2026 | 500`,
    },
  },
  {
    name: 'AP stands for accounts payable, and not for a place',
    alone: true,
    total: 1500 + 700,
    units: { Dayton: 700, Personal: 1500 },
    files: {
      'dayton_ap_detail_2026-11.csv': `
      Post Date  | Vendor  | Amount
      11/02/2026 | Redfern | 300
      11/13/2026 | Corbin  | 400`,
      'Kosten Personal November 2026.xlsx': `
      Lieferant | Datum      | Kosten
      Ahorn     | 10.11.2026 | 1000
      Birke     | 12.11.2026 | 500`,
    },
  },
  {
    name: 'one column per region, with a total column and a total row',
    alone: true,
    total: 6600,
    units: { Nord: 1000, Süd: 2600, West: 3000 },
    files: {
      'Umsatz November 2026.xlsx': `
      Kunde   | Nord | Süd  | West | Gesamt
      Ahorn   | 100  | 500  | 900  | 1500
      Birke   | 200  | 600  |      | 800
      Farn    | 300  | 700  | 1000 | 2000
      Ginster | 400  | 800  | 1100 | 2300
      Summe   | 1000 | 2600 | 3000 | 6600`,
    },
  },
  {
    name: 'one column per region and nothing else',
    alone: true,
    total: 3600,
    units: { Nord: 1000, Süd: 2600 },
    files: {
      'Umsatz November 2026.xlsx': `
      Kunde   | Nord | Süd
      Ahorn   | 100  | 500
      Birke   | 200  | 600
      Farn    | 300  | 700
      Ginster | 400  | 800`,
    },
  },
  {
    name: 'costs with one column per department',
    alone: true,
    total: 1710,
    units: { IT: 460, Personal: 550, Marketing: 700 },
    files: {
      'Kosten November 2026.xlsx': `
      Kostenart | IT  | Personal | Marketing | Summe
      Reisen    | 120 | 130      | 140       | 390
      Material  | 150 | 200      | 260       | 610
      Beratung  | 190 | 220      | 300       | 710`,
    },
  },
  {
    name: 'costs with one row per department and one column per kind',
    alone: true,
    total: 1710,
    units: { IT: 390, Personal: 610, Marketing: 710 },
    files: {
      'Kosten November 2026.xlsx': `
      Abteilung | Reisen | Material | Beratung | Summe
      IT        | 120    | 130      | 140      | 390
      Personal  | 150    | 200      | 260      | 610
      Marketing | 190    | 220      | 300      | 710
      Summe     | 460    | 550      | 700      | 1710`,
    },
  },
  {
    name: 'one row per month, one column per department',
    alone: true,
    total: 660,
    units: { IT: 210, Personal: 220, Marketing: 230 },
    files: {
      'Kosten je Abteilung 2026.xlsx': `
      Monat     | IT  | Personal | Marketing
      September | 100 | 120      | 130
      Oktober   | 200 | 140      | 160
      November  | 210 | 220      | 230`,
    },
  },
  {
    name: 'actual and plan under every region',
    alone: true,
    total: 2600,
    units: { Nord: 600, Süd: 2000 },
    files: {
      'Umsatz November 2026.xlsx': `
                  | Nord | Nord | Süd | Süd
            Kunde | Ist  | Plan | Ist | Plan
            Ahorn | 100  | 150  | 500 | 450
            Birke | 200  | 150  | 700 | 450
            Farn  | 300  | 150  | 800 | 450`,
    },
  },
  {
    name: 'two regions under every month',
    alone: true,
    total: 3300,
    units: { Nord: 1200, Süd: 2100 },
    files: {
      'Umsatz 2026.xlsx': `
                  | Oktober 2026 | Oktober 2026 | November 2026 | November 2026
            Kunde | Nord         | Süd          | Nord          | Süd
            Ahorn | 100          | 200          | 300           | 600
            Birke | 110          | 210          | 400           | 700
            Farn  | 120          | 220          | 500           | 800`,
    },
  },
  {
    name: 'one column per week, with their sum',
    total: 1500 + 2050,
    files: {
      'Nord November 2026.xlsx': `
      Kunde | KW 45 | KW 46 | KW 47 | Summe
      Ahorn | 100   | 200   | 0     | 300
      Birke | 150   | 250   | 300   | 700
      Farn  | 350   | 0     | 700   | 1050`,
    },
  },
  {
    name: 'one column per week without a sum',
    total: 1500 + 2050,
    files: {
      'Nord November 2026.xlsx': `
      Kunde | KW 45 | KW 46 | KW 47
      Ahorn | 100   | 200   | 0
      Birke | 150   | 250   | 300
      Farn  | 350   | 0     | 700`,
    },
  },
  {
    name: 'one net column per tax rate',
    total: 1500 + 1350,
    files: {
      'Nord November 2026.xlsx': `
      Datum      | Kunde | Umsatz 19 % netto | Umsatz 7 % netto
      10.11.2026 | Ahorn | 100               | 200
      12.11.2026 | Birke | 150               | 250
      16.11.2026 | Farn  | 350               | 300`,
    },
  },
  {
    name: 'one net column per tax rate and the net total',
    total: 1500 + 1350,
    files: {
      'Nord November 2026.xlsx': `
      Datum      | Kunde | Netto 19 % | Netto 7 % | Netto gesamt
      10.11.2026 | Ahorn | 100        | 200       | 300
      12.11.2026 | Birke | 150        | 250       | 400
      16.11.2026 | Farn  | 350        | 300       | 650`,
    },
  },
  {
    name: 'goods and freight make the amount',
    total: 1500 + 630,
    files: {
      'Nord November 2026.xlsx': `
      Kunde | Nr    | Warenwert | Fracht | Rechnungsbetrag netto
      Ahorn | N-101 | 100       | 9      | 109
      Birke | N-102 | 150       | 10     | 160
      Farn  | N-103 | 350       | 11     | 361`,
    },
  },
]

const places: Layout[] = [
  {
    name: 'two tables side by side',
    alone: true,
    total: 1650,
    units: { Nord: 600, Süd: 1050 },
    files: {
      'Umsatz November 2026.xlsx': `
      Nord   |        |  | Süd     |
      Kunde  | Umsatz |  | Kunde   | Umsatz
      Ahorn  | 100    |  | Farn    | 250
      Birke  | 200    |  | Ginster | 350
      Distel | 300    |  | Hasel   | 450`,
    },
  },
  {
    name: 'two tables below each other',
    alone: true,
    total: 1650,
    units: { Nord: 600, Süd: 1050 },
    files: {
      'Umsatz November 2026.xlsx': `
      Region Nord
      Kunde  | Umsatz
      Ahorn  | 100
      Birke  | 200
      Distel | 300
      Summe  | 600

      Region Süd
      Kunde   | Umsatz
      Farn    | 250
      Ginster | 350
      Hasel   | 450
      Summe   | 1050`,
    },
  },
  {
    name: 'headings between the rows',
    alone: true,
    total: 1650,
    units: { Nord: 600, Süd: 1050 },
    files: {
      'Umsatz November 2026.xlsx': `
      Kunde | Umsatz
      Region Nord
      Ahorn  | 100
      Birke  | 200
      Distel | 300
      Region Süd
      Farn    | 250
      Ginster | 350
      Hasel   | 450`,
    },
  },
  {
    name: 'every block closed by its own total',
    alone: true,
    total: 1650,
    units: { Nord: 600, Süd: 1050 },
    files: {
      'Umsatz November 2026.xlsx': `
      Kunde        | Umsatz
      Ahorn        | 100
      Birke        | 200
      Distel       | 300
      Summe Nord   | 600
      Farn         | 250
      Ginster      | 350
      Hasel        | 450
      Summe Süd    | 1050
      Summe gesamt | 1650`,
    },
  },
  {
    name: 'the region only in the first row of its block',
    alone: true,
    total: 1650,
    units: { Nord: 600, Süd: 1050 },
    files: {
      'Umsatz November 2026.xlsx': `
      Region | Kunde   | Umsatz
      Nord   | Ahorn   | 100
             | Birke   | 200
             | Distel  | 300
      Süd    | Farn    | 250
             | Ginster | 350
             | Hasel   | 450`,
    },
  },
  {
    name: 'one sheet per week',
    total: 1500 + 1500,
    units: { Nord: 1500 },
    files: {
      'Nord November 2026.xlsx': `
      == KW 45
      Kunde  | Umsatz
      Ahorn  | 100
      Birke  | 200
      Distel | 300
      == KW 46
      Kunde  | Umsatz
      Ahorn  | 200
      Birke  | 300
      Distel | 400`,
    },
  },
  {
    name: 'one sheet per month and one that adds them up',
    total: 1500 + 900,
    units: { Nord: 900 },
    files: {
      'Nord Q4 2026.xlsx': `
      == Summe
      Kunde  | Umsatz
      Ahorn  | 300
      Birke  | 500
      Distel | 700
      == Okt
      Kunde  | Umsatz
      Ahorn  | 100
      Birke  | 200
      Distel | 300
      == Nov
      Kunde  | Umsatz
      Ahorn  | 200
      Birke  | 300
      Distel | 400`,
    },
  },
  {
    name: 'one sheet per region and an overview by customer',
    alone: true,
    total: 1650,
    units: { Nord: 600, Süd: 1050 },
    files: {
      'Umsatz November 2026.xlsx': `
      == Übersicht
      Kunde  | Nord | Süd  | Gesamt
      Ahorn  | 100  | 250  | 350
      Birke  | 200  | 350  | 550
      Distel | 300  | 450  | 750
      Summe  | 600  | 1050 | 1650
      == Nord
      Datum      | Kunde  | Umsatz
      10.11.2026 | Ahorn  | 100
      12.11.2026 | Birke  | 200
      16.11.2026 | Distel | 300
      == Süd
      Datum      | Kunde  | Umsatz
      11.11.2026 | Ahorn  | 250
      13.11.2026 | Birke  | 350
      17.11.2026 | Distel | 450`,
    },
  },
  {
    name: 'a pivot table on its own sheet',
    total: 1500 + 1500,
    units: { Nord: 1500 },
    files: {
      'Nord November 2026.xlsx': `
      == Pivot
      Zeilenbeschriftungen | Summe von Umsatz
      Ahorn                | 500
      Birke                | 1000
      Gesamtergebnis       | 1500
      == Daten
      Kunde | Datum      | Umsatz
      Ahorn | 10.11.2026 | 200
      Birke | 12.11.2026 | 400
      Ahorn | 16.11.2026 | 300
      Birke | 18.11.2026 | 600`,
    },
  },
  {
    name: 'a pivot table beside the list',
    total: 1500 + 1500,
    files: {
      'Nord November 2026.xlsx': `
      Kunde | Datum      | Umsatz |  | Zeilenbeschriftungen | Summe von Umsatz
      Ahorn | 10.11.2026 | 200    |  | Ahorn                | 500
      Birke | 12.11.2026 | 400    |  | Birke                | 1000
      Ahorn | 16.11.2026 | 300    |  | Gesamtergebnis       | 1500
      Birke | 18.11.2026 | 600    |  |                      |`,
    },
  },
  {
    name: 'targets on a second sheet',
    total: 1500 + 600,
    files: {
      'Nord November 2026.xlsx': `
      == Umsatz
      Kunde  | Umsatz
      Ahorn  | 100
      Birke  | 200
      Distel | 300
      == Ziele
      Kunde  | Umsatz
      Ahorn  | 150
      Birke  | 250
      Distel | 350`,
    },
  },
  {
    name: 'addresses and remarks on other sheets',
    total: 1500 + 600,
    files: {
      'Nord November 2026.xlsx': `
      == Umsatz
      Kunde  | Umsatz
      Ahorn  | 100
      Birke  | 200
      Distel | 300
      == Hinweise
      Bitte bis 5.12. prüfen
      == Adressen
      Kunde  | PLZ   | Telefon
      Ahorn  | 90402 | 911500100
      Birke  | 90403 | 911500101
      Distel | 90404 | 911500102`,
    },
  },
  {
    name: 'credit notes on a sheet of their own, without a minus',
    total: 1500 + 540,
    asks: ['sign'],
    units: { Nord: 540 },
    files: {
      'Nord November 2026.xlsx': `
      == Rechnungen
      Kunde  | Nr    | Umsatz
      Ahorn  | N-101 | 100
      Birke  | N-102 | 200
      Distel | N-103 | 300
      == Gutschriften
      Kunde | Nr   | Umsatz
      Ahorn | G-11 | 20
      Birke | G-12 | 40`,
    },
  },
  {
    name: 'the first and the second half of the month in two files',
    total: 1500 + 1500,
    units: { Nord: 1500 },
    files: {
      'Nord 01-15 November 2026.xlsx': `
        Kunde  | Datum      | Umsatz
        Ahorn  | 03.11.2026 | 100
        Birke  | 05.11.2026 | 200
        Distel | 09.11.2026 | 300`,
      'Nord 16-30 November 2026.xlsx': `
        Kunde  | Datum      | Umsatz
        Ahorn  | 17.11.2026 | 200
        Birke  | 20.11.2026 | 300
        Distel | 27.11.2026 | 400`,
    },
  },
]

const columns: Layout[] = [
  {
    name: 'months side by side, with gaps',
    total: 1500 + 700,
    files: {
      'Nord 2026.xlsx': `
      Kunde  | Sep | Okt | Nov
      Ahorn  | 100 | 110 | 120
      Birke  | 200 |     | 220
      Distel | 300 | 310 |
      Farn   | 330 | 350 | 360`,
    },
  },
  {
    name: 'a year with the months still to come',
    total: 1500 + 690,
    files: {
      'Nord 2026.xlsx': `
      Kunde  | 01.09.2026 | 01.10.2026 | 01.11.2026 | 01.12.2026
      Ahorn  | 100        | 110        | 120        |
      Birke  | 200        | 210        | 220        |
      Distel | 300        | 310        | 350        |`,
    },
  },
  {
    name: 'this month, last year and the difference',
    total: 1500 + 690,
    files: {
      'Nord November 2026.xlsx': `
      Kunde  | Nov 26 | Nov 25 | Abw. %
      Ahorn  | 120    | 100    | 20
      Birke  | 220    | 200    | 10
      Distel | 350    | 280    | 25`,
    },
  },
  {
    name: 'the month beside the year so far',
    total: 1500 + 690,
    files: {
      'Nord November 2026.xlsx': `
      Kunde  | Umsatz Monat | Umsatz kumuliert
      Ahorn  | 120          | 1300
      Birke  | 220          | 2400
      Distel | 350          | 3900`,
    },
  },
  {
    name: 'no header',
    total: 1500 + 690.5,
    files: {
      'Nord November 2026.xlsx': `
      Ahorn  | 120.50
      Birke  | 220
      Distel | 350`,
    },
  },
  {
    name: 'a title nobody knows',
    total: 1500 + 690.5,
    files: {
      'Nord November 2026.xlsx': `
      Kunde  | Rechnungsnr | NWW
      Ahorn  | N-101       | 120.50
      Birke  | N-102       | 220
      Distel | N-103       | 350`,
    },
  },
  {
    name: 'one column for debit and one for credit',
    alone: true,
    total: 670 + 300,
    units: { IT: 670, Personal: 300 },
    files: {
      'Kosten IT November 2026.xlsx': `
        Datum      | Beleg | Text     | Soll | Haben
        04.11.2026 | K-1   | Server   | 120  |
        10.11.2026 | K-2   | Lizenzen | 220  |
        12.11.2026 | K-3   | Lizenzen |      | 20
        17.11.2026 | K-4   | Wartung  | 350  |`,
      'Kosten Personal November 2026.xlsx': `
        Lieferant | Datum      | Kosten
        Ahorn     | 10.11.2026 | 100
        Birke     | 12.11.2026 | 200`,
    },
  },
  {
    name: 'a letter for debit and credit',
    alone: true,
    total: 670 + 300,
    files: {
      'Kosten IT November 2026.xlsx': `
        Datum      | Beleg | Lieferant | Betrag | S/H
        04.11.2026 | K-1   | Distel    | 120    | S
        10.11.2026 | K-2   | Farn      | 220    | S
        12.11.2026 | K-3   | Farn      | 20     | H
        17.11.2026 | K-4   | Ginster   | 350    | S`,
      'Kosten Personal November 2026.xlsx': `
        Lieferant | Datum      | Kosten
        Ahorn     | 10.11.2026 | 100
        Birke     | 12.11.2026 | 200`,
    },
  },
  {
    name: 'an export for the accountant',
    total: 1500 + 1490.4,
    files: {
      'Buchungen Nord 11-2026.csv': `
      Umsatz (ohne Soll/Haben-Kz) | Soll/Haben-Kennzeichen | WKZ Umsatz | Konto | Belegdatum | Belegfeld 1 | Buchungstext
      1.200,50                    | H                      | EUR        | 8400  | 0911       | RE-101      | Ahorn
      220,00                      | H                      | EUR        | 8400  | 1211       | RE-102      | Birke
      150,10                      | S                      | EUR        | 8400  | 1311       | RE-103      | Birke
      220,00                      | H                      | EUR        | 8400  | 2011       | RE-104      | Distel`,
    },
  },
  {
    name: 'a list from SAP with its technical names',
    total: 1500 + 1770.5,
    files: {
      'ZSD_NORD_202611.txt': `
      VKORG | KUNNR | NAME1  | VBELN  | FKDAT      | NETWR    | WAERK
      1000  | 10001 | Ahorn  | 900101 | 09.11.2026 | 1.200,50 | EUR
      1000  | 10002 | Birke  | 900102 | 12.11.2026 | 220,00   | EUR
      1000  | 10003 | Distel | 900103 | 20.11.2026 | 350,00   | EUR`,
    },
  },
  {
    name: 'a payment service that calls the payout "net"',
    total: 1500 + 600,
    asks: ['gross'],
    answers: { 'gross:online': '0.19' },
    units: { Online: 600 },
    files: {
      'Online November 2026.xlsx': `
      Datum      | Name   | Typ     | Währung | Brutto | Gebühr | Netto
      09.11.2026 | Ahorn  | Zahlung | EUR     | 119    | -4     | 115
      12.11.2026 | Birke  | Zahlung | EUR     | 238    | -8     | 230
      20.11.2026 | Distel | Zahlung | EUR     | 357    | -12    | 345`,
    },
  },
  {
    name: 'the periods of a financial year that starts in July',
    total: 1500 + 700,
    files: {
      'Nord GJ27.xlsx': `
      Geschäftsjahr vom 01.07.2026 bis 30.06.2027
      Kunde  | P01 | P02 | P03 | P04 | P05 | P06 | Summe
      Ahorn  | 100 | 110 | 120 | 130 | 140 |     | 600
      Birke  | 200 | 205 | 215 | 220 | 210 |     | 1050
      Distel | 300 | 310 | 320 | 330 | 350 |     | 1610`,
    },
  },
  {
    name: 'actual and plan side by side for every month',
    alone: true,
    total: 1230,
    files: {
      'Kosten Zentrale 2026.xlsx': `
      Kostenart | Oktober Ist | Oktober Plan | November Ist | November Plan
      Personal  | 790         | 800          | 810          | 800
      Reisen    | 120         | 100          | 130          | 100
      Material  | 280         | 300          | 290          | 300`,
    },
  },
  {
    name: 'rows that only say "davon"',
    total: 1500 + 700,
    files: {
      'Nord November 2026.xlsx': `
      Kunde           | Umsatz
      Ahorn           | 140
      davon Neugeräte | 90
      Birke           | 210
      Distel          | 350
      davon Service   | 120
      Summe           | 700`,
    },
  },
  {
    name: 'two columns of numbers, and no title says which one counts',
    total: 1500 + 700,
    asks: ['column'],
    files: {
      'Nord November 2026.xlsx': `
      Kunde  | Nr    | X1     | X2
      Ahorn  | N-101 | 140    | 12
      Birke  | N-102 | 210    | 7
      Distel | N-103 | 350    | 31`,
    },
  },
  {
    name: 'a short form instead of the name of the branch',
    alone: true,
    total: 1650,
    units: { Kassel: 600, Erfurt: 1050 },
    files: {
      'Umsatz Kassel November 2026.xlsx': `
        Kunde  | Umsatz
        Ahorn  | 100
        Birke  | 200
        Distel | 300`,
      'EF_Journal_November_2026.xlsx': `
        Kunde | Umsatz
        Eiche | 500
        Farn  | 550`,
      'Bericht Oktober 2026.xlsx': `
        Niederlassung | Umsatz
        Kassel        | 610
        Erfurt        | 1040`,
    },
  },
  {
    name: 'opening and closing balance around the bookings',
    alone: true,
    total: 690 + 300,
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
        Ahorn     | 10.11.2026 | 100
        Birke     | 12.11.2026 | 200`,
    },
  },
]

const cells: Layout[] = [
  {
    name: 'one amount formatted in dollars',
    total: 1500 + 660,
    asks: ['rate'],
    answers: { 'rate:USD': '0.85' },
    files: {
      'Nord November 2026.xlsx': `
      Kunde  | Nr    | Umsatz
      Ahorn  | N-101 | €140
      Birke  | N-102 | $200
      Distel | N-103 | €350`,
    },
  },
  {
    name: 'one amount written in dollars',
    total: 1500 + 1410,
    asks: ['rate'],
    answers: { 'rate:USD': '0.85' },
    files: {
      'Nord November 2026.xlsx': `
      Kunde  | Nr    | Umsatz
      Ahorn  | N-101 | 40
      Birke  | N-102 | 1.200,00 USD
      Distel | N-103 | 350`,
    },
  },
  {
    name: 'a note says that one amount is in dollars',
    total: 1500 + 660,
    asks: ['rate'],
    answers: { 'rate:USD': '0.85' },
    files: {
      'Nord November 2026.xlsx': `
      Kunde  | Nr    | Umsatz | Bemerkung
      Ahorn  | N-101 | 140    |
      Birke  | N-102 | 200    | Betrag in USD
      Distel | N-103 | 350    | bezahlt`,
    },
  },
  {
    name: 'the currency only in the name of the file',
    total: 1500 + 720,
    asks: ['rate'],
    answers: { 'rate:GBP': '1.2' },
    files: {
      'Sales UK November 2026 GBP.xlsx': `
      Customer | Invoice | Sales
      Ahorn    | U-101   | 100
      Birke    | U-102   | 200
      Distel   | U-103   | 300`,
    },
  },
  {
    name: 'the exchange rate in every row',
    total: 1500 + 570,
    files: {
      'Export November 2026.xlsx': `
      Kunde  | Nr    | Betrag | Währung | Kurs
      Ahorn  | X-101 | 100    | EUR     | 1
      Birke  | X-102 | 200    | USD     | 0.85
      Distel | X-103 | 300    | EUR     | 1`,
    },
  },
  {
    name: 'a total per currency',
    total: 1500 + 700 + 425,
    asks: ['rate'],
    answers: { 'rate:USD': '0.85' },
    files: {
      'Export November 2026.xlsx': `
      Kunde     | Nr    | Betrag | Währung
      Ahorn     | X-101 | 300    | EUR
      Birke     | X-102 | 400    | EUR
      Distel    | X-103 | 200    | USD
      Farn      | X-104 | 300    | USD
      Summe EUR |       | 700    |
      Summe USD |       | 500    |`,
    },
  },
  {
    name: 'dates without a year, one of them in October',
    total: 1500 + 490,
    files: {
      'Nord November 2026.xlsx': `
      Datum  | Kunde  | Umsatz
      28.10. | Ahorn  | 200
      04.11. | Birke  | 140
      12.11. | Distel | 350`,
    },
  },
  {
    name: 'dates in American order',
    total: 1500 + 690,
    files: {
      'north_nov_2026.csv': `
      Customer | Invoice No | Invoice Date | Amount
      Ahorn    | N-101      | 11/03/2026   | 120.00
      Birke    | N-102      | 11/10/2026   | 220.00
      Distel   | N-103      | 11/24/2026   | 350.00`,
    },
  },
  {
    name: 'a minus as brackets or behind the number',
    total: 1500 + 1040,
    files: {
      'Nord November 2026.xlsx': `
      Kunde  | Nr    | Umsatz
      Ahorn  | N-101 | "1.000,00"
      Birke  | N-102 | (120,00)
      Distel | N-103 | "350,00"
      Farn   | N-104 | "190,00-"`,
    },
  },
  {
    name: 'thousands with a space',
    total: 1500 + 1570.5,
    files: {
      'Nord November 2026.xlsx': `
      Kunde  | Nr    | Umsatz
      Ahorn  | N-101 | 1 200,50
      Birke  | N-102 | 170
      Distel | N-103 | 200`,
    },
  },
  {
    name: 'an amount that is only roughly known',
    total: 1500 + 490,
    asks: ['broken'],
    files: {
      'Nord November 2026.xlsx': `
      Kunde  | Nr    | Umsatz
      Ahorn  | N-101 | 140
      Birke  | N-102 | ca. 1.200,00
      Distel | N-103 | 350`,
    },
  },
  {
    name: 'a note that names the right amount',
    total: 1500 + 1740,
    asks: ['remark'],
    files: {
      'Nord November 2026.xlsx': `
      Kunde  | Nr    | Umsatz | Bemerkung
      Ahorn  | N-101 | 140    |
      Birke  | N-102 | 125    | Betrag falsch, richtig sind 1.250,00
      Distel | N-103 | 350    |`,
    },
  },
  {
    name: 'rows added below the total',
    total: 1500 + 900,
    files: {
      'Nord November 2026.xlsx': `
      Kunde    | Nr    | Umsatz
      Ahorn    | N-101 | 140
      Birke    | N-102 | 210
      Distel   | N-103 | 350
      Summe    |       | =SUM(C2:C4) 700
      Nachtrag |       |
      Farn     | N-104 | 200`,
    },
  },
]

/** Files that only last month's report can explain. */
const known: Layout[] = [
  {
    name: 'sheets named after customers',
    total: 1500 + 700,
    units: { Großkunden: 700, Süd: 1500 },
    files: {
      'Großkunden November 2026.xlsx': `
        == Hotel Falke
        Rechnungsnr | Datum      | Umsatz
        G-101       | 03.11.2026 | 140
        G-102       | 05.11.2026 | 210
        == Schule Amsel
        Rechnungsnr | Datum      | Umsatz
        G-103       | 09.11.2026 | 350`,
      'Bericht Oktober 2026.xlsx': `
        Bereich    | Umsatz
        Großkunden | 800
        Süd        | 1200`,
    },
  },
  {
    name: 'files named after the number of a cost centre',
    alone: true,
    total: 1200,
    units: { IT: 700, HR: 500 },
    files: {
      'Kostenstelle 2200 Nov 26.xlsx': `
        Lieferant | Datum      | Kosten
        Ahorn     | 03.11.2026 | 300
        Birke     | 05.11.2026 | 200`,
      'KST 2100 Nov 26.xlsx': `
        Lieferant | Datum      | Kosten
        Distel    | 03.11.2026 | 300
        Erle      | 05.11.2026 | 400`,
      'Kostenbericht Oktober 2026.xlsx': `
        KST  | Bereich | Kosten
        2100 | IT      | 800
        2200 | HR      | 450`,
    },
  },
]

export const layouts: Record<string, Layout[]> = {
  'columns that belong together': several,
  'tables and sheets': places,
  columns,
  cells,
  'files last month explains': known,
}

export const booksOf = ({ files, alone }: Layout): Book[] => [
  ...Object.entries(files).map(([name, text]) => draw(name, text)),
  ...(alone ? [] : [SOUTH]),
]
