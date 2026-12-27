// Asks the language model through the app's own server, the only place that knows the way there.
// Where the app runs without that server, there are only the saved answers, and the app says so.

import saved from './saved.json' with { type: 'json' }
import type { Task } from './model.ts'
import type { Hints } from '../engine/desk.ts'
import type { Report } from '../engine/close.ts'
import type { Words } from '../words/en.ts'
import { type Comment, commentOf, shapeKey, shapeOf } from './comment.ts'

/** What the model said about one month. */
export interface Answers {
  /** The day the answers were saved. Undefined if they are from just now. */
  date?: string
  notes?: Hints['notes']
  names?: Hints['names']
  /** Comments with gaps, by the kind of month. */
  comments: Record<string, string>
}

/** Saved answers for the sample, live ones for whatever was asked since, and where new ones go. */
export interface Model {
  saved?: Answers
  heard?: Answers
  onHeard: (more: Partial<Answers>) => void
}

/** Real answers for the sample, so that nobody has to wait and nobody has to pay. */
export const kept: Answers = { date: saved.date, notes: saved.notes as Answers['notes'], comments: saved.comments }

/** The comment for exactly this state of the report, and the day it was saved. */
export function commentFor(model: Model, r: Report, w: Words): { comment: Comment; date?: string } | undefined {
  const shape = shapeOf(r, w)
  const key = shape ? shapeKey(shape, w.f.lang) : ''
  const fresh = model.heard?.comments[key]
  const comment = commentOf(fresh ?? model.saved?.comments[key] ?? '', r, w)
  return comment && { comment, date: fresh ? undefined : model.saved!.date }
}

/** The server writes this into the page if it can reach the model. */
export const connected = () =>
  typeof document !== 'undefined' && !!document.querySelector('meta[name="language-model"]')

export type Trouble = 'spent' | 'down'

export async function ask(task: Task): Promise<string[] | Trouble> {
  try {
    const reply = await fetch('/api/model', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(task),
    })
    if (reply.status === 429) return 'spent'
    const { answers } = await reply.json()
    return reply.ok && Array.isArray(answers) ? answers : 'down'
  } catch {
    return 'down'
  }
}
