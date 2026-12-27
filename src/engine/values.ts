// Numbers, dates and currencies the way people type them.

import type { Cents } from './types.ts'

/** In a list of 60,000 rows the same words come again and again. Each is worked out once. */
export function once<T>(work: (text: string) => T): (text: string) => T {
  const known = new Map<string, T>()
  return (text) => {
    if (!known.has(text)) {
      if (known.size > 100_000) known.clear()
      known.set(text, work(text))
    }
    return known.get(text)!
  }
}

// ---- money ---------------------------------------------------------------------------------------

/** To whole cents, half a cent always away from zero, exactly like ROUND in Excel. */
export const cents = (euros: number): Cents =>
  Math.sign(euros) * Math.round(Number((Math.abs(euros) * 100).toPrecision(13)))

/**
 * Equal up to a rounding difference. In a table in thousands, two cents are twenty euros, so small numbers get less
 * room.
 */
export const near = (a: number, b: number, room = 0.02) =>
  Math.abs(a - b) <= Math.min(room, Math.max(1e-6, Math.abs(b) * 5e-4))

// ---- numbers -------------------------------------------------------------------------------------

/** 'de' writes 1.234,56 and 'en' writes 1,234.56. */
export type NumberStyle = 'de' | 'en'

const NOISE = /[\s\u00a0\u2009\u202f]|EUR|USD|CHF|GBP|PLN|CZK|SEK|DKK|NOK|HUF|Fr\.|netto|\bnet\b|[€$£'’´`*¹²³]/gi
/** "12,5 T€" and "3k" are thousands. "5 t" are tonnes. */
const THOUSANDS = /(?<=\d\s?)(?:T(?=\s?(?:€|EUR))|[kK](?=\s?(?:€|EUR|$))|Tsd\.?)/

/** Splits a written number into sign, digits and separators, or returns null if it is not a number. */
const parts = once((text: string) => {
  const unit = THOUSANDS.test(text) ? 1000 : 1
  let s = text.replace(THOUSANDS, '').replace(NOISE, '').replace(/[−–—]/g, '-')
  // 1.234,-- and 1.234,- are whole amounts, and in "1.234 50" the comma got lost.
  if (/\d[.,]\d{3}\s\d\d$/.test(text.trim())) s = s.slice(0, -2) + (s.includes('.') ? ',' : '.') + s.slice(-2)
  s = s.replace(/([.,])-{1,2}$/, '')
  let sign = 1
  // Ledgers write "140,00 S" for debit and "100,00 H" for credit. The rows of the other side get the minus.
  const side = /[.,]\d\d(S|H|DR|CR)$/.exec(s)
  if (side) [sign, s] = [/S|DR/.test(side[1]) ? 1 : -1, s.slice(0, -side[1].length)]
  if (/^\(.*\)$/.test(s)) [sign, s] = [-1, s.slice(1, -1)]
  if (/^[-+]/.test(s)) [sign, s] = [s[0] === '-' ? -sign : sign, s.slice(1)]
  else if (/[-+]$/.test(s)) [sign, s] = [s.endsWith('-') ? -sign : sign, s.slice(0, -1)]
  // 1.200.50: the last of two equal marks cannot be for thousands.
  const odd = /^\d{1,3}(?:([.,])\d{3})(?:\1\d{3})*\1\d{1,2}$/.exec(s)
  if (odd) s = s.slice(0, s.lastIndexOf(odd[1])).replaceAll(odd[1], '') + s.slice(s.lastIndexOf(odd[1]))
  return /^\d{1,3}([.,]\d{3})*([.,]\d*)?$|^\d+([.,]\d*)?$|^[.,]\d+$/.test(s)
    ? { sign: sign * unit, s, usual: unit === 1 && !odd && !side }
    : null
})
/** Can a spreadsheet read it, too, once currencies, brackets and spaces are gone? */
export const isRegular = (text: string) => !!parts(text)?.usual

/** What the text alone says about its style. "1.234" alone could be either. */
function styleOf(s: string): NumberStyle | undefined {
  const [dot, comma] = [s.lastIndexOf('.'), s.lastIndexOf(',')]
  if (dot >= 0 && comma >= 0) return comma > dot ? 'de' : 'en'
  const mark = dot >= 0 ? '.' : comma >= 0 ? ',' : ''
  if (!mark) return undefined
  const pieces = s.split(mark)
  const thousands = pieces.length > 2
  if (!thousands && pieces[1].length === 3 && pieces[0].length <= 3 && pieces[0] !== '0' && pieces[0] !== '')
    return undefined
  return (mark === ',') === thousands ? 'en' : 'de'
}

/** The style most numbers of a column agree on. */
export function numberStyle(texts: string[]): NumberStyle | undefined {
  let balance = 0
  for (const t of texts) {
    const style = styleOf(parts(t)?.s ?? '')
    if (style) balance += style === 'de' ? 1 : -1
  }
  return balance > 0 ? 'de' : balance < 0 ? 'en' : undefined
}

/** How a number is written, as far as its own text shows it. */
export const styleIn = (text: string) => styleOf(parts(text)?.s ?? '')

export function parseNumber(text: string, usual: NumberStyle = 'de'): number | undefined {
  const p = parts(text)
  if (!p) return undefined
  const [thousands, decimal] = (styleOf(p.s) ?? usual) === 'de' ? ['.', ','] : [',', '.']
  return Number((p.sign * Number(p.s.replaceAll(thousands, '').replace(decimal, '.'))).toPrecision(15))
}

// ---- dates ---------------------------------------------------------------------------------------

const MONTH_NAMES = [
  'jan jaen januar jaenner january',
  'feb februar february',
  'mrz maer maerz mar march',
  'apr april',
  'mai may',
  'jun juni june',
  'jul juli july',
  'aug august',
  'sep sept september',
  'okt oct oktober october',
  'nov november',
  'dez dec dezember december',
].map((names) => names.split(' '))

const monthNumber = (word: string) => MONTH_NAMES.findIndex((names) => names.includes(word)) + 1
export const MONTH_WORD = `(?:${MONTH_NAMES.flat()
  .sort((a, b) => b.length - a.length)
  .join('|')})`

/** "MÃ¼ller" is a "Müller" whose letters were read in the wrong alphabet on the way. */
export function mended(text: string): string {
  if (!/[ÃÂ][\u0080-\u00bfŒœŠšŸŽž€‚ƒ„…†‡ˆ‰‹›‘’“”•–—˜™]/.test(text)) return text
  const odd = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ'
  const bytes = [...text].map((c) => (odd.includes(c) ? 0x80 + odd.indexOf(c) : c.charCodeAt(0)))
  if (bytes.some((b) => b > 255)) return text
  const right = new TextDecoder().decode(new Uint8Array(bytes))
  return right.includes('\ufffd') ? text : right
}

/** Lower case, umlauts written out, no accents, no punctuation. "Müßig & Partner" becomes "muessig partner". */
export const fold = once((text) =>
  text
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/€/g, ' eur ')
    .replace(/\$/g, ' usd ')
    .replace(/£/g, ' gbp ')
    .replace(/#/g, ' nr ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9%]+/g, ' ')
    .trim(),
)

const iso = (y: number, m: number, d: number) => {
  const year = y < 100 ? 2000 + y : y
  const date = new Date(Date.UTC(year, m - 1, d))
  return date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date.toISOString().slice(0, 10) : undefined
}

export const serialToDate = (serial: number) =>
  new Date(Math.round((serial - 25569) * 864e5)).toISOString().slice(0, 10)
export const dateToSerial = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 864e5 + 25569

/** Is 03/04 the third of April ('dm') or the fourth of March ('md')? */
export type DateOrder = 'dm' | 'md'

/** The same day in another month. A day this month does not have stays as it is. */
export const sameDay = (date: string, month: string) =>
  Number(date.slice(8)) <= new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate()
    ? month + date.slice(7)
    : date

export const parseDate = (text: string, order: DateOrder = 'dm') => (order === 'dm' ? dayFirst(text) : monthFirst(text))
const [dayFirst, monthFirst] = (['dm', 'md'] as const).map((order) => once((text) => readDate(text, order)))

const WEEKDAY = new RegExp(
  '^(?:mo|di|mi|do|fr|sa|so|mon|tue|wed|thu|fri|sat|sun|(?:mon|diens|donners|frei|sams|sonn)tag|mittwoch|' +
    'sonnabend|(?:mon|tues|wednes|thurs|fri|satur|sun)day)[.,]*\\s+',
  'i',
)

function readDate(text: string, order: DateOrder): string | undefined {
  // "Tue, 3rd November 2026", "03.11.'26"
  const s = text
    .trim()
    .replace(WEEKDAY, '')
    .replace(/(\d)(?:st|nd|rd|th)\b/i, '$1')
    .replace(/['’](?=\d\d$)/, '')
  if (!/\d/.test(s) || s.length > 30) return undefined
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/.exec(s) ?? /^(20\d\d)(\d\d)(\d\d)$/.exec(s)
  if (m) return iso(+m[1], +m[2], +m[3])
  m = /^(\d\d) ?(\d\d) ?(20\d\d)$/.exec(s)
  if (m) return iso(+m[3], +m[2], +m[1])
  m = /^(\d{1,2})\s?([./-])\s?(\d{1,2})\s?[./-]\s?(\d{4}|\d{2})(?:\s.*)?$/.exec(s)
  if (m) return m[2] === '/' && order === 'md' ? iso(+m[4], +m[1], +m[3]) : iso(+m[4], +m[3], +m[1])
  const words = fold(s)
  m = new RegExp(`^(\\d{1,2}) (${MONTH_WORD}) (\\d{4}|\\d{2})$`).exec(words)
  if (m) return iso(+m[3], monthNumber(m[2]), +m[1])
  m = new RegExp(`^(${MONTH_WORD}) (\\d{1,2}) (\\d{4}|\\d{2})$`).exec(words)
  return m ? iso(+m[3], monthNumber(m[1]), +m[2]) : undefined
}

/**
 * A column of dates such as 11/03/2026 is read in the order that makes sense for all of them:
 * no month beyond twelve, and as many as possible inside the month of the report.
 */
export function dateOrder(texts: string[], month?: string): DateOrder {
  const score = (order: DateOrder) =>
    texts.reduce((n, t) => {
      const date = parseDate(t, order)
      return n + (!date ? -3 : month && date.startsWith(month) ? 1 : 0)
    }, 0)
  return score('md') > score('dm') ? 'md' : 'dm'
}

/** The months a text talks about: "Ost_Nov26" is 2026-11. Without a year it is "-11". */
export const monthsIn = once((text): string[] => {
  // "Umsatz_11-2026 (2).xlsx" is the second download, and "2026M11" is November.
  const s =
    ' ' +
    fold(
      text
        .replace(/ ?\(\d{1,2}\)/g, ' ')
        .replace(/(?<!\d)(20\d\d)M(\d\d)(?!\d)/g, '$1 $2')
        .replace(/([a-zäöü])(\d)/gi, '$1 $2')
        .replace(/(\d)([a-zäöü])/gi, '$1 $2'),
    ) +
    ' '
  const found: string[] = []
  const add = (year: string | undefined, month: number) => {
    if (month >= 1 && month <= 12)
      found.push(`${year ? (year.length === 2 ? '20' + year : year) : ''}-${String(month).padStart(2, '0')}`)
  }
  // Neither a quarter, a week nor a full date such as 05.11.2026 is a month of the report.
  const rest = s
    .replace(/ (q|kw|cw|week|woche|quartal|quarter) \d{1,2} (20)?\d\d (?!\d)/g, ' ')
    .replace(/ \d{1,2} \d{1,2} (20)?\d\d (?=\D|$)/g, ' ')
    .replace(/ 20\d\d (0?[1-9]|1[0-2]) ([0-2]?\d|3[01]) /g, ' ')
  for (const m of rest.matchAll(new RegExp(`(?<= )(${MONTH_WORD}) (?:(20\\d\\d|2\\d) )?(?!\\d)`, 'g')))
    add(m[2], monthNumber(m[1]))
  for (const m of rest.matchAll(/ (20\d\d) (0?[1-9]|1[0-2]) (?!\d)/g)) add(m[1], +m[2])
  for (const m of rest.matchAll(/ (0?[1-9]|1[0-2]) (20\d\d) /g)) add(m[2], +m[1])
  for (const m of rest.matchAll(/ (20\d\d)(0[1-9]|1[0-2]) /g)) add(m[1], +m[2])
  for (const m of text.matchAll(/(?<![\d./-])(0?[1-9]|1[0-2])[/-](2\d)(?![\d./-])/g)) add(m[2], +m[1])
  return [...new Set(found)]
})

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7)
}

/** How many months lie between two. */
export function distance(a: string, b: string): number {
  const n = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7))
  return Math.abs(n(a) - n(b))
}

/** "-04" next to the report of March 2026 is April 2026. */
export const nearest = (named: string, month: string) =>
  named.startsWith('-')
    ? [0, -1, 1]
        .map((by) => `${Number(month.slice(0, 4)) + by}${named}`)
        .sort((a, b) => distance(a, month) - distance(b, month))[0]
    : named

// ---- colours -------------------------------------------------------------------------------------

const COLOURS: [string, RegExp, (hue: number) => boolean][] = [
  ['red', /\b(?:rot|red)/, (h) => h < 15 || h > 340],
  ['orange', /\borange/, (h) => h >= 15 && h < 46],
  ['yellow', /\b(?:gelb|yellow)/, (h) => h >= 46 && h < 70],
  ['green', /\b(?:gruen|green)/, (h) => h >= 70 && h < 170],
  ['blue', /\b(?:blau|blue)/, (h) => h >= 170 && h < 260],
  ['purple', /\b(?:lila|violett|purple|rosa|pink)/, (h) => h >= 260 && h <= 340],
]
/**
 * What people would call a colour. "Yellow" is many colours in Excel, and grey is only a colour if it is neither black
 * nor white.
 */
export function colourOf(hex: string | undefined): string | undefined {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex?.slice(at, at + 2) ?? '', 16) / 255)
  if (!(r >= 0)) return undefined
  const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)]
  if (max - min < 0.06) return max < 0.9 && max > 0.3 ? 'grey' : undefined
  const hue =
    ((max === r ? (g - b) / (max - min) + 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4) * 60) %
    360
  return COLOURS.find(([, , is]) => is(hue))?.[0]
}
/** The colour a text talks about, as in "gelb markierte Zeilen: storniert". */
export const colourIn = (text: string) =>
  COLOURS.find(([, word]) => word.test(fold(text)))?.[0] ?? (/\b(?:grau|gr[ae]y)/.test(fold(text)) ? 'grey' : undefined)

// ---- currencies ----------------------------------------------------------------------------------

/**
 * About how many euros one unit is worth. Never used to calculate: it only tells which way round a
 * rate was written, "1 USD = 0.92 EUR" or "1 EUR = 1.09 USD".
 */
const ROUGHLY: Record<string, number> = {
  USD: 0.9,
  GBP: 1.17,
  CHF: 1.05,
  PLN: 0.235,
  CZK: 0.04,
  SEK: 0.09,
  DKK: 0.134,
  NOK: 0.086,
  HUF: 0.0026,
  RON: 0.2,
  JPY: 0.006,
  CNY: 0.125,
  TRY: 0.022,
  CAD: 0.63,
  AUD: 0.57,
}
export const CURRENCIES = Object.keys(ROUGHLY).concat('EUR')
const CODES = CURRENCIES.join('|')

export function currencyIn(text: string): string | undefined {
  const code =
    new RegExp(`(?<![A-Za-z])(${CODES})(?![A-Za-z])`).exec(
      text.replace(/T(?=EUR|USD|CHF|GBP)|k(?=EUR|USD|CHF|GBP|€|\$|£)/g, ' '),
    ) ??
    // Exports write "net_czk" and "usd". In a sentence, small letters are mostly another word: "60 Sek", "Huf".
    /(?:^|[_([/])(EUR|USD|GBP|CHF|PLN|CZK|SEK|DKK|NOK|HUF|RON|JPY|CNY|CAD|AUD)(?:$|[_)\]/.])/i.exec(text.trim()) ??
    (text.length < 40 ? /(?<!\p{L})(eur|usd|gbp|chf|pln|czk|dkk)\W*$/iu.exec(text) : null)
  // "Beträge in Franken" is about money. "Vertrieb in Franken" is a region.
  const [, word] =
    /(?:\b(?:betraege?|angaben|werte?|zahlen|preise|summen|alles?|amounts?|figures|values|prices|costs|all) (?:(?:are|sind|jeweils) )?in |\b(?:schweizer|swiss|us|britische\w*|british) )(franken|francs?|dollars?|pounds?|pfund)\b/.exec(
      fold(text),
    ) ?? []
  if (word) return /^fran/.test(word) ? 'CHF' : /^dol/.test(word) ? 'USD' : 'GBP'
  return (
    code?.[1].toUpperCase() ??
    (/€|\bEuro\b/i.test(text)
      ? 'EUR'
      : /£/.test(text)
        ? 'GBP'
        : /\$/.test(text)
          ? 'USD'
          : /\bSFr\.?|\bFr\./.test(text)
            ? 'CHF'
            : /zł/.test(text)
              ? 'PLN'
              : /Kč/.test(text)
                ? 'CZK'
                : undefined)
  )
}

/** "Kurs Arbeitsrecht 1,92" is a training, and a "monthly rate" is rent. These words are about money. */
const RATE = new RegExp(
  String.raw`(?:(?<![\p{L}-])(?:(?:${CODES}|umrechnungs|wechsel|devisen|tages|monats|mittel|stichtags|durchschnitts)[ -]?)?kurse?|(?:exchange|conversion|currency|closing|average|month.end|ecb|ezb|fx)[ -]?(?:rates?|kurse?)|(?<=^\W*)rates?|(?<!\p{L})fx)(?!\p{L})((?:[^\p{L}\d\n]|(?<!\p{L})(?:${MONTH_WORD}|20\d\d|\d\d?\.\d\d?\.(?:20\d\d)?|monat|month|monatsende|ende|end|of|the|im|am|vom|zum|für|for|per|used|is|ist|war|was|avg|average|mittel|stichtag|berichtsmonat|lt|laut|nach|by|our|unsere?r?|haus|bank|hausbank|sparkasse|ezb|ecb|bundesbank|${CODES})(?!\p{L})){0,60}?)(?<![\d.,])(\d{1,4}[.,]\d{1,8})(?![.,]?\d)`,
  'gimu',
)

const SPOKEN: [RegExp, string][] = [
  [/(?<!\p{L})(?:(?:schweizer|swiss) )?(?:franken|francs?)(?!\p{L})/giu, 'CHF'],
  [/(?<!\p{L})(?:US[- ]?)?dollars?(?!\p{L})/giu, 'USD'],
  [/(?<!\p{L})(?:pfund|pounds?)(?: sterling)?(?!\p{L})/giu, 'GBP'],
  [/(?<!\p{L})euros?(?!\p{L})/giu, 'EUR'],
]

/**
 * Finds the exchange rate of a currency into the currency of the report, however it is phrased. A rate
 * that names no currency only counts in the file whose amounts it is about.
 */
export function rateIn(said: string, from: string, to: string, own = true): number | undefined {
  // "1 pound = 1.1482 euros"
  const text = SPOKEN.reduce((s, [word, code]) => s.replace(word, code), said)
  if (!new RegExp(`${from}|${to}|kurs|rate|fx`, 'i').test(text)) return undefined
  // Not "1.250,00": that is an amount.
  const number = String.raw`(\d{1,4}(?:[.,]\d{1,8})?)(?![.,]?\d)`
  const read = (s: string) => Number(s.replace(',', '.'))
  const equation = new RegExp(
    `${number}\\s*(${from}|${to})\\s*(?:=|≙|entspricht|equals|:|/)\\s*${number}\\s*(${from}|${to})`,
    'i',
  ).exec(text)
  if (equation) {
    const [, a, left, b, right] = equation
    if (left.toUpperCase() !== right.toUpperCase())
      return left.toUpperCase() === from ? read(b) / read(a) : read(a) / read(b)
  }
  const pair = new RegExp(
    `(${from}|${to})\\s*(?:/|-|zu|to|in|:|→|->)?\\s*(${from}|${to})\\D{0,24}?${number}`,
    'i',
  ).exec(text)
  // "Kurse: USD 1,09, CHF 0,94": every number belongs to the code in front of it.
  const list = new RegExp(`(?:kurs|rate|fx)[^\\n]*?(?<![A-Z])${from}(?![A-Z])[^\\dA-Z\\n]{0,12}${number}`, 'i').exec(
    text,
  )
  const single =
    list ??
    [...text.matchAll(RATE)]
      .filter((m) => (own ? [undefined, from, to] : [from]).includes(currencyIn(m[1])))
      .map((m) => [m[0], m[2]])[0] ??
    new RegExp(`(?<![A-Za-z])${from}(?![A-Za-z])[^\\d\\n]{0,12}?(\\d{1,4}[.,]\\d{4,8})(?!\\d)`).exec(text)
  const value = pair ? read(pair[3]) : single ? read(single[1]) : undefined
  // In a list of rates all are meant the same way round. The dollar beside it says which.
  const others = list && [
    ...list.input
      .split('\n')
      .find((line) => line.includes(list[0].slice(0, 20)))!
      .matchAll(new RegExp(`(?<![A-Z])(${CODES})(?![A-Z])[^\\dA-Z]{0,12}${number}`, 'g')),
  ]
  const ways = new Set((others ?? []).map((m) => wayRound(read(m[2]), m[1], to)).filter(Boolean))
  const rate = value
    ? turned(
        value,
        from,
        to,
        pair?.[1].toUpperCase() ?? (ways.size === 1 ? ([...ways][0] === 'per' ? to : from) : undefined),
      )
    : undefined
  // "Rate" is also German for an instalment. A dollar is never worth a tenth of a cent.
  return rate && isRate(rate, from, to) ? rate : undefined
}

/** Could this be an exchange rate at all? Currencies move, but not to half or twice their value. */
export const isRate = (rate: number, from: string, to: string) =>
  Math.abs(Math.log2(rate / ((ROUGHLY[from] ?? 1) / (ROUGHLY[to] ?? 1)))) < 1

/**
 * Does a number say what one unit is worth in the other currency ('is'), or how many units the other one
 * buys ('per')? Undefined if both could be meant, because the two are worth about the same.
 */
export function wayRound(value: number, from: string, to = 'EUR', room = 0.06): 'is' | 'per' | undefined {
  const about = (ROUGHLY[from] ?? 1) / (ROUGHLY[to] ?? 1)
  const [is, per] = [value, 1 / value].map((v) => Math.abs(Math.log(v / about)))
  return Math.abs(is - per) < room ? undefined : is < per ? 'is' : 'per'
}

/** What one unit is worth. With Swiss francs the order of the codes counts: EUR/CHF 0.94 is one euro in francs. */
export function turned(value: number, from: string, to: string, first?: string): number | undefined {
  const way = first ? (wayRound(value, from, to, 0.15) ?? (first === to ? 'per' : 'is')) : wayRound(value, from, to)
  return way && (way === 'is' ? value : 1 / value)
}
