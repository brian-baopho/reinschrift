// Notes in the files that no rule understands. For the sample the language model has read them. From
// a visitor's own files it gets nothing until they have seen the exact lines and agreed.

import { useState } from 'react'
import { ask, connected, type Model, type Trouble } from '../ai/ask.ts'
import { commentOf, shapeKey, shapeOf } from '../ai/comment.ts'
import { factLines } from '../ai/facts.ts'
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
  const read = notes.filter((n) => n.reading)
  if (!model.saved && !model.heard) return <Offer {...{ r, w, notes, model, onShow }} />
  if (!read.length) return null
  const t = w.model
  const [some, rest] = [read.filter(matters), read.filter((n) => !matters(n))]
  return (
    <section>
      <h3>{t.notes(some.length)}</h3>
      <p>{t.notesText(read.length, MODEL.name, model.saved?.date)}</p>
      <ul className="readings">
        {some.map((n) => (
          <li key={n.note}><Snippet {...{ n, w, onShow }} /> <span>{meaning(n, w)}{t.effect(n.reading!)}</span></li>
        ))}
      </ul>
      {rest.length > 0 && <details><summary>{t.harmless(rest.length)}</summary><ul className="snippets">{rest.map((n) => <li key={n.note}><Snippet {...{ n, w, onShow }} /></li>)}</ul></details>}
    </section>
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

/** Exactly what would leave the computer, line by line, and one button. */
function Offer({ r, w, notes, model, onShow }: { r: Report; w: Words; notes: Unknown[]; model: Model; onShow: Props['onShow'] }) {
  const t = w.model
  const [left, setLeft] = useState<string[]>([])
  const [state, setState] = useState<'asking' | Trouble>()
  const shape = shapeOf(r, w)
  if (!connected() && !notes.length) return null
  const sent = notes.map((n) => n.note).filter((n) => !left.includes(n))
  const send = async () => {
    setState('asking')
    const [read, wrote] = await Promise.all([sent.length ? ask({ task: 'read', month: r.month, notes: sent }) : [], shape ? ask({ task: 'write', lang: w.f.lang, shape }) : []])
    if (typeof read === 'string') return setState(read)
    if (typeof wrote === 'string') return setState(wrote)
    const good = shape && wrote[0] && commentOf(wrote[0], r, w)
    model.onHeard({ notes: { ...Object.fromEntries(left.map((n) => [n, { signal: 'none' as const }])), ...readings(sent, read) }, comments: good ? { [shapeKey(shape, w.f.lang)]: wrote[0] } : {} })
  }
  return (
    <section className="offer">
      <h3>{connected() ? t.offer : t.unread(notes.length)}</h3>
      <p>{connected() ? t.offerText(MODEL.name, !!shape, notes.length > 0) : t.offline}</p>
      <ul>
        {connected() && shape && factLines(shape, w.f.lang).map((l) => <li key={l}>{l}</li>)}
        {notes.map((n) => (
          <li key={n.note}>
            {connected() && <input type="checkbox" checked={!left.includes(n.note)} onChange={(e) => setLeft(e.target.checked ? left.filter((x) => x !== n.note) : [...left, n.note])} aria-label={n.note} />}
            <Snippet {...{ n, w, onShow }} />
          </li>
        ))}
      </ul>
      {connected() && <p><button type="button" className="go" disabled={state === 'asking'} onClick={send}>{state === 'asking' ? t.asking : t.send}</button> <span role="status">{state && state !== 'asking' && t.trouble[state]}</span></p>}
    </section>
  )
}
