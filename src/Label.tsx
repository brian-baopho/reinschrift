// The label on an exercise book: whose work this is. It sticks on the front, opens a card with
// everything a recruiter needs, and is there once more on the back cover.

import { type MouseEvent, useRef } from 'react'
import { me } from './me.ts'
import type { Words } from './words/en.ts'

export function Label({ w }: { w: Words }) {
  const card = useRef<HTMLDialogElement>(null)
  const t = w.label
  return (
    <>
      <button type="button" className="label" onClick={() => card.current?.showModal()} title={t.more}>
        <span>
          <i>{t.name}</i>
          <em>{t.by}</em>
          <b>{me.name}</b>
        </span>
        <span>
          <i>{t.study}</i>
          <b>{me.short}</b>
        </span>
        <span>
          <i>{t.seeks}</i>
          <b>{t.job}</b>
        </span>
        <span>
          <i />
          <b>{t.field}</b>
        </span>
        <small>
          {t.short} <u>{t.more}</u>
        </small>
      </button>
      <dialog
        ref={card}
        className="card"
        aria-label={t.more}
        onClick={(e) => e.target === card.current && card.current?.close()}
      >
        <div>
          <About w={w} />
          <button type="button" className="link" onClick={() => card.current?.close()}>
            {t.close}
          </button>
        </div>
      </dialog>
    </>
  )
}

function About({ w }: { w: Words }) {
  const t = w.label
  const links = [
    // The address itself, so that it can be copied where no mail program is set up.
    [me.email, me.email && `mailto:${me.email}`],
    [t.linkedin, me.linkedin],
    [t.github, me.github],
    [t.cv, me.cv],
  ].filter(([, to]) => to)
  const rows = [
    [t.name, me.name],
    [t.studies, `${me.study}, ${me.school}`],
    [t.seeks, me.seeks[w.f.lang]],
    [t.start, me.start],
    [t.hours, me.hours],
  ].filter(([, v]) => v)
  return (
    <>
      <dl>
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <p>
        {links.map(([name, to]) => (
          <a key={name} href={to} target={to.startsWith('mailto:') ? undefined : '_blank'} rel="noreferrer">
            {name}
          </a>
        ))}
      </p>
    </>
  )
}

/** The back cover, where the paper ends. */
export function Back({
  w,
  other,
  onTranslate,
}: {
  w: Words
  other: string
  onTranslate: (e: MouseEvent<HTMLAnchorElement>) => void
}) {
  const t = w.about
  return (
    <footer className="back">
      <p className="motto">{t.motto}</p>
      <div className="card">
        <div>
          <About w={w} />
        </div>
      </div>
      <div className="small">
        <p>{t.fiction}</p>
        <p>{t.stays}</p>
        <p>
          <a href={me.code} target="_blank" rel="noreferrer">
            {t.code}
          </a>{' '}
          <a
            href={other}
            onClick={onTranslate}
            lang={w.f.lang === 'de' ? 'en' : 'de'}
            hrefLang={w.f.lang === 'de' ? 'en' : 'de'}
          >
            {w.language}
          </a>
        </p>
      </div>
    </footer>
  )
}
