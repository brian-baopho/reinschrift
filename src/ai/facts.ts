// What the language model gets to know about a month: which way things went, and nothing else. No
// amount, no name and no file leaves the page for this. Each of them stands behind a placeholder such
// as {CHANGE}, and the app writes the real one into the finished sentence.

import { shiftMonth } from '../engine/values.ts'
import { formats, type Lang } from '../words/format.ts'

/** Down, level, up. */
export type Way = -1 | 0 | 1

/** A month as a handful of choices. The server turns them into sentences, so nobody can send it a text. */
export interface Shape {
  month: string
  measure: 'revenue' | 'cost'
  partner: 'customer' | 'supplier' | 'group' | 'item'
  senders: 'region' | 'area'
  change: Way
  /** Only if there are at least two to compare. */
  units?: 'fell' | 'grew' | 'mixed'
  far?: Way
  mover?: Way
  again?: boolean
  others?: Way
  /** No sender is missing, one is, or several are. */
  missing: 0 | 1 | 2
}

/** The month in whole, true sentences. The model chooses among them and connects them. */
export const factLines = (s: Shape, lang: Lang): string[] => (lang === 'de' ? german(s) : english(s)).filter(Boolean)

function english(s: Shape): string[] {
  const { monthName } = formats('en')
  const [now, then] = [monthName(s.month), monthName(shiftMonth(s.month, -1))]
  const did = (v: Way) => (v < 0 ? 'fell' : v > 0 ? 'grew' : 'stayed level')
  const [less, lower] = [(v: Way) => (v < 0 ? 'less' : 'more'), (v: Way) => (v < 0 ? 'lower' : 'higher')]
  const areas = `${s.senders}s`
  const thing = s.partner === 'item' ? 'item' : s.measure === 'cost' ? 'cost type' : 'product group'
  return [
    `${s.measure === 'cost' ? 'Costs' : 'Sales'} in ${now} are {TOTAL}, ${s.change ? `{CHANGE} ${s.change < 0 ? 'below' : 'above'}` : 'almost exactly the same as in'} ${then}.`,
    s.units === 'mixed' ? `The {COUNT} ${areas} went different ways. {AREA} changed the most: it ${did(s.far!)} by {AREA_CHANGE}.`
      : s.units ? `All {COUNT} ${areas} ${s.units}. {AREA} ${s.units} the most, by {AREA_CHANGE}.` : '',
    !s.mover ? '' : s.partner === 'customer' ? `The customer {NAME} bought {NAME_CHANGE} ${less(s.mover)} than in ${then}${s.again ? `, ${less(s.mover)} for the second month in a row` : ''}.`
      : s.partner === 'supplier' ? `The supplier {NAME} charged {NAME_CHANGE} ${less(s.mover)} than in ${then}${s.again ? `, ${less(s.mover)} for the second month in a row` : ''}.`
      : `The ${thing} {NAME} is {NAME_CHANGE} ${lower(s.mover)} than in ${then}${s.again ? `, ${lower(s.mover)} for the second month in a row` : ''}.`,
    !s.others ? '' : s.partner === 'customer' ? `The other {OTHERS} customers together bought {OTHERS_CHANGE} ${less(s.others)} than in ${then}.`
      : s.partner === 'supplier' ? `The other {OTHERS} suppliers together charged {OTHERS_CHANGE} ${less(s.others)} than in ${then}.`
      : `The other {OTHERS} ${thing}s together are {OTHERS_CHANGE} ${lower(s.others)} than in ${then}.`,
    ['', '{MISSING} has not sent a file yet and is left out of both months.', '{MISSING} have not sent their files yet and are left out of both months.'][s.missing],
  ]
}

function german(s: Shape): string[] {
  const { monthName } = formats('de')
  const [now, then] = [monthName(s.month), monthName(shiftMonth(s.month, -1))]
  const did = (v: Way) => (v < 0 ? 'gefallen' : v > 0 ? 'gestiegen' : 'gleich geblieben')
  const [less, lower] = [(v: Way) => (v < 0 ? 'weniger' : 'mehr'), (v: Way) => (v < 0 ? 'niedriger' : 'höher')]
  const [thing, things] = s.partner === 'item' ? ['Position', 'Positionen'] : s.measure === 'cost' ? ['Kostenart', 'Kostenarten'] : ['Warengruppe', 'Warengruppen']
  const area = s.senders === 'region' ? { one: 'die Region', it: 'Sie', many: 'Regionen' } : { one: 'der Bereich', it: 'Er', many: 'Bereiche' }
  return [
    `${s.measure === 'cost' ? `Die Kosten im ${now} liegen` : `Der Umsatz im ${now} liegt`} ${s.change ? `mit {TOTAL} um {CHANGE} ${s.change < 0 ? 'unter' : 'über'} dem ${then}` : `bei {TOTAL}, fast genau wie im ${then}`}.`,
    s.units === 'mixed' ? `Die {COUNT} ${area.many} haben sich unterschiedlich entwickelt. Am stärksten hat sich ${area.one} {AREA} verändert: ${area.it} ist um {AREA_CHANGE} ${did(s.far!)}.`
      : s.units ? `Alle {COUNT} ${area.many} sind ${did(s.units === 'fell' ? -1 : 1)}, am stärksten ${area.one} {AREA} um {AREA_CHANGE}.` : '',
    !s.mover ? '' : s.partner === 'customer' ? `Der Kunde {NAME} hat für {NAME_CHANGE} ${less(s.mover)} gekauft als im ${then}${s.again ? ', zum zweiten Mal in Folge' : ''}.`
      : s.partner === 'supplier' ? `Der Lieferant {NAME} hat {NAME_CHANGE} ${less(s.mover)} berechnet als im ${then}${s.again ? ', zum zweiten Mal in Folge' : ''}.`
      : `Die ${thing} {NAME} liegt {NAME_CHANGE} ${lower(s.mover)} als im ${then}${s.again ? ', zum zweiten Mal in Folge' : ''}.`,
    !s.others ? '' : s.partner === 'customer' ? `Die anderen {OTHERS} Kunden haben zusammen für {OTHERS_CHANGE} ${less(s.others)} gekauft als im ${then}.`
      : s.partner === 'supplier' ? `Die anderen {OTHERS} Lieferanten haben zusammen {OTHERS_CHANGE} ${less(s.others)} berechnet als im ${then}.`
      : `Die anderen {OTHERS} ${things} liegen zusammen {OTHERS_CHANGE} ${lower(s.others)} als im ${then}.`,
    ['', `${area.one.replace('d', 'D')} {MISSING} hat noch keine Datei geschickt und fehlt deshalb in beiden Monaten.`, `Die ${area.many} {MISSING} haben noch keine Dateien geschickt und fehlen deshalb in beiden Monaten.`][s.missing],
  ]
}
