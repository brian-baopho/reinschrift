import { type MouseEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { type Answers, kept, type Model } from './ai/ask.ts'
import { type Area, Desk, type Spot, type View } from './desk/Desk.tsx'
import { closeMonth, type Memory, type Report as Data } from './engine/close.ts'
import { leavesOf } from './engine/leaves.ts'
import { isVague, aboutNames, entryAt, openOnes, tell, unsettled } from './engine/story.ts'
import { type Book, type Cause, type Entry, type Question, worth } from './engine/types.ts'
import { shiftMonth } from './engine/values.ts'
import type { Signed } from './files/excel.ts'
import { Back, Label } from './Label.tsx'
import { Calculation } from './paper/Calculation.tsx'
import { Drop, type Pile } from './paper/Drop.tsx'
import { Fate } from './paper/Fate.tsx'
import { Files } from './paper/Files.tsx'
import { Notes } from './paper/Notes.tsx'
import { asked, Questions } from './paper/Questions.tsx'
import { Offer } from './paper/Read.tsx'
import { Report } from './paper/Report.tsx'
import { still, Tool } from './pen/Tool.tsx'
import { Written } from './pen/Written.tsx'
import { loadMonth, originals, wording } from './sample.ts'
import { de } from './words/de.ts'
import { en } from './words/en.ts'
import { formats, type Lang } from './words/format.ts'

export interface Start {
  lang: Lang
  books: Book[]
}

/** One month being closed: the sample's first, its second, or the visitor's own files. */
interface Job {
  kind: 'first' | 'second' | 'own'
  books: Book[]
  memory?: Memory
  refused?: Pile['refused']
}

/** Three beats for every line of the calculation: find the cells, mark them, write the line. */
const BEATS = [470, 340, 500]
/** All lines are written, also those that an answer adds later. */
const WRITTEN = 1e6

export function App({ lang: first, books: sample }: Start) {
  const [lang, setLang] = useState(first)
  const [job, setJob] = useState<Job>({ kind: 'first', books: sample })
  const [answers, setAnswers] = useState<Record<string, string>>({})
  /** What the language model said since the page was opened. */
  const [heard, setHeard] = useState<Answers>()
  /** Who approved the report, and which numbers exactly. */
  const [signed, setSigned] = useState<Signed & { numbers: string }>()
  /** An answer somebody only points at. */
  const [guess, setGuess] = useState<Record<string, string>>()
  const [turn, setTurn] = useState(0)
  /** How far the calculation is written. Before the first beat the opening is on screen. */
  const [beat, setBeat] = useState(-1)
  const [view, setView] = useState<View>()

  const w = useMemo(() => {
    const sampleWords = job.kind === 'own' ? {} : lang === 'de' ? { regions: true } : wording
    return lang === 'de' ? de(formats('de'), sampleWords) : en(formats('en'), sampleWords)
  }, [lang, job.kind])
  const saved = job.kind === 'own' ? undefined : kept
  const model: Model = {
    saved,
    heard,
    onHeard: (more) =>
      setHeard((all) => ({
        notes: more.notes ? { ...all?.notes, ...more.notes } : all?.notes,
        names: more.names ?? all?.names,
        comments: { ...all?.comments, ...more.comments },
      })),
  }
  const [notes, names] = [heard?.notes ?? saved?.notes, heard?.names ?? saved?.names]
  const close = (more = {}) =>
    closeMonth({ books: job.books, memory: job.memory, hints: { notes, names }, answers: { ...answers, ...more } })!
  const report = useMemo(() => close(), [job, answers, notes, names])
  const preview = useMemo(() => (guess ? close(guess) : report), [report, guess])
  const leaves = useMemo(() => leavesOf(report), [job])
  const files = new Set(report.parts.now.map((p) => p.table.book.file)).size
  const numbers = JSON.stringify([report.month, report.total, answers])

  // ---- the calculation is written line by line
  const { lines } = report
  const end = lines.length * BEATS.length
  const open = beat < 0
  const running = !open && beat < end
  const at = Math.floor(beat / BEATS.length)
  useEffect(() => {
    if (!running) return
    const haste = Math.max(0.62, 1.12 - at * 0.09)
    const timer = setTimeout(() => setBeat(beat + 1 < end ? beat + 1 : WRITTEN), BEATS[beat % BEATS.length] * haste)
    return () => clearTimeout(timer)
  }, [beat, running])
  // When the last line is written, the result comes into view, and on a phone the first question with it.
  const done = !open && !running
  const seen = useRef(done)
  useEffect(() => {
    if (done && !seen.current)
      bring(
        (innerWidth < 900 && document.querySelector('.ask')) || document.querySelector('.result'),
        innerWidth < 900 ? 'end' : 'nearest',
      )
    seen.current = done
  }, [done])

  // The last answer settles the number. Then the clean copy comes into view below it.
  const pending = openOnes(report).length
  const waiting = useRef(0)
  useEffect(() => {
    const settled = waiting.current > 0 && !pending && !running && !open
    waiting.current = pending
    const result = document.querySelector('.result')
    if (!settled || still() || innerWidth < 900 || result!.getBoundingClientRect().top < 0) return
    const timer = setTimeout(() => bring(result, 'start'), 1300)
    return () => clearTimeout(timer)
  }, [pending, running, open])

  const pad = useRef<HTMLElement>(null)
  const desk = useRef<HTMLDivElement>(null)
  const from = useRef<DOMRect[]>(null)
  const places = () => [pad.current!, desk.current!.querySelector('.sheets')!].map((el) => el.getBoundingClientRect())
  const begin = (next?: Job) => {
    from.current = open ? places() : null
    if (next) {
      setJob(next)
      setAnswers({})
      setHeard(undefined)
    }
    setTurn(0)
    setGuess(undefined)
    setView(undefined)
    setBeat(still() ? WRITTEN : 0)
    scrollTo({ top: 0 })
  }
  // The squared pad and the sheets slide from where they lay to their working places.
  useLayoutEffect(() => {
    if (open || !from.current || still()) return
    const now = places()
    ;[pad.current!, desk.current!.querySelector('.sheets')!].forEach((el, i) => {
      const [a, b] = [from.current![i], now[i]]
      el.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: 'none' }], {
        duration: 760,
        easing: 'cubic-bezier(.3,.7,.15,1)',
      })
    })
    from.current = null
  }, [open])

  // ---- what the desk shows
  const question = running || open ? undefined : asked(report, turn)
  const clicked = view?.asked ? view.spots[0] : undefined
  const area = useArea(open, `${question?.id} ${lang} ${clicked?.row} ${clicked && numbers}`)
  const shown = useMemo<View>(
    () => view ?? { spots: running ? lines[at].entries : question ? spotsOf(question, leaves) : [] },
    [view, running, at, question, leaves],
  )
  const marked = useMemo(() => {
    if (open) return []
    const written = running ? lines.slice(0, Math.floor((beat + 2) / 3)) : lines
    const doubts = running
      ? []
      : openOnes(report)
          .filter((q) => !aboutNames(q) && !lines.some((l) => l.question === q))
          .map((q) => ({ cause: q.kind as Cause, entries: q.entries, open: true }))
    return [...doubts, ...written.map((l) => ({ ...l, open: !!l.question && !l.question.answer }))]
  }, [report, open, running, beat])
  const write = useCallback(
    (cause: Cause, e: Entry) => {
      const why = e.steps.find((s) => s.cause === cause)?.why
      return cause === 'currency'
        ? `× ${w.f.number(Number(why?.rate))}`
        : cause === 'scale'
          ? `× ${w.f.number(Number(why?.factor))}`
          : w.f.amount(worth(e))
    },
    [w],
  )

  /** On a phone a question lies on the pad, maybe out of sight. */
  const toQuestion = () =>
    void (innerWidth < 900 && requestAnimationFrame(() => bring(document.querySelector('.ask'), 'end')))
  const answer = (q: { id: string }, value: string | undefined) => {
    setGuess(undefined)
    if (!clicked) setView(undefined)
    setAnswers(({ [q.id]: _, ...rest }) => (value === undefined ? rest : { ...rest, [q.id]: value }))
    if (!clicked && !q.id.startsWith('apart:')) toQuestion()
  }
  const point = (spots: Spot[]) => setView({ spots })
  const cell = (spot: Spot) => {
    const e = entryAt(report, spot)
    if (e) setView({ spots: [e], asked: true })
  }
  const attempt = (q: { id: string }, a: string | undefined) => setGuess(a ? { [q.id]: a } : undefined)
  /** Puts this question on the desk. */
  const turnTo = (q: Question) => {
    setTurn(openOnes(report).indexOf(q))
    setView(undefined)
    toQuestion()
  }
  /** Both languages have an address of their own, but nobody has to start again to change. */
  const translate = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return
    e.preventDefault()
    if (document.getElementById('start')) history.replaceState(null, '', e.currentTarget.href)
    setLang(lang === 'de' ? 'en' : 'de')
  }
  const other = lang === 'de' ? '../?lang=en' : './de/'
  useEffect(() => {
    document.documentElement.lang = lang
    document.title = w.title
  }, [lang])

  // On a phone the desk folds away while the report is read, and returns when a number is tapped.
  const [reading, setReading] = useState(false)
  useEffect(() => {
    if (open || running) return setReading(false)
    let last = scrollY
    const look = () => {
      setReading(
        (pad.current?.querySelector('.report')?.getBoundingClientRect().top ?? innerHeight) < innerHeight * 0.72,
      )
      if (Math.abs(scrollY - last) > innerHeight * 0.35) {
        last = scrollY
        if (innerWidth < 900) setView(undefined)
      }
    }
    addEventListener('scroll', look, { passive: true })
    return () => removeEventListener('scroll', look)
  }, [open, running, view])

  const story = tell(preview)
  const total = preview.unknown
    ? { outcomes: [{ text: '?', weight: 1 }], label: w.result.unknown }
    : {
        outcomes: preview.outcomes.map((c, i) => ({ text: w.f.amount(c), weight: i ? 1 : 2 })),
        label:
          preview.outcomes.length > 1
            ? w.result.range(
                w.f.money(Math.min(...preview.outcomes), report.currency),
                w.f.money(Math.max(...preview.outcomes), report.currency),
              )
            : w.f.money(preview.total, report.currency),
      }

  return (
    <div className={open ? 'app open' : reading && !view ? 'app work reading' : 'app work'} lang={lang}>
      <section ref={desk} className="desk" aria-label={w.desk}>
        <header>
          <a className="mark" href="./">
            Reinschrift
          </a>
          <a
            className="link"
            href={other}
            onClick={translate}
            lang={lang === 'de' ? 'en' : 'de'}
            hrefLang={lang === 'de' ? 'en' : 'de'}
          >
            {w.language}
          </a>
        </header>
        {open && (
          <div className="claim">
            <h1>
              {w.opening.claim(report.previous, tell(report).naive!)} <span>{w.opening.twist}</span>
            </h1>
            <p>
              {w.opening.what} <span>{w.opening.asks}</span>
            </p>
          </div>
        )}
        <Desk
          leaves={leaves}
          fan={open}
          view={shown}
          lines={marked}
          w={w}
          write={write}
          area={area}
          live={running}
          onFront={(front) => setView({ spots: shown.spots, front })}
          onCell={cell}
        />
      </section>

      <main ref={pad} className="pad">
        {open ? (
          <div className="sketch">
            <p>{w.opening.sum(files)}</p>
            <Written
              className="huge"
              outcomes={[{ text: w.f.amount(report.naive), weight: 1 }]}
              draft
              label={w.f.money(report.naive)}
              delay={500}
              traced
            />
            <div className="act">
              <button type="button" className="go" onClick={() => begin()}>
                {w.opening.start}
              </button>
              <Drop w={w} small onPile={(pile) => begin({ kind: 'own', ...pile })} />
            </div>
            <small>{w.opening.fiction}</small>
          </div>
        ) : (
          <>
            <div className="top">
              <h1>
                {w.run.title} <span>{w.f.month(report.month)}</span>
              </h1>
              <p>{w.run.hint}</p>
            </div>
            <Calculation
              report={report}
              files={files}
              shown={running ? Math.floor((beat + 1) / 3) : lines.length}
              live={running}
              w={w}
              onShow={(l) => point(l.entries)}
            />
            {running && (
              <button type="button" className="link skip" onClick={() => setBeat(WRITTEN)}>
                {w.run.skip}
              </button>
            )}
          </>
        )}
        {!open && !running && (
          <>
            <div className="result">
              <Written className="total" {...total} draft={isVague(preview)} delay={0} />
              <p aria-live="polite">
                {verdict(preview, story)}{' '}
                {pending
                  ? `${w.result.open(pending, preview.unknown ? undefined : unsettled(preview))} ${w.result.reach(preview)}`
                  : job.kind === 'second'
                    ? w.next.nothing
                    : w.result.done(report.missing)}
              </p>
              {job.kind === 'own' && <Notes report={report} memory={job.memory} refused={job.refused} w={w} />}
            </div>
            {clicked && (
              <Fate
                {...{ report, w }}
                spot={clicked}
                onCell={cell}
                onAnswer={answer}
                onTry={attempt}
                onAsk={turnTo}
                onClose={() => setView(undefined)}
              />
            )}
            <Questions
              report={report}
              w={w}
              turn={turn}
              onTurn={() => {
                setTurn(turn + 1)
                setView(undefined)
                toQuestion()
              }}
              onAnswer={answer}
              onTry={attempt}
              tried={guess}
            />
            {job.kind === 'own' && <Offer {...{ report, w, model }} onShow={point} onAsk={turnTo} />}
            <Report
              report={report}
              w={w}
              originals={job.kind === 'own' ? undefined : originals}
              onShow={point}
              onAnswer={answer}
              model={model}
            >
              <Files
                key={`${lang} ${numbers}`}
                {...{ report, w, model }}
                sample={job.kind !== 'own'}
                signed={signed?.numbers === numbers ? signed : undefined}
                onSign={(by) => setSigned(by && { ...by, numbers })}
              />
            </Report>
            {job.kind === 'first' && (
              <Next report={report} w={w} onGo={(books) => begin({ kind: 'second', books, memory: report.memory })} />
            )}
            <section className="own">
              <h2>{w.own.title}</h2>
              <p>{w.own.text}</p>
              <p>{w.own.remember}</p>
              <Drop w={w} onPile={(pile) => begin({ kind: 'own', ...pile })} />
              {job.kind !== 'first' && (
                <p>
                  <button type="button" className="link" onClick={() => begin({ kind: 'first', books: sample })}>
                    {job.kind === 'own' ? w.own.again : w.next.back}
                  </button>
                </p>
              )}
            </section>
          </>
        )}
      </main>
      {!open && !running && <Back w={w} other={other} onTranslate={translate} />}
      <Label w={w} />
      <Tool />
    </div>
  )

  function verdict(r: Data, s: ReturnType<typeof tell>) {
    if (r.unknown) return w.result.unknown
    if (!s.change || s.naive === undefined || r.naive === r.total) return ''
    return (
      <>
        {w.result.versus(s.change.share, r.previous)}{' '}
        {w.result.without(
          r.missing,
          s.fresh.map((u) => u.name),
          r.previous,
        )}{' '}
        <span className="more">{w.result.naive(s.naive, r.missing.length ? r.previous : undefined)}</span>
      </>
    )
  }
}

/** The second month of the sample. Its files are fetched and read only now. */
function Next({ report, w, onGo }: { report: Data; w: ReturnType<typeof en>; onGo: (books: Book[]) => void }) {
  const month = shiftMonth(report.month, 1)
  const [books, setBooks] = useState<Book[]>()
  useEffect(() => void loadMonth(month).then(setBooks, () => undefined), [])
  if (!books) return null
  return (
    <section className="next">
      <h2>{w.next.title}</h2>
      <p>{w.next.text(month, books.length)}</p>
      <button type="button" className="go" onClick={() => onGo(books)}>
        {w.next.go(month)}
      </button>
    </section>
  )
}

const bring = (el: Element | null, block: ScrollLogicalPosition) =>
  el?.scrollIntoView({ block, behavior: still() ? 'auto' : 'smooth' })

/** The cells that raised a question. For the spellings of a name these are the names, not the amounts. */
function spotsOf(q: Question, leaves: ReturnType<typeof leavesOf>): Spot[] {
  if (q.kind !== 'same' && q.kind !== 'names') return q.entries
  const rare = q.entries.filter((e) => String(q.why.b).toLowerCase() === e.party.toLowerCase())
  return (rare.length ? rare : q.entries).map((e) => ({
    ...e,
    column: leaves.find((l) => l.key === `${e.file}|${e.sheet}`)?.names ?? e.column,
  }))
}

/** The part of the window that is desk. A question lies on its lower half. */
function useArea(open: boolean, question: string): Area {
  const [area, setArea] = useState<Area>({ width: 0, height: 0, top: 0 })
  useLayoutEffect(() => {
    const measure = () => {
      const [card, desk] = ['.ask', '.desk'].map((name) => document.querySelector<HTMLElement>(name))
      setArea(
        innerWidth < 900
          ? { width: innerWidth, height: (desk?.offsetHeight ?? innerHeight * 0.34) - 40, top: 40 }
          : { width: innerWidth * 0.4, height: innerHeight - 132 - (card ? card.offsetHeight + 36 : 0), top: 132 },
      )
    }
    measure()
    addEventListener('resize', measure)
    return () => removeEventListener('resize', measure)
  }, [open, question])
  return area
}
