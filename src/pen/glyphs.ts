// The digits of the app, as the strokes a hand makes. They follow the numerals German children
// learn at school: the 1 has an upstroke, the 7 a bar. The upstroke is short, or readers from
// other countries take the 1 for a 7. Every stroke is one SVG path in a box 100 wide and 140 high;
// pen.ts walks along it.

const STROKES: Record<string, string[]> = {
  '0': ['M62 8C40 -4 12 22 12 72C12 116 28 140 48 140C74 140 88 104 88 66C88 30 76 6 54 6'],
  '1': ['M36 36C47 28 58 17 66 3C66 48 65 96 64 140'],
  '2': ['M18 36C20 12 40 0 58 2C80 4 88 22 82 44C74 74 40 108 14 137C30 129 46 137 62 139C74 140 85 136 93 127'],
  '3': [
    'M20 24C28 7 47 0 62 4C83 10 85 36 68 52C60 60 49 64 40 64C62 62 87 74 86 100C86 126 64 141 44 140C28 140 16 131 11 116',
  ],
  '4': ['M56 2C46 36 29 68 9 95C36 93 64 93 93 93', 'M71 52C70 84 68 112 64 141'],
  '5': ['M34 8C31 26 28 42 23 61C36 50 56 47 70 57C91 72 89 112 66 130C48 144 24 140 11 122', 'M34 8C50 10 68 9 86 5'],
  '6': ['M76 3C45 16 16 56 14 97C13 124 30 140 50 140C72 140 86 122 84 100C82 80 66 70 50 72C32 74 18 90 14 106'],
  '7': ['M13 9C36 14 62 12 88 6C70 44 52 88 42 141', 'M28 76C44 73 62 72 79 70'],
  '8': [
    'M77 23C69 4 42 -2 28 14C14 34 34 54 52 66C76 82 88 98 80 120C70 144 32 146 20 122C10 98 34 78 54 64C72 52 85 40 77 21',
  ],
  '9': ['M81 30C75 8 50 -2 32 10C12 24 12 56 30 66C50 76 74 60 82 28C83 66 79 104 65 126C55 142 35 144 20 132'],
  ',': ['M20 126C24 138 17 153 5 164'],
  '.': ['M12 129C17 131 19 137 15 141C11 142 8 137 12 131'],
  '€': [
    'M88 27C70 2 36 4 24 44C14 84 28 140 60 140C74 140 85 132 93 119',
    'M4 58C26 56 50 55 72 54',
    'M2 83C24 82 44 81 64 80',
  ],
  '−': ['M12 78C32 76 54 76 78 75'],
  '+': ['M12 78C32 76 54 76 78 75', 'M46 44C45 67 44 90 43 111'],
  '%': [
    'M32 8C14 8 8 46 25 48C43 49 50 9 32 8',
    'M90 2C68 46 40 94 14 140',
    'M76 92C58 92 52 131 69 133C87 134 94 93 76 92',
  ],
  '?': ['M22 34C24 10 44 0 60 4C82 10 84 36 66 54C54 66 48 76 47 98', 'M44 132C46 134 47 137 46 140'],
}

/** Everything leans to the right, like the school script. */
const SLANT = 0.22

/** A character as SVG paths, and how to place it upright in its box: "x y" is the upper left corner. */
export const paths = (char: string) => STROKES[char] ?? []
export const leaning = (x: number, y: number) =>
  `matrix(1 0 ${-SLANT} 1 ${(x + 140 * SLANT).toFixed(1)} ${y.toFixed(1)})`

export interface Point {
  x: number
  y: number
  /** 0 at the start of the stroke, 1 at its end. */
  t: number
  /** The direction in which the pen moves. */
  angle: number
}

const cache = new Map<string, Point[][]>()

/** The points of a character, evenly spaced, one list per stroke. */
export function strokes(char: string): Point[][] {
  let found = cache.get(char)
  if (!found) cache.set(char, (found = (STROKES[char] ?? []).map(walk)))
  return found
}

/** Separators and signs are narrower than digits. The unit is one digit. */
export function advance(char: string): number {
  if (char === '.' || char === ',') return 0.36
  if (char === ' ' || char === '\u00a0') return 0.36
  return 1
}

function walk(path: string): Point[] {
  const n = path.match(/-?[\d.]+/g)!.map(Number)
  const raw: { x: number; y: number }[] = [{ x: n[0], y: n[1] }]
  for (let i = 2; i < n.length; i += 6) {
    const from = raw[raw.length - 1]
    const [ax, ay, bx, by, x, y] = n.slice(i, i + 6)
    const steps = 48
    for (let s = 1; s <= steps; s++) {
      const u = s / steps
      const v = 1 - u
      raw.push({
        x: v ** 3 * from.x + 3 * v * v * u * ax + 3 * v * u * u * bx + u ** 3 * x,
        y: v ** 3 * from.y + 3 * v * v * u * ay + 3 * v * u * u * by + u ** 3 * y,
      })
    }
  }
  const slanted = raw.map((p) => ({ x: p.x + (140 - p.y) * SLANT, y: p.y }))

  // Even steps along the path, so that the pen moves at one speed.
  const length = [0]
  for (let i = 1; i < slanted.length; i++)
    length.push(length[i - 1] + Math.hypot(slanted[i].x - slanted[i - 1].x, slanted[i].y - slanted[i - 1].y))
  const total = length[length.length - 1]
  const count = Math.max(4, Math.round(total))
  const points: Point[] = []
  let k = 0
  for (let i = 0; i <= count; i++) {
    const at = (total * i) / count
    while (k < length.length - 2 && length[k + 1] < at) k++
    const part = (at - length[k]) / (length[k + 1] - length[k] || 1)
    points.push({
      x: slanted[k].x + (slanted[k + 1].x - slanted[k].x) * part,
      y: slanted[k].y + (slanted[k + 1].y - slanted[k].y) * part,
      t: i / count,
      angle: 0,
    })
  }
  points.forEach((p, i) => {
    const a = points[Math.max(0, i - 1)]
    const b = points[Math.min(points.length - 1, i + 1)]
    p.angle = Math.atan2(b.y - a.y, b.x - a.x)
  })
  return points
}
