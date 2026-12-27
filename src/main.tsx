import { createRoot, hydrateRoot } from 'react-dom/client'
import { App, type Start } from './App.tsx'
import { loadMonth } from './sample.ts'
import './style.css'

const root = document.getElementById('root')!
const prepared = document.getElementById('start')

// The built pages arrive finished, together with the data they were made from.
if (prepared) {
  const start = JSON.parse(prepared.textContent!) as Start
  // JSON has no "undefined": empty cells arrive as null.
  for (const sheet of start.books.flatMap((b) => b.sheets))
    sheet.rows = sheet.rows.map((row) => row.map((cell) => cell ?? undefined))
  hydrateRoot(root, <App {...start} />)
} else {
  const lang = location.search.includes('de') ? 'de' : 'en'
  loadMonth('2026-10', '2026-11').then((books) => createRoot(root).render(<App lang={lang} books={books} />))
}
