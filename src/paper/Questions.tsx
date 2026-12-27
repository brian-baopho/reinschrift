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
  /** The answer somebody points at. */
  tried?: Record<string, string>
}

export const asked = (report: Report, turn: number): Question | undefined => {
  const open = openOnes(report)
  return open[turn % Math.max(1, open.length)]
}

export function Questions({ report, w, turn, onTurn, onAnswer, onTry, tried }: Props) {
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
  // What counts until somebody answers stands first.
  const options = [q.suggest, ...q.options.filter((o) => o !== q.suggest)].filter((o) => text.options[o])
  // An answer that changes the total says so, before anybody gives it.
  const differ = !report.unknown && new Set(q.options.map((o) => report.totalWith(q, o))).size > 1
  const note = q.entries[0]?.remark ?? ''
  const says = meaningOf(note, readingOf(report.hints, note), w.f.lang)
  return (
    <section key={q.id} ref={box} className="ask" tabIndex={-1} aria-label={text.title}>
      <p className="count">
        {all.length > 1 && w.questions.count(all.indexOf(q) + 1, all.length)}
        {openOnes(report).length > 1 && (
          <button type="button" className="link" onClick={onTurn}>
            {w.questions.later}
          </button>
        )}
      </p>
      <h2>{text.title}</h2>
      <p>{text.evidence}</p>
      {q.from === 'model' && (
        <p className="read">
          {q.groups ? w.model.sorted(MODEL.name) : w.model.question(MODEL.name, says ? w.quote(says) : '')}
        </p>
      )}
      {q.groups && (
        <dl className="names" tabIndex={0} aria-label={text.evidence}>
          {q.groups.map((g) => (
            <div key={g.name}>
              <dt>{g.name}</dt>
              <dd>
                {g.members.map((m) => (
                  <span key={m.key}>
                    <button
                      type="button"
                      aria-pressed={!m.apart}
                      onClick={() => onAnswer({ id: `apart:${m.key}` }, m.apart ? undefined : 'yes')}
                    >
                      {m.name}
                    </button>
                    {m.apart && (
                      <select
                        value=""
                        aria-label={w.model.belongs(m.name)}
                        onChange={(e) => onAnswer({ id: `apart:${m.key}` }, nameKey(e.target.value))}
                      >
                        <option value="">{w.model.alone}</option>
                        {q.into
                          ?.filter((name) => name !== g.name)
                          .map((name) => (
                            <option key={name}>{name}</option>
                          ))}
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
        {options.map((o) => (
          // The next question may appear under a pointer that rests. Only one that moves is pointing.
          <button
            key={o}
            type="button"
            className={tried?.[q.id] === o ? 'tried' : undefined}
            onClick={() => onAnswer(q, o)}
            onPointerMove={(e) =>
              e.pointerType === 'mouse' && (e.movementX || e.movementY) && tried?.[q.id] !== o && onTry(q, o)
            }
            onPointerLeave={() => onTry(q, undefined)}
            onFocus={(e) => e.target.matches(':focus-visible') && onTry(q, o)}
            onBlur={() => onTry(q, undefined)}
          >
            <b>{text.options[o].label}</b>
            {text.options[o].effect && <span>{text.options[o].effect}</span>}
            {differ && <span>{w.questions.total(w.f.amount(report.totalWith(q, o)))}</span>}
            {o === q.suggest && <i>{w.questions.assumed}</i>}
          </button>
        ))}
        {q.input && <Typed q={q} label={text.title} unit={text.unit} {...{ w, onAnswer, onTry }} />}
      </div>
      <small>{q.input === 'rate' ? w.questions.rate : w.questions.leave}</small>
    </section>
  )
}

/** An answer that is a number: an exchange rate or a missing amount. */
function Typed({
  q,
  label,
  unit,
  w,
  onAnswer,
  onTry,
}: { q: Question; label: string; unit?: string } & Pick<Props, 'w' | 'onAnswer' | 'onTry'>) {
  const [typed, setTyped] = useState('')
  /** Some lists say what a dollar costs in euros, others what a euro costs in dollars. */
  const [turned, setTurned] = useState(false)
  const rate = q.input === 'rate'
  const [one, other] = turned ? [unit, q.why.currency] : [q.why.currency, unit]
  const value = (text: string, turn: boolean) => {
    const n = numberIn(text, !rate)
    return n > 0 ? String(turn ? 1 / n : n) : undefined
  }
  const change = (text: string, turn: boolean) => {
    setTyped(text)
    setTurned(turn)
    onTry(q, value(text, turn))
  }
  const answer = value(typed, turned)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (answer) onAnswer(q, answer)
      }}
    >
      {rate && <span>1 {one} =</span>}
      <input
        value={typed}
        onChange={(e) => change(e.target.value, turned)}
        onBlur={() => onTry(q, undefined)}
        inputMode="decimal"
        aria-label={label}
        placeholder={rate ? w.f.number(1.05) : w.f.amount(0)}
      />
      <span>{other}</span>
      {rate && (
        <button
          type="button"
          className="turn"
          onClick={() => change(typed, !turned)}
          aria-label={w.questions.turn}
          title={w.questions.turn}
        >
          ⇄
        </button>
      )}
      <button type="submit" disabled={!answer}>
        OK
      </button>
    </form>
  )
}

/** 1.234,56 and 1,234.56 and 0.95 all mean what they look like. */
function numberIn(typed: string, amount: boolean): number {
  const last = Math.max(typed.lastIndexOf(','), typed.lastIndexOf('.'))
  const thousands = /[.,]\d{3}$/.test(typed) && amount
  return Number(
    last < 0 || thousands
      ? typed.replace(/[^\d-]/g, '')
      : `${typed.slice(0, last).replace(/[^\d-]/g, '')}.${typed.slice(last + 1).replace(/\D/g, '')}`,
  )
}
