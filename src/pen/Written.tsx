// A number written by hand. If only one number is possible, it is written in ink. If several are,
// the digits they share are in ink and every other place shows all its possible digits in pencil,
// on top of each other. Nobody has to be told that such a number is not settled yet.

import { useEffect, useRef } from 'react'
import { advance, strokes } from './glyphs.ts'
import { graphite, ink, pencil } from './pen.ts'

export interface Outcome {
  /** The finished text, for example "1.362.247,76". */
  text: string
  /** How likely it is; the most likely digits are drawn a little darker. */
  weight: number
}

/** One place of the number: the characters it could hold and how strongly each is drawn. */
export type Place = { char: string; weight: number }[]

/** Lines the possible numbers up at their right edge and collects the characters of each place. */
export function places(outcomes: Outcome[]): Place[] {
  const width = Math.max(...outcomes.map((o) => o.text.length))
  const sum = outcomes.reduce((s, o) => s + o.weight, 0) || 1
  return Array.from({ length: width }, (_, i) => {
    const found = new Map<string, number>()
    for (const o of outcomes) {
      const char = o.text[i - width + o.text.length] ?? ' '
      found.set(char, (found.get(char) ?? 0) + o.weight / sum)
    }
    return [...found].map(([char, weight]) => ({ char, weight })).sort((a, b) => b.weight - a.weight)
  })
}

interface Props {
  outcomes: Outcome[]
  /** Pencil although there is only one number: the sum nobody has checked. */
  draft?: boolean
  /** Width of one digit in CSS pixels. */
  cell: number
  /** One digit per square: separators sit on the line between two squares. */
  squares?: boolean
  /** Read out instead of the drawing. */
  label: string
  /** Milliseconds before the pen starts; null shows the finished number at once. */
  delay?: number | null
  className?: string
}

/** Milliseconds for one digit, and from the start of one to the start of the next. */
const DIGIT = 260
const NEXT = 62

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export function Written({ outcomes, draft = false, cell, squares = false, label, delay = null, className }: Props) {
  const box = useRef<HTMLSpanElement>(null)
  const inkCanvas = useRef<HTMLCanvasElement>(null)
  const leadCanvas = useRef<HTMLCanvasElement>(null)
  /** What is on the page now, to know what has to change. */
  const shown = useRef<Place[] | null>(null)
  const now = places(outcomes)
  const key = JSON.stringify([now, draft, cell, squares])

  const scale = cell / (squares ? 128 : 114)
  const gap = (char: string) => (squares ? (char === '.' || char === ',' ? 0 : 1) : advance(char)) * cell
  const width = now.reduce((w, p) => w + gap(p[0].char), 0)
  const pad = { left: cell * 0.14, right: cell * 0.3, top: scale * 12, bottom: scale * 30 }
  const height = 140 * scale + pad.top + pad.bottom

  useEffect(() => {
    const [a, b] = [inkCanvas.current!, leadCanvas.current!]
    const density = Math.min(3, devicePixelRatio || 1)
    const contexts = [a, b].map((canvas) => {
      canvas.width = Math.ceil((width + pad.left + pad.right) * density)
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
      at.push(separator ? x - cell * 0.17 : x + (squares ? cell * 0.02 : 0))
      return x + gap(p[0].char)
    }, pad.left)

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
      lead.clearRect(0, 0, width + pad.left + pad.right, height)
      for (const job of jobs) {
        if (sure(job.place)) continue
        const progress = Math.min(1, Math.max(0, (time - job.start) / DIGIT))
        job.place.forEach(({ char, weight }, n) => {
          const strength = draft ? 0.95 : 0.34 + 0.6 * weight
          for (const s of strokes(char)) pencil(lead, s, job.x, pad.top, scale, progress, grey, job.seed + n * 31, strength, draft ? 3 : 2)
        })
      }
    }
    const drawInk = (time: number) => {
      for (const job of jobs) {
        if (!sure(job.place)) continue
        const all = strokes(job.place[0].char)
        const wet = Math.min(1, Math.max(0, (time - job.start) / DIGIT))
        const dry = Math.min(1, Math.max(0, (time - job.start - 190) / (DIGIT * 1.5)))
        for (const [layer, to] of [['wet', wet], ['dry', dry]] as const) {
          const from = job[layer]
          if (to <= from) continue
          // A digit of two strokes is one movement of the hand: each stroke gets its share.
          all.forEach((s, n) => {
            const part = (v: number) => Math.min(1, Math.max(0, v * all.length - n))
            if (part(to) > part(from)) ink(pen, s, job.x, pad.top, scale, part(from), part(to), colour, layer, squares ? 1.35 : 1)
          })
          job[layer] = to
        }
      }
    }

    const start = performance.now()
    const end = Math.max(...jobs.map((j) => j.start)) + DIGIT * 1.5 + 260
    let frame = 0
    const tick = (stamp: number) => {
      const time = quick ? 1e6 : stamp - start
      drawLead(time)
      drawInk(time)
      if (time < end) frame = requestAnimationFrame(tick)
    }
    tick(start)
    return () => cancelAnimationFrame(frame)
    // The key holds everything that changes the drawing.
    // eslint-disable-next-line
  }, [key])

  return (
    <span ref={box} className={`written ${className ?? ''}`} role="img" aria-label={label} style={{ width: width + 1, height: 140 * scale }}>
      {[leadCanvas, inkCanvas].map((ref, i) => (
        <canvas key={i} ref={ref} aria-hidden style={{ left: -pad.left, top: -pad.top, width: width + pad.left + pad.right, height }} />
      ))}
    </span>
  )
}
