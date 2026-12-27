// The comment under the headline. The language model wrote the words; every number and name in it was
// put there by the app and leads to its cells. Whoever wants to can see what the model really wrote.

import { useState } from 'react'
import { ask, commentFor, connected, type Model, type Trouble } from '../ai/ask.ts'
import { commentOf, type Sentence, shapeKey, shapeOf } from '../ai/comment.ts'
import { factLines } from '../ai/facts.ts'
import { MODEL } from '../ai/model.ts'
import type { Spot } from '../desk/Desk.tsx'
import type { Report } from '../engine/close.ts'
import { openOnes } from '../engine/story.ts'
import type { Words } from '../words/en.ts'

interface Props {
  report: Report
  w: Words
  model: Model
  onShow: (spots: Spot[]) => void
}

export function Comment({ report: r, w, model, onShow }: Props) {
  const t = w.model
  const [open, setOpen] = useState(false)
  const [state, setState] = useState<'asking' | 'refused' | Trouble>()
  const shape = shapeOf(r, w)
  const found = commentFor(model, r, w)
  // On a visitor's files the model writes last, when nothing is open, and only if they send it the facts.
  if (!shape || (!found && (!connected() || openOnes(r).length))) return <p>{w.report.lead(r)}</p>
  const { comment, date } = found ?? {}

  const passes = (answer: string) => commentOf(answer, r, w)?.lines.every((l) => !l.fault)
  const again = async () => {
    setState('asking')
    let got = await ask({ task: 'write', lang: w.f.lang, shape })
    if (typeof got !== 'string' && !passes(got[0])) got = await ask({ task: 'write', lang: w.f.lang, shape })
    if (typeof got === 'string') return setState(got)
    if (!commentOf(got[0], r, w)) return setState('refused')
    model.onHeard({ comments: { [shapeKey(shape, w.f.lang)]: got[0] } })
    setState(undefined)
  }
  const gaps = (s: Sentence) =>
    s.map((p, i) =>
      typeof p === 'string' ? (
        p
      ) : (
        <span key={i} className="gap">
          {t.gaps[p.gap] ?? p.gap}
        </span>
      ),
    )
  return (
    <>
      {!comment ? (
        <p>{w.report.lead(r)}</p>
      ) : (
        <p className="comment">
          {comment.sentences.map((s, i) => (
            <span key={i}>
              {s.map((p, j) =>
                typeof p === 'string' ? (
                  p
                ) : (
                  <button
                    key={j}
                    type="button"
                    onClick={() => onShow(p.slot!.spots)}
                    title={w.report.source(p.slot!.spots.length)}
                  >
                    {p.slot!.text}
                  </button>
                ),
              )}{' '}
            </span>
          ))}
        </p>
      )}
      <p className="by">
        {comment && `${t.worded(MODEL.name, date)} `}
        <button type="button" className="link" aria-expanded={open} onClick={() => setOpen(!open)}>
          {comment ? t.how : t.word(MODEL.name)}
        </button>
      </p>
      {open && (
        <div className="how">
          <div>
            <h4>{comment ? t.given : t.gives}</h4>
            <ul>
              {factLines(shape, w.f.lang).map((l) => (
                <li key={l}>
                  {gaps(l.split(/(\{[A-Z_]+\})/).map((x) => (x[0] === '{' ? { gap: x.slice(1, -1) } : x)))}
                </li>
              ))}
            </ul>
          </div>
          {comment && (
            <div>
              <h4>{t.wrote}</h4>
              <ul>
                {comment.lines.map((l, i) => (
                  <li key={i}>
                    {l.fault ? (
                      <>
                        <s>{gaps(l.sentence)}</s> <small>{t.fault[l.fault]}</small>
                      </>
                    ) : (
                      gaps(l.sentence)
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p>{t.law}</p>
          {connected() && (
            <p>
              <button type="button" className="link" disabled={state === 'asking'} onClick={again}>
                {state === 'asking' ? t.asking : comment ? t.again : t.write}
              </button>{' '}
              <span role="status">{state && state !== 'asking' && t.trouble[state]}</span>
            </p>
          )}
        </div>
      )}
    </>
  )
}
