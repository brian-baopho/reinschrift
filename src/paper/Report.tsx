// The finished report. Every number is a button: the desk then shows the cells it is made of.

import { useState } from 'react'
import { cluesFor } from '../ai/notes.ts'
import type { Model } from '../ai/ask.ts'
import type { Spot } from '../desk/Desk.tsx'
import { type Report as Data, sameWords, type Share } from '../engine/close.ts'
import { gapsOf, otherwise, share, shifted, tell, unsettled } from '../engine/story.ts'
import { type Cents, type Question, worth } from '../engine/types.ts'
import { headlineOf, signed, type Words } from '../words/en.ts'
import { Comment } from './Comment.tsx'
import { meaning, Read, Snippet } from './Read.tsx'
import { Sources } from './Sources.tsx'
import { type Bar, Squares } from './Squares.tsx'

interface Props {
  report: Data
  w: Words
  onShow: (spots: Spot[], from?: Element) => void
  onAnswer: (q: Pick<Question, 'id'>, answer: string | undefined) => void
  model: Model
  /** Where the sample's files can be downloaded. */
  originals?: Record<string, string>
  children?: React.ReactNode
}

/** This month, last month, the difference, and the same in per cent. Whoever is new has no difference. */
const heads = (r: Data, w: Words) => [
  w.f.monthName(r.month),
  ...(r.comparable ? [w.f.monthName(r.previous), w.excel.change, w.excel.share] : []),
]
const cells = ({ f, report }: Words, now: Cents, before?: Cents) =>
  before === undefined
    ? [f.amount(now), '', '', report.units.fresh]
    : [
        f.amount(now),
        f.amount(before),
        f.plus(now - before),
        before ? signed(f, share(now, before)) : now ? report.units.fresh : '',
      ]

export function Report({ report: r, w, onShow, onAnswer, model, originals, children }: Props) {
  const { f } = w
  const t = w.report.units
  const story = tell(r)
  const either = (now: Spot[], earlier: Spot[]) => (last: boolean) =>
    onShow(last ? [...earlier, ...now] : [...now, ...earlier])
  const soft = unsettled(r)
  const units: Bar[] = [
    ...r.units.map((u) => ({
      key: u.name,
      name: w.unit(u.name),
      cells: cells(w, u.now, u.before),
      now: u.now / 100,
      before: u.before === undefined ? undefined : u.before / 100,
      soft: unsettled(r, { unit: u.name }),
      onShow: either(u.entries, u.earlier),
      title: w.report.source(u.entries.length),
    })),
    ...(r.comparable && story.fresh.length
      ? [{ key: '=', name: t.comparable, cells: cells(w, r.comparable.now, r.comparable.before), soft }]
      : []),
    ...(r.units.length > 1 || r.absent.length
      ? [
          {
            key: '==',
            name: r.absent.length ? t.without(r.missing) : t.total,
            cells: r.comparable && !story.fresh.length ? cells(w, r.total, r.comparable.before) : [f.amount(r.total)],
            total: true,
            soft,
          },
        ]
      : []),
    ...r.absent.map((u) => ({
      key: u.name,
      name: w.unit(u.name),
      note: t.missing,
      cells: ['', f.amount(u.before!)],
      before: u.before! / 100,
      onShow: u.earlier.length ? () => onShow(u.earlier) : undefined,
      title: w.report.source(u.earlier.length),
    })),
  ]
  const [files, read, decided] = [
    <>
      <Sources {...{ report: r, w, originals, onShow, onAnswer }} />
      <Gaps {...{ r, w, onShow }} />
    </>,
    <Read {...{ report: r, w, model, onShow }} />,
    <Decisions {...{ r, w, onAnswer }} />,
  ]
  // Dollars and euros cannot be added up without a rate, so there is nothing to report yet.
  if (r.unknown)
    return (
      <article className="report draft">
        <header>
          <h2>{headlineOf(r, w)}</h2>
          <p>{w.report.later}</p>
        </header>
        {files}
        {read}
        {decided}
      </article>
    )
  return (
    <article className={soft ? 'report draft' : 'report'}>
      <header>
        <h2>{headlineOf(r, w)}</h2>
        <Comment {...{ report: r, w, model, onShow }} />
        {children}
      </header>
      <section>
        <h3>{t.title(r)}</h3>
        <Squares
          heads={heads(r, w)}
          bars={units}
          w={w}
          currency={r.currency}
          caption={(square) => (r.comparable ? t.square(square, r.previous) : t.plain(square))}
        />
      </section>
      {story.mover ? (
        <Mover {...{ r, w, onShow }} />
      ) : (
        r.comparable &&
        !sameWords(r.parties) &&
        /group|item/.test(r.partner) && <p className="pencilled">{w.report.parties.foreign(r)}</p>
      )}
      {r.absent.map((u) => (
        <Missing key={u.name} u={u} r={r} w={w} />
      ))}
      {files}
      {read}
      {decided}
    </article>
  )
}

/** Who moved the month, and under how many names. */
function Mover({ r, w, onShow }: { r: Data; w: Words; onShow: Props['onShow'] }) {
  const { f } = w
  const t = w.report.parties
  const { mover, others } = tell(r)
  const { party, now, before, change } = mover!
  const earlier = party.earlier.filter((e) => !r.missing.includes(e.unit))
  const clues = cluesFor(r, party, change)
  const bars: Bar[] = [
    {
      key: 'mover',
      name: party.name,
      cells: cells(w, now, before),
      now: change / 100,
      soft: unsettled(r, { party }),
      onShow: (last) => onShow(last ? [...earlier, ...party.entries] : [...party.entries, ...earlier]),
      title: w.report.source(party.entries.length + earlier.length),
    },
    {
      key: 'others',
      name: t.others(others.count, r),
      cells: cells(w, others.now, others.before),
      now: others.change / 100,
      soft: unsettled(r),
    },
    {
      key: '==',
      name: r.missing.length ? w.report.units.without(r.missing) : w.report.units.total,
      cells: cells(w, r.comparable!.now, r.comparable!.before),
      total: true,
      soft: unsettled(r),
    },
  ]
  // One line per spelling, the way it stands in the files.
  const spellings = party.members
    .map((name) => ({ name, entries: party.entries.filter((e) => e.name === name) }))
    .filter((s) => s.entries.length)
  return (
    <section>
      <h3>{t.title(r)}</h3>
      <Squares
        heads={heads(r, w)}
        bars={bars}
        w={w}
        currency={r.currency}
        caption={(square) => `${t.change(r.previous)}. ${w.report.units.plain(square)}`}
      />
      {spellings.length > 1 && (
        <>
          <p>{t.spellings(party.name, spellings.length)}</p>
          <ul className="snippets">
            {spellings.map(({ name, entries }) => (
              <li key={name}>
                <button type="button" onClick={() => onShow(entries)} title={w.report.source(entries.length)}>
                  <span>{name}</span>
                  <span>{f.amount(entries.reduce((s, e) => s + worth(e), 0))}</span>
                </button>
                <small>{w.unit(entries[0].unit)}</small>
              </li>
            ))}
          </ul>
        </>
      )}
      {shifted(r).map((s) => (
        <p key={s.name}>
          {w.report.shifted(s, r)}{' '}
          <button type="button" className="link" onClick={() => onShow(s.entries)}>
            {w.report.source(s.entries.length)}
          </button>
        </p>
      ))}
      <p className="pencilled">
        {w.report.why(party.name, r)}
        {clues.length > 0 && ` ${w.model.hint(clues.length)}`}
      </p>
      {clues.map((n) => (
        <p key={n.note} className="clue">
          <Snippet {...{ n, w, onShow }} /> <span className="pencilled">{meaning(n, w)}</span>
        </p>
      ))}
    </section>
  )
}

/** What these files cannot prove, one way or the other. */
function Gaps({ r, w, onShow }: { r: Data; w: Words; onShow: Props['onShow'] }) {
  const gaps = gapsOf(r)
  return (
    gaps.length > 0 && (
      <section>
        <h3>{w.gaps.title}</h3>
        <ul className="gaps">
          {gaps.map((g) => (
            <li key={g.kind + g.entries[0].key}>
              {w.gaps.text(g, r)}{' '}
              <button type="button" className="link" onClick={() => onShow(g.entries)}>
                {w.report.source(g.entries.length)}
              </button>
            </li>
          ))}
        </ul>
      </section>
    )
  )
}

function Missing({ u, r, w }: { u: Share; r: Data; w: Words }) {
  const [copied, setCopied] = useState(false)
  const t = w.report.missing
  const before = w.f.money(u.before!, r.currency)
  const mail = t.mail(u.name, r, before)
  return (
    <section>
      <h3>{t.title(u.name)}</h3>
      <p>{t.text(before, r.previous)}</p>
      <blockquote>{mail}</blockquote>
      <p className="links">
        <button
          type="button"
          className="link"
          onClick={() => navigator.clipboard.writeText(mail).then(() => setCopied(true))}
        >
          {copied ? t.copied : t.copy}
        </button>
        <a href={`mailto:?subject=${encodeURIComponent(t.subject(u.name, r.month))}&body=${encodeURIComponent(mail)}`}>
          {t.send}
        </a>
      </p>
    </section>
  )
}

/** "Otherwise €38,640.00 more", for answers the total depends on. */
export const otherwiseOf = (q: Question, r: Data, w: Words) => {
  const total = otherwise(r, q)
  return total === undefined ? [] : [w.report.otherwise(total - r.total, r)]
}

function Decisions({ r, w, onAnswer }: { r: Data; w: Words; onAnswer: Props['onAnswer'] }) {
  const settled = r.questions.filter((q) => q.answer)
  const t = w.report.apart
  return (
    <>
      {settled.length > 0 && (
        <section>
          <h3>{w.report.decisions}</h3>
          <ul className="settled">
            {settled.map((q) => (
              <li key={q.id}>
                <span>{w.decided(q, r)}</span>{' '}
                <small>
                  {[q.by === 'memory' ? w.by.memory(r.previous) : w.by.you, ...otherwiseOf(q, r, w)].join(', ')}
                </small>{' '}
                {q.by === 'you' && (
                  <button type="button" className="link" onClick={() => onAnswer(q, undefined)}>
                    {w.change}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {/* Names that look alike, but nothing the report says depends on them. Nobody is asked, everybody can join them. */}
      {r.asides.length > 0 && (
        <section>
          <h3>{t.title(r.asides.length)}</h3>
          <details>
            <summary>{t.show}</summary>
            <ul className="settled">
              {r.asides.map((q) => (
                <li key={q.id}>
                  {w.quote(q.why.a)}, {w.quote(q.why.b)}{' '}
                  <button type="button" className="link" onClick={() => onAnswer(q, 'yes')}>
                    {t.join}
                  </button>
                </li>
              ))}
            </ul>
          </details>
        </section>
      )}
    </>
  )
}
