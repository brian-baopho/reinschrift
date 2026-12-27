// Months written without sight of the app, each with about twenty planted errors, an answer key
// and a page on what the person who closes the month knows.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Hints } from '../../src/engine/desk.ts'
import { closeMonth, type Report } from '../../src/engine/close.ts'
import { readFile } from '../../src/engine/read.ts'

const here = fileURLToPath(new URL('.', import.meta.url))
const json = <T>(path: string, otherwise: T): T =>
  existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : otherwise

/** The months the rules were improved with, and those nobody has looked into yet. */
export const practised = [
  'set-1',
  'set-2',
  'set-3',
  'set-4',
  'set-5',
  'set-6',
  'set-7',
  'set-8',
  'set-9',
  'set-10',
  'set-11',
  'set-12',
  'set-13',
  'set-14',
  'set-15',
  'set-16',
  'set-17',
  'set-18',
]
export const unseen: string[] = []
export const setNames = [...practised, ...unseen]

export interface Planted {
  id: string
  kind: string
  file: string
  sheet: string | null
  rows: number[]
  effect_on_total: number
  changes: 'total' | 'split' | 'nothing'
  needs_human: boolean
  what: string
}

export interface Key {
  total: number
  units: Record<string, number>
  parties: Record<string, number>
  missing_units: string[]
  previous: { month: string; total: number; units: Record<string, number>; like_for_like_total?: number } | null
  planted: Planted[]
  traps: { id: string; file: string; sheet: string | null; rows: number[]; what: string }[]
  aliases?: Record<string, string[]>
  unit_aliases?: Record<string, string[]>
}

export function load(name: string) {
  const folder = join(here, name)
  const books = readdirSync(join(folder, 'files'))
    .sort()
    .map((f) => readFile(f.normalize('NFC'), new Uint8Array(readFileSync(join(folder, 'files', f)))))
  return {
    books,
    key: json<Key>(join(folder, 'key.json'), undefined!),
    /**
     * What the language model read in the notes and how it sorted the names, kept so that nobody needs a key to repeat
     * this.
     */
    hints: { notes: json(join(folder, 'readings.json'), {}), names: json(join(folder, 'names.json'), {}) } as Hints,
    /** What the person would answer, taken from human.md. */
    answers: json<Record<string, string>>(join(folder, 'answers.json'), {}),
  }
}

export const close = (set: ReturnType<typeof load>, model: boolean, answers = {}): Report =>
  closeMonth({ books: set.books, answers, hints: model ? set.hints : {} })!
