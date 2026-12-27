// Makes up a month: clean bookings first, then files in the habits of different people, with mistakes
// planted on the way. Because the truth is known, hundreds of such months can be checked.

import { day, francs, sheet, type Value } from './desk.ts'
import type { Book, Cell } from '../src/engine/types.ts'

export interface Made {
  books: Book[]
  /** What the report must say, in euros. */
  total: number
  units: Record<string, number>
  planted: string[]
  /** What a person would answer who knows the truth. */
  know: (question: {
    kind: string
    id: string
    entries: { key: string }[]
    why: Record<string, string | number>
  }) => string
}

interface Row {
  id: string
  date: string
  party: string
  group: string
  quantity: number
  price: number
  amount: number
  remark: string
  status: string
  counts: boolean
}

const round = (n: number) => (Math.sign(n) * Math.round(Number((Math.abs(n) * 100).toPrecision(13)))) / 100
const de = (n: number, trailing: boolean) => {
  const t = Math.abs(n).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return n < 0 ? (trailing ? t + '-' : '-' + t) : t
}
const en = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function makeMonth(seed: number): Made {
  let s = seed * 7919 + 13
  const roll = () => (s = (s * 48271) % 2147483647) / 2147483647
  const pick = <T>(list: T[]): T => list[Math.floor(roll() * list.length)]
  const chance = (p: number) => roll() < p
  const month = `2026-${String(1 + Math.floor(roll() * 11)).padStart(2, '0')}`
  const inMonth = () => `${month}-${String(1 + Math.floor(roll() * 27)).padStart(2, '0')}`
  const [y, m] = month.split('-').map(Number)
  const other = (by: number, d: number) => new Date(Date.UTC(y, m - 1 + by, d)).toISOString().slice(0, 10)
  const german = 'Januar Februar März April Mai Juni Juli August September Oktober November Dezember'.split(' ')[m - 1]
  const english = 'January February March April May June July August September October November December'.split(' ')[
    m - 1
  ]

  const names = pick([
    ['Nord', 'Ost', 'Süd', 'West', 'Mitte'],
    ['Köln', 'Bonn', 'Trier', 'Mainz', 'Worms'],
    ['North', 'East', 'South', 'West', 'Central'],
  ])
  const count = 3 + Math.floor(roll() * 3)
  const customers = [
    'Altmann',
    'Behrens',
    'Cordes',
    'Dorfner',
    'Eberling',
    'Fassbender',
    'Gerlach',
    'Hollmann',
    'Isenberg',
    'Jansen',
    'Kersting',
    'Lohmeyer',
    'Mattern',
    'Niehaus',
    'Oppermann',
  ].map((n) =>
    `${n} ${pick(['Technik', 'Handel', 'Bau', 'Logistik', 'Service'])} ${pick(['GmbH', 'KG', 'AG', ''])}`.trim(),
  )
  const books: Book[] = []
  const planted: string[] = []
  const units: Record<string, number> = {}
  const truth = new Map<string, string>()
  const policy: Record<string, string> = {}

  for (let u = 0; u < count; u++) {
    const unit = names[u]
    const isGerman = chance(0.65)
    const prefix = pick(['RE-', 'R', '4', 'INV', `${unit.slice(0, 1)}-`]) + u
    const layout = chance(0.7) ? 'invoices' : 'customers'
    const priced = layout === 'invoices' && chance(0.6)
    const hasStatus = chance(0.4)
    const hasRemark = chance(0.7)
    const note = (kind: string) => void planted.push(`${kind}@${unit}`)

    // ---- the truth
    let rows: Row[] = []
    const n = layout === 'invoices' ? 12 + Math.floor(roll() * 50) : 6 + Math.floor(roll() * 9)
    for (let i = 0; i < n; i++) {
      const [quantity, price] = [
        pick([1, 2, 5, 10, 12, 20, 25, 40]) * pick([1, 3, 10]),
        round(pick([1.45, 3.9, 7.25, 12.5, 19.99, 48, 129]) * (0.8 + roll() * 0.5)),
      ]
      rows.push({
        id: '',
        date: inMonth(),
        party: layout === 'customers' ? customers[i] : pick(customers),
        group: pick(['Hardware', 'Zubehör', 'Wartung', 'Schulung']),
        quantity,
        price,
        amount: round(quantity * price),
        remark:
          hasRemark && chance(0.2)
            ? pick([
                'Express',
                'Teillieferung',
                'neue Adresse',
                'Rahmenvertrag',
                'per Spedition',
                'partial delivery',
                'call before delivery',
              ])
            : '',
        status: hasStatus ? pick(['offen', 'bezahlt', 'gebucht']) : '',
        counts: true,
      })
    }
    rows.sort((a, b) => (a.date < b.date ? -1 : 1))
    if (layout === 'invoices' && chance(0.3)) {
      const quantity = -Math.ceil(roll() * 5)
      rows.push({
        ...rows[2],
        quantity,
        amount: round(quantity * rows[2].price),
        remark: hasRemark ? 'Gutschrift' : '',
        status: hasStatus ? 'Gutschrift' : '',
      })
    }
    rows.forEach((r, i) => (r.id = `${prefix}${1000 + i}`))

    // ---- what goes wrong
    const typed = new Map<Row, number>()
    if (layout === 'invoices') {
      if (chance(0.25)) {
        rows.splice(3 + Math.floor(roll() * 5), 0, { ...rows[1], counts: false })
        note('duplicate')
      }
      if (chance(0.25)) {
        rows.unshift({ ...rows[0], id: `${prefix}0999`, date: other(-1, 24), counts: false, amount: rows[0].amount })
        note('month')
      }
      if (priced && chance(0.3)) {
        const r = pick(rows.filter((x) => x.counts && x.amount > 0))
        typed.set(r, round(r.amount * pick([10, 100, 0.1])))
        if (Math.abs(typed.get(r)! / r.amount - 0.1) < 0.09) typed.set(r, r.amount / 10)
        note('typo')
      }
      if (hasStatus && chance(0.3)) {
        const r = {
          ...pick(rows),
          id: `${prefix}2001`,
          status: 'storniert',
          counts: false,
          amount: 321.5,
          quantity: 1,
          price: 321.5,
          party: 'Quandt Metall',
        }
        rows.push(r)
        note('cancelled')
      }
      if (hasRemark && chance(0.25)) {
        const answer = pick(['invoice', 'delivery'])
        policy.cutoff ??= answer
        const next = other(1, 4)
        rows.push({
          ...rows[4],
          id: `${prefix}2002`,
          date: other(0, 28),
          remark: `Lieferung ${next.slice(8)}.${next.slice(5, 7)}.`,
          status: '',
          amount: 555.55,
          quantity: 1,
          price: 555.55,
          counts: policy.cutoff === 'invoice',
        })
        note('cutoff')
      }
      if (hasRemark && chance(0.2)) {
        policy.returned ??= pick(['in', 'out'])
        rows.push({
          ...rows[5],
          id: `${prefix}2003`,
          date: other(0, 27),
          remark: pick(['Ware kommt zurück', 'goods returned, credit note follows', 'Retoure']),
          status: '',
          amount: 777.7,
          quantity: 1,
          price: 777.7,
          counts: policy.returned === 'in',
        })
        note('returned')
      }
    }
    const rate = chance(0.15) ? round(0.9 + roll() * 0.2) : undefined
    const scale = layout === 'customers' && !rate && chance(0.25) ? 1000 : 1
    const euros = (r: Row) => round(r.amount * (rate ?? 1))
    units[unit] = round(rows.filter((r) => r.counts).reduce((t, r) => t + euros(r), 0))

    // ---- how this person writes it down
    const head = isGerman
      ? {
          id: pick(['Rechnung', 'Re-Nr.', 'Belegnr.', 'Rechnungsnummer']),
          date: pick(['Datum', 'Rechnungsdatum', 'Belegdatum']),
          party: pick(['Kunde', 'Kundenname', 'Debitor']),
          group: pick(['Warengruppe', 'Kategorie', 'Artikel']),
          quantity: pick(['Menge', 'Anzahl', 'Stück']),
          price: pick(['Preis', 'Einzelpreis', 'EP']),
          amount: pick(['Betrag', 'Umsatz', 'Netto', 'Umsatz netto', 'Nettobetrag']),
          remark: pick(['Bemerkung', 'Notiz', 'Kommentar', 'Info']),
          status: 'Status',
        }
      : {
          id: pick(['Invoice', 'Invoice no.', 'Document']),
          date: pick(['Date', 'Invoice date']),
          party: pick(['Customer', 'Client', 'Account']),
          group: pick(['Category', 'Product', 'Item']),
          quantity: pick(['Qty', 'Quantity', 'Units']),
          price: pick(['Price', 'Unit price']),
          amount: pick(['Amount', 'Net sales', 'Revenue', 'Net amount']),
          remark: pick(['Remarks', 'Comment', 'Notes']),
          status: 'Status',
        }
    const style = pick(['number', 'number', 'number', 'text', 'text'])
    const dates = pick(['real', 'real', 'dotted', 'us', 'iso'])
    const trailing = chance(0.3)
    if (style === 'text') note('text')
    if (rate) note('currency')
    if (scale > 1) note('scale')
    const money = (v: number): Value => {
      const x = v / scale
      if (style === 'text' && scale === 1) return isGerman ? de(x, trailing) : en(x)
      return rate && chance(0.5) ? francs(x) : x
    }
    const date = (iso: string): Value =>
      dates === 'real'
        ? day(iso)
        : dates === 'dotted'
          ? iso.split('-').reverse().join('.')
          : dates === 'us'
            ? `${iso.slice(5, 7)}/${iso.slice(8)}/${iso.slice(0, 4)}`
            : iso
    const columns: [string, (r: Row) => Value][] =
      layout === 'invoices'
        ? [
            [head.id, (r) => r.id],
            [head.date, (r) => date(r.date)],
            [head.party, (r) => (chance(0.08) ? r.party.toUpperCase() : r.party)],
            ...(chance(0.6) ? ([[head.group, (r) => r.group]] as [string, (r: Row) => Value][]) : []),
            ...(priced
              ? ([
                  [head.quantity, (r) => r.quantity],
                  [head.price, (r) => r.price],
                ] as [string, (r: Row) => Value][])
              : []),
          ]
        : [[head.party, (r) => r.party]]
    const amountAt = columns.length
    columns.push([
      head.amount + (scale > 1 ? ' T€' : rate ? ' CHF' : chance(0.3) ? ' EUR' : ''),
      (r) => money(typed.get(r) ?? r.amount),
    ])
    if (hasRemark) columns.push([head.remark, (r) => r.remark || null])
    if (hasStatus) columns.push([head.status, (r) => r.status || null])
    const titles: Value[][] = []
    if (chance(0.5)) titles.push([isGerman ? `Umsatz ${unit} ${german} 2026` : `Sales ${unit} ${english} 2026`])
    if (rate)
      titles.push([
        isGerman ? `Kurs: 1 CHF = ${String(rate).replace('.', ',')} EUR` : `Exchange rate 1 CHF = ${rate} EUR`,
      ])
    if (titles.length && chance(0.6)) titles.push([])
    const grid: Value[][] = [...titles, columns.map(([t]) => t), ...rows.map((r) => columns.map(([, f]) => f(r)))]
    const first = titles.length + 1
    const sum = rows.reduce((t, r) => t + (typed.get(r) ?? r.amount), 0) / scale
    const totalRow = pick(['none', 'none', 'label', 'bare', 'formula'])
    if (totalRow !== 'none') {
      const line: Value[] = columns.map(() => null)
      if (totalRow !== 'bare')
        line[0] = isGerman ? pick(['Summe', 'Gesamt', `Summe ${unit}`]) : pick(['Total', 'Grand total'])
      const value: Cell = {
        value: round(sum * 100) / 100,
        kind: 'number',
        look: 4,
        ...(totalRow === 'formula' && { formula: 'SUM(A1:A9)' }),
      }
      line[amountAt] = style === 'text' && totalRow !== 'formula' ? money(sum * scale) : value
      grid.push(line)
      note('total')
    }
    if (chance(0.2)) grid.push([], [isGerman ? 'Alle Angaben ohne Gewähr' : 'Prepared by the back office'])
    const file = isGerman
      ? pick([`Umsatz_${unit}_${german}.xlsx`, `${unit} ${german} 2026.xlsx`, `${unit}_${month}.xlsx`])
      : pick([`Sales ${unit} ${english} 2026.xlsx`, `${unit}_${english.slice(0, 3)}26.xlsx`])
    const name = isGerman ? 'Tabelle1' : 'Sheet1'
    const looks = [
      { format: '' },
      { format: 'dd.mm.yyyy' },
      { format: '' },
      { format: '[$CHF] #,##0.00' },
      { format: '#,##0.00', bold: true },
    ]
    books.push({ file, looks, modified: other(1, 3) + 'T10:00:00Z', sheets: [sheet(name, grid)] })

    // The same file, sent too early.
    if (layout === 'invoices' && chance(0.2)) {
      const early = grid.slice(0, first + Math.floor(rows.length * 0.6))
      books.push({
        file: file.replace('.xlsx', pick([' alt.xlsx', '_v1.xlsx', '_Entwurf.xlsx'])),
        looks,
        modified: other(0, 20) + 'T10:00:00Z',
        sheets: [sheet(name, early)],
      })
      note('version')
    }
  }
  const total = round(Object.values(units).reduce((a, b) => a + b, 0))
  const know: Made['know'] = (q) => policy[q.kind] ?? truth.get(q.id) ?? ''
  return { books, total, units, planted, know }
}
