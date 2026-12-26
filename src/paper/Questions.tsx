// What the files leave open, one question at a time. It lies on the desk below the cell that raised
// it; pointing at an answer already changes the number on the pad.

import { useEffect, useRef, useState } from 'react'
import { MODEL } from '../ai/model.ts'
import { meaningOf } from '../ai/notes.ts'
import { readingOf } from '../engine/desk.ts'
import type { Report } from '../engine/close.ts'
import { nameKey } from '../engine/names.ts'
import { openOnes } from '../engine/story.ts'
import type { Question } from '../engine/types.ts'
import type { Words } from '../words/en.ts'

interface Props {
  report: Report
  w: Words
  /** Which of the open questions, counted in turn. */
  turn: number
  onTurn: () => void
  /** Also for a single name of a list: "apart:payroll" is "yes", or the name it belongs to instead. */
  onAnswer: (q: { id: string }, answer: string | undefined) => void
  onTry: (q: Question, answer: string | undefined) => void
}

export const asked = (report: Report, turn: number): Question | undefined => {
  const open = openOnes(report)
  return open[turn % Math.max(1, open.length)]
}

export function Questions({ report, w, turn, onTurn, onAnswer, onTry }: Props) {
  const box = useRef<HTMLElement>(null)
  const first = useRef(true)
  const q = asked(report, turn)
  useEffect(() => {
    // After an answer the next question gets the focus, but the first one does not grab it.
    if (!first.current) box.current?.focus({ preventScroll: true })
    first.current = false
  }, [q?.id])
  if (!q) return null
  const all = report.questions.filter((x) => (!x.answer || x.by === 'you') && x.kind !== 'hand')
  const text = w.ask(q, report)
  const note = q.entries[0]?.remark ?? ''
  const says = meaningOf(note, readingOf(report.hints, note), w.f.lang)
  return (
    <section key={q.id} ref={box} className="ask" tabIndex={-1} aria-label={text.title}>
      <p className="count">
        {all.length > 1 && w.questions.count(all.indexOf(q) + 1, all.length)}
        {openOnes(report).length > 1 && <button type="button" className="link" onClick={onTurn}>{w.questions.later}</button>}
      </p>
      <h2>{text.title}</h2>
      <p>{text.evidence}</p>
      {q.from === 'model' && <p className="read">{q.groups ? w.model.sorted(MODEL.name) : w.model.question(MODEL.name, says ? w.quote(says) : '')}</p>}
      {q.groups && (
        <dl className="names" tabIndex={0} aria-label={text.evidence}>
          {q.groups.map((g) => (
            <div key={g.name}>
              <dt>{g.name}</dt>
              <dd>
                {g.members.map((m) => (
                  <span key={m.key}>
                    <button type="button" aria-pressed={!m.apart} onClick={() => onAnswer({ id: `apart:${m.key}` }, m.apart ? undefined : 'yes')}>{m.name}</button>
                    {m.apart && (
                      <select value="" aria-label={w.model.belongs(m.name)} onChange={(e) => onAnswer({ id: `apart:${m.key}` }, nameKey(e.target.value))}>
                        <option value="">{w.model.alone}</option>
                        {q.into?.filter((name) => name !== g.name).map((name) => <option key={name}>{name}</option>)}
                      </select>
                    )}
                  </span>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <div className="answers">
        {q.options.filter((o) => text.options[o]).map((o) => (
          <button key={o} type="button" onClick={() => onAnswer(q, o)} onPointerEnter={(e) => e.pointerType === 'mouse' && onTry(q, o)} onPointerLeave={() => onTry(q, undefined)} onFocus={(e) => e.target.matches(':focus-visible') && onTry(q, o)} onBlur={() => onTry(q, undefined)}>
            <b>{text.options[o].label}</b>
            {text.options[o].effect && <span>{text.options[o].effect}</span>}
          </button>
        ))}
        {q.input && <Typed q={q} label={text.title} unit={text.unit} {...{ w, onAnswer, onTry }} />}
      </div>
    </section>
  )
}

/** An answer that is a number: an exchange rate or a missing amount. */
function Typed({ q, label, unit, w, onAnswer, onTry }: { q: Question; label: string; unit?: string } & Pick<Props, 'w' | 'onAnswer' | 'onTry'>) {
  const [typed, setTyped] = useState('')
  const number = numberIn(typed, q.input === 'amount')
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (number > 0) onAnswer(q, String(number)) }}>
      <input value={typed} onChange={(e) => { setTyped(e.target.value); const n = numberIn(e.target.value, q.input === 'amount'); onTry(q, n > 0 ? String(n) : undefined) }} onBlur={() => onTry(q, undefined)} inputMode="decimal" aria-label={label} placeholder={q.input === 'rate' ? w.f.number(1.05) : w.f.amount(0)} />
      <span>{unit}</span>
      <button type="submit" disabled={!(number > 0)}>OK</button>
    </form>
  )
}

/** 1.234,56 and 1,234.56 and 0.95 all mean what they look like. */
function numberIn(typed: string, amount: boolean): number {
  const last = Math.max(typed.lastIndexOf(','), typed.lastIndexOf('.'))
  const thousands = /[.,]\d{3}$/.test(typed) && amount
  return Number(last < 0 || thousands ? typed.replace(/[^\d-]/g, '') : `${typed.slice(0, last).replace(/[^\d-]/g, '')}.${typed.slice(last + 1).replace(/\D/g, '')}`)
}
