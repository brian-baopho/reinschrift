// One customer, several spellings. Spellings that differ only in case, umlauts, word order or legal
// form are the same name. Everything less certain is a pair to ask about, never a silent merge.

import { fold, once } from './values.ts'

const FORMS =
  'gmbh|ggmbh|mbh|ag|kg|kgaa|ohg|gbr|ug|eg|ev|e v|e k|ek|se|co|cie|haftungsbeschraenkt|inc|llc|ltd|limited|' +
  'plc|corp|corporation|sa|sarl|sas|srl|spa|s a|s r l|bv|b v|nv|n v|ab|oy|as|a s|aps|sp z o o|zoo|s r o|' +
  'sro|kft'
const LEGAL = new RegExp(`\\b(?:${FORMS})\\b`, 'g')
const ONLY_LEGAL = new RegExp(`^(?:${FORMS})$`)
/** Little words between two others: "Müßig u. Partner". At the end they are part of the name: "Halle E". */
const SMALL = /\b(?:und|and|u|et|e|der|die|das|the)\b(?= )/g

/** Sizes in the smallest unit: "3 dl" and "300 ml" are the same mug. */
const UNITS: Record<string, [string, number]> = {
  ml: ['ml', 1],
  cl: ['ml', 10],
  dl: ['ml', 100],
  l: ['ml', 1000],
  mm: ['mm', 1],
  cm: ['mm', 10],
  m: ['mm', 1000],
  g: ['g', 1],
  kg: ['g', 1000],
}
const SIZE = /(?<![\d.,])(\d{1,4}(?:[.,]\d{1,2})?) ?(ml|cl|dl|l|mm|cm|m|g|kg)(?![\p{L}\d])/giu
function smallest(amount: string, unit: string): string {
  const [base, factor] = UNITS[unit.toLowerCase()]
  return `${Math.round(Number(amount.replace(',', '.')) * factor * 100) / 100}${base}`
}

/** Two articles with different sizes are never the same, whatever they are called. */
export function otherSize(a: string, b: string): boolean {
  const [x, y] = [a, b].map((name) =>
    [...name.matchAll(SIZE)]
      .map((m) => smallest(m[1], m[2]))
      .sort()
      .join(),
  )
  return !!x && !!y && x !== y
}

/** The part of a name that counts: "VENNEMANN PAPIERHAUS" and "Papierhaus Vennemann GmbH" agree. */
export const nameKey = once((name: string): string => {
  // "10022 Falke" has the customer's number in front, "Rabatt Falke" what the row is about.
  const words = fold(name.replace(SIZE, (_, amount, unit) => smallest(amount, unit)))
    .replace(/^\d{4,} (?=[a-z]{2})/, '')
    .replace(/^(?:fa|firma) (?=\S)/, '')
    .replace(
      /^(?:rabatt|nachlass|skonto|bonus|gutschrift|storno|korrektur|discount|rebate|refund|credit(?: note)?) (?:(?:fuer|an|for|to) )?(?=[a-z]{3})/,
      '',
    )
    .replace(LEGAL, ' ')
    .replace(SMALL, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  return [...new Set(words)].sort().join(' ') || fold(name)
})

/** Edits needed to turn one word into another; two swapped letters count as one. */
export function edits(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + Number(a[i - 1] !== b[j - 1]))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  }
  return d[a.length][b.length]
}

const plain = (name: string) => fold(name).replace(LEGAL, '').replace(/ /g, '')

export type Likeness = 'typo' | 'part' | 'initials' | 'cut'

/** Why two different names could mean the same company, if at all. */
export function alike(a: string, b: string): Likeness | undefined {
  const [x, y] = [nameKey(a), nameKey(b)]
  if (x === y || !x || !y) return undefined
  const [short, long] = x.length <= y.length ? [x, y] : [y, x]
  const [few, many] = [short.split(' '), long.split(' ')]
  // A slip sits inside one longer word. "Filiale 1" and "Filiale 2" are different on purpose.
  const [onlyFew, onlyMany] = [few.filter((w) => !many.includes(w)), many.filter((w) => !few.includes(w))]
  if (onlyFew.length === 1 && onlyMany.length === 1) {
    const [v, w] = [onlyFew[0], onlyMany[0]]
    if (
      Math.min(v.length, w.length) >= 5 &&
      !/\d/.test(v + w) &&
      edits(v, w) <= (Math.min(v.length, w.length) >= 9 ? 2 : 1)
    )
      return 'typo'
  }
  if (few.length !== many.length && plain(a) === plain(b)) return 'typo'
  // Old systems cut names off: "Wohnbaugenossenschaft Ellern" goes on as "Ellerngrund".
  const [start, whole] = [fold(a), fold(b)].sort((v, w) => v.length - w.length)
  if (start.length >= 15 && whole.startsWith(start) && /^[a-z]/.test(whole.slice(start.length))) return 'cut'
  // "Baustoffz. Rennefeld": the dot says that the word goes on.
  const goesOn = (word: string, other: string) =>
    word.length >= 4 &&
    other.startsWith(word) &&
    [a, b].some((name) => name.split(/\s+/).some((w) => w.endsWith('.') && fold(w) === word))
  if (
    onlyFew.length === 1 &&
    onlyMany.length === 1 &&
    few.length > 1 &&
    (goesOn(onlyFew[0], onlyMany[0]) || goesOn(onlyMany[0], onlyFew[0]))
  )
    return 'initials'
  // "SW Altmühlberg", "Harrowmead Clng": without its vowels, one word is short for the other.
  if (
    onlyFew.length === 1 &&
    onlyMany.length === 1 &&
    few.length > 1 &&
    [onlyFew, onlyMany].some(([v], i) => shortFor(v, [onlyMany, onlyFew][i][0]))
  )
    return 'initials'
  if (few.join('').length >= 5 && few.every((word) => many.includes(word))) return 'part'
  return initials(a, b) || initials(b, a) || pieces(a, b) || pieces(b, a) ? 'initials' : undefined
}

/**
 * "GaLaBau Immerath" and "Garten- und Landschaftsbau Immerath": every piece of the word is a piece of the others, in
 * the same order.
 */
function pieces(short: string, long: string): boolean {
  const rest = nameKey(short).split(' ')
  const words = `${fold(long).replace(LEGAL, ' ')} `
    .replace(SMALL, ' ')
    .trim()
    .split(/\s+/)
    .filter((word) => !rest.includes(word))
  const made = short.split(/[^\p{L}]+/u).find((word) => /^(?:\p{Lu}\p{Ll}{1,3}){2,}$/u.test(word))
  if (!made || words.length < 2 || !rest.some((word) => word !== fold(made) && nameKey(long).split(' ').includes(word)))
    return false
  let at = 0
  return made.match(/\p{Lu}\p{Ll}+/gu)!.every((piece, i) => {
    const found = words.join('').indexOf(fold(piece), at)
    at = found + piece.length
    return i ? found > 0 : found === 0
  })
}

/** The consonants of a word in their order: "clng" for "cleaning", but not for "catering". */
function shortFor(short: string, long: string): boolean {
  let at = -1
  return (
    short.length > 1 &&
    short.length < long.length - 2 &&
    short[0] === long[0] &&
    !/[aeiou\d]/.test(short) &&
    [...short].every((c) => (at = long.indexOf(c, at + 1)) >= 0)
  )
}

/** "PHV Filiale Ulm" and "Papierhaus Vennemann": capitals that start the parts of the other name. */
function initials(short: string, long: string): boolean {
  const letters = short
    .split(/[^\p{L}]+/u)
    .filter((word) => /^\p{Lu}{2,5}$/u.test(word) && !ONLY_LEGAL.test(fold(word)))
  // "Hoch- und Tiefbau" is HT and not HUT.
  const words = `${fold(long).replace(LEGAL, ' ')} `.replace(SMALL, ' ').trim().split(/\s+/)
  if (words.length < 2) return false
  return letters.some((word) => {
    const w = fold(word)
    // The first letter opens the first word, the last letter opens a later word, the others follow in between.
    if (words[0][0] !== w[0]) return false
    const plain = words.map((v) => v[0]).join('')
    if (plain.startsWith(w)) return true
    const later = words.slice(1).findIndex((v) => v[0] === w[w.length - 1])
    let at = 0
    if (later >= 0 && w.length >= 3 && [...w.slice(1, -1)].every((c) => (at = words[0].indexOf(c, at + 1)) > 0))
      return true
    // "KOW" and "Klinikum Oberwesertal": the last word is put together from two.
    const [start, end] = [plain, w.slice(words.length)]
    at = 0
    return (
      w.length >= 3 &&
      w.startsWith(start) &&
      !!end &&
      [...end].every((c) => !'aeiou'.includes(c) && (at = words.at(-1)!.indexOf(c, at + 1)) > 0)
    )
  })
}

/** The spelling to show: written with care rather than in capitals, and without the legal form. */
export function bestSpelling(names: string[]): string {
  const score = (n: string) =>
    Number(/\p{Ll}/u.test(n)) * 4 + Number(/[äöüß]/i.test(n)) + nameKey(n).length / 100 - n.length / 1000
  let name = [...names].sort((a, b) => score(b) - score(a))[0].trim()
  // "Leubnitz KG" is a company, "Espresso 1 kg" is a weight.
  for (
    let end;
    (end = /(?:[ ,]+(?:&|und|u\.))?[ ,]+([^ ,]+)$/.exec(name)) &&
    ONLY_LEGAL.test(fold(end[1])) &&
    !/\d kg$/i.test(name);
  )
    name = name.slice(0, end.index)
  // Old systems shout. "HEFTEREI KOLBENZ" is easier to read as "Hefterei Kolbenz"; short words may be initials.
  return /\p{Ll}/u.test(name) ? name : name.replace(/\p{Lu}{4,}/gu, (w) => w[0] + w.slice(1).toLowerCase())
}

/**
 * "20 STIFTE" in one file and "Stifte" in another are one group. A number in front only goes if the name also comes
 * without it.
 */
export function groupNames(names: string[]): (name: string) => string {
  const bare = (name: string) => name.replace(/^\d{1,6}[\s.:–-]+(?=\p{L})/u, '')
  const all = Map.groupBy([...new Set(names)], (name) => nameKey(bare(name)))
  return (name) => {
    const same = all.get(nameKey(bare(name))) ?? [name]
    const without = same.filter((n) => bare(n) === n)
    return without.length ? bestSpelling(without) : name
  }
}
