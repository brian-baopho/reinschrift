import { unzipSync, zipSync } from 'fflate'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readFile } from '../src/engine/read.ts'
import { bestSpelling, groupNames } from '../src/engine/names.ts'
import type { Report } from '../src/engine/close.ts'
import { gapsOf, isVague, otherwise, reach, sourcesOf, tell } from '../src/engine/story.ts'
import { de } from '../src/words/de.ts'
import { en } from '../src/words/en.ts'
import { formats } from '../src/words/format.ts'
import {
  asked,
  book,
  broken,
  causes,
  close,
  day,
  euros,
  formula,
  francs,
  parties,
  sheet,
  struck,
  units,
  type Value,
} from './desk.ts'

const HEAD = ['Rechnung', 'Datum', 'Kunde', 'Menge', 'Preis', 'Betrag']
/** Eight ordinary invoices of May 2026, 100 each, with rising numbers. */
const plain = (first = 101, customer = 'Kunde') =>
  Array.from({ length: 8 }, (_, i) => [
    `R-${first + i}`,
    day(`2026-05-${String(4 + i).padStart(2, '0')}`),
    `${customer} ${'ABCDEFGH'[i]}`,
    20,
    5,
    100,
  ])
const other = book('Umsatz Ost Mai 2026.xlsx', [HEAD, ...plain(501, 'Firma')])

describe('finding tables', () => {
  it('skips titles and notes, and reads a header in two lines', () => {
    const r = close([
      book('Umsatz Nord Mai 2026.xlsx', [
        ['Region Nord'],
        ['Stand 02.06.2026'],
        [],
        ['Rechnungs-', 'Rechnungs-', '', 'Umsatz'],
        ['nummer', 'datum', 'Kunde', 'netto EUR'],
        ['R-1', day('2026-05-04'), 'Alpha', 100],
        ['R-2', day('2026-05-05'), 'Beta', 250.5],
        [],
        ['Bei Fragen: Apparat 12'],
      ]),
      other,
    ])
    expect(units(r)).toEqual({ Nord: 350.5, Ost: 800 })
    expect(r.month).toBe('2026-05')
  })

  it('lets quantity times price prove the amount when the header says nothing', () => {
    const rows = plain().map((r) => [r[0], r[1], r[2], 12.5, r[3], r[4], r[5]])
    const r = close([
      book('Nord Mai 2026.xlsx', [['Vorgang', 'Tag', 'Wer', 'Faktor X', 'Q', 'P', 'Pos.-Netz'], ...rows]),
      other,
    ])
    expect(units(r)).toEqual({ Nord: 800, Ost: 800 })
  })

  it('finds the customers by GmbH and AG if no title says where they are', () => {
    const rows = [
      ['7001', 'Ahorn GmbH', 'Wartung', 200],
      ['7002', 'Birke AG', 'Reparatur', 300],
      ['7003', 'Ahorn GmbH', 'Wartung', 100],
      ['7004', 'Stadtwerke Distel', 'Wartung', 50],
      ['7005', 'Eibe & Co. KG', 'Umbau', 150],
    ]
    const r = close([book('Nord Mai 2026.xlsx', [['BELEGNR', 'ADRESSAT', 'LEISTUNG', 'BETRAG_NETTO'], ...rows]), other])
    expect(parties(r)).toMatchObject({ Ahorn: 300, Birke: 300, 'Stadtwerke Distel': 50, Eibe: 150 })
  })

  it('looks up in another list what an article number is called', () => {
    const r = close([
      book('Lübeck Mai 2026.xlsx', [
        ['Art.-Nr.', 'Artikel', 'Stk', 'Umsatz'],
        [5001, 'Kochtopf', 2, 80],
        [5002, 'Bratpfanne', 1, 30],
        [5003, 'Sieb', 4, 20],
        [5004, 'Kelle', 3, 12],
      ]),
      book('Jena Mai 2026.xlsx', [
        ['Art.-Nr.', 'Menge', 'Umsatz netto'],
        [5001, 1, 40],
        [5002, 3, 90],
        [5003, 1, 5],
        [5009, 1, 7],
      ]),
      // The shop calls the name a title, and nobody is called Kochtopf.
      book('Onlineshop Mai 2026.xlsx', [
        ['sku', 'title', 'units', 'net_sales'],
        ['5001', 'Kochtopf', 1, 40],
        ['5002', 'Bratpfanne', 1, 30],
        ['5003', 'Sieb', 1, 5],
        ['5004', 'Kelle', 2, 8],
      ]),
    ])
    expect(r.partner).toBe('item')
    expect(parties(r)).toEqual({ Kochtopf: 160, Bratpfanne: 150, Sieb: 30, Kelle: 20 })
  })

  it('asks about a word that ends in a dot, because it goes on', () => {
    const r = close([
      book('Nord Mai 2026.xlsx', [
        ['Kunde', 'Umsatz'],
        ['Baustoffz. Rennefeld', 900],
        ['Elektrogroßh. Tiemeier', 700],
        ['Garten Weber', 50],
      ]),
      book('Süd Mai 2026.xlsx', [
        ['Kunde', 'Umsatz'],
        ['Baustoffzentrum Rennefeld GmbH', 800],
        ['Elektrogroßhandel Tiemeier', 600],
        ['Gartenbau Weber', 500],
      ]),
    ])
    expect(
      r.questions
        .filter((q) => q.kind === 'same')
        .map((q) => [q.id, q.suggest])
        .sort(),
    ).toEqual([
      ['same:baustoffz rennefeld|baustoffzentrum rennefeld', 'yes'],
      ['same:elektrogrossh tiemeier|elektrogrosshandel tiemeier', 'yes'],
    ])
  })

  it('asks once what a short name stands for', () => {
    const books = [
      book('Nord Mai 2026.xlsx', [
        ['Kunde', 'Umsatz'],
        ['KL Perschau', 900],
        ['GB Winter', 700],
        ['Ahorn', 50],
      ]),
      book('Süd Mai 2026.xlsx', [
        ['Kunde', 'Umsatz'],
        ['Kühllogistik Perschau GmbH', 800],
        ['Kühlhaus Lunedeich GmbH', 600],
        ['Garten Becker', 500],
        ['Grundschule Birkenau', 400],
      ]),
    ]
    const same = (answers = {}) =>
      close(books, answers)
        .questions.filter((q) => q.kind === 'same' && !q.answer)
        .map((q) => q.id)
        .sort()
    // One of the two has Perschau in its name, too.
    expect(same()).toEqual([
      'same:becker garten|gb winter',
      'same:birkenau grundschule|gb winter',
      'same:kl perschau|kuehllogistik perschau',
    ])
    expect(same({ 'same:becker garten|gb winter': 'yes' })).toEqual(['same:kl perschau|kuehllogistik perschau'])
    expect(same({ 'same:becker garten|gb winter': 'no' })).toHaveLength(2)
  })

  it('counts an open question about names the way it says it does', () => {
    const books = [
      book('Nord Mai 2026.xlsx', [
        ['Kunde', 'Umsatz'],
        ['KL Perschau', 900],
        ['Kessling', 300],
        ['Ohlmersen', 200],
        ['Ahorn', 50],
      ]),
      book('Süd Mai 2026.xlsx', [
        ['Kunde', 'Umsatz'],
        ['Kühllogistik Perschau GmbH', 800],
        ['Malerbetrieb Kessling', 700],
        ['Ohlmersen Gerüstbau', 500],
        ['Ohlmersen Dachtechnik', 400],
      ]),
    ]
    const open = close(books)
    const suggested = Object.fromEntries(open.questions.map((q) => [q.id, q.suggest]))
    // "Ohlmersen" could be either of two companies, so it stays alone until somebody says which.
    expect(suggested).toEqual({
      'same:kl perschau|kuehllogistik perschau': 'yes',
      'same:kessling|kessling malerbetrieb': 'yes',
      'same:geruestbau ohlmersen|ohlmersen': 'no',
      'same:dachtechnik ohlmersen|ohlmersen': 'no',
    })
    expect(parties(open)).toEqual({
      'Kühllogistik Perschau': 1700,
      'Malerbetrieb Kessling': 1000,
      'Ohlmersen Gerüstbau': 500,
      'Ohlmersen Dachtechnik': 400,
      Ohlmersen: 200,
      Ahorn: 50,
    })
    expect(parties(open)).toEqual(parties(close(books, suggested)))
  })

  it('takes net, not gross, and proves it by the usual tax rates', () => {
    const r = close([
      book('Nord Mai 2026.xlsx', [
        ['Beleg', 'Datum', 'Kunde', 'Wert A', 'Wert B'],
        ...plain().map((x, i) => [x[0], x[1], x[2], 100 + i, Math.round((100 + i) * 119) / 100]),
      ]),
      other,
    ])
    expect(units(r).Nord).toBe(828)
  })

  it('reads months as columns, actual instead of plan, and finds last month in the same table', () => {
    const r = close([
      book('Kosten IT.xlsx', [
        ['Kostenart', 'Apr 26', '', 'Mai 26', ''],
        ['', 'Plan', 'Ist', 'Plan', 'Ist'],
        ['Lizenzen', 900, 950, 900, 1000],
        ['Hardware', 400, 380, 400, 420],
        ['Summe', 1300, 1330, 1300, 1420],
      ]),
      book('Kosten Personal.xlsx', [
        ['Kostenart', 'Apr 26', 'Mai 26'],
        ['Training', 200, 260],
        ['Recruiting', 500, 440],
      ]),
    ])
    expect(r.measure).toBe('cost')
    expect(units(r)).toEqual({ IT: 1420, Personal: 700 })
    expect(euros(r.comparable!.before)).toBe(2030)
  })

  it('reads one sheet per shop and ignores the overview that repeats them', () => {
    const shop = (n: number) => [HEAD, ...plain(n * 100)]
    const r = close([
      book('Shops Mai 2026.xlsx', [
        sheet('Übersicht', [
          ['Filiale', 'Umsatz'],
          ['Köln', 800],
          ['Bonn', 700],
          ['Gesamt', 1500],
        ]),
        sheet('Köln', shop(1)),
        sheet('Bonn', shop(2).slice(0, 8)),
      ]),
    ])
    expect(euros(r.total)).toBe(1500)
    expect(causes(r).summary).toBe(-1500)
    expect(units(r)).toEqual({ Köln: 800, Bonn: 700 })
  })
})

describe('totals inside the data', () => {
  it('drops labelled, unlabelled and nested totals', () => {
    const r = close([
      book('Nord Mai 2026.xlsx', [
        HEAD,
        ...plain().slice(0, 4),
        ['Zwischensumme', null, null, null, null, 400],
        ...plain(105).slice(0, 4),
        [null, null, null, null, null, 400],
        ['Gesamt', null, null, null, null, formula('SUM(F2:F11)', 800)],
      ]),
      other,
    ])
    expect(units(r).Nord).toBe(800)
    expect(causes(r).total).toBe(-1600)
  })

  it('recognises a pivot table with the totals on top', () => {
    const r = close([
      book('Umsatz Mai 2026.xlsx', [
        ['Region', 'Kunde', 'Umsatz'],
        ['Nord', '', 500],
        ['', 'Alpha', 300],
        ['', 'Beta', 200],
        ['Süd', '', 900],
        ['', 'Gamma', 400],
        ['', 'Delta', 350],
        ['', 'Omega', 150],
      ]),
    ])
    expect(euros(r.total)).toBe(1400)
  })

  it('does not take a customer called Gesamtschule for a total', () => {
    const r = close([
      book('Nord Mai 2026.xlsx', [
        ['Kunde', 'Umsatz'],
        ['Gesamtschule Nord', 100],
        ['Total Büro GmbH', 250],
        ['Beta', 70],
      ]),
      other,
    ])
    expect(units(r).Nord).toBe(420)
  })

  it('asks when the total of the file does not match its rows', () => {
    const r = close([book('Nord Mai 2026.xlsx', [HEAD, ...plain(), ['Summe', null, null, null, null, 845]]), other])
    expect(asked(r)).toEqual(['sum'])
    expect(r.outcomes.map(euros)).toEqual([1600, 1645])
  })
})

describe('the same booking twice', () => {
  it('keeps one of two rows with the same invoice number', () => {
    const r = close([book('Nord Mai 2026.xlsx', [HEAD, ...plain(), plain()[2]]), other])
    expect(units(r).Nord).toBe(800)
    expect(causes(r).duplicate).toBe(-100)
  })

  it('leaves two real purchases alone', () => {
    const twin = ['R-110', ...plain()[2].slice(1)]
    const r = close([book('Nord Mai 2026.xlsx', [HEAD, ...plain(), twin]), other])
    expect(units(r).Nord).toBe(900)
    expect(asked(r)).toEqual([])
  })

  it('finds a block pasted twice without invoice numbers, but asks about a single row', () => {
    const rows = plain().map((r) => r.slice(1))
    const head = HEAD.slice(1)
    expect(units(close([book('Nord Mai 2026.xlsx', [head, ...rows, ...rows.slice(2, 5)]), other])).Nord).toBe(800)
    const single = close([book('Nord Mai 2026.xlsx', [head, ...rows, rows[2]]), other])
    expect(asked(single)).toEqual(['duplicate'])
  })

  it('knows whose invoice it is when two regions list it', () => {
    const r = close([
      book('Nord Mai 2026.xlsx', [
        ['Rechnung', 'Datum', 'Kunde', 'Betrag'],
        ...plain().map((x) => [String(x[0]).replace('R', 'N'), x[1], x[2], x[5]]),
        ['R-503', day('2026-05-06'), 'Firma C', 100],
      ]),
      other,
    ])
    expect(units(r)).toEqual({ Nord: 800, Ost: 800 })
  })

  it('uses the newer of two versions, and asks if the signs contradict each other', () => {
    const rows = plain()
    const old = book('Nord_Mai_v1.xlsx', [HEAD, ...rows.slice(0, 6)], '2026-05-20T10:00:00Z')
    const fresh = book('Nord_Mai_v2.xlsx', [HEAD, ...rows], '2026-06-02T10:00:00Z')
    const r = close([old, fresh, other])
    expect(units(r).Nord).toBe(800)
    expect(causes(r).version).toBe(-600)
    const unclear = close([
      book('Nord_Mai_neu.xlsx', [HEAD, ...rows.slice(0, 6)], '2026-05-20T10:00:00Z'),
      book(
        'Nord_Mai.xlsx',
        [HEAD, ...rows.slice(0, 5), ['R-106', rows[5][1], 'Kunde F', 30, 5, 150]],
        '2026-05-20T10:00:00Z',
      ),
      other,
    ])
    expect(asked(unclear)).toEqual(['version'])
  })
})

describe('amounts', () => {
  it('reads German and English text numbers and leading minus signs behind', () => {
    const r = close([
      book('Nord Mai 2026.xlsx', [
        ['Kunde', 'Umsatz'],
        ['A', '1.234,50'],
        ['B', '200,00-'],
        ['C', '1.000'],
      ]),
      book('West May 2026.xlsx', [
        ['Customer', 'Net sales'],
        ['D', '1,234.50'],
        ['E', '(200.00)'],
        ['F', '1,000'],
      ]),
    ])
    expect(units(r)).toEqual({ Nord: 2034.5, West: 2034.5 })
    expect(euros(r.naive)).toBe(0)
  })

  it('suggests quantity times price for a slipped decimal point or swapped digits, because the quantity could be the wrong one', () => {
    const rows = plain()
    rows[1] = [...rows[1].slice(0, 5), 1000]
    rows[4] = ['R-105', day('2026-05-08'), 'Kunde E', 123, 10, 1320]
    const r = close([book('Nord Mai 2026.xlsx', [HEAD, ...rows]), other])
    expect(units(r).Nord).toBe(700 + 1230)
    expect(asked(r)).toEqual(['typo', 'typo'])
    expect(r.questions.map((q) => [q.why.written, q.why.other, q.suggest])).toEqual([
      [100000, 10000, 'other'],
      [132000, 123000, 'other'],
    ])
  })

  it('corrects a slip without a question where something else in the files proves it', () => {
    const rows = plain()
    const total = (rows as Value[][]).reduce((s, r) => s + Number(r[5]), 0)
    const slip = [...rows[1].slice(0, 5), 1000]
    // The total needs the right amount.
    const totalled = close([
      book('Nord Mai 2026.xlsx', [HEAD, ...rows.with(1, slip), ['Summe', null, null, null, null, total]]),
      other,
    ])
    expect([units(totalled).Nord, asked(totalled)]).toEqual([total, []])
    // All others are formulas, and this one was typed over.
    const typed = close([
      book('Nord Mai 2026.xlsx', [
        HEAD,
        ...rows.map((r, i) =>
          i === 1
            ? slip
            : [
                ...r.slice(0, 5),
                { value: Number(r[5]), kind: 'number' as const, look: 0, formula: `D${i + 2}*E${i + 2}` },
              ],
        ),
      ]),
      other,
    ])
    expect([units(typed).Nord, asked(typed), typed.lines.at(-1)?.entries[0].steps[0].why?.proof]).toEqual([
      total,
      [],
      'typed',
    ])
  })

  it('asks when quantity times price does not fit and nothing proves which one is wrong', () => {
    const rows = plain()
    rows[1] = [...rows[1].slice(0, 5), 137.4]
    expect(asked(close([book('Nord Mai 2026.xlsx', [HEAD, ...rows]), other]))).toEqual(['typo'])
  })

  it('lets a typed total give the slip away', () => {
    const list = [120, 340, 275, 1980, 415].map((v, i) => ['Kunde ' + 'ABCDE'[i], v])
    list[2][1] = 2750
    const r = close([book('Nord Mai 2026.xlsx', [['Kunde', 'Umsatz'], ...list, ['Summe', 3130]]), other])
    expect(units(r).Nord).toBe(3130)
  })

  it('converts the other amount at the same rate, to the cent', () => {
    const rows = plain().map((r, i) => [...r.slice(0, 4), i === 2 ? 8.46 : 5, i === 2 ? 16.92 : 100].with(3, 20))
    const r = close([
      book('Schweiz Mai 2026.xlsx', [['1 CHF = 0,99 EUR'], [...HEAD.slice(0, 5), 'Betrag CHF'], ...rows]),
      other,
    ])
    expect(asked(r)).toEqual(['typo'])
    expect(units(r).Schweiz).toBe(7 * 99 + 167.51)
  })

  it('does not mind one really large order', () => {
    const rows = [...plain(), ['R-109', day('2026-05-20'), 'Kunde Z', 4000, 5, 20000]]
    const r = close([book('Nord Mai 2026.xlsx', [HEAD, ...rows]), other])
    expect(units(r).Nord).toBe(20800)
    expect(asked(r)).toEqual([])
  })

  it('fills a broken cell from quantity and price, from the total, or asks', () => {
    const rows = plain()
    rows[3] = [...rows[3].slice(0, 5), broken()]
    expect(units(close([book('Nord Mai 2026.xlsx', [HEAD, ...rows]), other])).Nord).toBe(800)
    const list = [
      ['A', 100],
      ['B', broken('#NV')],
      ['C', 300],
    ]
    expect(units(close([book('Nord Mai 2026.xlsx', [['Kunde', 'Umsatz'], ...list, ['Summe', 650]]), other])).Nord).toBe(
      650,
    )
    const open = close([book('Nord Mai 2026.xlsx', [['Kunde', 'Umsatz'], ...list]), other])
    expect(asked(open)).toEqual(['broken'])
    expect(
      units(
        close([book('Nord Mai 2026.xlsx', [['Kunde', 'Umsatz'], ...list]), other], { [open.questions[0].id]: '250' }),
      ).Nord,
    ).toBe(650)
  })

  it('takes a missing amount the way the list is written: in thousands, with tax, in crowns', () => {
    const lists = [
      [['Umsatz in T€'], ['Kunde', 'Umsatz'], ['A', 1.2], ['B', 'folgt'], ['C', 0.35]],
      [
        ['Kunde', 'Umsatz inkl. 19 % MwSt'],
        ['A', 119],
        ['B', 'folgt'],
        ['C', 238],
      ],
      [['1 CZK = 0,04 EUR'], ['Kunde', 'Umsatz CZK'], ['A', 1000], ['B', 'folgt'], ['C', 2000]],
    ]
    const results = lists.map((rows) => {
      const books = [book('Nord Mai 2026.xlsx', rows), book('Süd Mai 2026.xlsx', [HEAD, ...plain(301, 'Firma')]), other]
      const [q] = close(books).questions
      return {
        asks: q.kind,
        unit: en(formats('en')).ask(q, close(books)).unit,
        total: units(close(books, { [q.id]: '9.5' })).Nord,
      }
    })
    expect(results).toEqual([
      { asks: 'broken', unit: 'thousand EUR', total: 11050 },
      { asks: 'broken', unit: 'EUR', total: 307.98 },
      { asks: 'broken', unit: 'CZK', total: 120.38 },
    ])
  })

  it('understands thousands, tax and foreign money', () => {
    const r = close([
      book('Nord Mai 2026.xlsx', [['Umsatz in T€'], ['Kunde', 'Umsatz'], ['A', 1.2], ['B', 0.35]]),
      book('Süd Mai 2026.xlsx', [
        ['Kunde', 'Umsatz inkl. 19 % MwSt'],
        ['A', 119],
        ['B', 238],
      ]),
      book('Schweiz Mai 2026.xlsx', [['1 CHF = 1,05 EUR'], ['Kunde', 'Umsatz CHF'], ['A', 100], ['B', 200]]),
      other,
    ])
    expect(units(r)).toEqual({ Nord: 1550, Süd: 300, Schweiz: 315, Ost: 800 })
  })

  it('asks for an exchange rate nobody wrote down', () => {
    const books = [
      book('Schweiz Mai 2026.xlsx', [
        ['Kunde', 'Umsatz'],
        ['A', francs(100)],
        ['B', francs(200)],
      ]),
      other,
    ]
    const r = close(books)
    expect(asked(r)).toEqual(['rate'])
    expect(r.unknown).toBe(true)
    expect(units(close(books, { 'rate:CHF': '1.1' })).Schweiz).toBe(330)
  })
})

describe('what counts', () => {
  const headed = [...HEAD, 'Status', 'Bemerkung']

  it('leaves out other months and cancelled bookings', () => {
    const r = close([
      book('Nord Mai 2026.xlsx', [
        headed,
        ...plain(),
        ['R-99', day('2026-04-30'), 'Kunde X', 1, 60, 60, '', ''],
        ['R-111', day('2026-05-22'), 'Kunde Y', 1, 70, 70, 'storniert', ''],
      ]),
      other,
    ])
    expect(units(r).Nord).toBe(800)
    expect(causes(r)).toMatchObject({ month: -60, cancelled: -70 })
  })

  it('puts a mistyped year right, and keeps what was written', () => {
    const rows = [
      ['R-1', '2026-05-04'],
      ['R-2', '2025-05-05'],
      ['R-3', '2026-05-06'],
    ].map(([id, date]) => [id, day(date), 'Kern', 1, 900, 900])
    const read = (answers = {}) => close([book('Nord Mai 2026.xlsx', [HEAD, ...rows]), other], answers)
    const dates = (r: Report) => r.entries.filter((e) => e.id === 'R-2').map((e) => [e.date, e.slip])
    const r = read()
    expect(asked(r)).toEqual(['month'])
    expect([dates(r), dates(read({ [r.questions[0].id]: 'out' }))]).toEqual([
      [['2026-05-05', '2025-05-05']],
      [['2025-05-05', undefined]],
    ])
    expect(sourcesOf(r).map((s) => s.slips)).toEqual([true, false])
  })

  it('does not subtract a cancelled booking twice', () => {
    const r = close([
      book('Nord Mai 2026.xlsx', [
        headed,
        ...plain(),
        ['R-111', day('2026-05-22'), 'Kunde Y', 1, 70, 70, 'storniert', ''],
        ['R-112', day('2026-05-23'), 'Kunde Y', -1, 70, -70, 'Storno', ''],
      ]),
      other,
    ])
    expect(units(r).Nord).toBe(800)
  })

  it('asks about deliveries in another month and about goods that come back', () => {
    const books = [
      book('Nord Mai 2026.xlsx', [
        headed,
        ...plain(),
        ['R-111', day('2026-05-29'), 'Kunde Y', 1, 70, 70, '', 'Lieferung 03.06.'],
        ['R-112', day('2026-05-29'), 'Kunde Z', 1, 50, 50, '', 'Ware kommt zurück'],
      ]),
      other,
    ]
    const r = close(books)
    expect(asked(r)).toEqual(['cutoff', 'returned'])
    expect(r.outcomes.map(euros).sort()).toEqual([1600, 1650, 1670, 1720])
    expect(units(close(books, { cutoff: 'delivery', returned: 'in' })).Nord).toBe(850)
  })

  it('promises no digit while an amount is missing', () => {
    const books = [
      book('Nord Mai 2026.xlsx', [
        headed,
        ...plain(),
        ['R-111', day('2026-05-22'), 'Kunde Y', undefined, undefined, 'folgt', '', ''],
      ]),
      other,
    ]
    const r = close(books)
    expect([asked(r), isVague(r), reach(r)]).toEqual([['broken'], true, undefined])
    const typed = close(books, { [r.questions[0].id]: '70' })
    expect([typed.total, otherwise(typed, typed.questions[0])]).toEqual([r.total + 7000, r.total])
  })

  it('expects goods that leave next month to count next month, and a late invoice for a closed month to count now', () => {
    const head = [...headed.slice(0, 6), 'Lieferdatum']
    const with_ = (id: string, delivered: string) =>
      close([
        book('Nord Mai 2026.xlsx', [
          head,
          ...plain().map((x) => [...x, x[1]]),
          [id, day('2026-05-29'), 'Kunde Y', 1, 70, 70, day(delivered)],
        ]),
        other,
      ])
    const [next, last] = [with_('R-111', '2026-06-03'), with_('R-111', '2026-04-28')]
    expect([next, last].map((r) => r.questions.map((q) => [q.kind, q.suggest]))).toEqual([
      [['cutoff', 'delivery']],
      [['cutoff', 'invoice']],
    ])
    expect([next, last].map((r) => units(r).Nord)).toEqual([800, 870])
  })

  it('stays quiet about harmless remarks', () => {
    const remarks = [
      'Lieferung 12.05.',
      'Express',
      'neue Adresse',
      'Rücksprache mit Einkauf',
      'Rahmenvertrag',
      '2 % Skonto',
      'für Messe im März',
      'Lieferschein fehlt noch',
    ]
    const r = close([book('Nord Mai 2026.xlsx', [headed, ...plain().map((x, i) => [...x, '', remarks[i]])]), other])
    expect(asked(r)).toEqual([])
    expect(units(r).Nord).toBe(800)
  })

  it('turns the sign of a credit note when the file shows how, and asks when it does not', () => {
    const rows = [...plain(), ['R-111', day('2026-05-22'), 'Kunde Y', 1, 70, 70, 'Gutschrift', '']]
    expect(asked(close([book('Nord Mai 2026.xlsx', [headed, ...rows]), other]))).toEqual(['sign'])
    const shown = close([
      book('Nord Mai 2026.xlsx', [
        headed,
        ...rows,
        ['R-112', day('2026-05-22'), 'Kunde W', -1, 30, -30, 'Gutschrift', ''],
      ]),
      other,
    ])
    expect(units(shown).Nord).toBe(700)
  })

  it('asks about crossed-out and hidden rows', () => {
    const rows = [...plain(), ['R-111', day('2026-05-22'), 'Kunde Y', 1, 70, struck(70), '', '']]
    expect(asked(close([book('Nord Mai 2026.xlsx', [headed, ...rows]), other]))).toEqual(['cancelled'])
    const hidden = close([
      book('Nord Mai 2026.xlsx', [sheet('Mai', [headed, ...plain()], { hiddenRows: [3, 4] })]),
      other,
    ])
    expect(asked(hidden)).toEqual(['hidden'])
    // SUBTOTAL skips what a filter hides, also if somebody has only forgotten the filter.
    const total = (text: string, sum: number) =>
      close([
        book('Nord Mai 2026.xlsx', [
          sheet('Mai', [HEAD, ...plain(), ['Summe', null, null, null, null, formula(text, sum)]], {
            hiddenRows: [3, 4],
          }),
        ]),
        other,
      ])
    expect(asked(total('SUBTOTAL(109,F2:F9)', 600))).toEqual(['hidden'])
    expect(asked(total('SUM(F2:F9)', 800))).toEqual([])
  })
})

describe('from month to month', () => {
  const april = book('Monatsbericht April 2026.xlsx', [
    ['Bericht April 2026'],
    ['Region', 'Umsatz'],
    ['Nord', 1000],
    ['Ost', 500],
    ['West', 900],
    ['Gesamt', 2400],
  ])

  it('notices a missing file and compares like with like', () => {
    const r = close([april, book('Nord Mai 2026.xlsx', [HEAD, ...plain()]), other])
    expect(r.missing).toEqual(['West'])
    expect(euros(r.comparable!.before)).toBe(1500)
    expect(euros(r.comparable!.now)).toBe(1600)
  })

  it('merges spellings, asks about the uncertain ones, and remembers the answer', () => {
    const rows = [
      ['R-1', day('2026-05-04'), 'Papierhaus Vennemann GmbH', 1, 900, 900],
      ['R-2', day('2026-05-05'), 'VENNEMANN PAPIERHAUS', 1, 800, 800],
      ['R-3', day('2026-05-06'), 'PHV Filiale Ulm', 1, 700, 700],
    ]
    const books = [book('Nord Mai 2026.xlsx', [HEAD, ...rows]), other]
    const r = close(books)
    expect(asked(r)).toEqual(['same'])
    const [sure, apart] = ['yes', 'no'].map((answer) => close(books, { [r.questions[0].id]: answer }))
    expect([r, sure, apart].map((x) => parties(x)['Papierhaus Vennemann'])).toEqual([2400, 2400, 1700])
    const june = close(
      [book('Nord Juni 2026.xlsx', [HEAD, ...rows.map((x, i) => [`R-2${i}`, day('2026-06-08'), ...x.slice(2)])])],
      {},
      { memory: sure.memory },
    )
    expect(parties(june)['Papierhaus Vennemann']).toBe(2400)
    expect(june.questions.filter((q) => !q.answer)).toEqual([])
    expect(june.missing).toEqual(['Ost'])
  })

  it('shows names without the legal form, but a weight is none', () => {
    expect(['LEUBNITZ TINTEN KG', 'Leubnitz Tinten KG'].map((n) => bestSpelling([n]))).toEqual([
      'Leubnitz Tinten',
      'Leubnitz Tinten',
    ])
    expect(bestSpelling(['Espresso Leubnitz 1 kg'])).toBe('Espresso Leubnitz 1 kg')
    expect(
      ['Logistik Haverkamp GmbH & Co. KG', 'Müßig & Partner GbR', 'Kern und Co. OHG'].map((n) => bestSpelling([n])),
    ).toEqual(['Logistik Haverkamp', 'Müßig & Partner', 'Kern'])
  })

  it('does not subtract a credit note for something last month already left out', () => {
    const head = [...HEAD, 'Bemerkung']
    const may = close(
      [
        book('Nord Mai 2026.xlsx', [
          head,
          ...plain(),
          ['R-150', day('2026-05-20'), 'Kunde Y', 1, 70, 70, 'Ware kommt zurück'],
        ]),
        other,
      ],
      { returned: 'out', cutoff: 'delivery' },
    )
    const rows = plain().map((x, i) => [`R-2${i}0`, day('2026-06-08'), ...x.slice(2), ''])
    const june = close(
      [
        book('Nord Juni 2026.xlsx', [
          head,
          ...rows,
          ['R-290', day('2026-06-09'), 'Kunde Y', -1, 70, -70, 'Gutschrift zu R-150'],
        ]),
      ],
      {},
      { memory: may.memory },
    )
    expect(euros(june.total)).toBe(800)
    expect(causes(june).credited).toBe(70)
  })

  it('moves an invoice into the next month if the delivery decides', () => {
    const head = [...HEAD, 'Bemerkung']
    const may = close(
      [
        book('Nord Mai 2026.xlsx', [
          head,
          ...plain(),
          ['R-150', day('2026-05-29'), 'Kunde Y', 1, 70, 70, 'Lieferung 03.06.'],
        ]),
        other,
      ],
      { cutoff: 'delivery' },
    )
    expect(units(may).Nord).toBe(800)
    const june = close(
      [book('Nord Juni 2026.xlsx', [head, ...plain(201).map((x) => [x[0], day('2026-06-08'), ...x.slice(2), ''])])],
      {},
      { memory: may.memory },
    )
    expect(euros(june.total)).toBe(870)
  })
})

describe('what last month knows', () => {
  it('leaves vouchers out of both months, or of none', () => {
    const files = [
      book('Kasse_Nord_November_2026.xlsx', [
        ['Artikel', 'Umsatz', 'Umsatz VM'],
        ['Schale', 300, 280],
        ['Kanne', 200, 190],
        ['Gutschein Verkauf', 50, 900],
      ]),
    ]
    const both = (answer: string) => close(files, { [close(files).questions[0].id]: answer }).comparable
    expect(asked(close(files))).toEqual(['counts'])
    expect(both('out')).toEqual({ now: 50000, before: 47000 })
    expect(both('in')).toEqual({ now: 55000, before: 137000 })
  })

  const before = (note?: string) =>
    book('Bericht April 2026.xlsx', [
      ['Region', 'Umsatz'],
      ['Nord', 700],
      ['Ost', 750],
      ['Weimar', 90],
      ...(note ? [[], [note]] : []),
    ])
  const now = [book('Nord Mai 2026.xlsx', [HEAD, ...plain()]), other]

  it('waits for the file of a region that is missing, unless the region has closed', () => {
    expect(close([...now, before()]).missing).toEqual(['Weimar'])
    const r = close([...now, before('Weimar wurde am 30.04. geschlossen.')])
    expect(r.missing).toEqual([])
    expect(r.notes.filter((n) => n.kind === 'closed').map((n) => n.why.unit)).toEqual(['Weimar'])
    expect(close([...now, before('Weimar: Mietvertrag endet am 30.04.')]).missing).toEqual([])
    expect(close([...now, before('Weimar schließt am 30.06.')]).missing).toEqual(['Weimar'])
  })

  it('asks who has sent a file without a name, if somebody is still missing', () => {
    const shop = book('orders_export_2026-05.xlsx', [
      ['Order', 'Date', 'Net amount'],
      ...[31, 29, 28].map((n, i) => [`W-${i + 1}`, day(`2026-05-1${i}`), n]),
    ])
    const last = book('Bericht April 2026.xlsx', [
      ['Region', 'Umsatz'],
      ['Nord', 700],
      ['Ost', 750],
      ['Onlineshop', 90],
      ['Messe', 4000],
    ])
    const r = close([...now, shop, last])
    expect(r.questions.map((q) => [q.id, q.suggest, q.options])).toEqual([
      ['sender:orders export', 'Onlineshop', ['Onlineshop', 'Messe', 'new']],
    ])
    expect([units(r).Onlineshop, r.missing, euros(r.comparable!.before)]).toEqual([88, ['Messe'], 1540])
    // Next month the same file comes from the same sender.
    const june = close(
      [
        book('Nord Juni 2026.xlsx', [HEAD, ...plain(201).map((x) => [x[0], day('2026-06-08'), ...x.slice(2)])]),
        book('orders_export_2026-06.xlsx', [
          ['Order', 'Date', 'Net amount'],
          ...[30, 20, 40].map((n, i) => [`W-${i + 9}`, day(`2026-06-1${i}`), n]),
        ]),
      ],
      {},
      { memory: close([...now, shop, last], { 'sender:orders export': 'Onlineshop' }).memory },
    )
    expect([units(june).Onlineshop, june.questions.map((q) => [q.kind, q.by])]).toEqual([90, [['sender', 'memory']]])
  })

  it('knows the short names of last month', () => {
    const r = close([
      ...now,
      book('Bericht April 2026.xlsx', [
        ['Region', 'Umsatz'],
        ['ND', 700],
        ['OT', 750],
        ['WE', 90],
      ]),
    ])
    expect([r.units.map((u) => [u.name, euros(u.before)]), r.missing]).toEqual([
      [
        ['Nord', 700],
        ['Ost', 750],
      ],
      ['WE'],
    ])
  })

  it('asks about a list in thousands that does not say so, even without last month', () => {
    const list = (unit: string, k: number) =>
      book(`Kosten ${unit} Mai 2026.xlsx`, [
        ['Kostenart', 'Kosten'],
        ...['Löhne', 'Miete', 'Energie', 'Reisen', 'Material'].map((kind, i) => [kind, k * (90 - 17 * i)]),
      ])
    const r = close([list('Montage', 1000.35), list('Einkauf', 870.15), list('Vertrieb', 0.9)])
    expect(r.questions.map((q) => [q.id, q.suggest])).toEqual([['scale:vertrieb', '1000']])
    expect(
      euros(
        close([list('Montage', 1000.35), list('Einkauf', 870.15), list('Vertrieb', 0.9)], {
          'scale:vertrieb': '1',
        }).units.find((u) => u.name === 'Vertrieb')!.now,
      ),
    ).toBe(252)
  })

  it('compares what last month was split by', () => {
    const costs = (unit: string, k: number) =>
      book(`Kosten ${unit} Mai 2026.xlsx`, [
        ['Datum', 'Lieferant', 'Kostenart', 'Kosten'],
        ...['Reisen', 'Material', 'Miete'].map((kind, i) => [
          day(`2026-05-0${4 + i}`),
          `Firma ${unit} ${i}`,
          kind,
          100 * k + i,
        ]),
      ])
    const report = book('Kostenbericht April 2026.xlsx', [
      ['Bereich', 'Kostenart', 'Kosten'],
      ...['IT', 'Personal'].flatMap((unit) => ['Reisen', 'Material', 'Miete'].map((kind, i) => [unit, kind, 90 + i])),
    ])
    const r = close([costs('IT', 1), costs('Personal', 2), report])
    expect(r.partner).toBe('group')
    expect(parties(r)).toEqual({ Miete: 304, Material: 302, Reisen: 300 })
  })
})

describe('notes', () => {
  const rows = (remark: string) => [
    ['Datum', 'Kunde', 'Umsatz', 'Notiz'],
    [day('2026-11-03'), 'Adler', 100, ''],
    [day('2026-11-05'), 'Biber', 200, remark],
    [day('2026-11-09'), 'Dachs', 300, ''],
  ]
  it('does not mistake a denial for the thing itself', () => {
    for (const quiet of [
      'nicht storniert',
      'keine Retoure',
      'Storno zurückgenommen',
      'Storno zurückgenommen, Rechnung bleibt so',
      'not cancelled',
      'no credit note needed',
    ])
      expect(asked(close([book('Umsatz_Nord_November_2026.xlsx', rows(quiet))])), quiet).toEqual([])
    for (const loud of ['Kunde nicht da, Ware retour', 'storniert, nicht berechnen'])
      expect(
        asked(close([book('Umsatz_Nord_November_2026.xlsx', rows(loud))])).length +
          close([book('Umsatz_Nord_November_2026.xlsx', rows(loud))]).lines.length,
        loud,
      ).toBeGreaterThan(0)
  })
  it('reads a comment that is pinned to a cell like a note beside it', () => {
    const report = close([
      book('Umsatz_Nord_November_2026.xlsx', [
        sheet('Tabelle1', rows(''), { comments: [[2, 2, 'Ware kommt zurück']] }),
      ]),
    ])
    expect(asked(report)).toEqual(['returned'])
  })
  it('takes a reading of the language model as a reason to ask, not to decide', () => {
    const files = [book('Umsatz_Nord_November_2026.xlsx', rows('Der Laster steht wieder bei uns'))]
    expect(asked(close(files))).toEqual([])
    const report = close(files, {}, { hints: { notes: { 'der laster steht wieder bei uns': { signal: 'returned' } } } })
    expect(report.questions.map((q) => [q.kind, q.from, q.by])).toEqual([['returned', 'model', undefined]])
    expect(report.outcomes.sort()).toEqual([40000, 60000])
  })
})

describe('the last word', () => {
  const cell = (file: string, at: string) => `cell:${file}|Tabelle1|${at}`
  const nord = 'Nord Mai 2026.xlsx'
  const summed = book(nord, [HEAD, ...plain(), ['', '', 'Summe', '', '', 800]])

  it('takes out any amount and puts it back, whatever the rules say', () => {
    const r = close([summed, other], { [cell(nord, 'F2')]: 'out', [cell(nord, 'F10')]: 'in' })
    expect(units(r)).toEqual({ Nord: 1500, Ost: 800 })
    expect(causes(r)).toEqual({ hand: -100 })
    expect(r.questions.map((q) => [q.kind, q.by])).toEqual([
      ['hand', 'you'],
      ['hand', 'you'],
    ])
  })

  it('takes out a whole file, or counts the version the rules leave out', () => {
    const old = book('Nord Mai 2026 alt.xlsx', [HEAD, ...plain().slice(0, 7)], '2026-06-01')
    const files = [book(nord, [HEAD, ...plain()], '2026-06-03'), old, other]
    expect(units(close(files))).toEqual({ Nord: 800, Ost: 800 })
    expect(units(close(files, { 'file:Nord Mai 2026 alt.xlsx|Tabelle1': 'in' }))).toEqual({ Nord: 1500, Ost: 800 })
    expect(units(close(files, { [cell('Nord Mai 2026 alt.xlsx', 'F3')]: 'in' }))).toEqual({ Nord: 900, Ost: 800 })
    expect(units(close(files, { [`file:${nord}|Tabelle1`]: 'out' }))).toEqual({ Ost: 800 })
  })

  it('does not change what the rules say about the other rows', () => {
    // Last month's report knows what the region usually sells, and a summary repeats every region.
    const april = book('Monatsbericht April 2026.xlsx', [
      ['Region', 'Umsatz'],
      ['Nord', 810],
      ['Ost', 790],
      ['Gesamt', 1600],
    ])
    const summary = book('Übersicht Mai 2026.xlsx', [
      ['Region', 'Umsatz'],
      ['Nord', 800],
      ['Ost', 800],
    ])
    const old = book('Nord Mai 2026 alt.xlsx', [HEAD, ...plain().slice(0, 7)], '2026-06-01')
    const files = [
      april,
      book(nord, [HEAD, ...plain(), ['', '', 'Summe', '', '', 800]], '2026-06-03'),
      old,
      other,
      summary,
    ]
    expect(units(close(files))).toEqual({ Nord: 800, Ost: 800 })
    for (const [key, more] of [
      [cell(nord, 'F10'), 800],
      [cell('Nord Mai 2026 alt.xlsx', 'F3'), 100],
    ] as const) {
      const r = close(files, { [key]: 'in' })
      expect([units(r), asked(r)]).toEqual([{ Nord: 800 + more, Ost: 800 }, ['hand']])
    }
  })

  it('does not ask which of two amounts counts when one of them is out', () => {
    const twice = [...plain(), ['R-104', day('2026-05-07'), 'Kunde D', 20, 5.5, 110]]
    const files = [book(nord, [HEAD, ...twice]), other]
    expect(asked(close(files))).toEqual(['amounts'])
    const r = close(files, { [cell(nord, 'F10')]: 'out' })
    expect([asked(r), units(r).Nord]).toEqual([['hand'], 800])
  })

  it('leaves nothing to ask about an amount that is out, and does not carry it into the next month', () => {
    const books = [
      book(nord, [
        [...HEAD, 'Bemerkung'],
        ...plain(),
        ['R-111', day('2026-05-29'), 'Kunde Z', 1, 50, 50, 'Ware kommt zurück'],
      ]),
      other,
    ]
    expect(asked(close(books))).toEqual(['returned'])
    const r = close(books, { [cell(nord, 'F10')]: 'out' })
    expect([asked(r), r.outcomes.map(euros)]).toEqual([['hand'], [1600]])
    expect(Object.keys(r.memory.answers)).toEqual([])
  })

  it('asks first what can move the most money', () => {
    const rows = [
      ...plain(),
      ['R-111', day('2026-05-29'), 'Kunde Z', 1, 50, 50, 'Ware kommt zurück'],
      ['R-112', day('2026-05-29'), 'Kunde Y', 1, 90, 90, 'Lieferung 03.06.'],
    ]
    const r = close([book(nord, [[...HEAD, 'Bemerkung'], ...rows]), other])
    expect(asked(r)).toEqual(['cutoff', 'returned'])
  })
})

describe('product groups', () => {
  it('are one group with and without the number in front', () => {
    const name = groupNames(['20 STIFTE', 'Stifte', '10 HEFTE', 'Hefte', '6310 Miete'])
    expect(['20 STIFTE', 'Stifte', '10 HEFTE', '6310 Miete'].map(name)).toEqual([
      'Stifte',
      'Stifte',
      'Hefte',
      '6310 Miete',
    ])
  })
})

describe('kinds of cost', () => {
  const plant = book('Kosten_Werk_Linz_2026.xlsx', [
    ['Konto', 'Kostenart', 'Gruppe', 'Okt', '', 'Nov', ''],
    ['', '', '', 'Plan', 'Ist', 'Plan', 'Ist'],
    [4101, 'Strom', 'Energie', 300, 310, 300, 320],
    [4102, 'Erdgas', 'Energie', 200, 190, 200, 210],
    ['*', 'Energie', '', 500, 500, 500, 530],
    [4201, 'Maschinen', 'Instandhaltung', 150, 160, 150, 140],
    [4202, 'Gebäude', 'Instandhaltung', 100, 90, 100, 120],
    ['*', 'Instandhaltung', '', 250, 250, 250, 260],
  ])
  const office = book('Kosten Zentrale November 2026.xlsx', [
    ['Datum', 'Lieferant', 'Kategorie', 'Kosten'],
    [day('2026-11-03'), 'Ahorn', 'Energie', 80],
    [day('2026-11-04'), 'Birke', 'Reisen', 40],
    [day('2026-11-09'), 'Eiche', 'Reisen', 30],
  ])
  const october = book('Kostenbericht Oktober 2026.xlsx', [
    sheet('Bereiche', [
      ['Bereich', 'Kosten'],
      ['Werk Linz', 750],
      ['Zentrale', 160],
    ]),
    sheet('Arten', [
      ['Kategorie', 'Kosten'],
      ['Energie', 585],
      ['Instandhaltung', 250],
      ['Reisen', 75],
    ]),
  ])

  it('takes the group and not the account or its name, and follows the report of last month', () => {
    const r = close([plant, office, october])
    expect(euros(r.total)).toBe(940)
    expect(r.partner).toBe('group')
    expect(parties(r)).toEqual({ Energie: 610, Instandhaltung: 260, Reisen: 70 })
  })
})

describe('a column called type', () => {
  const costs = (kinds: string[]) =>
    close([
      book('Kosten IT Mai 2026.xlsx', [
        ['Datum', 'Beleg', 'Lieferant', 'Typ', 'Kosten'],
        ...kinds.map((kind, i) => [day(`2026-05-0${4 + i}`), `K-${101 + i}`, `Firma ${'ABCDEF'[i]}`, kind, 100 + i]),
      ]),
    ])

  it('holds kinds of cost or kinds of documents', () => {
    expect(costs(['Hardware', 'Lizenzen', 'Reisen', 'Hardware']).entries.map((e) => e.group)).toEqual([
      'Hardware',
      'Lizenzen',
      'Reisen',
      'Hardware',
    ])
    expect(costs(['Rechnung', 'Gutschrift', 'Rechnung', 'Storno']).entries.map((e) => e.status)).toEqual([
      'Rechnung',
      'Gutschrift',
      'Rechnung',
      'Storno',
    ])
  })
})

describe('names that every office writes in its own words', () => {
  const october = book('Kostenbericht_Oktober_2026.xlsx', [
    ['Bereich', 'Kostenart', 'Betrag'],
    ['Linz', 'Personal', 1000],
    ['Linz', 'Energie', 300],
    ['Dayton', 'Personal', 900],
    ['Dayton', 'Energie', 200],
  ])
  const linz = (month: string, rows: Value[][]) =>
    book(`Kosten_Linz_${month}_2026.xlsx`, [['Kostenart', 'Betrag'], ...rows])
  const files = [
    october,
    linz('November', [
      ['Löhne', 700],
      ['Gehälter', 350],
      ['Strom', 310],
    ]),
    book('Costs_Dayton_November_2026.xlsx', [
      ['Cost type', 'Amount'],
      ['Payroll', 910],
      ['Utilities', 220],
    ]),
  ]
  const names = {
    loehne: 'Personal',
    gehaelter: 'Personal',
    payroll: 'Personal',
    strom: 'Energie',
    utilities: 'Energie',
  }
  it('are not compared as long as nobody has sorted them', () => {
    const report = close(files)
    expect([report.total, asked(report), report.detailed, tell(report).mover]).toEqual([249000, [], false, undefined])
  })
  it('are one question for the whole list, and single names can stay apart', () => {
    const open = close(files, {}, { hints: { names } })
    expect(
      open.questions.map((q) => [q.kind, q.from, q.groups!.map((g) => [g.name, g.members.map((m) => m.name)])]),
    ).toEqual([
      [
        'names',
        'model',
        [
          ['Personal', ['Löhne', 'Gehälter', 'Payroll']],
          ['Energie', ['Strom', 'Utilities']],
        ],
      ],
    ])
    const report = close(files, { names: 'yes' }, { hints: { names } })
    expect(parties(report)).toEqual({ Personal: 1960, Energie: 530 })
    // Until somebody has looked at the list, the report counts as it suggests, and says so.
    expect(parties(open)).toEqual(parties(report))
    expect([tell(report).mover?.party.name, tell(report).mover?.change]).toEqual(['Personal', 6000])
    expect(parties(close(files, { names: 'yes', 'apart:utilities': 'yes' }, { hints: { names } }))).toEqual({
      Personal: 1960,
      Energie: 310,
      Utilities: 220,
    })
    expect(parties(close(files, { names: 'yes', 'apart:strom': 'personal' }, { hints: { names } }))).toEqual({
      Personal: 2270,
      Energie: 220,
    })
    expect(parties(close(files, { names: 'no' }, { hints: { names } }))).toEqual({
      Payroll: 910,
      Löhne: 700,
      Gehälter: 350,
      Strom: 310,
      Utilities: 220,
    })
  })
  it('are known the month after, by the name of the report', () => {
    const { memory } = close(files, { names: 'yes' }, { hints: { names } })
    const next = close(
      [
        linz('Dezember', [
          ['Löhne', 720],
          ['Gehälter', 350],
          ['Strom', 330],
        ]),
      ],
      {},
      { memory },
    )
    expect([parties(next), asked(next)]).toEqual([{ Personal: 1070, Energie: 330 }, []])
  })
  it('never join two sizes, but know that 3 dl are 300 ml', () => {
    const month = (name: string, rows: Value[][]) =>
      book(`Umsatz_${name}_November_2026.xlsx`, [['Artikel', 'Umsatz'], ...rows])
    const shops = [
      month('Ulm', [
        ['Krug 1,2 l', 100],
        ['Becher 300 ml', 50],
      ]),
      month('Bonn', [['Becher 300 ml', 5]]),
      month('Basel', [
        ['Teekrug 10 dl', 80],
        ['Becher 3 dl', 40],
      ]),
    ]
    const report = close(shops, { names: 'yes' }, { hints: { names: { '1000ml teekrug': 'Krug 1,2 l' } } })
    expect([parties(report), asked(report)]).toEqual([
      { 'Krug 1,2 l': 100, 'Becher 300 ml': 95, 'Teekrug 10 dl': 80 },
      [],
    ])
  })
  it('that a system has cut off belong to the one name that goes on', () => {
    const list = (name: string, customers: string[]) =>
      book(`Umsatz_${name}_November_2026.xlsx`, [['Kunde', 'Umsatz'], ...customers.map((c, i) => [c, 100 + i])])
    const old = list('Magdeburg', ['Adler', 'Biber GmbH', 'Dachs & Sohn', 'Fuchs', 'Wohnbaugenossenschaft Ellern'])
    expect(
      parties(close([old, list('Kassel', ['Wohnbaugenossenschaft Ellerngrund eG'])]))[
        'Wohnbaugenossenschaft Ellerngrund'
      ],
    ).toBe(204)
    // Two names go on like this, so nobody can tell.
    expect(
      Object.keys(
        parties(
          close([old, list('Kassel', ['Wohnbaugenossenschaft Ellerngrund eG', 'Wohnbaugenossenschaft Ellernried eG'])]),
        ),
      ),
    ).toHaveLength(7)
  })
})

describe('a title nobody knows', () => {
  const costs = (name: string, title: string, big: number) =>
    book(`Kosten ${name} Januar 2027.xlsx`, [
      ['Datum', title, 'Betrag EUR'],
      [day('2027-01-10'), 'Personal', big],
      [day('2027-01-11'), 'Miete', 200],
      [day('2027-01-12'), 'IT', 50],
      [day('2027-01-13'), 'Energie', 40],
    ])
  const last = book('Kostenbericht Dezember 2026.xlsx', [
    ['Kostenbericht Dezember 2026'],
    ['Standort', 'Kostenart', 'Kosten'],
    ...['Hamburg', 'Lyon'].flatMap((name) => [
      [name, 'Personal', 250],
      [name, 'Miete', 200],
    ]),
  ])
  const hamburg = costs('Hamburg', 'Kostenart', 300)

  it('is the kind of cost if the other files name kinds of cost', () => {
    const r = close([hamburg, costs('Lyon', 'Type de coût', 310), last])
    expect(r.partner).toBe('group')
    expect(parties(r)).toEqual({ Personal: 610, Miete: 400, IT: 100, Energie: 80 })
    expect(gapsOf(r).map((g) => g.kind)).not.toContain('nameless')
  })

  it.each(['Type', 'Nature', 'Rodzaj'])('may be %s', (title) => {
    const r = close([hamburg, costs('Lyon', title, 310), last])
    expect(parties(r)).toEqual({ Personal: 610, Miete: 400, IT: 100, Energie: 80 })
  })

  it('also counts where most files have such a title', () => {
    const lille = costs('Lille', 'Nature', 320)
    const r = close([hamburg, costs('Lyon', 'Type de coût', 310), lille, last])
    expect(r.partner).toBe('group')
    expect(parties(r)).toEqual({ Personal: 930, Miete: 600, IT: 150, Energie: 120 })
  })

  it('stays a customer if the other files name customers', () => {
    const sales = (name: string, title: string, big: number) =>
      book(`Umsatz ${name} Januar 2027.xlsx`, [
        ['Datum', title, 'Umsatz EUR'],
        [day('2027-01-10'), 'Adler', big],
        [day('2027-01-11'), 'Biber', 200],
      ])
    const r = close([sales('Nord', 'Kunde', 300), sales('Lyon', 'Acheteur', 310)])
    expect(r.partner).toBe('customer')
    expect(parties(r)).toEqual({ Adler: 610, Biber: 400 })
  })

  it('says how much money has no name, and does not call it a drop', () => {
    const lyon = book('Kosten Lyon Januar 2027.xlsx', [
      ['Datum', 'Kostenart', 'Betrag EUR'],
      [day('2027-01-10'), 'Personal', 120],
      [day('2027-01-11'), '#NV', 310],
      [day('2027-01-12'), '#NV', 95],
    ])
    const r = close([hamburg, lyon, last])
    expect(euros(r.total)).toBe(1115)
    expect(tell(r).mover).toBeUndefined()
    const gap = gapsOf(r).find((g) => g.kind === 'nameless')!
    expect(en(formats('en')).gaps.text(gap, r)).toBe(
      'Two rows for €405.00 together name no cost type. They are in the total, but the report cannot compare single cost types.',
    )
    expect(de(formats('de')).gaps.text(gap, r)).toContain('ohne Kostenart in den Dateien')
  })
})

describe('files from elsewhere', () => {
  const file = (...rows: Value[][]) =>
    book('Umsatz Nord Mai 2026.xlsx', [['Rechnung', 'Datum', 'Kunde', 'Betrag'], ...rows])
  const four = [120.5, 83, 41.25, 99.1].map((n, i) => [`R-${i + 1}`, day(`2026-05-0${i + 4}`), `Kunde ${'ABCD'[i]}`, n])

  it.each(['Totaal', 'Somme', 'Razem'])('sees the total under a word it does not know: %s', (word) => {
    expect(euros(close([file(...four, [word, null, null, 343.85])]).total)).toBe(343.85)
  })

  it('does not count the tax below the total', () => {
    const below: Value[][] = [
      [null, null, 'Netto', 343.85],
      [null, null, '19 % MwSt.', 65.33],
      [null, null, 'Brutto', 409.18],
    ]
    expect(euros(close([file(...four, ...below)]).total)).toBe(343.85)
  })

  it('does not count last month and the difference to it, with no total in between', () => {
    const below: Value[][] = [
      [null, null, 'Vormonat', 300],
      [null, null, 'Abweichung', 43.85],
    ]
    expect(euros(close([file(...four, [], ...below)]).total)).toBe(343.85)
  })

  it('multiplies quantity and price where nobody wrote down the amount', () => {
    const sold = (title: string) =>
      book('Umsatz Nord Mai 2026.xlsx', [
        ['Datum', 'Kunde', 'Menge', title],
        [day('2026-05-04'), 'Adler GmbH', 3, 2.5],
        [day('2026-05-05'), 'Biber KG', 4, 5],
        [day('2026-05-06'), 'Dachs AG', 6, 7],
        ['Summe', null, 13, null],
      ])
    const file = sold('Preis')
    // The page closes the same month again after every answer.
    for (let i = 0; i < 2; i++) expect([euros(close([file]).total), close([file]).questions]).toEqual([69.5, []])
    // What a price for a hundred pieces makes is not for the app to guess.
    expect(close([sold('Preis je 100')]).questions.map((q) => q.kind)).toEqual(['column'])
  })

  it('does not take payments off the sales', () => {
    const rows = four.map((r) => [...r, 'Rechnung'])
    const list: Value[][] = [
      ['Rechnung', 'Datum', 'Kunde', 'Betrag', 'Art'],
      ...rows,
      ['Z-1', day('2026-05-20'), 'Kunde A', -120.5, 'Zahlung'],
    ]
    const r = close([book('Umsatz Nord Mai 2026.xlsx', list)])
    expect([euros(r.total), r.questions.map((q) => q.why.topic)]).toEqual([343.85, ['payment']])
  })

  it('reports the later month of an export with two', () => {
    const april = four.map(([id, , name, n], i) => [`Q-${id}`, day(`2026-04-0${i + 4}`), name, Number(n) + 7])
    const r = close([book('Export Nord.xlsx', [['Rechnung', 'Datum', 'Kunde', 'Betrag'], ...april, ...four])])
    expect([r.month, euros(r.total)]).toEqual(['2026-05', 343.85])
  })

  it('does not take empty weeks for quantity times price', () => {
    const weeks = [100, 107, 114].map((n, i) => [`Kunde ${'ABC'[i]}`, n, 0, 0])
    expect(
      euros(close([book('Umsatz Nord Mai 2026.xlsx', [['Kunde', 'KW 19', 'KW 20', 'KW 21'], ...weeks])]).total),
    ).toBe(321)
  })

  it('reads lines that end the way old Macs end them', () => {
    const text = 'Rechnung;Datum;Kunde;Betrag\rR-1;04.05.2026;Adler;100,50\rR-2;05.05.2026;Biber;20,00'
    expect(euros(close([readFile('Umsatz Nord Mai 2026.csv', new TextEncoder().encode(text))]).total)).toBe(120.5)
  })

  it('refuses a workbook that ends in the middle, because half of the rows give a wrong total', () => {
    const whole = unzipSync(
      readFileSync('samples/2026-11/' + readdirSync('samples/2026-11').find((f) => /xlsx$/.test(f))),
    )
    const [name] = Object.keys(whole).filter((f) => /sheet1\.xml$/.test(f))
    expect(readFile('a.xlsx', zipSync(whole)).sheets[0].rows.length).toBeGreaterThan(5)
    whole[name] = whole[name].slice(0, whole[name].length / 2)
    expect(() => readFile('a.xlsx', zipSync(whole))).toThrow()
  })
})
