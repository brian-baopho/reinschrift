// Writes the Excel and PowerPoint files of many different months into a folder, for check.py to recalculate:
//   node tests/office/export.ts <folder>

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { kept } from '../../src/ai/ask.ts'
import { closeMonth, type Report } from '../../src/engine/close.ts'
import { readFile } from '../../src/engine/read.ts'
import { excelOf } from '../../src/files/excel.ts'
import { slidesOf } from '../../src/files/slides.ts'
import { de } from '../../src/words/de.ts'
import { en } from '../../src/words/en.ts'
import { formats } from '../../src/words/format.ts'
import { close as closeSet, load, setNames } from '../blind/sets.ts'
import { booksOf, layouts } from '../cases/layouts.ts'
import { booksOf as troubled, trouble } from '../cases/trouble.ts'
import { close } from '../desk.ts'

const folder = process.argv[2]
mkdirSync(folder, { recursive: true })
const words = { en: en(formats('en')), de: de(formats('de')) }
const sample = (month: string) =>
  readdirSync(`samples/${month}`)
    .filter((f) => f.endsWith('.xlsx'))
    .sort()
    .map((f) => readFile(f.normalize('NFC'), readFileSync(`samples/${month}/${f}`)))

const hints = { notes: kept.notes }
const answers = { cutoff: 'delivery', returned: 'out', 'same:filiale phv ulm|papierhaus vennemann': 'yes' }
const november = closeMonth({ books: [...sample('2026-10'), ...sample('2026-11')], answers, hints })!
const december = closeMonth({ books: sample('2026-12'), memory: november.memory, hints })!
const big: Record<string, Report> = {
  november,
  december,
  'november open': closeMonth({ books: [...sample('2026-10'), ...sample('2026-11')], hints })!,
  'november by invoice date': closeMonth({
    books: [...sample('2026-10'), ...sample('2026-11')],
    answers: { ...answers, cutoff: 'invoice' },
    hints,
  })!,
  'november alone': closeMonth({ books: sample('2026-11'), answers })!,
  'november by hand': closeMonth({
    books: [...sample('2026-10'), ...sample('2026-11')],
    answers: {
      ...answers,
      'cell:Umsatz Nord November 2026.xlsx|November 2026|G12': 'out',
      'cell:Süd_Nov_final.xlsx|Umsatz|G9': 'in',
      'file:Sales Switzerland 11-2026.xlsx|Sales': 'out',
    },
  })!,
  'december without Nord': closeMonth({
    books: sample('2026-12').filter((b) => !/Nord/.test(b.file)),
    memory: november.memory,
  })!,
  'december without Switzerland': closeMonth({
    books: sample('2026-12').filter((b) => !/Switz/.test(b.file)),
    memory: november.memory,
  })!,
}
for (const name of setNames)
  big[name] = closeSet(load(name), true, JSON.parse(readFileSync(`tests/blind/${name}/answers.json`, 'utf8')))

for (const [name, report] of Object.entries(big))
  for (const lang of ['en', 'de'] as const) {
    writeFileSync(`${folder}/${name} ${lang}.xlsx`, excelOf(report, words[lang]))
    writeFileSync(`${folder}/${name} ${lang}.pptx`, await slidesOf(report, words[lang]))
  }
const small = [
  ...Object.values(layouts)
    .flat()
    .map((l) => close(booksOf(l), l.answers)),
  ...trouble.map((t) => close(troubled(t))),
]
for (const [i, report] of small.entries()) {
  const lang = i % 2 ? 'en' : 'de'
  writeFileSync(`${folder}/case ${String(i + 1).padStart(3, '0')} ${lang}.xlsx`, excelOf(report, words[lang]))
}
