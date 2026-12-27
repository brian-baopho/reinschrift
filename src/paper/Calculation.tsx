// The column sum: from what Excel adds up to what is right. One digit per square, one line per
// cause, and every line can show its cells.

import { useEffect, useRef } from 'react'
import type { Line, Report } from '../engine/close.ts'
import { still } from '../pen/Tool.tsx'
import { facts, type Words } from '../words/en.ts'
import { Written } from '../pen/Written.tsx'

interface Props {
  report: Report
  files: number
  /** How many lines are on the paper already. */
  shown: number
  /** Lines are written while the visitor watches. */
  live: boolean
  w: Words
  onShow: (line: Line) => void
}

export const isOpen = (line: Line) => !!line.question && !line.question.answer

export function Calculation({ report, files, shown, live, w, onShow }: Props) {
  const list = useRef<HTMLOListElement>(null)
  // On small screens the page follows the pen.
  useEffect(() => {
    if (live && !still()) list.current!.lastElementChild!.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [shown, live])
  const amount = (cents: number) => w.f.amount(Math.abs(cents))
  const digits = Math.max(
    ...[report.naive, report.total, ...report.lines.map((l) => l.change)].map(
      (c) => amount(c).replace(/\D/g, '').length,
    ),
  )
  const write = (text: string, draft: boolean, delay: number | null) => (
    <Written outcomes={[{ text, weight: 1 }]} draft={draft} squares label={text} delay={delay} />
  )
  return (
    <ol ref={list} className="sum" style={{ '--digits': digits } as React.CSSProperties}>
      <li>
        <span className="sign">{report.naive < 0 && write('−', true, null)}</span>
        <span className="figure">{write(amount(report.naive), true, null)}</span>
        <span className="say">{w.run.naive(files, report)}</span>
      </li>
      {report.lines.slice(0, shown).map((line, i) => {
        const draft = isOpen(line)
        const delay = live && i === shown - 1 ? 0 : null
        return (
          <li key={line.cause + (line.question?.id ?? '')}>
            <span className="sign">{write(line.change < 0 ? '−' : '+', draft, delay)}</span>
            <span className="figure">{write(amount(line.change), draft, delay)}</span>
            <button type="button" className={`say ${draft ? 'draft' : ''}`} onClick={() => onShow(line)}>
              <span>
                <b>{w.f.list(facts(line).units.map(w.unit))}:</b> {w.line(line, report)}
              </span>
            </button>
          </li>
        )
      })}
    </ol>
  )
}
