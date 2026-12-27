// The files of the sample company. They are real Excel files, read by the same code as a visitor's.

import type { Book } from './engine/types.ts'
import { readFile } from './engine/read.ts'

const urls = import.meta.glob('../samples/*/*.xlsx', { query: '?url', import: 'default', eager: true }) as Record<
  string,
  string
>

export const files = Object.entries(urls).map(([path, url]) => {
  const [, month, name] = /samples\/([^/]+)\/(.+)$/.exec(path)!
  return { month, name: name.normalize('NFC'), url }
})

/** The untouched files, for everybody who wants to check. */
export const originals = Object.fromEntries(files.map((f) => [f.name, f.url]))

/** English readers see "North"; the files stay as they are. */
export const wording = { regions: true, names: { Nord: 'North', Ost: 'East', Süd: 'South', Schweiz: 'Switzerland' } }

export async function loadMonth(...months: string[]): Promise<Book[]> {
  const wanted = files
    .filter((f) => months.includes(f.month))
    .sort((a, b) => (a.month + a.name < b.month + b.name ? -1 : 1))
  return Promise.all(
    wanted.map(async (f) => readFile(f.name, new Uint8Array(await (await fetch(f.url)).arrayBuffer()))),
  )
}
