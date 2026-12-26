// Notes in the files that no rule understands. For the sample the language model has read them. From
// a visitor's own files it gets nothing until they have seen the exact lines and agreed.

import { useState } from 'react'
import { ask, connected, type Model, type Trouble } from '../ai/ask.ts'
import { MODEL, readings } from '../ai/model.ts'
import { matters, meaningOf, type Unknown, unknownNotes } from '../ai/notes.ts'
import type { Spot } from '../desk/Desk.tsx'
import type { Report } from '../engine/close.ts'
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
  const left = model.saved || (connected() && !model.heard?.notes) ? [] : notes.filter((n) => !n.reading && !n.everywhere)
  const list = (all: Unknown[]) => <ul className="snippets">{all.map((n) => <li key={n.note}><Snippet {...{ n, w, onShow }} /></li>)}</ul>
  return (
    <>
      {read.length > 0 && (
        <section>
          <h3>{t.notes(some.length)}</h3>
          <p>{t.notesText(read.length, MODEL.name, model.saved?.date)}</p>
          <ul className="readings">
            {some.map((n) => (
              <li key={n.note}><Snippet {...{ n, w, onShow }} /> <span>{meaning(n, w)}{t.effect(n.reading!)}</span></li>
            ))}
          </ul>
          {rest.length > 0 && <details><summary>{t.harmless(rest.length)}</summary>{list(rest)}</details>}
        </section>
      )}
      {left.length > 0 && <section><h3>{t.unread(left.length)}</h3><p>{connected() ? t.kept : t.offline}</p>{list(left)}</section>}
    </>
  )
}

/** The note as it stands in its cell. */
export const Snippet = ({ n, w, onShow }: { n: Unknown; w: Words; onShow: Props['onShow'] }) => (
  <span className="snippets"><button type="button" onClick={() => onShow(n.entries)} title={w.report.source(n.entries.length)}><span>{n.note}</span><span>{w.unit(n.entries[0].unit)}</span></button></span>
)

export const meaning = (n: Unknown, w: Words) => {
  const says = meaningOf(n.note, n.reading, w.f.lang)
  return says && `${w.quote(says)}. `
}

/** Asks before anything leaves the computer, and shows it line by line. It comes before the questions,
    because the notes can raise some. */
export function Offer({ report: r, w, model, onShow }: Props) {
  const t = w.model
  const notes = unknownNotes(r).filter((n) => !n.reading)
  /** Notes that stay here. */
  const [left, setLeft] = useState<string[]>([])
  const [state, setState] = useState<'asking' | Trouble>()
  if (!connected() || model.heard?.notes || !notes.length) return null
  const sent = notes.map((n) => n.note).filter((n) => !left.includes(n))
  const send = async () => {
    setState('asking')
    const answers = await ask({ task: 'read', month: r.month, notes: sent })
    if (typeof answers === 'string') return setState(answers)
    model.onHeard({ notes: readings(sent, answers) })
  }
  return (
    <section className="offer">
      <h3>{t.offer(notes.length)}</h3>
      <p>{t.offerText(MODEL.name)}</p>
      <ul>
        {notes.map((n) => (
          <li key={n.note}>
            <input type="checkbox" checked={!left.includes(n.note)} onChange={(e) => setLeft(e.target.checked ? left.filter((x) => x !== n.note) : [...left, n.note])} aria-label={n.note} />
            <Snippet {...{ n, w, onShow }} />
          </li>
        ))}
      </ul>
      <p><button type="button" className="go" disabled={state === 'asking' || !sent.length} onClick={send}>{state === 'asking' ? t.asking : t.send(sent.length)}</button> <span role="status">{state && state !== 'asking' && t.trouble[state]}</span></p>
    </section>
  )
}
