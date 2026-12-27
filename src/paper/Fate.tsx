// Somebody clicked an amount in a file and wants to know what became of it. The last word is theirs:
// they can take it out, or count it whatever the rules say.

import { type KeyboardEvent, useEffect, useRef } from 'react'
import type { Spot } from '../desk/Desk.tsx'
import type { Report } from '../engine/close.ts'
import { address } from '../engine/read.ts'
import { aboutNames, entryAt } from '../engine/story.ts'
import { type Question, worth } from '../engine/types.ts'
import type { Words } from '../words/en.ts'

interface Props {
  report: Report
  spot: Spot
  w: Words
  onCell: (spot: Spot) => void
  onAnswer: (q: { id: string }, answer: string | undefined) => void
  onTry: (q: { id: string }, answer: string | undefined) => void
  onAsk: (q: Question) => void
  onClose: () => void
}

export function Fate({ report: r, spot, w, onCell, onAnswer, onTry, onAsk, onClose }: Props) {
  const t = w.fate
  const box = useRef<HTMLElement>(null)
  useEffect(() => box.current?.focus({ preventScroll: true }), [])
  const e = entryAt(r, spot)
  if (!e) return null

  const rows = r.entries
    .filter((o) => o.file === e.file && o.sheet === e.sheet && o.column === e.column)
    .sort((a, b) => a.row - b.row)
  const [above, below] = [rows[rows.indexOf(e) - 1], rows[rows.indexOf(e) + 1]]
  const about = r.questions.filter((q) => q.entries.includes(e) && !aboutNames(q))
  const hand = about.find((q) => q.kind === 'hand')
  const open = about.find((q) => !q.answer)
  const counts = worth(e)
  const steps = e.steps.filter((s) => s.change && s.cause !== 'hand')
  const reasons = [
    ...steps
      .filter((s) => !s.question)
      .map((s) => w.line({ cause: s.cause, entries: [e] }, r).replace(/^./, (c) => c.toUpperCase())),
    ...about.filter((q) => q.answer && q !== hand).map((q) => w.decided(q, r)),
  ]
  const text = hand
    ? hand.answer === 'out'
      ? t.struck
      : t.kept
    : open
      ? t.open
      : e.written === undefined && !counts
        ? t.nothing
        : !reasons.length
          ? t.same
          : ''
  const own = { id: `cell:${e.key}` }
  const last = hand
    ? { label: t.undo, does: () => onAnswer(hand, undefined) }
    : open
      ? { label: t.ask, does: () => onAsk(open) }
      : counts
        ? { label: t.strike, does: () => onAnswer(own, 'out'), tries: 'out' }
        : e.written !== undefined
          ? { label: t.count, does: () => onAnswer(own, 'in'), tries: 'in' }
          : undefined
  const keys = (k: KeyboardEvent) => {
    const to = k.key === 'ArrowUp' ? above : k.key === 'ArrowDown' ? below : undefined
    if (k.key === 'Escape') onClose()
    if (to) onCell(to)
    if (to) k.preventDefault()
  }
  return (
    <section
      ref={box}
      className="ask fate"
      tabIndex={-1}
      aria-label={t.cell(address(e.row, e.column))}
      onKeyDown={keys}
    >
      <p className="count">
        <span>{t.cell(address(e.row, e.column))}</span>
        <span>
          {above && (
            <button type="button" className="link" onClick={() => onCell(above)}>
              {t.up}
            </button>
          )}
          {below && (
            <button type="button" className="link" onClick={() => onCell(below)}>
              {t.down}
            </button>
          )}
          <button type="button" className="link" onClick={onClose}>
            {t.close}
          </button>
        </span>
      </p>
      <div aria-live="polite">
        <h2>{counts ? t.counts(w.f.money(counts, r.currency), e.unit) : t.out}</h2>
        <p>{[...(hand?.answer === 'out' ? [] : reasons), text].filter(Boolean).join(' ')}</p>
      </div>
      {last && (
        <button
          type="button"
          className="last"
          onClick={() => {
            onTry(own, undefined)
            last.does()
          }}
          onPointerEnter={(p) => p.pointerType === 'mouse' && last.tries && onTry(own, last.tries)}
          onPointerLeave={() => onTry(own, undefined)}
        >
          {last.label}
        </button>
      )}
    </section>
  )
}
