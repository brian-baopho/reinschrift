// Reads dropped files in a separate thread, so that a huge or broken file cannot freeze the page.

import type { Book } from './engine/types.ts'
import { readFile, type Refusal, Refused } from './engine/read.ts'

export interface Read {
  books: Book[]
  refused: { file: string; why: Refusal }[]
}

const LONGEST = 25_000

/** Runs in the page: hands the files over and waits. */
export async function readFiles(files: File[]): Promise<Read> {
  const list = await Promise.all(
    files.map(async (f) => ({ name: f.name.normalize('NFC'), bytes: new Uint8Array(await f.arrayBuffer()) })),
  )
  const worker = new Worker(new URL('./reader.ts', import.meta.url), { type: 'module' })
  return new Promise<Read>((resolve) => {
    const finish = (read: Read) => {
      clearTimeout(timer)
      worker.terminate()
      resolve(read)
    }
    const timer = setTimeout(
      () => finish({ books: [], refused: list.map((f) => ({ file: f.name, why: 'too_big' })) }),
      LONGEST,
    )
    worker.onmessage = (e) => finish(e.data)
    worker.onerror = () => finish({ books: [], refused: list.map((f) => ({ file: f.name, why: 'not_a_table' })) })
    worker.postMessage(list)
  })
}

/** Runs in the thread. */
export function readAll(list: { name: string; bytes: Uint8Array }[]): Read {
  const read: Read = { books: [], refused: [] }
  for (const { name, bytes } of list) {
    try {
      read.books.push(readFile(name, bytes))
    } catch (error) {
      read.refused.push({ file: name, why: error instanceof Refused ? error.reason : 'not_a_table' })
    }
  }
  return read
}

if (typeof document === 'undefined' && typeof self !== 'undefined' && 'postMessage' in self)
  self.onmessage = (e) => self.postMessage(readAll(e.data))
