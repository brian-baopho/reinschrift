// The label on an exercise book: whose work this is. Opens a card with everything a recruiter needs.

import { useRef } from 'react'
import { me } from './me.ts'
import type { Words } from './words/en.ts'

export function Label({ w }: { w: Words }) {
  const card = useRef<HTMLDialogElement>(null)
  const t = w.label
  const links = [[t.github, me.github], [t.linkedin, me.linkedin], [t.email, me.email && `mailto:${me.email}`], [t.cv, me.cv]].filter(([, to]) => to)
  const rows = [[t.name, me.name], [t.study, `${me.study}, ${me.school}`], [t.seeks, me.seeks[w.f.lang]], [t.start, me.start], [t.hours, me.hours]].filter(([, v]) => v)
  return (
    <>
      <button type="button" className="label" onClick={() => card.current?.showModal()} aria-label={`${me.name}, ${t.seeks} ${t.job}. ${t.more}`}>
        <span><i>{t.name}</i><b>{me.name}</b></span>
        <span><i>{t.study}</i><b>{me.short}</b></span>
        <span><i>{t.seeks}</i><b>{t.job}</b></span>
      </button>
      <dialog ref={card} className="card" aria-label={t.more} onClick={(e) => e.target === card.current && card.current?.close()}>
        <div>
          <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          <p>{links.map(([name, to]) => <a key={name} href={to} target="_blank" rel="noreferrer">{name}</a>)}</p>
          <button type="button" className="link" onClick={() => card.current?.close()}>{t.close}</button>
        </div>
      </dialog>
    </>
  )
}
