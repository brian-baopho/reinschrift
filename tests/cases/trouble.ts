// What goes wrong in a real month, one thing at a time, and what only looks wrong. Every file is drawn as
// text, next to what it is worth and to the question it has to raise, if any.

import type { Book } from '../../src/engine/types.ts'
import { draw } from '../desk.ts'

const nord = (rows: string) => ({ 'Nord November 2026.xlsx': rows })
const costs = (rows: string) => ({ 'Kosten IT November 2026.xlsx': rows })

/** One more file, so that the odd one has company. Both are worth 1,500. */
const SALES = draw(
  'Süd November 2026.xlsx',
  `
  Kunde   | Rechnungsnr | Datum      | Umsatz
  Eiche   | S-201       | 12.11.2026 | 400.50
  Farn    | S-202       | 16.11.2026 | 350.25
  Ginster | S-203       | 19.11.2026 | 249.25
  Hasel   | S-204       | 24.11.2026 | 500`,
)
const COSTS = draw(
  'Kosten Personal November 2026.xlsx',
  `
  Lieferant | Datum      | Kosten
  Ahorn     | 10.11.2026 | 1000
  Birke     | 12.11.2026 | 500`,
)

type Trouble = [name: string, worth: number, files: Record<string, string>, asks?: string[]]

export const trouble: Trouble[] = [
  [
    'two dots: 1.200.50',
    1690.5,
    nord(`
    Kunde  | Nr    | Umsatz
    Ahorn  | N-101 | 140
    Birke  | N-102 | "1.200.50"
    Distel | N-103 | 350`),
  ],
  [
    'words behind: 1.200,50 netto',
    1690.5,
    nord(`
    Kunde  | Nr    | Umsatz
    Ahorn  | N-101 | 140
    Birke  | N-102 | 1.200,50 netto
    Distel | N-103 | 350`),
  ],
  [
    '12,5 T€',
    30000,
    nord(`
    Kunde  | Nr    | Umsatz
    Ahorn  | N-101 | 14000
    Birke  | N-102 | 12,5 T€
    Distel | N-103 | 3500`),
  ],
  [
    'a star at the number and a footnote',
    1690.5,
    nord(`
    Kunde  | Nr    | Umsatz
    Ahorn  | N-101 | 140
    Birke  | N-102 | 1.200,50*
    Distel | N-103 | 350
    * vorläufig`),
  ],
  [
    'amount turned into a date',
    490,
    nord(`
    Kunde  | Nr    | Umsatz
    Ahorn  | N-101 | 140
    Birke  | N-102 | 01.12.2026
    Distel | N-103 | 350`),
    ['broken'],
  ],
  [
    'error cell',
    490,
    nord(`
    Kunde  | Nr    | Umsatz
    Ahorn  | N-101 | 140
    Birke  | N-102 | #WERT!
    Distel | N-103 | 350`),
    ['broken'],
  ],
  [
    'a dash for nothing',
    490,
    nord(`
    Kunde  | Nr    | Umsatz
    Ahorn  | N-101 | 140
    Birke  | N-102 | -
    Distel | N-103 | 350`),
  ],
  [
    'folgt',
    490,
    nord(`
    Kunde  | Nr    | Umsatz
    Ahorn  | N-101 | 140
    Birke  | N-102 | folgt
    Distel | N-103 | 350`),
    ['broken'],
  ],
  [
    'the sum stops too early',
    900,
    nord(`
    Kunde  | Nr    | Umsatz
    Ahorn  | N-101 | 140
    Birke  | N-102 | 210
    Distel | N-103 | 350
    Farn   | N-104 | 200
    Summe  |       | =SUM(C2:C4) 700`),
  ],
  [
    'a typed total that is wrong',
    900,
    nord(`
    Kunde  | Nr    | Umsatz
    Ahorn  | N-101 | 140
    Birke  | N-102 | 210
    Distel | N-103 | 350
    Farn   | N-104 | 200
    Summe  |       | 950`),
    ['sum'],
  ],
  [
    'wrong year in one date',
    900,
    nord(`
    Kunde  | Nr    | Datum      | Umsatz
    Ahorn  | N-101 | 03.11.2026 | 140
    Birke  | N-102 | 09.11.2025 | 210
    Distel | N-103 | 12.11.2026 | 350
    Farn   | N-104 | 20.11.2026 | 200`),
    ['month'],
  ],
  [
    'year in the far future',
    900,
    nord(`
    Kunde  | Nr    | Datum      | Umsatz
    Ahorn  | N-101 | 03.11.2026 | 140
    Birke  | N-102 | 09.11.2062 | 210
    Distel | N-103 | 12.11.2026 | 350
    Farn   | N-104 | 20.11.2026 | 200`),
    ['month'],
  ],
  [
    'day and month swapped in one row',
    900,
    nord(`
    Kunde  | Nr    | Datum      | Umsatz
    Ahorn  | N-101 | 03.11.2026 | 140
    Birke  | N-102 | 11.09.2026 | 210
    Distel | N-103 | 12.11.2026 | 350
    Farn   | N-104 | 20.11.2026 | 200`),
    ['month'],
  ],
  [
    'last month sent again, no dates',
    0,
    {
      'Nord Oktober 2026.xlsx': `
      Kunde  | Umsatz
      Ahorn  | 141.20
      Birke  | 212.45
      Distel | 353.10`,
      'Süd Oktober 2026.xlsx': `
      Kunde | Umsatz
      Eiche | 390
      Farn  | 360`,
      'Nord November 2026.xlsx': `
      Kunde  | Umsatz
      Ahorn  | 141.20
      Birke  | 212.45
      Distel | 353.10`,
    },
    ['stale'],
  ],
  [
    'a test row',
    490,
    nord(`
    Kunde  | Nr    | Umsatz
    Ahorn  | N-101 | 140
    TEST   | N-102 | 999
    Distel | N-103 | 350`),
    ['counts'],
  ],
  [
    'Max Mustermann',
    490,
    nord(`
    Kunde          | Nr    | Umsatz
    Ahorn          | N-101 | 140
    Max Mustermann | N-102 | 999
    Distel         | N-103 | 350`),
    ['counts'],
  ],
  [
    'a company called Test & Mess',
    1489,
    nord(`
    Kunde            | Nr    | Umsatz
    Ahorn            | N-101 | 140
    Test & Mess GmbH | N-102 | 999
    Distel           | N-103 | 350`),
  ],
  [
    'a customer called Total',
    1489,
    nord(`
    Kunde           | Nr    | Umsatz
    Ahorn           | N-101 | 140
    Total Büro GmbH | N-102 | 999
    Distel          | N-103 | 350`),
  ],
  [
    'a customer called Summa',
    830,
    nord(`
    Kunde         | Umsatz
    Ahorn         | 140
    Birke         | 210
    Summe & Söhne | 390
    Farn          | 90`),
  ],
  [
    'duplicate, said in the note only',
    700,
    nord(`
    Kunde  | Nr    | Umsatz | Notiz
    Ahorn  | N-101 | 140    |
    Birke  | N-102 | 210    |
    Birke  | N-122 | 210    | doppelt erfasst, siehe N-102
    Distel | N-103 | 350    |`),
  ],
  [
    'carried forward between pages',
    900,
    nord(`
    Kunde    | Nr    | Umsatz
    Ahorn    | N-101 | 140
    Birke    | N-102 | 210
    Übertrag |       | 350
    Seite 2
    Übertrag von Seite 1 |       | 350
    Distel               | N-103 | 350
    Farn                 | N-104 | 200
    Summe                |       | 900`),
  ],
  [
    'ditto marks',
    900,
    nord(`
    Kunde | Nr    | Umsatz
    Ahorn | N-101 | 140
    dito  | N-102 | 210
    dto.  | N-103 | 350
    Farn  | N-104 | 200`),
  ],
  [
    'number in front of the name',
    700,
    nord(`
    Kunde            | Nr    | Umsatz
    10021 Ahorn GmbH | N-101 | 140
    10022 Farn       | N-102 | 210
    10023 Ginster    | N-103 | 350`),
  ],
  [
    'gross with a rate in every row',
    400,
    nord(`
    Kunde  | Nr    | Brutto | MwSt-Satz
    Ahorn  | N-101 | 119    | 19 %
    Birke  | N-102 | 107    | 7 %
    Distel | N-103 | 200    | 0 %`),
  ],
  [
    'gross with a rate as numbers',
    400,
    nord(`
    Kunde  | Nr    | Brutto | MwSt %
    Ahorn  | N-101 | 119    | 19
    Birke  | N-102 | 107    | 7
    Distel | N-103 | 238    | 19`),
  ],
  [
    'gross and the tax amount, no net',
    400,
    nord(`
    Kunde  | Nr    | Brutto | MwSt
    Ahorn  | N-101 | 119    | 19
    Birke  | N-102 | 107    | 7
    Distel | N-103 | 238    | 38`),
  ],
  [
    'amounts in cent',
    700.5,
    nord(`
    Kunde  | Nr    | Betrag (Cent)
    Ahorn  | N-101 | 14000
    Birke  | N-102 | 21050
    Distel | N-103 | 35000`),
  ],
  [
    'row without a name',
    700,
    nord(`
    Kunde  | Nr    | Umsatz
    Ahorn  | N-101 | 140
           | N-102 | 210
    Distel | N-103 | 350`),
  ],
  [
    'estimate in the note',
    700,
    nord(`
    Kunde  | Nr    | Umsatz | Bemerkung
    Ahorn  | N-101 | 140    |
    Birke  | N-102 | 210    | geschätzt, Rechnung folgt
    Distel | N-103 | 350    |`),
  ],
  [
    'amount given as quantity times price formula, wrong cell',
    760,
    nord(`
    Kunde  | Nr    | Menge | Preis | Umsatz
    Ahorn  | N-101 | 10    | 14    | =C2*D2 140
    Birke  | N-102 | 10    | 21    | =C2*D3 210
    Distel | N-103 | 7     | 50    | 530
    Farn   | N-104 | 3     | 20    | 60`),
    ['typo'],
  ],
  [
    'same invoice, two amounts',
    691,
    nord(`
    Kunde  | Nr    | Datum      | Umsatz | Bemerkung
    Ahorn  | N-101 | 03.11.2026 | 140    |
    Birke  | N-102 | 04.11.2026 | 210    |
    Birke  | N-102 | 09.11.2026 | 201    | korrigierte Rechnung
    Distel | N-103 | 12.11.2026 | 350    |`),
    ['amounts'],
  ],
  [
    'the invoice number gap',
    1500,
    nord(`
    Kunde    | Nr    | Umsatz
    Ahorn    | N-101 | 140
    Birke    | N-102 | 210
    Distel   | N-104 | 350
    Farn     | N-105 | 100
    Ginster  | N-106 | 100
    Hasel    | N-107 | 100
    Iris     | N-108 | 100
    Jasmin   | N-109 | 100
    Kresse   | N-110 | 100
    Lavendel | N-111 | 100
    Malve    | N-112 | 100`),
  ],
  [
    'amounts all 100 times too big',
    710.75,
    {
      'Nord Oktober 2026.xlsx': `
      Kunde  | Umsatz
      Ahorn  | 141.20
      Birke  | 212.45
      Distel | 353.10`,
      'Nord November 2026.xlsx': `
      Kunde  | Umsatz
      Ahorn  | 14920
      Birke  | 20045
      Distel | 36110`,
    },
    ['scale'],
  ],
  [
    'one region twice as a sheet and a file',
    800,
    {
      'Nord November 2026.xlsx': `
      Kunde  | Nr    | Umsatz
      Ahorn  | N-101 | 140
      Birke  | N-102 | 210
      Distel | N-103 | 350`,
      'Alle Regionen November 2026.xlsx': `
      == Nord
      Kunde  | Nr    | Umsatz
      Ahorn  | N-101 | 140
      Birke  | N-102 | 210
      Distel | N-103 | 350
      == West
      Kunde  | Nr    | Umsatz
      Ahorn  | W-301 | 40
      Birke  | W-302 | 10
      Distel | W-303 | 50`,
    },
  ],
  [
    'hidden old sheet',
    700,
    nord(`
    == Umsatz
    Kunde  | Nr    | Umsatz
    Ahorn  | N-101 | 140
    Birke  | N-102 | 210
    Distel | N-103 | 350
    == alt
    Kunde | Nr    | Umsatz
    Ahorn | N-101 | 140
    Birke | N-102 | 215`),
  ],
  [
    'sign flipped in one row with quantity',
    700,
    nord(`
    Kunde  | Nr    | Menge | Preis | Umsatz
    Ahorn  | N-101 | 10    | 14    | 140
    Birke  | N-102 | 10    | 21    | -210
    Distel | N-103 | 7     | 50    | 350`),
    ['typo'],
  ],
  [
    'quantity negative, amount positive',
    280,
    nord(`
    Kunde  | Nr    | Menge | Preis | Umsatz
    Ahorn  | N-101 | 10    | 14    | 140
    Birke  | N-102 | -10   | 21    | 210
    Distel | N-103 | 7     | 50    | 350`),
  ],
  [
    'amount in the wrong column',
    490,
    nord(`
    Kunde  | Nr    | Umsatz | Bemerkung
    Ahorn  | N-101 | 140    |
    Birke  | N-102 |        | 210,00
    Distel | N-103 | 350    |`),
    ['broken'],
  ],
  [
    'name and amount swapped',
    490,
    nord(`
    Kunde  | Nr    | Umsatz
    Ahorn  | N-101 | 140
    "210"  | N-102 | Birke
    Distel | N-103 | 350`),
    ['broken'],
  ],
  [
    'two currencies in two columns',
    642,
    {
      'Export November 2026.xlsx': `
    Kunde  | Nr    | Betrag CHF | Betrag EUR
    Ahorn  | X-401 | 100        | 107
    Birke  | X-402 | 200        | 214
    Distel | X-403 | 300        | 321`,
    },
  ],
  [
    'average under the total',
    700,
    nord(`
    Kunde        | Nr    | Umsatz
    Ahorn        | N-101 | 140
    Birke        | N-102 | 210
    Distel       | N-103 | 350
    Summe        |       | 700
    Durchschnitt |       | 233.33`),
  ],
  [
    'plan and difference under the total',
    700,
    nord(`
    Kunde      | Nr    | Umsatz
    Ahorn      | N-101 | 140
    Birke      | N-102 | 210
    Distel     | N-103 | 350
    Summe      |       | 700
    Plan       |       | 800
    Abweichung |       | -100
    Vormonat   |       | 650`),
  ],
  [
    'average without a total',
    700,
    nord(`
    Kunde        | Nr    | Umsatz
    Ahorn        | N-101 | 140
    Birke        | N-102 | 210
    Distel       | N-103 | 350
    Durchschnitt |       | 233.33`),
  ],
  [
    'sale to another region',
    490,
    nord(`
    Kunde       | Nr    | Umsatz | Bemerkung
    Ahorn       | N-101 | 140    |
    Filiale Süd | N-102 | 999    | interne Lieferung
    Distel      | N-103 | 350    |`),
    ['counts'],
  ],
  [
    'intercompany in the note',
    490,
    nord(`
    Kunde            | Nr    | Umsatz | Bemerkung
    Ahorn            | N-101 | 140    |
    Birke Verwaltung | N-102 | 999    | Innenumsatz
    Distel           | N-103 | 350    |`),
    ['counts'],
  ],
  [
    'customer is another region',
    490,
    nord(`
    Kunde             | Nr    | Umsatz
    Ahorn             | N-101 | 140
    Niederlassung Süd | N-102 | 999
    Distel            | N-103 | 350`),
    ['counts'],
  ],
  [
    'deposit among costs',
    300,
    costs(`
    Lieferant | Datum      | Kosten | Bemerkung
    Distel    | 03.11.2026 | 100    |
    Farn      | 05.11.2026 | 900    | Kaution Büro Hafenstraße
    Ginster   | 09.11.2026 | 200    |`),
    ['counts'],
  ],
  [
    'loan repayment among costs',
    300,
    costs(`
    Datum      | Text                  | Betrag
    03.11.2026 | Hosting               | 100
    05.11.2026 | Tilgung Darlehen 4711 | 900
    09.11.2026 | Lizenzen              | 200`),
    ['counts'],
  ],
  [
    'private expense',
    300,
    costs(`
    Datum      | Text       | Betrag | Notiz
    03.11.2026 | Hosting    | 100    |
    05.11.2026 | Restaurant | 90     | privat, wird erstattet
    09.11.2026 | Lizenzen   | 200    |`),
    ['counts'],
  ],
  [
    'shop export with refunded orders',
    490,
    {
      'Online November 2026.csv': `
    Order | Date       | Customer | Status    | Total
    #1101 | 2026-11-03 | Ahorn    | completed | 140.00
    #1102 | 2026-11-05 | Birke    | refunded  | 210.00
    #1103 | 2026-11-07 | Distel   | cancelled | 99.00
    #1104 | 2026-11-09 | Farn     | completed | 350.00
    #1105 | 2026-11-11 | Ginster  | failed    | 60.00`,
    },
  ],
  [
    'pending order',
    700,
    {
      'Online November 2026.csv': `
    Order | Date       | Customer | Status          | Total
    #1101 | 2026-11-03 | Ahorn    | completed       | 140.00
    #1102 | 2026-11-05 | Birke    | completed       | 210.00
    #1103 | 2026-11-07 | Distel   | pending payment | 99.00
    #1104 | 2026-11-09 | Farn     | completed       | 350.00`,
    },
    ['counts'],
  ],
  [
    'dates as bare numbers',
    700,
    nord(`
    Kunde  | Nr    | Datum      | Umsatz
    Ahorn  | N-101 | 03.11.2026 | 140
    Birke  | N-102 | 46331      | 210
    Distel | N-103 | 12.11.2026 | 350`),
  ],
  [
    'typo in the region of one row',
    900,
    {
      'Umsatz November 2026.xlsx': `
    Region | Kunde   | Nr    | Umsatz
    Nord   | Ahorn   | N-101 | 140
    Nord   | Birke   | N-102 | 210
    Nrod   | Distel  | N-103 | 350
    West   | Farn    | N-104 | 100
    West   | Ginster | N-105 | 100`,
    },
  ],
  [
    'region in capitals and with a blank',
    900,
    {
      'Umsatz November 2026.xlsx': `
    Region      | Kunde   | Nr    | Umsatz
    Nord        | Ahorn   | N-101 | 140
    NORD        | Birke   | N-102 | 210
    nord        | Distel  | N-103 | 350
    West        | Farn    | N-104 | 100
    Region West | Ginster | N-105 | 100`,
    },
  ],
  [
    'same row twice in a list by customer',
    940.6,
    nord(`
    Kunde   | Umsatz
    Ahorn   | 140.20
    Birke   | 210.10
    Distel  | 350.30
    Birke   | 210.10
    Farn    | 90
    Ginster | 80
    Hasel   | 70`),
    ['duplicate'],
  ],
  [
    'copy of a sheet',
    700,
    nord(`
    == Nord
    Kunde  | Nr    | Umsatz
    Ahorn  | N-101 | 140
    Birke  | N-102 | 210
    Distel | N-103 | 350
    == Nord (2)
    Kunde  | Nr    | Umsatz
    Ahorn  | N-101 | 140
    Birke  | N-102 | 210
    Distel | N-103 | 350`),
  ],
  [
    'one region has already sent December',
    350,
    {
      'Nord November 2026.xlsx': `
      Kunde | Nr    | Datum      | Umsatz
      Ahorn | N-101 | 03.11.2026 | 140
      Birke | N-102 | 05.11.2026 | 210`,
      'West Dezember 2026.xlsx': `
      Kunde | Nr    | Datum      | Umsatz
      Ahorn | W-301 | 03.12.2026 | 140
      Birke | W-302 | 05.12.2026 | 210`,
    },
  ],
  [
    'a second file with late invoices',
    700,
    {
      'Nord November 2026.xlsx': `
      Kunde | Nr    | Datum      | Umsatz
      Ahorn | N-101 | 03.11.2026 | 140
      Birke | N-102 | 05.11.2026 | 210`,
      'Nord Nachmeldung November 2026.xlsx': `
      Kunde  | Nr    | Datum      | Umsatz
      Distel | N-103 | 28.11.2026 | 350`,
    },
  ],
  [
    'disputed',
    700,
    nord(`
    Kunde  | Nr    | Umsatz | Bemerkung
    Ahorn  | N-101 | 140    |
    Birke  | N-102 | 210    | Betrag strittig, in Klärung
    Distel | N-103 | 350    |`),
    ['remark'],
  ],
  [
    'note about the wrong amount with two numbers',
    700,
    nord(`
    Kunde  | Nr    | Umsatz | Bemerkung
    Ahorn  | N-101 | 140    |
    Birke  | N-102 | 2100   | Tippfehler, 210,00 statt 2.100,00
    Distel | N-103 | 350    |`),
    ['remark'],
  ],
  [
    'new line inside a name',
    700,
    nord(`
    Kunde       | Nr    | Umsatz
    Ahorn  GmbH | N-101 | 140
    Ahorn GmbH  | N-102 | 210
    AHORN GMBH  | N-103 | 350`),
  ],
  [
    'total only, no rows',
    12500.4,
    nord(`
    Umsatz Nord November 2026 | 12500.40`),
  ],
  [
    'vertical report',
    12500.4,
    nord(`
    Bericht Nord      | November 2026
    Umsatz            | 12500.40
    Anzahl Rechnungen | 41
    Neue Kunden       | 3`),
  ],
  [
    'units sold beside revenue, no price',
    3850.8,
    nord(`
    Artikel | Stück | Umsatz
    Mappe   | 120   | 1400.40
    Heft    | 300   | 2100.10
    Stift   | 900   | 350.30`),
  ],
  [
    'revenue per month, sum and average column',
    700,
    {
      'Nord 2026.xlsx': `
    Kunde  | Okt | Nov | Summe | Ø
    Ahorn  | 100 | 140 | 240   | 120
    Birke  | 200 | 210 | 410   | 205
    Distel | 300 | 350 | 650   | 325`,
    },
  ],
  [
    'quarter columns with month',
    700,
    {
      'Nord 2026.xlsx': `
    Kunde  | Okt 26 | Nov 26 | Dez 26 | Q4
    Ahorn  | 100    | 140    | 0      | 240
    Birke  | 200    | 210    | 0      | 410
    Distel | 300    | 350    | 0      | 650`,
    },
  ],
  [
    'thousands only in the look of the cells',
    70000,
    nord(`
    Umsatz in T€
    Kunde  | Nr    | Umsatz
    Ahorn  | N-101 | 14
    Birke  | N-102 | 21
    Distel | N-103 | 35`),
  ],
  [
    'discount rows',
    1700,
    nord(`
    Kunde        | Nr    | Umsatz
    Ahorn        | N-101 | 1400
    Rabatt Ahorn | N-101 | -140
    Distel       | N-103 | 350
    Farn         | N-104 | 90`),
  ],
  [
    'cash discount in its own column',
    1000,
    nord(`
    Kunde  | Nr    | Rechnungsbetrag | Skonto | Zahlbetrag
    Ahorn  | N-101 | 100             | 2      | 98
    Birke  | N-102 | 200             | 4      | 196
    Distel | N-103 | 300             | 0      | 300
    Farn   | N-104 | 400             | 8      | 392`),
  ],
  [
    'invoice to be paid in rates',
    700,
    nord(`
    Kunde  | Nr    | Umsatz | Bemerkung
    Ahorn  | N-101 | 140    | Ratenzahlung vereinbart
    Birke  | N-102 | 210    | zahlt am 15.12.
    Distel | N-103 | 350    | überfällig`),
  ],
  [
    'notes with other months that mean nothing',
    700,
    nord(`
    Kunde  | Nr    | Umsatz | Bemerkung
    Ahorn  | N-101 | 140    | Bestellung vom 28.10.
    Birke  | N-102 | 210    | fällig 15.12.2026
    Distel | N-103 | 350    | Zahlung erst im Januar`),
  ],
  [
    'income statement',
    0,
    {
      'GuV November 2026.xlsx': `
    Position        | Betrag
    Umsatzerlöse    | 5000
    Materialaufwand | -2000
    Personalaufwand | -1500
    Ergebnis        | 1500`,
    },
  ],
  [
    'a flat fee on top of quantity times price, and one slip',
    1295,
    nord(`
    Kunde  | Nr    | Menge | Preis | Pauschale | Umsatz
    Ahorn  | N-101 | 10    | 14    | 15        | 155
    Birke  | N-102 | 20    | 10.5  | 15        | 2250
    Distel | N-103 | 7     | 50    | 15        | 365
    Farn   | N-104 | 5     | 107   | 15        | 550`),
    ['typo'],
  ],
  [
    'net plus tax is not the gross amount',
    900,
    nord(`
    Kunde  | Nr    | Umsatz netto | MwSt  | Umsatz brutto
    Ahorn  | N-101 | 140          | 26.60 | 166.60
    Birke  | N-102 | 120          | 39.90 | 249.90
    Distel | N-103 | 350          | 66.50 | 416.50
    Farn   | N-104 | 200          | 38    | 238`),
  ],
  [
    'one price is ten times the usual one',
    540,
    nord(`
    Kunde  | Nr    | Artikel | Menge | Preis | Umsatz
    Ahorn  | N-101 | Schale  | 10    | 13.5  | 135
    Birke  | N-102 | Schale  | 8     | 13.5  | 108
    Distel | N-103 | Schale  | 6     | 135   | 810
    Farn   | N-104 | Schale  | 12    | 13.5  | 162
    Eiche  | N-105 | Schale  | 4     | 13.5  | 54`),
    ['typo'],
  ],
  [
    'the text names the amount, the cell has ten times as much',
    990,
    nord(`
    Kunde  | Nr    | Text                             | Umsatz
    Ahorn  | N-101 | Wartung                          | 140
    Birke  | N-102 | Rate November laut Plan 500,00   | 5000
    Distel | N-103 | Beratung                         | 350`),
    ['typo'],
  ],
  [
    'two tax rates in one line below the title',
    700,
    nord(`
    Preise inkl. MwSt. (19 %, Bücher 7 %)
    Kunde  | Nr    | Artikel   | Umsatz
    Ahorn  | N-101 | Bücher    | 149.80
    Birke  | N-102 | Hefte     | 249.90
    Distel | N-103 | Schilder  | 416.50`),
  ],
  [
    'a star marks the only row with tax',
    700,
    nord(`
    Umsatz ohne MwSt.
    Kunde  | Nr    | Umsatz | Bem.
    Ahorn  | N-101 | 140    |
    Birke  | N-102 | 249.90 | *
    Distel | N-103 | 350    |
    * Barverkauf inkl. 19 % MwSt.`),
  ],
  [
    'cancelled, and the new invoice is in the list',
    700,
    nord(`
    Kunde  | Nr    | Umsatz | Bemerkung
    Ahorn  | N-101 | 140    |
    Birke  | N-102 | 230    | ersetzt durch N-104
    Distel | N-103 | 350    |
    Birke  | N-104 | 210    |`),
  ],
  [
    'delivered this month, billed on the first of the next',
    910,
    nord(`
    Kunde  | Nr    | Datum      | Umsatz | Bemerkung
    Ahorn  | N-101 | 03.11.2026 | 140    |
    Birke  | N-102 | 09.11.2026 | 210    |
    Distel | N-103 | 12.11.2026 | 350    |
    Farn   | N-104 | 01.12.2026 | 210    | Leistung 16.-30.11., Rechnung erst am 01.12. geschrieben`),
    ['cutoff'],
  ],
  [
    'another region has billed it, says the note',
    490,
    nord(`
    Kunde  | Nr    | Umsatz | Bemerkung
    Ahorn  | N-101 | 140    |
    Hasel  | N-102 | 500    | schon mit S-204 berechnet
    Distel | N-103 | 350    |`),
    ['unit'],
  ],
  [
    'goods on consignment',
    490,
    nord(`
    Kunde  | Nr    | Umsatz | Bemerkung
    Ahorn  | N-101 | 140    |
    Birke  | N-102 | 210    | Kommission, Abrechnung erst nach Verkauf
    Distel | N-103 | 350    |`),
    ['counts'],
  ],
  [
    'please book it to another region',
    700,
    nord(`
    Kunde  | Nr    | Umsatz | Bemerkung
    Ahorn  | N-101 | 140    |
    Birke  | N-102 | 210    | irrtümlich bei uns gebucht, bitte Süd zuordnen
    Distel | N-103 | 350    |`),
    ['move'],
  ],
  [
    'an estimate and the final file',
    700,
    {
      'Nord November 2026 vorab.xlsx': `
      Kunde  | Umsatz
      Ahorn  | 150
      Birke  | 200
      Distel | 340`,
      'Nord November 2026 final.xlsx': `
      Kunde  | Umsatz
      Ahorn  | 140
      Birke  | 210
      Distel | 350`,
    },
  ],
  [
    'freight for a return is still a cost',
    1120,
    costs(`
    Kostenart | Text                | Nr    | Kosten
    Fracht    | Lieferung Bremen    | K-101 | 400
    Fracht    | Return freight Ulm  | K-102 | 120
    Fracht    | Lieferung Kassel    | K-103 | 650
    Fracht    | Gutschrift Spedition | K-104 | -50`),
  ],
  [
    'an instalment is no exchange rate',
    700,
    nord(`
    Kunde  | Nr    | Umsatz | Bemerkung
    Ahorn  | N-101 | 140    | 1. Rate 0,5 von 2 USD-Kabeln
    Birke  | N-102 | 210    |
    Distel | N-103 | 350    |`),
  ],
  [
    'four times as much as last month',
    3320,
    {
      'Nord Oktober 2026.xlsx': `
      Kunde  | Umsatz
      Ahorn  | 141.20
      Birke  | 212.45
      Distel | 353.10`,
      'Nord November 2026.xlsx': `
      Kunde  | Umsatz
      Ahorn  | 140
      Birke  | 210
      Distel | 350
      Farn   | 2620`,
    },
    ['odd'],
  ],

  // How systems and offices write lists.
  [
    'year and month in columns of their own',
    700,
    nord(`
    Jahr | Monat | Kunde  | Umsatz
    2026 | 10    | Ahorn  | 900
    2026 | 11    | Ahorn  | 140
    2026 | 11    | Birke  | 210
    2026 | 11    | Distel | 350
    2025 | 11    | Distel | 330`),
  ],
  [
    'period 8 of a year that starts in April',
    700,
    nord(`
    Geschäftsjahr | Periode | Kunde  | Umsatz
    2026 | 7    | Ahorn  | 900
    2026 | 8    | Ahorn  | 140
    2026 | 8    | Birke  | 210
    2026 | 8    | Distel | 350`),
  ],
  [
    'subtotals the way Excel makes them',
    700,
    nord(`
    Kunde  | Nr    | Umsatz
    Ahorn  | N-101 | 100
    Ahorn  | N-102 | 40
    Ahorn Ergebnis | | 140
    Birke  | N-103 | 210
    Birke Ergebnis | | 210
    Distel | N-104 | 350
    Distel Ergebnis | | 350
    Gesamtergebnis | | 700`),
  ],
  [
    'October and November below each other',
    700,
    nord(`
    Oktober 2026
    Kunde  | Nr    | Umsatz
    Ahorn  | N-091 | 90
    Birke  | N-092 | 800
    Summe  |       | 890

    November 2026
    Kunde  | Nr    | Umsatz
    Ahorn  | N-101 | 140
    Birke  | N-102 | 210
    Distel | N-103 | 350
    Summe  |       | 700`),
  ],
  [
    'a sheet that repeats the others in thousands',
    700,
    {
      'Meldung November 2026.xlsx': `
    == Übersicht (T€)
    Region | Umsatz
    Nord   | 0.4
    West   | 0.4
    == Nord
    Kunde  | Nr    | Umsatz
    Ahorn  | N-101 | 140
    Birke  | N-102 | 210
    == West
    Kunde  | Nr    | Umsatz
    Distel | N-103 | 350`,
    },
  ],
  [
    'one column per day',
    700,
    nord(`
    Kunde  | 03.11.2026 | 04.11.2026 | 05.11.2026
    Ahorn  | 100        | 40         |
    Birke  |            | 200        | 10
    Distel | 350        |            |           `),
  ],
  [
    'net sales after a deduction',
    600,
    nord(`
    Kunde  | Umsatz
    Ahorn  | 140
    Birke  | 210
    Distel | 350
    Bruttoumsatz | 700
    abzgl. Boni  | -100
    Nettoumsatz  | 600`),
  ],
  [
    'order date, invoice date and due date',
    700,
    nord(`
    Kunde  | Nr    | Bestelldatum | Rechnungsdatum | Umsatz | Fällig am
    Ahorn  | N-101 | 28.10.2026   | 03.11.2026     | 140    | 03.12.2026
    Birke  | N-102 | 02.11.2026   | 05.11.2026     | 210    | 05.12.2026
    Distel | N-103 | 30.10.2026   | 09.11.2026     | 350    | 09.12.2026`),
  ],
  [
    'debit and credit as a letter behind the amount',
    600,
    costs(`
    Datum      | Beleg | Lieferant | Betrag
    03.11.2026 | 4711  | Farn      | "140,00 S"
    05.11.2026 | 4712  | Ginster   | "210,00 S"
    09.11.2026 | 4713  | Hasel     | "350,00 S"
    12.11.2026 | 4714  | Ginster   | "100,00 H"`),
  ],
  [
    'paid twice and paid back',
    700,
    costs(`
    Lieferant | Datum      | Rechnung | Kosten | Text
    Farn      | 03.11.2026 | 4711 | 140  |
    Ginster   | 05.11.2026 | 4712 | 210  |
    Ginster   | 06.11.2026 | 4712 | 210  | versehentlich doppelt
    Ginster   | 20.11.2026 | 4712 | -210 | Rückzahlung
    Hasel     | 09.11.2026 | 4713 | 350  |`),
  ],

  // Rates and colours.
  [
    'the rates on a sheet of their own',
    400,
    {
      'Warschau November 2026.xlsx': `
    == Umsatz
    Kunde  | Nr    | Umsatz PLN
    Ahorn  | W-101 | 1200
    Birke  | W-102 | 500
    == Kurse
    Währung | 1 EUR =
    CZK     | 25.10
    PLN     | 4.25`,
    },
  ],
  [
    'two rates in one line',
    940,
    {
      'Zürich November 2026.xlsx': `
    Kurse November: USD 1,09, CHF 0,94
    Kunde  | Nr    | Umsatz CHF
    Ahorn  | Z-101 | 400
    Birke  | Z-102 | 483.60`,
    },
  ],
  [
    'yellow rows are cancelled, says a line below',
    490,
    nord(`
    Kunde  | Nr    | Datum      | Umsatz
    Ahorn  | N-101 | 03.11.2026 | 140
    Birke  | N-102 | 05.11.2026 | [yellow] 210
    Distel | N-103 | 09.11.2026 | 350

    gelb = storniert`),
  ],
  [
    'a yellow cell explains the yellow rows',
    490,
    nord(`
    [yellow] storniert
    Kunde  | Nr    | Datum      | Umsatz
    Ahorn  | N-101 | 03.11.2026 | 140
    [yellow] Birke  | N-102 | 05.11.2026 | 210
    Distel | N-103 | 09.11.2026 | 350`),
  ],
  [
    'colours without a meaning',
    700,
    nord(`
    [orange] Umsatzmeldung Filiale Nord
    Kunde  | Nr    | Datum      | Umsatz
    Ahorn  | N-101 | 03.11.2026 | 140
    [orange] Birke  | [orange] N-102 | [orange] 05.11.2026 | [orange] 210
    Distel | N-103 | 09.11.2026 | 350`),
  ],

  // Things only a person can know, and two that are only worth a word.
  [
    'reported late, for October',
    700,
    nord(`
    Kunde  | Nr    | Datum      | Umsatz | Text
    Ahorn  | N-101 | 03.11.2026 | 140    |
    Birke  | N-102 | 05.11.2026 | 210    | Nachmeldung Oktober
    Distel | N-103 | 09.11.2026 | 350    |`),
    ['cutoff'],
  ],
  [
    'reported in October already',
    490,
    nord(`
    Kunde  | Nr    | Datum      | Umsatz | Bemerkung
    Ahorn  | N-101 | 03.11.2026 | 140    |
    Birke  | N-102 | 05.11.2026 | 210    | war schon in der Oktobermeldung
    Distel | N-103 | 09.11.2026 | 350    |`),
    ['remark'],
  ],
  [
    'an order confirmation between the invoices',
    490,
    nord(`
    Kunde  | Beleg   | Datum      | Umsatz
    Ahorn  | RE-101  | 03.11.2026 | 140
    Birke  | AB-4471 | 05.11.2026 | 210
    Distel | RE-102  | 09.11.2026 | 350
    Erle   | RE-103  | 10.11.2026 | 0`),
    ['counts'],
  ],
  [
    'one invoice under two numbers with a slip',
    567.35,
    nord(`
    Kunde  | Nr     | Datum      | Umsatz
    Ahorn  | N-4417 | 03.11.2026 | 217.35
    Distel | N-4418 | 09.11.2026 | 350
    Ahorn  | N-4471 | 03.11.2026 | 217.35`),
    ['duplicate'],
  ],
  [
    'two equal orders on one day',
    784.7,
    nord(`
    Kunde  | Nr    | Datum      | Umsatz
    Ahorn  | N-101 | 03.11.2026 | 217.35
    Distel | N-103 | 09.11.2026 | 350
    Ahorn  | N-102 | 03.11.2026 | 217.35`),
  ],

  // Sheets, dates and words that months by strangers have brought along.
  [
    'a price list among the sheets',
    490,
    {
      'Nord November 2026.xlsx': `
    == November
    Kunde  | Artikel | Menge | Preis | Umsatz
    Ahorn  | Aster   | 10    | 14    | 140
    Birke  | Begonie | 5     | 42    | 210
    Distel | Dahlie  | 4     | 35    | 140
    == Preise 2026
    Artikel | Preis
    Aster   | 14
    Begonie | 42
    Dahlie  | 35`,
    },
  ],
  [
    'rent for November, invoiced on 1 December',
    700,
    nord(`
    Kunde  | Nr    | Datum      | Umsatz | Text
    Ahorn  | N-101 | 03.11.2026 | 140    |
    Birke  | N-102 | 01.12.2026 | 210    | Miete November, Rechnung erst am 1.12. geschrieben
    Distel | N-103 | 09.11.2026 | 350    |`),
    ['cutoff'],
  ],
  [
    'open orders among invoiced ones',
    490,
    nord(`
    Kunde  | Nr    | Datum      | Umsatz | Status
    Ahorn  | N-101 | 03.11.2026 | 140    | berechnet
    Birke  | N-102 | 05.11.2026 | 210    | offen
    Distel | N-103 | 09.11.2026 | 350    | berechnet`),
    ['counts'],
  ],
  [
    'open invoices among paid ones',
    700,
    nord(`
    Kunde  | Nr    | Datum      | Umsatz | Status
    Ahorn  | N-101 | 03.11.2026 | 140    | bezahlt
    Birke  | N-102 | 05.11.2026 | 210    | offen
    Distel | N-103 | 09.11.2026 | 350    | bezahlt`),
  ],
  [
    'the note names an order of another region',
    700,
    nord(`
    Kunde  | Nr    | Datum      | Umsatz | Bemerkung
    Ahorn  | N-101 | 03.11.2026 | 350    |
    Eiche  | N-102 | 12.11.2026 | 400.50 | dort bestellt, S-201
    Distel | N-103 | 09.11.2026 | 350    |`),
    ['unit'],
  ],
  [
    'ordered last month',
    700,
    nord(`
    Kunde  | Nr    | Datum      | Umsatz | Bemerkung
    Ahorn  | N-101 | 03.11.2026 | 140    |
    Birke  | N-102 | 05.11.2026 | 210    | bestellt am 18.10.26
    Distel | N-103 | 09.11.2026 | 350    |`),
  ],
  [
    'a broken total, but its parts are there',
    800,
    nord(`
    Kunde  | Nr    | Ware | Fracht | Umsatz
    Ahorn  | N-101 | 130  | 10     | 140
    Birke  | N-102 | 200  | 10     | #BEZUG!
    Distel | N-103 | 340  | 10     | 350
    Erle   | N-104 | 90   | 10     | 100`),
  ],
  [
    'a course is no exchange rate',
    1400,
    costs(`
    Lieferant | Datum      | Text                 | Kosten
    Ahorn     | 03.11.2026 | Kurs Arbeitsrecht    | 500
    Birke     | 05.11.2026 | Yogakurs 10 Termine  | 400
    Distel    | 09.11.2026 | Monatsrate Fahrzeuge | 500`),
  ],
  [
    'one invoice typed twice, a week later and with another dash',
    1100,
    nord(`
    Kunde  | Nr       | Datum      | Umsatz
    Ahorn  | 2026-101 | 02.11.2026 | 91
    Birke  | 2026-102 | 03.11.2026 | 92
    Distel | 2026-103 | 04.11.2026 | 93
    Erle   | 2026-104 | 05.11.2026 | 94
    Fichte | 2026-105 | 06.11.2026 | 95
    Hasel  | 2026-106 | 09.11.2026 | 96
    Linde  | 2026-107 | 10.11.2026 | 97
    Mispel | 2026-108 | 11.11.2026 | 98
    Quitte | 2026-109 | 12.11.2026 | 99
    Rotdorn | 2026-110 | 13.11.2026 | 245
    Distel | 2026/103 | 11.11.2026 | 93`),
    ['duplicate'],
  ],
  [
    'pieces times a price with tax',
    300,
    nord(`
    Artikel | Stück | VK inkl. MwSt | Umsatz
    Schale  | 10    | 11.9          | 119
    Kanne   | 5     | 23.8          | 119
    Becher  | 20    | 5.95          | 119`),
    ['gross'],
  ],
  [
    'a deposit in a column called TXT',
    940,
    nord(`
    Kunde  | Nr    | Datum      | Umsatz | TXT
    Ahorn  | N-101 | 03.11.2026 | 140    |
    Birke  | N-102 | 04.11.2026 | 500    | KAUTION, GIBT ES ZURÜCK
    Distel | N-103 | 09.11.2026 | 350    |
    Erle   | N-104 | 12.11.2026 | 450    |`),
    ['counts'],
  ],
  [
    'the note asks for another list',
    940,
    nord(`
    Kunde  | Nr    | Datum      | Umsatz | BEZ     | TXT
    Ahorn  | N-101 | 03.11.2026 | 140    | Gerät 4 |
    Birke  | N-102 | 04.11.2026 | 350    | Gerät 5 | GERÄT AUS SÜD, UMSATZ BITTE DORT
    Distel | N-103 | 09.11.2026 | 450    | Gerät 7 |`),
    ['move'],
  ],
  [
    'the return itself is in the list, without a minus',
    740,
    nord(`
    Kunde  | Nr    | Datum      | Umsatz | Bemerkung
    Ahorn  | N-101 | 03.11.2026 | 140    |
    Birke  | N-102 | 04.11.2026 | 500    |
    Distel | N-103 | 09.11.2026 | 200    |
    Birke  | N-104 | 12.11.2026 | 100    | Retoure zu N-102`),
  ],
  [
    'a fee for a cancellation is no credit note',
    790,
    nord(`
    Kunde  | Nr    | Artikel      | Umsatz
    Ahorn  | N-101 | Schale       | 140
    Birke  | N-102 | Stornogebühr | 50
    Distel | N-103 | Kanne        | 600`),
  ],
  [
    'the invoice was sent twice and is one invoice',
    690,
    nord(`
    Kunde  | Nr    | Umsatz | Bemerkung
    Ahorn  | N-101 | 140    |
    Birke  | N-102 | 200    | doppelt verschickt, Post und Mail
    Distel | N-103 | 350    |`),
  ],
  [
    'there and back is a journey and no return',
    600,
    costs(`
    Lieferant | Datum      | Text                     | Kosten
    Ahorn     | 03.11.2026 | Bahnfahrt hin und zurück | 100
    Birke     | 05.11.2026 | Papier                   | 200
    Distel    | 09.11.2026 | Lampen                   | 300`),
  ],
  [
    'the tax adviser is a cost, the tax is not',
    300,
    costs(`
    Lieferant         | Datum      | Text                      | Kosten
    Kanzlei Ulme      | 03.11.2026 | Umsatzsteuer-Voranmeldung | 100
    Finanzamt         | 05.11.2026 | Umsatzsteuer Oktober      | 700
    Distel            | 09.11.2026 | Lampen                    | 200`),
    ['counts'],
  ],
  [
    'pieces from a table of their own are in the main one, too',
    900,
    {
      'Nord November 2026.xlsx': `
    == Nord
    Artikel | Stück | Umsatz | Bemerkung
    Schale  | 10    | 300    |
    Kanne   | 5     | 200    | inkl. Hausmesse (3 St.)
    Becher  | 20    | 300    |
    == Hausmesse
    Artikel | Stück | Umsatz
    Kanne   | 3     | 120
    Teller  | 4     | 100`,
    },
  ],
  [
    'done together with Kassel is not included in Kassel',
    1100,
    {
      'Paderborn November 2026.xlsx': `
    Kunde  | Nr    | Datum      | Artikel | Menge | Umsatz | Bemerkung
    Ahorn  | P-101 | 03.11.2026 | Wartung | 2     | 140    |
    Birke  | P-102 | 05.11.2026 | Prüfung | 3     | 210    | zusammen mit Kassel ausgeführt
    Distel | P-103 | 09.11.2026 | Wartung | 5     | 350    |`,
      'Kassel November 2026.xlsx': `
    Kunde  | Nr    | Datum      | Artikel | Menge | Umsatz
    Birke  | K-201 | 04.11.2026 | Prüfung | 4     | 280
    Eiche  | K-202 | 06.11.2026 | Wartung | 2     | 120`,
    },
  ],
  [
    'the order fell through',
    490,
    nord(`
    Kunde  | Nr    | Datum      | Umsatz | Bemerkung
    Ahorn  | N-101 | 03.11.2026 | 140    |
    Birke  | N-102 | 05.11.2026 | 210    | Auftrag kam leider nicht zustande
    Distel | N-103 | 09.11.2026 | 350    |`),
    ['cancelled'],
  ],
  [
    'only the next delivery was cancelled',
    700,
    nord(`
    Kunde  | Nr    | Datum      | Umsatz | Bemerkung
    Ahorn  | N-101 | 03.11.2026 | 140    |
    Birke  | N-102 | 05.11.2026 | 210    | Lieferung Dezember storniert
    Distel | N-103 | 09.11.2026 | 350    |`),
  ],
  [
    'the text of the booking gives the revenue to another region',
    700,
    nord(`
    Kunde  | Nr    | Datum      | Text                            | Umsatz
    Ahorn  | N-101 | 03.11.2026 | Wartung                         | 140
    Birke  | N-102 | 05.11.2026 | Prüfung, Umsatz steht Süd zu    | 210
    Distel | N-103 | 09.11.2026 | Reparatur                       | 350`),
    ['move'],
  ],
  [
    'the same in the export of an SAP system',
    700,
    {
      'export_nord_202611.csv': `
    BELNR      | BLDAT      | BLART | KUNNR  | NAME1  | SGTXT                       | MENGE | WRBTR | WAERS
    1800004310 | 03.11.2026 | RV    | 104200 | Ahorn  | Wartung                     | 2     | 140   | EUR
    1800004311 | 05.11.2026 | RV    | 104201 | Birke  | Prüfung, Erlös steht Süd zu | 3     | 210   | EUR
    1800004312 | 09.11.2026 | RV    | 104202 | Distel | Reparatur                   | 5     | 350   | EUR`,
    },
    ['move'],
  ],
  [
    'one cell in euros in a table in thousands',
    34800,
    {
      'Nord 2026.xlsx': `
    Angaben in T€
    Kunde  | Jul 2026 | Aug 2026 | Sep 2026 | Okt 2026 | Nov 2026
    Ahorn  | 12.1     | 13.4     | 11.9     | 12.7     | 13.1
    Birke  | 14.2     | 16.1     | 13.8     | 17.5     | 15.3
    Distel | 6.1      | 6.6      | 6.3      | 6.5      | 6400`,
    },
    ['typo'],
  ],
  [
    '30 days at 60 make 1,800 and not 18,000',
    2300,
    costs(`
    Lieferant | Datum      | Text                     | Kosten
    Ahorn     | 03.11.2026 | Lampen                   | 200
    Birke     | 05.11.2026 | Reinigung, 30 Tage à 60  | 18000
    Distel    | 09.11.2026 | Papier                   | 300`),
    ['typo'],
  ],
  [
    'amounts in francs, said in words',
    700,
    {
      'Zürich November 2026.xlsx': `
    Umsatz November 2026, Beträge in Franken
    Kunde  | Nr    | Datum      | Umsatz
    Ahorn  | Z-101 | 03.11.2026 | 140
    Birke  | Z-102 | 05.11.2026 | 210
    Distel | Z-103 | 09.11.2026 | 350`,
    },
    ['rate'],
  ],
  [
    "1'250.40 is how the Swiss write",
    1740.4,
    {
      'Zürich November 2026.xlsx': `
    Kunde  | Nr    | Datum      | Umsatz
    Ahorn  | Z-101 | 03.11.2026 | 140
    Birke  | Z-102 | 05.11.2026 | 1'250.40
    Distel | Z-103 | 09.11.2026 | 350`,
    },
    ['rate'],
  ],
  [
    'a word where the amount should be',
    500,
    {
      'Kosten IT November 2026.xlsx': `
    Konto | Bezeichnung | Kostenart | Kosten | Bemerkung
    4100  | Lizenzen    | Software  | 200    |
    4200  | Aushilfen   | Personal  | offen  | Rechnung kommt noch
    4300  | Toner       | Material  | 300    |`,
    },
    ['broken'],
  ],
  [
    'an empty net amount beside the total and the tax',
    607.98,
    {
      'nord_products_2026-11.csv': `
    sku     | title  | units | gross_sales | discounts | net_sales | vat   | total_sales
    AW-1017 | Schale | 10    | 110         | -10       | 100       | 19    | 119
    AW-1024 | Kanne  | 5     | 70          | 0         | 70        | 13.3  | 83.3
    AW-1031 | Becher | 20    | 250         | -12.02    |           | 45.22 | 283.2
    AW-1038 | Krug   | 4     | 220         | -20       | 200       | 38    | 238`,
    },
  ],
  [
    'sums that are called like product groups',
    1000,
    nord(`
    Art.-Nr. | Artikel | Menge | Umsatz
    1001     | Schale  | 10    | 300
    1002     | Kanne   | 5     | 200
    WG 10    | GESCHIRR | 15   | 500
    2001     | Vase    | 4     | 400
    2002     | Krug    | 2     | 100
    WG 20    | DEKO    | 6     | 500`),
  ],
  [
    'a price ten times as high as in the other list',
    1200,
    {
      'Nord November 2026.xlsx': `
    Artikel | Stück | Umsatz
    Schale  | 10    | 300
    Kanne   | 5     | 2000
    Becher  | 20    | 300`,
      'West November 2026.xlsx': `
    Artikel | Stück | Umsatz
    Kanne   | 3     | 120
    Schale  | 4     | 120
    Teller  | 8     | 160`,
    },
    ['typo'],
  ],
  [
    'an overview that takes its numbers from the other sheets',
    1000,
    {
      'Nord November 2026.xlsx': `
    == Übersicht
    Laden | November 2026
    Kiel  | =Kiel!B4 500
    Husum | =Husum!B4 512
    == Kiel
    Artikel | Umsatz
    Schale  | 300
    Kanne   | 200
    Summe   | 500
    == Husum
    Artikel | Umsatz
    Schale  | 400
    Vase    | 100
    Summe   | 512`,
    },
    ['sum'],
  ],
  [
    'an overview that still has the first figure of one shop',
    1012,
    {
      'Nord November 2026.xlsx': `
    == Übersicht
    Laden | Stand      | November 2026
    Kiel  | 01.12.2026 | 500
    Husum | 27.11.2026 | 430
    Summe |            | 930
    == Kiel
    Artikel | Umsatz
    Schale  | 300
    Kanne   | 120
    Krug    | 80
    == Husum
    Artikel | Umsatz
    Schale  | 400
    Vase    | 100
    Krug    | 12`,
    },
  ],
  [
    'the tax of every row in a column of its own, for small amounts',
    114.94,
    {
      'webshop_2026-11.csv': `
    Order | Product | Line Total (incl. VAT) | VAT
    W-101 | Chai    | 9.40                   | 0.61
    W-102 | Sieve   | 20.70                  | 3.31
    W-103 | Filter  | 3.90                   | 0.62
    W-104 | Teapot  | 59.00                  | 9.42
    W-105 | Set     | 40.00                  | 4.10`,
    },
  ],
  [
    'one zero too many, and only two months to compare with',
    1240,
    {
      'Kosten IT 2026.xlsx': `
    Kostenart | September | Oktober | November
    Lizenzen  | 410       | 430     | 4200
    Material  | 300       | 290     | 310
    Reisen    | 500       | 520     | 510`,
    },
    ['typo'],
  ],
  [
    'a cost another department has in its own list already',
    1300,
    {
      'Kosten IT November 2026.xlsx': `
    Kostenart | Kosten | Kommentar
    Lizenzen  | 200    |
    CAD       | 126.50 | recharged to Marketing, please count there
    Toner     | 173.50 |`,
      'Kosten Marketing November 2026.xlsx': `
    Kostenart | Kosten | Text
    Messe     | 800    |
    CAD       | 126.50 | Umlage IT`,
    },
    ['duplicate'],
  ],
  [
    'a cancellation that was a mistake',
    700,
    nord(`
    Kunde  | Nr    | Umsatz | Bemerkung
    Ahorn  | N-101 | 140    |
    Birke  | N-102 | 210    | Storno vom 13.11. war ein Versehen, Rechnung gilt
    Distel | N-103 | 350    |`),
  ],
]

export function booksOf([, , files]: Trouble): Book[] {
  const books = Object.entries(files).map(([name, text]) => draw(name, text))
  return [...books, books.some((b) => b.file.startsWith('Kosten')) ? COSTS : SALES]
}
