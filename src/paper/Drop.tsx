// Takes files from the visitor: by button, or dropped anywhere on the page.

import { useEffect, useRef, useState } from 'react'
import { closeMonth, type Memory } from '../engine/close.ts'
import { unpack } from '../engine/memory.ts'
import type { Book } from '../engine/types.ts'
import { type Read, readFiles } from '../reader.ts'
import type { Words } from '../words/en.ts'

/** What came in: the files of a month, perhaps last month's report, and what could not be read. */
export interface Pile {
  books: Book[]
  memory?: Memory
  refused: Read['refused']
}

export function Drop({ w, small, onPile }: { w: Words; small?: boolean; onPile: (pile: Pile) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const [busy, setBusy] = useState(false)
  const [trouble, setTrouble] = useState<string[]>([])

  const take = async (list: FileList | null) => {
    setOver(false)
    if (!list?.length) return
    setBusy(true)
    const read = await readFiles([...list])
    setBusy(false)
    const { books, memory } = unpack(read.books)
    if (books.length && closeMonth({ books, memory })) return onPile({ books, memory, refused: read.refused })
    const problems = read.refused.map((r) => w.own.refused(r.file, r.why))
    setTrouble(problems.length ? problems : [read.books.length && !books.length ? w.own.alone : w.own.nothing])
  }
  useEffect(() => {
    const files = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')
    const enter = (e: DragEvent) => {
      if (files(e)) {
        e.preventDefault()
        setOver(true)
      }
    }
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) setOver(false)
    }
    const drop = (e: DragEvent) => {
      if (files(e)) {
        e.preventDefault()
        take(e.dataTransfer!.files)
      }
    }
    const all = [
      ['dragover', enter],
      ['dragleave', leave],
      ['drop', drop],
    ] as const
    for (const [name, f] of all) addEventListener(name, f)
    return () => {
      for (const [name, f] of all) removeEventListener(name, f)
    }
  }, [w])
  return (
    <div className="drop">
      <button type="button" className={small ? 'link' : 'go'} disabled={busy} onClick={() => input.current!.click()}>
        {busy ? w.own.reading : small ? w.opening.own : w.own.choose}
      </button>
      <input
        ref={input}
        type="file"
        multiple
        accept=".xlsx,.xlsm,.csv,.txt"
        hidden
        onChange={(e) => {
          take(e.target.files)
          e.target.value = ''
        }}
      />
      {trouble.length > 0 && (
        <ul role="alert">
          {trouble.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
      {over && (
        <div className="over-all">
          <p>{w.own.drop}</p>
        </div>
      )}
    </div>
  )
}
