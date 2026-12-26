// The first screen as finished HTML. The build writes it into the page, so that it can be read
// before any code has arrived.

import { renderToString } from 'react-dom/server'
import { App, type Start } from './App.tsx'
import { de } from './words/de.ts'
import { en } from './words/en.ts'
import { formats } from './words/format.ts'

export const render = (start: Start) => renderToString(<App {...start} />)

export const words = { en: en(formats('en')), de: de(formats('de')) }
