import { createRoot, hydrateRoot } from 'react-dom/client'
import { App, type Start } from './App.tsx'
import { loadMonth } from './sample.ts'
import './style.css'

const root = document.getElementById('root')!
const prepared = document.getElementById('start')

// The built pages arrive finished, together with the data they were made from.
if (prepared) hydrateRoot(root, <App {...(JSON.parse(prepared.textContent!) as Start)} />)
else {
  const lang = location.pathname.includes('/de') || location.search.includes('de') ? 'de' : 'en'
  loadMonth('2026-10', '2026-11').then((books) => createRoot(root).render(<App lang={lang} books={books} />))
}
