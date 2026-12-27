// Two ways to put a stroke on the page.
//
// Ink is certain. A fountain pen leaves a wide or a narrow line depending on its direction, and
// the ink is dark while it is wet and turns royal blue as it dries.
// Pencil is not certain yet. It is grey, thin, and the paper shows through.

import type { Point } from './glyphs.ts'

export interface Ink {
  /** Fresh ink, dry ink: "r, g, b". */
  wet: string
  dry: string
}

/** The nib is held like this, so upstrokes are thin and downstrokes are thick. */
const NIB = -0.72

/**
 * Draws the part of a stroke between two moments. `scale` turns the box of 100 x 140 into pixels.
 * The dry colour follows the wet one a little later, which is why both have their own call.
 */
export function ink(
  ctx: CanvasRenderingContext2D,
  points: Point[],
  x: number,
  y: number,
  scale: number,
  from: number,
  to: number,
  colour: Ink,
  layer: keyof Ink,
  weight = 1,
) {
  const last = points.length - 1
  const [first, end] = [Math.max(0, Math.floor(from * last)), Math.min(last, Math.floor(to * last))]
  // Small digits need fewer stamps: the next one starts well inside the one before.
  const step = Math.max(1, Math.floor(0.7 / scale))
  const nib = 7.8 * weight
  ctx.fillStyle = layer === 'wet' ? `rgb(${colour.wet})` : `rgba(${colour.dry}, 0.5)`
  for (let i = first; i <= end; i += step) {
    const p = points[i]
    const broad = 0.42 + 0.72 * Math.abs(Math.sin(p.angle - NIB))
    const pressure = 0.62 + 0.38 * Math.sqrt(Math.max(0, Math.min(1, p.t * 9, (1 - p.t) * 12)))
    const width = nib * broad * pressure * scale
    if (layer === 'dry') ctx.globalAlpha = 0.55 + 0.45 * Math.sin(p.t * 7.3 + x * 0.13) ** 2
    ctx.beginPath()
    if (layer === 'wet') ctx.ellipse(x + p.x * scale, y + p.y * scale, width * 0.5, width * 0.37, NIB, 0, 7)
    else ctx.ellipse(x + p.x * scale, y + p.y * scale, width * 0.41, width * 0.29, NIB, 0, 7)
    ctx.fill()
  }
  ctx.globalAlpha = 1
}

/** The same number always gives the same random numbers, so a digit looks the same on every redraw. */
export function dice(seed: number) {
  let s = (seed * 48271 + 11) % 2147483647
  return () => (s = (s * 48271) % 2147483647) / 2147483647
}

/** Draws a stroke in pencil: a few light lines that do not quite meet, as in a sketch. */
export function pencil(
  ctx: CanvasRenderingContext2D,
  points: Point[],
  x: number,
  y: number,
  scale: number,
  to: number,
  graphite: CanvasPattern | string,
  seed: number,
  strength: number,
  lines = 2,
) {
  const last = points.length - 1
  const end = Math.min(last, Math.floor(to * last))
  if (end < 1) return
  ctx.strokeStyle = graphite
  ctx.lineCap = ctx.lineJoin = 'round'
  for (let n = 0; n < lines; n++) {
    const roll = dice(seed * 97 + n * 13 + 7)
    const [dx, dy, stretch, phase] = [
      (roll() - 0.5) * 4.2,
      (roll() - 0.5) * 3.4,
      1 + (roll() - 0.5) * 0.045,
      roll() * 6,
    ]
    ctx.lineWidth = Math.max(0.9, scale * (2.1 + roll() * 1.1))
    ctx.globalAlpha = strength * (0.72 + roll() * 0.28)
    ctx.beginPath()
    for (let i = 0; i <= end; i += 3) {
      const p = points[i]
      const px = x + (p.x * stretch + dx + Math.sin(p.t * 9 + phase) * 1.2) * scale
      const py = y + (p.y + dy + Math.cos(p.t * 7 + phase) * 1.1) * scale
      if (i) ctx.lineTo(px, py)
      else ctx.moveTo(px, py)
    }
    ctx.stroke()
  }
  ctx.globalAlpha = 1
}

const tiles = new Map<string, HTMLCanvasElement>()

/** Graphite only stays on the tips of rough paper. This is a tile of that paper in pencil grey. */
export function graphite(ctx: CanvasRenderingContext2D, colour: string): CanvasPattern | string {
  let tile = tiles.get(colour)
  if (!tile) {
    const size = 240
    tile = document.createElement('canvas')
    tile.width = tile.height = size
    const t = tile.getContext('2d')!
    const image = t.createImageData(size, size)
    const roll = dice(4)
    const rough = Float32Array.from({ length: size * size }, roll)
    const [r, g, b] = colour.split(',').map(Number)
    for (let i = 0; i < size * size; i++) {
      // The mean of a pixel and two neighbours makes grains instead of dust.
      const h = (rough[i] * 2 + rough[(i + 1) % (size * size)] + rough[(i + size) % (size * size)]) / 4
      image.data.set([r, g, b, 255 * Math.min(1, Math.max(0.1, (h - 0.24) * 2.6))], i * 4)
    }
    t.putImageData(image, 0, 0)
    tiles.set(colour, tile)
  }
  return ctx.createPattern(tile, 'repeat') ?? `rgb(${colour})`
}
