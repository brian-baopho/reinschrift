// The pen and the pencil that can be seen while something is written. Whoever draws a stroke tells
// the tool where the tip is; the tool glides there and lies down when nothing more comes.

import { useEffect, useRef } from 'react'

export type Kind = 'pen' | 'pencil'

const now = { x: 0, y: 0, kind: 'pen' as Kind, until: 0 }
let wake: (() => void) | undefined

/** The tip touches the paper here, in pixels of the window. */
export function touch(x: number, y: number, kind: Kind) {
  now.x = x
  now.y = y
  now.kind = kind
  now.until = performance.now() + 420
  wake?.()
}

export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export function Tool() {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let frame = 0
    let [x, y, lift] = [0, 0, 1]
    const step = (time: number) => {
      const writing = time < now.until
      const far = Math.hypot(now.x - x, now.y - y)
      // Close to the paper the tip follows exactly, on the way to the next place it glides.
      const pull = lift > 0.98 && !writing ? 1 : far > 70 ? 0.2 : 0.62
      x += (now.x - x) * pull
      y += (now.y - y) * pull
      lift += ((writing ? 0 : 1) - lift) * (writing ? 0.3 : 0.12)
      const el = box.current
      if (!el) return
      const height = Math.min(1, lift + Math.min(0.5, far / 900))
      el.dataset.kind = now.kind
      el.style.opacity = String(Math.min(1, (1 - lift) * 1.6))
      el.style.transform = `translate(${x + height * 30}px, ${y + height * 22}px)`
      // The hand is below the line, so the pen never covers what is already written.
      el.style.setProperty('--lean', `${126 - height * 6 + Math.sin(time / 90) * (1 - lift) * 1.1}deg`)
      const away = lift > 0.985 && !writing
      if (away) el.style.opacity = '0'
      frame = away ? 0 : requestAnimationFrame(step)
    }
    wake = () => {
      if (frame) return
      ;[x, y] = [now.x + 80, now.y + 60]
      frame = requestAnimationFrame(step)
    }
    return () => {
      wake = undefined
      cancelAnimationFrame(frame)
    }
  }, [])
  return (
    <div ref={box} className="tool" aria-hidden="true">
      <svg width="60" height="330" viewBox="-30 -320 60 330">
        <defs>
          <linearGradient id="barrel">
            <stop offset="0" stopColor="#b9ca14" />
            <stop offset=".3" stopColor="#f6ff8c" />
            <stop offset=".55" stopColor="#ecfb4e" />
            <stop offset="1" stopColor="#a7b60d" />
          </linearGradient>
          <linearGradient id="steel">
            <stop offset="0" stopColor="#8b95b5" />
            <stop offset=".4" stopColor="#fbfcff" />
            <stop offset="1" stopColor="#77819f" />
          </linearGradient>
          <linearGradient id="grip">
            <stop offset="0" stopColor="#0c1238" />
            <stop offset=".35" stopColor="#3c4a96" />
            <stop offset="1" stopColor="#0a0f30" />
          </linearGradient>
          <linearGradient id="lacquer">
            <stop offset="0" stopColor="#1a2a94" />
            <stop offset=".33" stopColor="#1a2a94" />
            <stop offset=".34" stopColor="#4f66e8" />
            <stop offset=".66" stopColor="#3a52dc" />
            <stop offset=".67" stopColor="#13206f" />
          </linearGradient>
          <linearGradient id="wood">
            <stop offset="0" stopColor="#d9b98d" />
            <stop offset=".45" stopColor="#f7e2c2" />
            <stop offset="1" stopColor="#c39d6c" />
          </linearGradient>
        </defs>
        <g className="pen">
          <path fill="url(#steel)" d="M0 0C-1.5-9-7-18-8.5-36H8.5C7-18 1.5-9 0 0Z" />
          <path d="M0-3V-22" stroke="#4d5679" strokeWidth=".9" />
          <circle cy="-23" r="1.9" fill="#4d5679" />
          <path fill="url(#grip)" d="M-8.5-35H8.5L11-88H-11Z" />
          <path fill="url(#steel)" d="M-11.5-88H11.5V-93H-11.5Z" />
          <path fill="url(#barrel)" d="M-12-93H12L11-292Q11-304 0-304T-11-292Z" />
          <path fill="#fff" opacity=".55" d="M-6.5-100H-4L-4.4-286H-6.3Z" />
        </g>
        <g className="lead">
          <path fill="#30343f" d="M0 0L-2.6-10H2.6Z" />
          <path fill="url(#wood)" d="M-2.6-10H2.6L10-40Q6.700-36 3.400-41 0-36-3.400-41-6.700-36-10-40Z" />
          <path fill="url(#lacquer)" d="M-10-40Q-6.700-36-3.400-41 0-36 3.400-41 6.700-36 10-40V-272H-10Z" />
          <path fill="url(#steel)" d="M-10.400-272H10.400V-288H-10.400Z" />
          <path fill="#f6f8fd" d="M-9.500-288H9.500V-300Q9.500-306 0-306T-9.500-300Z" />
        </g>
      </svg>
    </div>
  )
}
