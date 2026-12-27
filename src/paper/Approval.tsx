// The last word is a person's. Whoever has checked the report signs it, and the pen writes the name.
// The signature belongs to these numbers: a new answer takes it back.

import { useEffect, useRef, useState } from 'react'
import type { Signed } from '../files/excel.ts'
import { still, touch } from '../pen/Tool.tsx'
import type { Words } from '../words/en.ts'

/** A complete font, loaded only by people who sign. */
const load = () => document.fonts.load('30px "Playwrite Names"')
const today = () => new Date().toLocaleDateString('sv')

export function Approval({ signed, w, onSign }: { signed?: Signed; w: Words; onSign: (signed?: Signed) => void }) {
  const t = w.approval
  const [name, setName] = useState('')
  const [live, setLive] = useState(false)
  const sign = async () => {
    if (!name.trim()) return
    await load().catch(() => undefined)
    setLive(true)
    onSign({ name: name.trim(), on: today() })
  }
  if (signed)
    return (
      <p className="approval" role="status">
        <span>{t.by}</span>
        <Hand text={signed.name} live={live} />
        <span>{w.f.date(signed.on)}</span>
        <button
          type="button"
          className="link"
          onClick={() => {
            setLive(false)
            onSign()
          }}
        >
          {t.back}
        </button>
      </p>
    )
  return (
    <form
      className="approval"
      onSubmit={(e) => {
        e.preventDefault()
        sign()
      }}
    >
      <label htmlFor="name">{t.by}</label>
      <input
        id="name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onFocus={load}
        maxLength={48}
        autoComplete="name"
        placeholder={t.name}
      />
      <button type="submit" disabled={!name.trim()}>
        {t.sign}
      </button>
      <small>{t.stays}</small>
    </form>
  )
}

/** A name in handwriting. While somebody watches, it is uncovered under the tip of the pen. */
function Hand({ text, live }: { text: string; live: boolean }) {
  const box = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!live || still()) return
    const el = box.current!
    const [start, time] = [performance.now(), 260 + text.length * 85]
    let frame = 0
    const step = (now: number) => {
      const done = Math.min(1, (now - start) / time)
      const { left, top, width, height } = el.getBoundingClientRect()
      el.style.clipPath = done < 1 ? `inset(-30% ${100 - done * 100}% -30% -5%)` : ''
      touch(left + done * width, top + height * (0.56 + 0.2 * Math.sin(now / 42)), 'pen')
      if (done < 1) frame = requestAnimationFrame(step)
    }
    step(start)
    return () => {
      cancelAnimationFrame(frame)
      el.style.clipPath = ''
    }
  }, [text, live])
  return <b ref={box}>{text}</b>
}
