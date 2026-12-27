// What no rule understands. For the sample the language model has read the notes. From a visitor's own
// files it gets nothing until they have seen the exact lines and agreed.

import { Fragment, useEffect, useRef, useState } from 'react'
import { ask, connected, type Model, type Trouble } from '../ai/ask.ts'
import { MODEL, readings, sorted } from '../ai/model.ts'
import { foreignNames, matters, meaningOf, type Unknown, unknownNotes } from '../ai/notes.ts'
import type { Spot } from '../desk/Desk.tsx'
import type { Report } from '../engine/close.ts'
import type { Entry, Question } from '../engine/types.ts'
import type { Words } from '../words/en.ts'

interface Props {
  report: Report
  w: Words
  model: Model
  onShow: (spots: Spot[]) => void
}

export function Read({ report: r, w, model, onShow }: Props) {
  const notes = unknownNotes(r)
  const t = w.model
  const read = notes.filter((n) => n.reading)
  const [some, rest] = [read.filter(matters), read.filter((n) => !matters(n))]
  // Without a model, or if somebody kept them here, notes are for people. Texts that stand in every row are none.
  const left =
    model.saved || (connected() && !model.heard?.notes) ? [] : notes.filter((n) => !n.reading && !n.everywhere)
  const [state, setState] = useState<'asking' | Trouble>()
  const again = async () => {
    setState('asking')
    const lines = read.map((n) => n.note)
    const got = await ask({ task: 'read', month: r.month, notes: lines })
    if (typeof got !== 'string') model.onHeard({ notes: readings(lines, got) })
    setState(typeof got === 'string' ? got : undefined)
  }
  const list = (all: Unknown[]) => (
    <ul className="snippets">
      {all.map((n) => (
        <li key={n.note}>
          <Snippet {...{ n, w, onShow }} />
        </li>
      ))}
    </ul>
  )
  return (
    <>
      {read.length > 0 && (
        <section>
          <h3>{t.notes(some.length)}</h3>
          <p>{t.notesText(read.length, MODEL.name, model.heard?.notes ? undefined : model.saved?.date)}</p>
          <ul className="readings">
            {some.map((n) => (
              <li key={n.note}>
                <Snippet {...{ n, w, onShow }} />{' '}
                <span>
                  {meaning(n, w)}
                  {t.effect(n.reading!)}
                </span>
              </li>
            ))}
          </ul>
          {rest.length > 0 && (
            <details>
              <summary>{t.harmless(rest.length)}</summary>
              {list(rest)}
            </details>
          )}
          {model.saved && connected() && (
            <p className="by">
              <button type="button" className="link" disabled={state === 'asking'} onClick={again}>
                {state === 'asking' ? t.asking : t.again}
              </button>{' '}
              <span role="status">{state && state !== 'asking' && t.trouble[state]}</span>
            </p>
          )}
        </section>
      )}
      {left.length > 0 && (
        <section>
          <h3>{t.unread(left.length)}</h3>
          <p>{connected() ? t.kept : t.offline}</p>
          {list(left)}
        </section>
      )}
    </>
  )
}

/** A note or a name as it stands in its cells. */
export const Snippet = ({
  n,
  w,
  onShow,
}: {
  n: { note: string; entries: Entry[] }
  w: Words
  onShow: Props['onShow']
}) => (
  <span className="snippets">
    <button type="button" onClick={() => onShow(n.entries)} title={w.report.source(n.entries.length)}>
      <span>{n.note}</span>
      <span>{[...new Set(n.entries.map((e) => w.unit(e.unit)))].slice(0, 2).join(', ')}</span>
    </button>
  </span>
)

export const meaning = (n: Unknown, w: Words) => {
  const says = meaningOf(n.note, n.reading, w.f.lang)
  return says && `${w.quote(says)}. `
}

/** Asks before anything leaves the computer, and shows it line by line. */
export function Offer({ report: r, w, model, onShow, onAsk }: Props & { onAsk: (q: Question) => void }) {
  const t = w.model
  const box = useRef<HTMLElement>(null)
  const { report, names } = model.heard?.names ? { report: [], names: [] } : foreignNames(r)
  const lists = [
    model.heard?.notes ? [] : unknownNotes(r).filter((n) => !n.reading),
    names.map((note) => ({ note, entries: r.parties.find((p) => p.name === note)!.entries })),
  ]
  /** Lines that may go. At first none. */
  const [ticked, setTicked] = useState<string[]>([])
  const [state, setState] = useState<'asking' | 'heard' | Trouble>()
  // The list was long and is gone now: what came of it stands where the button was.
  useEffect(() => void (state === 'heard' && box.current?.scrollIntoView({ block: 'center' })), [state])
  if (!connected()) return null
  if (!lists.some((list) => list.length)) {
    const raised = r.questions.filter((q) => q.from === 'model')
    const next = raised.find((q) => !q.answer)
    return state === 'heard' ? (
      <section ref={box} className="offer heard">
        <p role="status">
          {t.heard(MODEL.name, raised.length)}{' '}
          {next && (
            <button type="button" className="link" onClick={() => onAsk(next)}>
              {t.see(raised.length)}
            </button>
          )}
        </p>
      </section>
    ) : null
  }
  const every = lists.flat().map((n) => n.note)
  const [notes, words] = lists.map((list) => list.map((n) => n.note).filter((n) => ticked.includes(n)))
  const send = async () => {
    setState('asking')
    const [read, sort] = await Promise.all([
      notes.length ? ask({ task: 'read', month: r.month, notes }) : [],
      words.length ? ask({ task: 'sort', kind: r.partner === 'item' ? 'item' : 'group', report, names: words }) : [],
    ])
    // What has arrived counts, even if the other half has not.
    model.onHeard({
      ...(typeof read !== 'string' && { notes: readings(notes, read) }),
      ...(typeof sort !== 'string' && { names: sorted(words, report, sort) }),
    })
    setState([read, sort].find((x) => typeof x === 'string') ?? 'heard')
  }
  return (
    <section className="offer">
      <h2>{t.offer(lists[0].length, lists[1].length)}</h2>
      <p>{t.offerWhy}</p>
      <details>
        <summary>{t.choose}</summary>
        {lists.map(
          (list, i) =>
            list.length > 0 && (
              <Fragment key={i}>
                <p>
                  {i ? (
                    <>
                      {t.offerNames(r)} {report.join(', ')}.
                    </>
                  ) : (
                    t.offerNotes
                  )}
                </p>
                <ul>
                  {list.map((n) => (
                    <li key={n.note}>
                      <input
                        type="checkbox"
                        checked={ticked.includes(n.note)}
                        onChange={(e) =>
                          setTicked(e.target.checked ? [...ticked, n.note] : ticked.filter((x) => x !== n.note))
                        }
                        aria-label={n.note}
                      />
                      <Snippet {...{ n, w, onShow }} />
                    </li>
                  ))}
                </ul>
              </Fragment>
            ),
        )}
        {ticked.length < every.length && every.length > 1 && (
          <p>
            <button type="button" className="link" onClick={() => setTicked(every)}>
              {t.tick}
            </button>
          </p>
        )}
        <p>{t.offerText(MODEL.name, r.month)}</p>
        <p>
          <button
            type="button"
            className="go"
            disabled={state === 'asking' || !(notes.length + words.length)}
            onClick={send}
          >
            {state === 'asking' ? t.asking : t.send(notes.length + words.length)}
          </button>{' '}
          <span role="status">{(state === 'spent' || state === 'down') && t.trouble[state]}</span>
        </p>
      </details>
    </section>
  )
}
