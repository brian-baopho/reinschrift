// Numbers, dates and lists the way people write them in English and in German.

import type { Cents } from '../engine/types.ts'

export type Lang = 'en' | 'de'

/** Keeps "8.4 %" and "30 November" on one line. */
const stick = (text: string) => text.replace(/ /g, '\u00a0')

export function formats(lang: Lang) {
  const locale = lang === 'de' ? 'de-DE' : 'en-GB'
  const two = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const none = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 })
  const free = new Intl.NumberFormat(locale, { maximumFractionDigits: 4 })
  const one = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  const names = new Intl.ListFormat(locale, { type: 'conjunction' })
  const at = (iso: string) => new Date(`${iso.length === 7 ? `${iso}-01` : iso}T12:00:00Z`)
  const date = (options: Intl.DateTimeFormatOptions) => {
    const f = new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' })
    return (iso: string) => stick(f.format(at(iso)))
  }
  const minus = (text: string) => text.replace('-', '−')
  const symbols: Record<string, string> = { EUR: '€', USD: '$', GBP: '£' }
  const money = (text: string, currency: string) => {
    const sign = symbols[currency]
    if (lang === 'de') return `${text}\u00a0${sign ?? currency}`
    return sign ? text.replace(/^(−|\+)?/, `$1${sign}`) : `${currency}\u00a0${text}`
  }
  return {
    lang,
    locale,
    /** 1,362,247.76 */
    amount: (cents: Cents) => minus(two.format(cents / 100)),
    /** €1,362,247.76 */
    money: (cents: Cents, currency = 'EUR') => money(minus(two.format(cents / 100)), currency),
    /** €1,362,248 */
    whole: (cents: Cents, currency = 'EUR') => money(minus(none.format(cents / 100)), currency),
    /** +€27,513 */
    change: (cents: Cents, currency = 'EUR') =>
      money((cents > 0 ? '+' : '') + minus(none.format(cents / 100)), currency),
    /** +27,513.35 */
    plus: (cents: Cents) => (cents > 0 ? '+' : '') + minus(two.format(cents / 100)),
    /** +€27,513.35 */
    signed: (cents: Cents, currency = 'EUR') =>
      money((cents > 0 ? '+' : '') + minus(two.format(cents / 100)), currency),
    /** 4,810 or 1.45 or 1.0694 */
    number: (value: number) => minus(free.format(value)),
    count: (value: number) => none.format(value),
    /** 8.4% */
    percent: (share: number) => minus(one.format(share * 100)) + (lang === 'de' ? '\u00a0%' : '%'),
    /** November 2026 */
    month: date({ month: 'long', year: 'numeric' }),
    /** November */
    monthName: date({ month: 'long' }),
    /** 20 Nov, or 20.11. */
    short: lang === 'de' ? date({ day: '2-digit', month: '2-digit' }) : date({ day: 'numeric', month: 'short' }),
    /** 30 November */
    day: date({ day: 'numeric', month: 'long' }),
    date: date({ day: 'numeric', month: 'long', year: 'numeric' }),
    list: (items: string[]) => names.format(items),
  }
}

export type Formats = ReturnType<typeof formats>
