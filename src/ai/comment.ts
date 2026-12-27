// From a report to the comment and back. The model writes sentences with gaps; a sentence is only
// shown if every gap is known, every direction is right and nothing in it goes beyond the facts.

import type { Spot } from '../desk/Desk.tsx'
import type { Report, Share } from '../engine/close.ts'
import { tell } from '../engine/story.ts'
import { fold } from '../engine/values.ts'
import type { Words } from '../words/en.ts'
import type { Lang } from '../words/format.ts'
import { factLines, type Shape, type Way } from './facts.ts'

export interface Slot {
  /** What the reader sees in the end. */
  text: string
  /** It fell or it grew. */
  way?: Way
  /** The cells behind it. */
  spots: Spot[]
}

const way = (n: number) => Math.sign(n) as Way

/** Undefined if there is no month to compare with, or not for everybody: then a plain sentence says it better. */
export function shapeOf(r: Report, w: Words): Shape | undefined {
  const { change, mover, again, others, units, far, both, fresh } = tell(r)
  if (!change || fresh.length) return undefined
  return {
    month: r.month,
    measure: r.measure,
    partner: r.partner,
    senders: w.senders,
    change: way(change.cents),
    ...(both.length > 1 && far && { units, far: way(far.now - far.before!), ...(both.length === 2 && { two: true }) }),
    ...(mover && { mover: way(mover.change), again, ...(others.count > 1 && { others: way(others.change) }) }),
    missing: Math.min(2, r.missing.length) as Shape['missing'],
  }
}

/** The same month always gets the same key, so that an answer can be kept for it. */
export const shapeKey = (s: Shape, lang: Lang) =>
  [
    lang,
    s.month,
    s.measure,
    s.partner,
    s.senders,
    s.change,
    s.units,
    s.far,
    s.mover,
    s.again,
    s.others,
    s.missing,
    s.two && 'two',
  ]
    .join(' ')
    .trim()

/** The real numbers and names, and the cells they come from. */
export function slotsOf(r: Report, w: Words): Record<string, Slot> {
  const { f } = w
  const { change, mover, others, units, far, both } = tell(r)
  if (!change) return {}
  const cells = (list: Share[]) =>
    list.flatMap((s) => [...s.entries, ...s.earlier.filter((e) => !r.missing.includes(e.unit))])
  const all = way(change.cents)
  const slots: Record<string, Slot> = {
    TOTAL: { text: f.money(r.total, r.currency), way: all, spots: r.units.flatMap((u) => u.entries) },
    CHANGE: { text: f.percent(Math.abs(change.share)), way: all, spots: cells(r.units) },
  }
  if (far) {
    const by = far.now - far.before!
    slots.COUNT = {
      // "All four reporting regions": the fifth has not sent a file.
      text: `${w.few(both.length)}${r.missing.length ? ` ${w.model.reporting}` : ''}`,
      way: units === 'mixed' ? undefined : units === 'fell' ? -1 : 1,
      spots: cells(r.units),
    }
    slots.AREA = { text: w.unit(far.name), way: way(by), spots: cells([far]) }
    slots.AREA_CHANGE = { text: f.money(Math.abs(by), r.currency), way: way(by), spots: cells([far]) }
  }
  if (mover) {
    const rest = r.parties.filter((p) => p !== mover.party)
    slots.NAME = { text: mover.party.name, way: way(mover.change), spots: cells([mover.party]) }
    slots.NAME_CHANGE = {
      text: f.money(Math.abs(mover.change), r.currency),
      way: way(mover.change),
      spots: cells([mover.party]),
    }
    slots.OTHERS = { text: f.count(others.count), way: way(others.change), spots: cells(rest) }
    slots.OTHERS_CHANGE = {
      text: f.money(Math.abs(others.change), r.currency),
      way: way(others.change),
      spots: cells(rest),
    }
  }
  if (r.missing.length)
    slots.MISSING = { text: f.list(r.missing.map(w.unit)), spots: r.absent.flatMap((u) => u.earlier) }
  return slots
}

// ---- the check -----------------------------------------------------------------------------------------

const words = (list: string) => new RegExp(`\\b(?:${list})\\b`, 'g')

const DOWN = words(
  'fell|fall|falls|fallen|falling|drop|drops|dropped|dropping|decline|declines|declined|declining|decrease|' +
    'decreases|decreased|down|below|less|lower|lost|loss|losses|losing|shrank|shrunk|reduced|reduction|fewer|' +
    'under|gefallen|fiel|fielen|faellt|fallen|gesunken|sank|sanken|sinkt|zurueckgegangen|ging zurueck|' +
    'gingen zurueck|zurueck|rueckgang|rueckgaenge|rueckgangs|weniger|unter|niedriger|geringer|minus|verlor|' +
    'verloren|verlust|verluste|verliert|verringert|reduziert|abgenommen|geschrumpft|rueckstand',
)
const UP = words(
  'grew|grow|grows|grown|growing|growth|rose|rise|rises|risen|rising|increase|increases|increased|' +
    'increasing|up|above|more|higher|gain|gains|gained|exceeded|exceeds|over|additional|gestiegen|stieg|' +
    'stiegen|steigt|gewachsen|wuchs|wuchsen|waechst|wachstum|zugelegt|legte|legten|mehr|ueber|hoeher|plus|' +
    'zuwachs|zuwaechse|anstieg|erhoeht|zugenommen|zunahme|gesteigert|steigerung|zusaetzlich',
)
/**
 * Words that claim more than a comparison: numbers, how many, why, and how good or bad. The facts may use them, nobody
 * else.
 */
const CLAIMS = words(
  [
    'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|hundred|thousand|million|half|double|' +
      'doubled|twice|third|quarter|dozen|second|zwei|drei|vier|fuenf|sechs|sieben|acht|neun|zehn|elf|zwoelf|' +
      'hundert|tausend|million|millionen|halb|haelfte|doppelt|verdoppelt|drittel|viertel|dutzend|zweiten',
    'all|both|every|each|only|alone|most|many|some|several|majority|entire|entirely|completely|solely|alle|' +
      'allen|beide|beiden|jede|jeder|jedes|nur|allein|alleine|einzige|ausschliesslich|meisten|mehrheit|viele|' +
      'vielen|manche|mehrere|saemtliche|komplett|vollstaendig',
    'because|due|owing|thanks|caused|cause|causes|causing|therefore|hence|driven|explains?|explained|' +
      'reasons?|attributed|attributable|impact|impacted|impacts|affected|influenced|since|offset|compensated?|' +
      'weil|wegen|aufgrund|dank|daher|deshalb|darum|infolge|verursacht|ursache|grund|durch|gefuehrt|fuehrte|' +
      'ausgeloest|bedingt|folge|ausgeglichen|ausgleichen|kompensiert|kompensieren|verantwortlich|responsible|' +
      'beeinflusst|getrieben|belastet',
    'good|bad|best|worst|strong|strongly|weak|weaker|sharp|sharply|slight|slightly|significant|significantly|' +
      'substantial|dramatic|dramatically|massive|record|solid|disappointing|positive|negative|successful|' +
      'largest|biggest|highest|greatest|lowest|smallest|main|major|key|important|gut|schlecht|stark|starke|' +
      'starker|schwach|schwache|deutlich|deutlicher|deutliche|leicht|leichter|erheblich|erhebliche|massiv|' +
      'kraeftig|spuerbar|positiv|positive|negativ|negative|erfreulich|enttaeuschend|groesste|groessten|' +
      'groesster|wichtigste|wichtigster|hauptsaechlich',
    'january|february|march|april|may|june|july|august|september|october|november|december|januar|februar|' +
      'maerz|mai|juni|juli|oktober|dezember|year|jahr|vorjahr|quarter|quartal|week|woche|expected|expect|plan|' +
      'planned|budget|forecast|erwartet|erwartungen|geplant|prognose',
  ].join('|'),
)

/** Clauses of a sentence. What fell in one may have grown in the next. */
const CLAUSE =
  /[,;:.–—]\s|\s(?:and|but|while|whereas|although|though|und|aber|während|wobei|obwohl|sondern|doch|hingegen)\s/i
const GAP = /\{([A-Z_]+)\}/g
/** True, but nobody would write it like that: sales rise, a region does not, and one buys "für 100 € mehr". */
const CLUMSY = new RegExp(
  '\\b(?:die region|der bereich) \\{AREA\\}[^,;.]*\\b(?:gestiegen|gesunken|gefallen)|' +
    '\\bum \\{(?:NAME|OTHERS)_CHANGE\\} (?:mehr|weniger)|\\b(?:growth|drop|rise|decrease|increase|' +
    'decline)\\b[^,;.]* by \\{AREA_CHANGE\\}',
  'i',
)

export type Fault = 'gap' | 'number' | 'claim' | 'direction' | 'owner' | 'wording'

/** Undefined if the sentence may be shown. Otherwise the first thing that is wrong with it. */
export function faultIn(sentence: string, slots: Record<string, Slot>, facts: string[]): Fault | undefined {
  const gaps = [...sentence.matchAll(GAP)].map((m) => m[1])
  if (!gaps.length || gaps.some((g) => !Object.hasOwn(slots, g)) || new Set(gaps).size < gaps.length) return 'gap'
  if (/[\d{}%€$£]/.test(sentence.replace(GAP, ''))) return 'number'
  if (CLUMSY.test(sentence)) return 'wording'
  const known = new Set(facts.flatMap((line) => fold(line.replace(GAP, ' ')).split(' ')))
  if ((fold(sentence.replace(GAP, ' ')).match(CLAIMS) ?? []).some((word) => !known.has(word))) return 'claim'

  let [last, owner] = [0, '']
  for (const clause of sentence.split(CLAUSE)) {
    const inside = [...clause.matchAll(GAP)].map((m) => m[1])
    const text = fold(clause.replace(GAP, ' '))
    const [down, up] = [text.match(DOWN)?.length ?? 0, text.match(UP)?.length ?? 0]
    // One direction in each clause. "Falling less" would be the opposite of what it seems to say.
    if (down + up > 1) return 'direction'
    const ways = inside.map((g) => slots[g].way).filter((v) => v !== undefined)
    // A direction needs something that went that way: here, or in the clause before.
    const said = up ? 1 : -1
    if ((down || up) && (ways.length ? ways.some((v) => v !== said) : last !== said)) return 'direction'
    if (down || up) last = said
    for (const gap of inside) {
      const whose = /^(AREA|NAME|OTHERS)$/.exec(gap)
      if (whose) owner = gap
    }
    for (const gap of inside.filter((g) => /CHANGE$/.test(g))) {
      // "By 6.4%" alone says nothing. The direction may come from the clause before.
      if (slots[gap].way !== (last || undefined)) return 'direction'
      const subject = gap === 'CHANGE' ? '' : gap.replace('_CHANGE', '')
      const others = inside.filter((g) => /^(AREA|NAME|OTHERS)$/.test(g) && g !== subject)
      if (others.length || (subject && owner !== subject)) return 'owner'
    }
  }
  return undefined
}

/** A finished sentence: words of the model, and gaps the app fills. */
export type Sentence = (string | { gap: string; slot?: Slot })[]

export interface Comment {
  /** What may be shown. */
  sentences: Sentence[]
  /** Everything the model wrote, and what is wrong with it. */
  lines: { sentence: Sentence; fault?: Fault }[]
}

/**
 * The comment, if it can be trusted and says what it has to: how the month went, who is missing, and
 * what has happened for the second time.
 * One bad sentence is left out. If an important one is bad, there is no comment.
 */
export function commentOf(text: string, r: Report, w: Words): Comment | undefined {
  const shape = shapeOf(r, w)
  if (!shape) return undefined
  const slots = slotsOf(r, w)
  const facts = factLines(shape, w.f.lang)
  const lines = text
    .split('\n')
    .map((l) => l.replace(/^[-*•\s]+/, '').trim())
    .filter(Boolean)
    .slice(0, 6)
    .map((l) => ({
      fault: faultIn(l, slots, facts),
      sentence: l
        .split(/(\{[A-Z_]+\})/)
        .filter(Boolean)
        .map((part) =>
          /^\{[A-Z_]+\}$/.test(part) ? { gap: part.slice(1, -1), slot: slots[part.slice(1, -1)] } : part,
        ),
    }))
  const sentences = lines.filter((l) => !l.fault).map((l) => l.sentence)
  const says = (gap: string) => sentences.some((s) => s.some((p) => typeof p !== 'string' && p.gap === gap))
  const twice = !shape.again || /second month in a row|zum zweiten Mal in Folge/.test(text)
  return (says('CHANGE') || says('TOTAL')) && (!shape.missing || says('MISSING')) && twice
    ? { sentences, lines }
    : undefined
}

/** The comment as plain text, one sentence after the other. */
export const plain = (c: Comment) =>
  c.sentences.map((s) => s.map((p) => (typeof p === 'string' ? p : p.slot!.text)).join('')).join(' ')
