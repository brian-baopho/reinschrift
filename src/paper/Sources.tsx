// Every file in one line: what Excel's SUM makes of it, what counts, and why the two differ.

import type { Spot } from '../desk/Desk.tsx'
import type { Report } from '../engine/close.ts'
import { aboutNames, openOnes, type Source, sourcesOf } from '../engine/story.ts'
import type { Cause, Note } from '../engine/types.ts'
import type { Words } from '../words/en.ts'

interface Props {
  report: Report
  w: Words
  /** Where the untouched files can be downloaded. Only the sample has them. */
  originals?: Record<string, string>
  onShow: (spots: Spot[]) => void
  onAnswer: (q: { id: string }, answer: string | undefined) => void
}

/** A table that somebody else has already counted. */
const REPEATS: Cause[] = ['version', 'stale', 'summary', 'duplicate']

export function Sources({ report: r, w, originals = {}, onShow, onAnswer }: Props) {
  const t = w.sources
  const { f } = w
  const list = sourcesOf(r).filter((s) => s.rows.length)
  const open = new Set(
    openOnes(r)
      .filter((q) => !aboutNames(q))
      .flatMap((q) => q.entries),
  )
  /** Amounts in a currency without a rate. */
  const priceless = new Set(
    openOnes(r)
      .filter((q) => q.input === 'rate')
      .flatMap((q) => q.entries),
  )
  const before = [...new Set(r.parts.before.map((p) => p.table.book.file))].filter(
    (file) => !r.parts.now.some((p) => p.table.book.file === file),
  )
  const words = (s: Source) =>
    [
      t.rows(s.rows.length, s.units, s.column),
      !s.counts && s.causes.some((c) => REPEATS.includes(c))
        ? t.out(s.causes.find((c) => REPEATS.includes(c))!)
        : t.fixed(s.causes, s.slips),
      ...s.notes.filter((n) => told(n, s)).map(t.note),
    ].join(' ')
  return (
    <section className="sources">
      <h3>{t.title}</h3>
      <table>
        <thead>
          <tr>
            <th scope="col">{t.file}</th>
            <th scope="col">{t.naive}</th>
            <th scope="col">{t.counts}</th>
          </tr>
        </thead>
        <tbody>
          {list.map((s) => {
            const { file, sheets } = s.table?.book ?? { file: '', sheets: [] }
            // The last word on a whole file: out, or in again.
            const id = `file:${file}|${s.table?.sheet.name}`
            const said = r.questions.some((q) => q.id === id)
            const turn = said ? t.undo : s.counts ? t.leave : s.causes.some((c) => REPEATS.includes(c)) ? t.take : ''
            return (
              <tr key={`${file}|${s.table?.sheet.name}|${s.table?.header}`}>
                <th scope="row">
                  <button type="button" onClick={() => onShow(s.rows)} title={w.report.source(s.rows.length)}>
                    {file ? (sheets.length > 1 ? `${file}, ${s.table!.sheet.name}` : file) : t.moved(r.previous)}
                  </button>
                  <small>
                    {words(s)}{' '}
                    {originals[file] && (
                      <a href={originals[file]} download={file} aria-label={`${t.original}: ${file}`}>
                        {t.original}
                      </a>
                    )}{' '}
                    {file && turn && (
                      <button
                        type="button"
                        className="link"
                        aria-label={`${turn}: ${file}`}
                        onClick={() => onAnswer({ id }, said ? undefined : s.counts ? 'out' : 'in')}
                      >
                        {turn}
                      </button>
                    )}
                  </small>
                </th>
                <td data-label={t.naive}>
                  <button type="button" onClick={() => onShow(s.rows)}>
                    {f.amount(s.naive)}
                  </button>
                </td>
                <td data-label={t.counts} className={s.rows.some((e) => open.has(e)) ? 'soft' : undefined}>
                  <button type="button" onClick={() => onShow(s.rows)}>
                    {s.rows.some((e) => priceless.has(e)) ? '?' : f.amount(s.counts)}
                  </button>
                </td>
              </tr>
            )
          })}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{t.total}</th>
            <td data-label={t.naive}>{f.amount(r.naive)}</td>
            <td data-label={t.counts} className={open.size ? 'soft' : undefined}>
              {r.unknown ? '?' : f.amount(r.total)}
            </td>
          </tr>
        </tfoot>
      </table>
      {before.map((file) => (
        <p key={file}>
          {t.before(file, r.previous)}{' '}
          {originals[file] && (
            <a href={originals[file]} download={file} aria-label={`${t.original}: ${file}`}>
              {t.original}
            </a>
          )}
        </p>
      ))}
    </section>
  )
}

/** The total a file brings along is worth a word if it proves the amount, or if it is wrong itself. */
function told(n: Note, s: Source): boolean {
  if (n.kind === 'sum_right')
    return (
      Number(n.why.total) === s.counts &&
      n === s.notes.findLast((o) => o.kind === 'sum_right' && Number(o.why.total) === s.counts)
    )
  return (
    n.kind === 'sum_explained' ||
    n.kind === 'hidden_counts' ||
    n.kind === 'gap' ||
    n.kind === 'twin' ||
    n.kind === 'small' ||
    n.kind === 'unit_as' ||
    n.kind === 'old_figure'
  )
}
