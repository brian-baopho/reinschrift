// Asks the language model everything the sample needs and keeps its answers. That way visitors see
// real results without a key and without costs. Run it again after a change of the sample or of a prompt:
//
//   CLOUDFLARE_ACCOUNT_ID=... CLOUDFLARE_API_TOKEN=... node scripts/save-answers.ts

import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { callModel } from '../server/model.ts'
import { commentOf, plain, shapeKey, shapeOf } from '../src/ai/comment.ts'
import { MODEL, readings, requests } from '../src/ai/model.ts'
import { unknownNotes } from '../src/ai/notes.ts'
import type { Hints } from '../src/engine/desk.ts'
import { closeMonth, type Memory, type Report } from '../src/engine/close.ts'
import { readFile } from '../src/engine/read.ts'
import { de } from '../src/words/de.ts'
import { en } from '../src/words/en.ts'
import { formats } from '../src/words/format.ts'

const host = { account: process.env.CLOUDFLARE_ACCOUNT_ID ?? '', token: process.env.CLOUDFLARE_API_TOKEN ?? '' }
if (!host.account || !host.token) throw new Error('Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN first.')

const root = fileURLToPath(new URL('..', import.meta.url))
const load = (...months: string[]) =>
  months.flatMap((m) =>
    readdirSync(`${root}samples/${m}`)
      .filter((f) => f.endsWith('.xlsx'))
      .sort()
      .map((f) => readFile(f.normalize('NFC'), new Uint8Array(readFileSync(`${root}samples/${m}/${f}`)))),
  )
const [november, december] = [load('2026-10', '2026-11'), load('2026-12')]

/** The report for every way of answering its questions, or leaving them open. */
function everyReport(books: typeof november, hints: Hints, memory?: Memory): Report[] {
  const open = closeMonth({ books, hints, memory })!.questions.filter((q) => !q.answer && q.options.length)
  let ways: Record<string, string>[] = [{}]
  for (const q of open) ways = ways.flatMap((way) => [way, ...q.options.map((o) => ({ ...way, [q.id]: o }))])
  return ways.map((answers) => closeMonth({ books, hints, memory, answers })!)
}

const notes: NonNullable<Hints['notes']> = {}
await Promise.all(
  [november, december].map(async (books) => {
    const report = closeMonth({ books })!
    const list = unknownNotes(report).map((n) => n.note)
    Object.assign(
      notes,
      readings(
        list,
        await Promise.all(
          requests({ task: 'read', month: report.month, notes: list }).map((body) => callModel(host, body)),
        ),
      ),
    )
  }),
)
console.log(
  `${Object.keys(notes).length} notes, of which matter:`,
  Object.entries(notes).filter(([, v]) => v.signal !== 'none' || v.clue),
)

const comments: Record<string, string> = {}
let refused = 0
const first = everyReport(november, { notes })
const reports = [...first, ...first.flatMap((r) => everyReport(december, { notes }, r.memory))]
await Promise.all(
  (
    [
      ['en', en(formats('en'), { regions: true })],
      ['de', de(formats('de'), { regions: true })],
    ] as const
  ).map(async ([lang, w]) => {
    const months = new Map(reports.map((r) => [shapeKey(shapeOf(r, w)!, lang), r]))
    await Promise.all(
      [...months].map(async ([key, r]) => {
        // Like the app itself: if a sentence does not pass the check, the model is asked again.
        for (let attempt = 1; attempt <= 6 && !comments[key]; attempt++) {
          const text = await callModel(host, requests({ task: 'write', lang, shape: shapeOf(r, w)! })[0])
          const comment = commentOf(text, r, w)
          const good = comment?.lines.every((l) => !l.fault)
          console.log(`\n${key}\n${good ? plain(comment!) : `REFUSED ${text}`}`)
          if (good) comments[key] = text.trim()
          else refused++
        }
      }),
    )
  }),
)
console.log(`\n${Object.keys(comments).length} comments, ${refused} refused on the way`)
const sorted = Object.fromEntries(Object.entries(comments).sort())
writeFileSync(
  `${root}src/ai/saved.json`,
  `${JSON.stringify({ model: MODEL.name, date: new Date().toISOString().slice(0, 10), notes, comments: sorted }, null, 1)}\n`,
)
