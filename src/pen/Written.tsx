// A number written by hand. If only one number is possible, it is written in ink. If several are,
// the digits they share are in ink. Every other place shows the assumed digit in pencil and the other
// possible ones faintly behind it. Nobody has to be told that such a number is not settled yet.

import { useEffect, useRef, useState } from 'react'
import { advance, leaning, paths, strokes } from './glyphs.ts'
import { graphite, ink, pencil } from './pen.ts'
import { still, touch } from './Tool.tsx'

export interface Outcome {
  /** The finished text, for example "1.362.247,76". */
  text: string
  /** How likely it is. The first outcome can be read, the others shine through the more, the likelier they are. */
  weight: number
}

/** One place of the number: the characters it could hold and how strongly each is drawn. */
export type Place = { char: string; weight: number }[]

/**
 * Lines the possible numbers up at their right edge and collects the characters of each place, first the one of the
 * first number.
 */
export function places(outcomes: Outcome[]): Place[] {
  const width = Math.max(...outcomes.map((o) => o.text.length))
  const sum = outcomes.reduce((s, o) => s + o.weight, 0) || 1
  return Array.from({ length: width }, (_, i) => {
    const found = new Map<string, number>()
    for (const o of outcomes) {
      const char = o.text[i - width + o.text.length] ?? ' '
      found.set(char, (found.get(char) ?? 0) + o.weight / sum)
    }
    const [first, ...rest] = [...found].map(([char, weight]) => ({ char, weight }))
    return [first, ...rest.sort((a, b) => b.weight - a.weight)]
  })
}

interface Props {
  outcomes: Outcome[]
  /** Pencil although there is only one number: the sum nobody has checked. */
  draft?: boolean
  /** One digit per square: separators sit on the line between two squares. */
  squares?: boolean
  /** Read out instead of the drawing. */
  label: string
  /** Milliseconds before the pen starts; null shows the finished number at once. */
  delay?: number | null
  /** Faint digits to trace, as in a first writing book. They are part of the page before any code runs. */
  traced?: boolean
  className?: string
}

/** Width of a character in digits. */
const gap = (char: string, squares: boolean) => (squares ? (char === '.' || char === ',' ? 0 : 1) : advance(char))

/** Milliseconds for one digit, and from the start of one to the start of the next. */
const DIGIT = 260
const NEXT = 62

/** One digit is as wide as the font size of the element around it, so style sheets decide how large a number is. */
export function Written({
  outcomes,
  draft = false,
  squares = false,
  label,
  delay = null,
  traced = false,
  className,
}: Props) {
  const box = useRef<HTMLSpanElement>(null)
  const inkCanvas = useRef<HTMLCanvasElement>(null)
  const leadCanvas = useRef<HTMLCanvasElement>(null)
  /** What is on the page now, to know what has to change. */
  const shown = useRef<Place[] | null>(null)
  const [cell, setCell] = useState(0)
  const [written, setWritten] = useState(false)
  const now = places(outcomes)
  const key = JSON.stringify([now, draft, cell, squares])

  // In digits: the size of the box, and the room around it for strokes that reach further.
  const wide = now.reduce((w, p) => w + gap(p[0].char, squares), 0)
  const unit = 1 / (squares ? 128 : 114)
  const pad = { left: 0.14, right: 0.3, top: unit * 12, bottom: unit * 30 }
  const high = 140 * unit

  useEffect(() => {
    const read = () => {
      if (box.current) setCell(parseFloat(getComputedStyle(box.current).fontSize))
    }
    read()
    const watch = new ResizeObserver(read)
    watch.observe(box.current!)
    return () => watch.disconnect()
  }, [])

  useEffect(() => {
    if (!cell) return
    const scale = cell * unit
    const [width, height] = [(wide + pad.left + pad.right) * cell, (high + pad.top + pad.bottom) * cell]
    const [a, b] = [inkCanvas.current!, leadCanvas.current!]
    const density = Math.min(3, devicePixelRatio || 1)
    const contexts = [a, b].map((canvas) => {
      canvas.width = Math.ceil(width * density)
      canvas.height = Math.ceil(height * density)
      const ctx = canvas.getContext('2d')!
      ctx.scale(density, density)
      return ctx
    })
    const [pen, lead] = contexts
    const style = getComputedStyle(box.current!)
    const colour = { wet: style.getPropertyValue('--ink-wet'), dry: style.getPropertyValue('--ink-dry') }
    const grey = graphite(lead, style.getPropertyValue('--lead-rgb'))

    // Where each place starts.
    const at: number[] = []
    now.reduce((x, p) => {
      const separator = squares && (p[0].char === '.' || p[0].char === ',')
      at.push(separator ? x - cell * 0.14 : x + (squares ? cell * 0.02 : 0))
      return x + gap(p[0].char, squares) * cell
    }, pad.left * cell)

    const sure = (p: Place) => p.length === 1 && !draft
    const before = shown.current
    const same = (p: Place, i: number) => {
      const q = before?.[i - now.length + before.length]
      return !!q && JSON.stringify(q) === JSON.stringify(p)
    }
    const quick = delay === null || still()
    let order = 0
    const jobs = now.map((p, i) => ({
      place: p,
      x: at[i],
      seed: i * 7 + p.length,
      start: quick || (before && same(p, i)) ? -1e6 : (delay ?? 0) + (p[0].char === ' ' ? 0 : order++) * NEXT,
      wet: 0,
      dry: 0,
    }))
    shown.current = now

    const drawLead = (time: number) => {
      lead.clearRect(0, 0, width, height)
      for (const job of jobs) {
        if (sure(job.place)) continue
        const progress = Math.min(1, Math.max(0, (time - job.start) / DIGIT))
        job.place.forEach(({ char, weight }, n) => {
          const strength = n ? 0.16 + 0.3 * weight : 0.95
          for (const s of strokes(char))
            pencil(lead, s, job.x, pad.top * cell, scale, progress, grey, job.seed + n * 31, strength, n ? 1 : 3)
        })
      }
    }
    const drawInk = (time: number) => {
      for (const job of jobs) {
        if (!sure(job.place)) continue
        const all = strokes(job.place[0].char)
        const wet = Math.min(1, Math.max(0, (time - job.start) / DIGIT))
        const dry = Math.min(1, Math.max(0, (time - job.start - 190) / (DIGIT * 1.5)))
        for (const [layer, to] of [
          ['wet', wet],
          ['dry', dry],
        ] as const) {
          const from = job[layer]
          if (to <= from) continue
          // A digit of two strokes is one movement of the hand: each stroke gets its share.
          all.forEach((s, n) => {
            const part = (v: number) => Math.min(1, Math.max(0, v * all.length - n))
            if (part(to) > part(from))
              ink(
                pen,
                s,
                job.x,
                pad.top * cell,
                scale,
                part(from),
                part(to),
                colour,
                layer,
                squares ? (/[.,]/.test(job.place[0].char) ? 2.1 : 1.6) : 1,
              )
          })
          job[layer] = to
        }
      }
    }

    /** Takes the visible pen along to the place that is being written now. */
    const follow = (time: number) => {
      const job = jobs.findLast((j) => time >= j.start && time < j.start + DIGIT && j.place[0].char !== ' ')
      if (!job) return
      const all = strokes(job.place[0].char)
      const progress = ((time - job.start) / DIGIT) * all.length
      const stroke = all[Math.min(all.length - 1, Math.floor(progress))]
      const p = stroke[Math.min(stroke.length - 1, Math.floor((progress % 1) * stroke.length))]
      const page = a.getBoundingClientRect()
      touch(
        page.left + job.x + p.x * scale,
        page.top + pad.top * cell + p.y * scale,
        sure(job.place) ? 'pen' : 'pencil',
      )
    }

    const start = performance.now()
    const end = Math.max(...jobs.map((j) => j.start)) + DIGIT * 1.5 + 260
    let frame = 0
    const tick = (stamp: number) => {
      const time = quick ? 1e6 : stamp - start
      drawLead(time)
      drawInk(time)
      if (!quick) follow(time)
      if (time < end) frame = requestAnimationFrame(tick)
      else setWritten(true)
    }
    tick(start)
    return () => cancelAnimationFrame(frame)
    // The key holds everything that changes the drawing.
    // eslint-disable-next-line
  }, [key])

  const size = [wide + pad.left + pad.right, high + pad.top + pad.bottom]
  const place = { left: `${-pad.left}em`, top: `${-pad.top}em`, width: `${size[0]}em`, height: `${size[1]}em` }
  let x = pad.left
  return (
    <span
      ref={box}
      className={`written ${className ?? ''}`}
      role="img"
      aria-label={label}
      style={{ width: `${wide}em`, height: `${high}em` }}
    >
      {traced && !written && (
        <svg
          aria-hidden
          viewBox={size.map((s) => (s / unit).toFixed(1)).reduce((all, s) => `${all} ${s}`, '0 0')}
          style={place}
        >
          {now.map(([{ char }], i) => {
            const at = x
            x += gap(char, squares)
            return paths(char).map((d, n) => (
              <path key={`${i} ${n}`} d={d} transform={leaning(at / unit, pad.top / unit)} />
            ))
          })}
        </svg>
      )}
      {[leadCanvas, inkCanvas].map((ref, i) => (
        <canvas key={i} ref={ref} aria-hidden style={place} />
      ))}
    </span>
  )
}
