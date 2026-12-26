// The two files to take along. They are written here, in the browser, when somebody asks for them.

import { useState } from 'react'
import type { Report } from '../engine/close.ts'
import { openOnes } from '../engine/story.ts'
import type { Words } from '../words/en.ts'

type Kind = 'xlsx' | 'pptx'
type State = 'making' | 'done' | 'failed'

export function Files({ report, w }: { report: Report; w: Words }) {
  const [state, setState] = useState<Partial<Record<Kind, State>>>({})
  const t = w.files
  const open = openOnes(report).length
  const save = async (kind: Kind) => {
    const say = (now: State) => setState((all) => ({ ...all, [kind]: now }))
    say('making')
    try {
      const bytes = kind === 'xlsx' ? (await import('../files/excel.ts')).excelOf(report, w) : await (await import('../files/slides.ts')).slidesOf(report, w)
      download(bytes, `${w.report.title(report.month)}.${kind}`)
      say('done')
    } catch {
      say('failed')
    }
  }
  const says: Record<State, string> = { making: t.making, done: t.done, failed: t.failed }
  return (
    <div className="files">
      {([['xlsx', t.excel, t.excelWhat], ['pptx', t.slides, t.slidesWhat]] as const).map(([kind, name, what]) => (
        <button key={kind} type="button" className={kind} disabled={state[kind] === 'making'} onClick={() => save(kind)}>
          <i aria-hidden="true" />
          <b>{name}</b>
          <span role="status">{state[kind] ? says[state[kind]!] : what}</span>
        </button>
      ))}
      {open > 0 && <small>{t.draft(open)}</small>}
    </div>
  )
}

function download(bytes: Uint8Array, name: string) {
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>]))
  const link = Object.assign(document.createElement('a'), { href: url, download: name.replace(/\u00a0/g, ' ') })
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
