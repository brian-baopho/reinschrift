// What a visitor should know about their own files: what was left out, and what was only inferred.

import type { Memory, Report } from '../engine/close.ts'
import type { Words } from '../words/en.ts'
import type { Pile } from './Drop.tsx'

export function Notes({
  report: r,
  memory,
  refused = [],
  w,
}: {
  report: Report
  memory?: Memory
  refused?: Pile['refused']
  w: Words
}) {
  const unread = refused.map((x) => w.own.refused(x.file, x.why))
  const inferred = r.parts.now.flatMap(({ table }) =>
    table.columns.filter((c) => c.role === 'amount' && c.by).map((c) => w.own.column(table.book.file, c.title)),
  )
  const left = r.notes.flatMap((n) =>
    n.kind === 'no_table'
      ? w.own.skipped(n.file)
      : n.kind === 'other_file'
        ? w.own.other(n.file, String(n.why.month))
        : n.kind === 'other_sheet'
          ? w.own.sheet(n.file, String(n.why.sheet), String(n.why.how), n.why.month as string)
          : n.kind === 'closed'
            ? w.own.closed(n.file, String(n.why.unit), String(n.why.said))
            : [],
  )
  const list = [
    ...new Set([...(memory?.month === r.previous ? [w.own.remembered(memory.month)] : []), ...left, ...inferred]),
  ]
  return (
    <>
      {/* A file that could not be read is missing from the total, so this is said loudly. */}
      {unread.length > 0 && (
        <ul className="unread" role="alert">
          {unread.map((text) => (
            <li key={text}>{text}</li>
          ))}
          <li>{w.own.without(unread.length)}</li>
        </ul>
      )}
      {list.length > 0 && (
        <ul className="notes">
          {list.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      )}
    </>
  )
}
