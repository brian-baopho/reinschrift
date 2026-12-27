// Who stands behind the numbers: the units that report, and the customers, suppliers or product
// groups in their rows, under one name each.

import type { Memory, Report, Share } from './close.ts'
import { isAccount } from './columns.ts'
import { type Hints, sumOf } from './desk.ts'
import { alike, bestSpelling, nameKey, otherSize } from './names.ts'
import type { Part } from './sort.ts'
import { type Entry, type Question, worth } from './types.ts'
import { unitKey } from './words.ts'

// ---- what the rows are about -------------------------------------------------------------------------------

/**
 * Customers or suppliers, if most units name them. Otherwise the product groups or kinds of cost they
 * share, or the products. If last month's report shows only one of these, this month follows it.
 */
export function partnerOf(now: Part[], before: Part[], measure: Report['measure']): Report['partner'] {
  const rows = (parts: Part[]) => parts.flatMap((p) => p.entries.filter((e) => !e.covers))
  const units = [...Map.groupBy(rows(now), (e) => e.unit).values()]
  const share = (key: Kind) =>
    units.filter((list) => list.filter((e) => e[key]).length >= list.length / 2).length / units.length
  const partner = measure === 'cost' ? 'supplier' : 'customer'
  const shown = new Set(
    before
      .filter(
        (p) =>
          new Set(
            rows([p])
              .map((e) => e.unit)
              .filter(Boolean),
          ).size !== 1,
      )
      .flatMap((p) => KINDS.filter((key) => rows([p]).filter((e) => e[key]).length > rows([p]).length * 0.9)),
  )
  const [kind] = shown.size === 1 ? shown : []
  if (kind && share(kind) >= 0.7) return kind === 'party' ? partner : kind
  if (share('party') >= 0.5) return partner
  return share('group') >= 0.5 ? 'group' : share('item') < 0.5 && units.flat().some((e) => e.party) ? partner : 'item'
}

const KINDS = ['party', 'group', 'item'] as const
type Kind = (typeof KINDS)[number]

/** In a list of costs, "Account" is not who sent the bill but what it was for. */
export function accounts(parts: Part[]) {
  for (const { table, entries } of parts) {
    const column = table.columns.find((c) => c.role === 'party' && isAccount(c.title))
    if (!column || table.columns.some((c) => c.role === 'group')) continue
    column.role = 'group'
    for (const e of entries) if (!e.covers) [e.group, e.party] = [e.party, '']
  }
}

/**
 * "Type de coût": nobody knows the title, so the words below it were taken for names of customers or suppliers. If the
 * other files name none and share kinds of cost or products instead, that is what these words are, too.
 */
export function strangeTitles(parts: Part[]) {
  const guess = (p: Part) => p.table.columns.find((c) => c.by === 'numbers' && c.role === 'party')
  const strange = parts.filter(guess)
  const known = parts.filter((p) => !strange.includes(p))
  const has = (key: Kind) => known.some((p) => p.entries.some((e) => !e.covers && e[key]))
  const kind = has('party') ? undefined : (['group', 'item'] as const).find(has)
  if (!kind) return
  for (const part of strange) {
    // Two months of one table are two parts that share their columns.
    const { index } = guess(part) ?? {}
    if (index === undefined) continue
    for (const p of strange.filter((p) => p.table === part.table))
      for (const e of p.entries) if (!e.covers && !e[kind]) [e[kind], e.party] = [e.party, '']
    part.table.columns.find((c) => c.index === index)!.role = kind
  }
}

/** Gives every row its name. Rows that do not say it stay without one: a product group is not a customer. */
export function nameRows(now: Part[], before: Part[], partner: Report['partner']) {
  const today = new Set(now.flatMap((p) => p.entries.map((e) => nameKey(e.item))))
  for (const part of [...now, ...before]) {
    const hasParty = part.table.columns.some((c) => c.role === 'party')
    // Last month by product group says nothing about single products, unless the "groups" are the products.
    const groups = new Set(part.entries.map((e) => nameKey(readable(e.group))).filter(Boolean))
    const alike = part.month === now[0]?.month || [...groups].filter((key) => today.has(key)).length >= groups.size / 2
    for (const e of part.entries) {
      const heading = hasParty ? '' : e.section
      e.name =
        partner === 'group'
          ? readable(e.group) || e.section
          : partner === 'item'
            ? e.item || (alike ? readable(e.group) || e.section : '')
            : e.party || heading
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
  const groupsOf = (list: typeof rows) =>
    Map.groupBy(
      list.filter(({ e }) => readable(e.group)),
      ({ e }) => nameKey(e.group),
    )
  const pairs: [string, string][] = []
  for (const { e } of rows.filter(({ e }) => !readable(e.group))) {
    const [best] = [...groupsOf(byArticle.get(number(e))!).values()].sort((a, b) => b.length - a.length)
    if (best) e.group = best[0].e.group
  }
  // A list with numbers only: what the article is called stands in another list.
  for (const { e } of rows.filter(({ e }) => !e.item && !e.party))
    e.item = byArticle.get(number(e))!.find((o) => o.e.item)?.e.item ?? ''
  for (const [key, own] of groupsOf(rows)) {
    const others = own.flatMap(({ e, table }) =>
      [...groupsOf(byArticle.get(number(e))!.filter((o) => o.table !== table)).keys()].filter((k) => k !== key),
    )
    const [best] = [...Map.groupBy(others, (k) => k)].sort((a, b) => b[1].length - a[1].length)
    const tables = new Set(own.map((o) => o.table))
    // Never two groups of the same list.
    if (
      best &&
      best[1].length >= own.length * 0.7 &&
      !rows.some((o) => tables.has(o.table) && nameKey(o.e.group) === best[0])
    )
      pairs.push([own[0].e.group, rows.find((o) => nameKey(o.e.group) === best[0])!.e.group])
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

const idOf = ({ a, b }: { a: string; b: string }) => `same:${[a, b].sort().join('|')}`

// ---- customers, suppliers, product groups -----------------------------------------------------------------------

interface Known {
  partner: Report['partner']
  past?: Memory
  hints: Hints
  answers: Record<string, string>
  memory?: Memory
  /** Names that are certainly the same. */
  same: [string, string][]
}

export function groupParties(
  entries: Entry[],
  earlier: Entry[],
  { partner, past, hints, answers, memory, same }: Known,
) {
  // Spellings that are certainly the same: equal keys, or the same customer number.
  const parent = new Map<string, string>()
  const root = (key: string): string => (parent.get(key) === key || !parent.has(key) ? key : root(parent.get(key)!))
  const join = (a: string, b: string) => root(a) !== root(b) && parent.set(root(b), root(a))
  /** By key: every spelling, and the files that use it. */
  const names = new Map<string, Map<string, Set<string>>>()
  /** Names that stay as they were in last month's report, by their key. */
  const titles = new Map<string, string>()
  const accounts = new Map<string, Map<string, Set<string>>>()
  const now = entries.filter((e) => worth(e) && e.name)
  const old = earlier.filter((e) => worth(e) && e.name)
  const learn = (name: string, account = '', file = '') => {
    const key = nameKey(name)
    if (!parent.has(key)) parent.set(key, key)
    if (!names.has(key)) names.set(key, new Map())
    names.get(key)!.set(name, (names.get(key)!.get(name) ?? new Set()).add(file))
    if (!account) return
    if (!accounts.has(account)) accounts.set(account, new Map())
    accounts.get(account)!.set(file, (accounts.get(account)!.get(file) ?? new Set()).add(key))
  }
  for (const e of [...now, ...old]) learn(e.name, e.account, e.file)
  // Kinds of cost and products are called what last month's report calls them.
  if (partner === 'group' || partner === 'item') for (const e of old) titles.set(nameKey(e.name), e.name)
  for (const p of past?.parties ?? []) {
    for (const m of p.members) {
      learn(m)
      join(nameKey(p.members[0]), nameKey(m))
      titles.set(nameKey(m), p.name)
    }
  }
  for (const [a, b] of same) join(nameKey(b), nameKey(a))
  const spelled = (key: string) => [...names.get(key)!.keys()]
  /**
   * The spelling to show. If one office speaks another language, or measures in decilitres, it is the word most files
   * use.
   */
  const best = (members: string[]) => {
    const files = (name: string) => names.get(nameKey(name))!.get(name)!.size
    const most = partner === 'group' || partner === 'item' ? Math.max(...members.map(files)) : 0
    return bestSpelling(members.filter((m) => files(m) >= most))
  }
  const likeness = (a: string, b: string) =>
    spelled(a)
      .flatMap((x) => spelled(b).map((y) => alike(x, y)))
      .find(Boolean)
  // One number in one file is one customer. Another file may count differently, so there the names have to fit, too.
  for (const files of accounts.values()) {
    const groups = [...files.values()].map((keys) => [...keys])
    for (const [first, ...rest] of groups) for (const key of rest) join(first, key)
    for (const [first] of groups.slice(1)) if (likeness(groups[0][0], first)) join(groups[0][0], first)
  }
  // "Wohnbaugenossenschaft Ellern": a system that cuts names off has no longer one in its file, and only one name goes
  // on like this.
  const limits = new Map(
    [...Map.groupBy([...now, ...old], (e) => e.file)].map(([file, list]) => [
      file,
      new Set(list.map((e) => e.name)).size < 5 ? 0 : Math.max(...list.map((e) => e.name.length)),
    ]),
  )
  for (const key of new Set(
    [...now, ...old].filter((e) => e.name.length === limits.get(e.file)).map((e) => nameKey(e.name)),
  )) {
    const whole = [...names.keys()].filter((other) => other.length > key.length && likeness(other, key) === 'cut')
    if (new Set(whole.map(root)).size === 1) join(whole[0], key)
  }
  const numbered = (key: string) =>
    [...accounts.values()].flatMap((files) => [...files].filter(([, keys]) => keys.has(key)).map(([file]) => file))

  // Words of other offices, sorted by the language model. One question for the whole list, and nobody has to accept all
  // of it.
  const questions: Question[] = []
  /** "apart:zeitarbeit" is "yes" if the name stays alone, or the key of the name it belongs to instead. */
  const instead = (key: string) =>
    names.has(answers[`apart:${key}`]) ? spelled(answers[`apart:${key}`])[0] : undefined
  const foreign = Object.entries(hints.names ?? {})
    .map(([key, name]) => [key, instead(key) ?? name])
    .filter(
      ([key, name]) =>
        names.has(key) &&
        names.has(nameKey(name)) &&
        root(key) !== root(nameKey(name)) &&
        !otherSize(spelled(key)[0], name),
    )
  if (foreign.length) {
    const groups = [...Map.groupBy(foreign, ([, name]) => nameKey(name))].map(([title, list]) => ({
      name: titles.get(title) ?? best(spelled(title)),
      members: list.map(([key]) => ({ key, name: best(spelled(key)), apart: answers[`apart:${key}`] === 'yes' })),
    }))
    const moves = groups.flatMap((g) => g.members.filter((m) => !m.apart).map((m) => m.key))
    questions.push({
      id: 'names',
      kind: 'names',
      entries: now.filter((e) => moves.includes(nameKey(e.name))),
      options: ['yes', 'no'],
      suggest: 'yes',
      apply: () => undefined,
      groups,
      into: [...new Set([...groups.map((g) => g.name), ...titles.values()])].sort(),
      why: { names: moves.length, groups: groups.filter((g) => g.members.some((m) => !m.apart)).length },
      from: 'model',
      answer: answers.names,
      by: answers.names ? 'you' : undefined,
      matters: true,
    })
    if (answers.names !== 'no') {
      for (const [key, name] of foreign) if (moves.includes(key)) join(nameKey(name), key)
      for (const g of groups) titles.set(root(nameKey(g.name)), g.name)
    }
  }

  // Pairs that could be the same company.
  const keys = [...names.keys()].slice(0, 500)
  const pairs: { a: string; b: string; how: string }[] = []
  keys.forEach((a, i) =>
    keys.slice(i + 1).forEach((b) => {
      if (root(a) === root(b)) return
      const how = likeness(a, b)
      // Two numbers in one file are two customers on purpose.
      if (how && !numbered(a).some((file) => numbered(b).includes(file))) pairs.push({ a, b, how })
    }),
  )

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
    const list = [...map].map(([key, s]) => ({
      ...s,
      name: titles.get(key) ?? s.members.map((m) => titles.get(nameKey(m))).find(Boolean) ?? best(s.members),
    }))
    return list.sort((x, y) => y.now - x.now || (y.before ?? 0) - (x.before ?? 0))
  }
  /** What the report shows about customers: the largest ones, and who moved the result most. */
  const headline = (list: Share[]) =>
    JSON.stringify([
      list.slice(0, 5).map((s) => [s.members.length, s.now]),
      [...list].sort((x, y) => Math.abs(y.now - (y.before ?? y.now)) - Math.abs(x.now - (x.before ?? x.now)))[0]?.now,
    ])

  // "KL Perschau" is Kühllogistik Perschau. Nobody has to say that it is not Kühlhaus Lunedeich, too.
  const answerTo = (id: string) => answers[id] ?? memory?.answers[id]
  const shareWord = (p: { a: string; b: string }) =>
    p.a.split(' ').some((word) => word.length > 3 && p.b.split(' ').includes(word))
  const short = pairs.filter((p) => p.how === 'initials')
  const better = (p: (typeof pairs)[0]) =>
    short.some(
      (o) =>
        o !== p &&
        [o.a, o.b].some((key) => [p.a, p.b].includes(key)) &&
        ((shareWord(o) && !shareWord(p)) || answerTo(idOf(o)) === 'yes'),
    )
  const asking = pairs.filter((p) => p.how !== 'initials' || answerTo(idOf(p)) || !better(p))
  // "Ohlmersen" could be Ohlmersen Dachtechnik or Ohlmersen Gerüstbau. Then it stays alone until somebody says which.
  const torn = (short: string, long: string) =>
    asking.some((o) => {
      const other = o.a === short ? o.b : o.b === short ? o.a : long
      return (
        other !== long &&
        other.length > short.length &&
        root(other) !== root(long) &&
        !likeness(other, long) &&
        shareWord(o) >= shareWord({ a: short, b: long })
      )
    })
  for (const { how, ...pair } of asking) {
    // The short form comes second, whichever file was read first.
    const [a, b] = how !== 'typo' && pair.a.length < pair.b.length ? [pair.b, pair.a] : [pair.a, pair.b]
    const id = idOf(pair)
    const [x, y] = [best(spelled(a)), best(spelled(b))]
    const answer = answerTo(id)
    // Two answers may have settled a third question.
    if (!answer && root(a) === root(b)) continue
    const suggest = how !== 'typo' && torn(b, a) ? 'no' : 'yes'
    const plain = headline(shares())
    const saved = new Map(parent)
    join(a, b)
    const matters = headline(shares()) !== plain
    // Nobody is asked about names on which nothing depends, so those stay apart.
    if ((answer ?? (matters ? suggest : 'no')) !== 'yes') {
      parent.clear()
      for (const [k, v] of saved) parent.set(k, v)
    }
    const amount = (key: string) => sumOf(now.filter((e) => nameKey(e.name) === key))
    questions.push({
      id,
      kind: 'same',
      entries: now.filter((e) => [a, b].includes(nameKey(e.name))),
      options: ['yes', 'no'],
      suggest,
      apply: () => undefined,
      why: { a: x, b: y, how, amountA: amount(a), amountB: amount(b) },
      from: 'rule',
      answer,
      by: answers[id] ? 'you' : answer ? 'memory' : undefined,
      matters,
    })
  }
  return { parties: shares(), questions }
}
