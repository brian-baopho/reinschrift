// Who stands behind the numbers: the units that report, and the customers, suppliers or product
// groups in their rows, under one name each.

import type { Memory, Report, Share } from './close.ts'
import { isAccount } from './columns.ts'
import { type Hints, sumOf } from './desk.ts'
import { alike, bestSpelling, nameKey } from './names.ts'
import type { Part } from './sort.ts'
import { type Entry, type Question, worth } from './types.ts'
import { unitKey } from './words.ts'

// ---- what the rows are about -------------------------------------------------------------------------------

/** Customers or suppliers, if most units name them. Otherwise the product groups or kinds of cost they share, or the products. */
export function partnerOf(parts: Part[], measure: Report['measure']): Report['partner'] {
  const units = [...Map.groupBy(parts.flatMap((p) => p.entries.filter((e) => !e.covers)), (e) => e.unit).values()]
  const share = (key: 'party' | 'group' | 'item') => units.filter((list) => list.filter((e) => e[key]).length >= list.length / 2).length / units.length
  const partner = measure === 'cost' ? 'supplier' : 'customer'
  if (share('party') >= 0.5) return partner
  return share('group') >= 0.5 ? 'group' : share('item') < 0.5 && units.flat().some((e) => e.party) ? partner : 'item'
}

/** In a list of costs, "Account" is not who sent the bill but what it was for. */
export function accounts(parts: Part[]) {
  for (const { table, entries } of parts) {
    const column = table.columns.find((c) => c.role === 'party' && isAccount(c.title))
    if (!column || table.columns.some((c) => c.role === 'group')) continue
    column.role = 'group'
    for (const e of entries) if (!e.covers) [e.group, e.party] = [e.party, '']
  }
}

/** Gives every row its name. Rows that do not say it stay without one: a product group is not a customer. */
export function nameRows(parts: Part[], partner: Report['partner']) {
  for (const { table, entries } of parts) {
    const hasParty = table.columns.some((c) => c.role === 'party')
    for (const e of entries) {
      const heading = hasParty ? '' : e.section
      e.name = partner === 'group' ? readable(e.group) || e.section : partner === 'item' ? e.item || readable(e.group) || e.section : e.party || heading
    }
  }
}

/** A lookup that failed leaves #N/A or #NV in the cell. That is no name. */
const readable = (group: string) => (/^#/.test(group) ? '' : group)

/**
 * Article 5040 is a candle in every file. So the article numbers fill groups that are missing, and
 * they show that "Tableware" in one file is "Geschirr" in the others.
 */
export function sameGroups(parts: Part[]): [string, string][] {
  // LW-1010 on the marketplace is 1010 in the shop.
  const number = (e: Entry) => e.article.replace(/^\D+(?=\d{3})/, '').toLowerCase()
  const rows = parts.flatMap((p) => p.entries.filter((e) => e.article && !e.covers).map((e) => ({ e, table: p.table })))
  const byArticle = Map.groupBy(rows, ({ e }) => number(e))
  const groupsOf = (list: typeof rows) => Map.groupBy(list.filter(({ e }) => readable(e.group)), ({ e }) => nameKey(e.group))
  const pairs: [string, string][] = []
  for (const { e } of rows.filter(({ e }) => !readable(e.group))) {
    const [best] = [...groupsOf(byArticle.get(number(e))!).values()].sort((a, b) => b.length - a.length)
    if (best) e.group = best[0].e.group
  }
  for (const [key, own] of groupsOf(rows)) {
    const others = own.flatMap(({ e, table }) => [...groupsOf(byArticle.get(number(e))!.filter((o) => o.table !== table)).keys()].filter((k) => k !== key))
    const [best] = [...Map.groupBy(others, (k) => k)].sort((a, b) => b[1].length - a[1].length)
    const tables = new Set(own.map((o) => o.table))
    // Never two groups of the same list.
    if (best && best[1].length >= own.length * 0.7 && !rows.some((o) => tables.has(o.table) && nameKey(o.e.group) === best[0])) pairs.push([own[0].e.group, rows.find((o) => nameKey(o.e.group) === best[0])!.e.group])
  }
  return pairs
}

// ---- units ----------------------------------------------------------------------------------------------------

export function groupUnits(entries: Entry[], earlier: Entry[], past?: Memory): Share[] {
  const units = new Map<string, Share>()
  const get = (name: string) => {
    const key = unitKey(name)
    if (!units.has(key)) units.set(key, { name, members: [name], now: 0, entries: [], earlier: [], last: {} })
    return units.get(key)!
  }
  for (const u of past?.units ?? []) get(u.name).before = u.total
  for (const e of earlier) {
    const u = get(e.unit)
    u.before = (u.before ?? 0) + worth(e)
    u.earlier.push(e)
  }
  for (const e of entries) {
    if (e.covers && !worth(e)) continue
    const u = get(e.unit)
    u.now += worth(e)
    if (worth(e)) u.entries.push(e)
  }
  return [...units.values()].filter((u) => u.name)
}

// ---- customers, suppliers, product groups -----------------------------------------------------------------------

interface Known {
  past?: Memory
  hints: Hints
  answers: Record<string, string>
  memory?: Memory
  /** Names that are certainly the same. */
  same: [string, string][]
}

export function groupParties(entries: Entry[], earlier: Entry[], { past, hints, answers, memory, same }: Known) {
  // Spellings that are certainly the same: equal keys, or the same customer number.
  const parent = new Map<string, string>()
  const root = (key: string): string => (parent.get(key) === key || !parent.has(key) ? key : root(parent.get(key)!))
  const join = (a: string, b: string) => root(a) !== root(b) && parent.set(root(b), root(a))
  const names = new Map<string, Map<string, number>>()
  const accounts = new Map<string, Map<string, Set<string>>>()
  const now = entries.filter((e) => worth(e) && e.name)
  const old = earlier.filter((e) => worth(e) && e.name)
  const learn = (name: string, account = '', file = '') => {
    const key = nameKey(name)
    if (!parent.has(key)) parent.set(key, key)
    if (!names.has(key)) names.set(key, new Map())
    names.get(key)!.set(name, (names.get(key)!.get(name) ?? 0) + 1)
    if (!account) return
    if (!accounts.has(account)) accounts.set(account, new Map())
    accounts.get(account)!.set(file, (accounts.get(account)!.get(file) ?? new Set()).add(key))
  }
  for (const e of [...now, ...old]) learn(e.name, e.account, e.file)
  for (const p of past?.parties ?? []) {
    for (const m of p.members) learn(m)
    for (const m of p.members) join(nameKey(p.members[0]), nameKey(m))
  }
  for (const [a, b] of same) join(nameKey(b), nameKey(a))
  const spelled = (key: string) => [...names.get(key)!.keys()]
  const likeness = (a: string, b: string) => spelled(a).flatMap((x) => spelled(b).map((y) => alike(x, y))).find(Boolean)
  // One number in one file is one customer. Another file may count differently, so there the names have to fit, too.
  for (const files of accounts.values()) {
    const groups = [...files.values()].map((keys) => [...keys])
    for (const [first, ...rest] of groups) for (const key of rest) join(first, key)
    for (const [first] of groups.slice(1)) if (likeness(groups[0][0], first)) join(groups[0][0], first)
  }
  const numbered = (key: string) => [...accounts.values()].flatMap((files) => [...files].filter(([, keys]) => keys.has(key)).map(([file]) => file))

  // Pairs that could be the same company.
  const keys = [...names.keys()].slice(0, 500)
  const pairs: { a: string; b: string; how: string; from: Question['from'] }[] = []
  keys.forEach((a, i) => keys.slice(i + 1).forEach((b) => {
    if (root(a) === root(b)) return
    const how = likeness(a, b)
    // Two numbers in one file are two customers on purpose.
    if (how && !numbered(a).some((file) => numbered(b).includes(file))) pairs.push({ a, b, how, from: 'rule' })
  }))
  for (const [x, y] of hints.same ?? []) {
    const [a, b] = [nameKey(x), nameKey(y)]
    if (names.has(a) && names.has(b) && root(a) !== root(b) && !pairs.some((p) => (p.a === a && p.b === b) || (p.a === b && p.b === a))) pairs.push({ a, b, how: 'model', from: 'model' })
  }

  const shares = () => {
    const map = new Map<string, Share>()
    const get = (name: string) => {
      const key = root(nameKey(name))
      if (!map.has(key)) map.set(key, { name: '', members: [], now: 0, entries: [], earlier: [], last: {} })
      const share = map.get(key)!
      if (!share.members.includes(name)) share.members.push(name)
      return share
    }
    for (const e of now) {
      const s = get(e.name)
      s.now += worth(e)
      s.entries.push(e)
    }
    for (const p of past?.parties ?? []) {
      const s = get(p.members[0])
      s.before = (s.before ?? 0) + p.total
      if (p.moved !== undefined) s.moved = (s.moved ?? 0) + p.moved
      for (const [unit, amount] of Object.entries(p.units)) s.last[unit] = (s.last[unit] ?? 0) + amount
      for (const m of p.members) if (!s.members.includes(m)) s.members.push(m)
    }
    for (const e of old) {
      const s = get(e.name)
      s.before = (s.before ?? 0) + worth(e)
      s.earlier.push(e)
    }
    const list = [...map.values()].map((s) => ({ ...s, name: bestSpelling(same.length ? usual(s.members) : s.members) }))
    return list.sort((x, y) => y.now - x.now || (y.before ?? 0) - (x.before ?? 0))
  }
  /** If one file speaks another language, the word most files use is the name. */
  const usual = (members: string[]) => {
    const files = (name: string) => new Set([...now, ...old].filter((e) => nameKey(e.name) === nameKey(name)).map((e) => e.file)).size
    const most = Math.max(...members.map(files))
    return members.filter((m) => files(m) === most)
  }
  /** What the report shows about customers: the largest ones, and who moved the result most. */
  const headline = (list: Share[]) => JSON.stringify([list.slice(0, 5).map((s) => [s.members.length, s.now]), [...list].sort((x, y) => Math.abs(y.now - (y.before ?? y.now)) - Math.abs(x.now - (x.before ?? x.now)))[0]?.now])

  const questions: Question[] = []
  for (const { a, b, how, from } of pairs) {
    const id = `same:${[a, b].sort().join('|')}`
    const [x, y] = [bestSpelling(spelled(a)), bestSpelling(spelled(b))]
    const answer = answers[id] ?? memory?.answers[id]
    const plain = headline(shares())
    const saved = new Map(parent)
    join(a, b)
    const matters = headline(shares()) !== plain
    if (answer !== 'yes') {
      parent.clear()
      for (const [k, v] of saved) parent.set(k, v)
    }
    const amount = (key: string) => sumOf(now.filter((e) => nameKey(e.name) === key))
    questions.push({
      id, kind: 'same', entries: now.filter((e) => [a, b].includes(nameKey(e.name))), options: ['yes', 'no'], suggest: how === 'part' ? 'no' : 'yes', apply: () => undefined,
      why: { a: x, b: y, how, amountA: amount(a), amountB: amount(b) }, from, answer, by: answers[id] ? 'you' : answer ? 'memory' : undefined, matters,
    })
  }
  return { parties: shares(), questions }
}
