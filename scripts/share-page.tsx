// The picture that appears when somebody shares the link: the first screen, with its number
// crossed out and the right one below. scripts/share.ts takes the photograph.

import { createRoot } from 'react-dom/client'
import { Desk } from '../src/desk/Desk.tsx'
import { closeMonth } from '../src/engine/close.ts'
import { leavesOf } from '../src/engine/leaves.ts'
import { tell } from '../src/engine/story.ts'
import { kept } from '../src/ai/ask.ts'
import { Label } from '../src/Label.tsx'
import { Tool } from '../src/pen/Tool.tsx'
import { Written } from '../src/pen/Written.tsx'
import { loadMonth, wording } from '../src/sample.ts'
import { de } from '../src/words/de.ts'
import { en } from '../src/words/en.ts'
import { formats } from '../src/words/format.ts'
import '../src/style.css'
import './share.css'

const german = location.search.includes('de')
const w = german ? de(formats('de'), { regions: true }) : en(formats('en'), wording)
const report = closeMonth({
  books: await loadMonth('2026-10', '2026-11'),
  hints: { notes: kept.notes, names: kept.names },
})!
const nothing = () => undefined

createRoot(document.getElementById('root')!).render(
  <div className="app open share">
    <section className="desk">
      <header>
        <span className="mark">Reinschrift</span>
      </header>
      <div className="claim">
        <h1>
          {w.opening.claim(report.previous, tell(report).naive!)} <span>{w.opening.twist}</span>
        </h1>
      </div>
      <Desk
        leaves={leavesOf(report)}
        fan
        view={{ spots: [] }}
        lines={[]}
        w={w}
        write={() => ''}
        area={{ width: 0, height: 0, top: 0 }}
        live={false}
        onFront={nothing}
        onCell={nothing}
      />
    </section>
    <main className="pad">
      <div className="wrong">
        <Written className="huge" outcomes={[{ text: w.f.amount(report.naive), weight: 1 }]} draft label="" />
        <svg viewBox="0 0 700 60" aria-hidden="true">
          <path d="M4 41C150 30 330 36 470 26S640 14 696 19" />
        </svg>
      </div>
      <Written className="huge right" outcomes={[{ text: w.f.amount(report.total), weight: 1 }]} label="" />
    </main>
    <Label w={w} />
    <Tool />
  </div>,
)
