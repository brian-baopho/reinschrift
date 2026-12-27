// Writes a cell the way Excel shows it on the reader's own computer.

import { serialToDate } from '../engine/values.ts'
import type { Cell, Look } from '../engine/types.ts'
import type { Formats } from '../words/format.ts'

const SYMBOL = /\[\$([^\]-]+)[^\]]*\]|"([^"]*)"|([€$£])/g

/** What stands around the number: "€", "CHF", " T€". */
function around(format: string) {
  const digits = format.search(/[#0]/)
  const read = (part: string) => [...part.matchAll(SYMBOL)].map((m) => m[1] ?? m[2] ?? m[3]).join('')
  return { left: read(format.slice(0, digits)), right: read(format.slice(digits)) }
}

function showDate(serial: number, format: string, f: Formats): string {
  const iso = serialToDate(Math.floor(serial))
  const [y, m, d] = iso.split('-')
  // The short date of the system: every computer writes it its own way.
  if (!format || /^(14|m\/d\/yy(yy)?|mm-dd-yy)$/i.test(format))
    return f.lang === 'de' ? `${d}.${m}.${y}` : `${d}/${m}/${y}`
  const month = (style: 'long' | 'short') =>
    new Intl.DateTimeFormat(f.locale, { month: style, timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`))
  return format
    .replace(/\[[^\]]*\]|"|;.*$|\\/g, '')
    .replace(/y{3,4}|yy?|m{4}|m{3}|mm|m|dd|d|h.*$/gi, (part) => {
      const p = part.toLowerCase()
      if (p[0] === 'y') return p.length > 2 ? y : y.slice(2)
      if (p === 'mmmm') return month('long')
      if (p === 'mmm') return month('short')
      if (p[0] === 'm') return p === 'mm' ? m : String(+m)
      if (p[0] === 'd') return p === 'dd' ? d : String(+d)
      return ''
    })
    .trim()
}

export function shown(cell: Cell, look: Look | undefined, f: Formats): string {
  if (cell.kind === 'text' || cell.kind === 'error') return String(cell.value)
  const value = Number(cell.value)
  const format = (look?.format ?? '').split(';')[0]
  if (cell.kind === 'date') return showDate(value, format, f)
  if (!/[#0]/.test(format))
    return new Intl.NumberFormat(f.locale, {
      useGrouping: false,
      maximumFractionDigits: 9,
      maximumSignificantDigits: 11,
    }).format(value)
  const decimals = /[.](0+)/.exec(format)?.[1].length ?? 0
  const percent = format.includes('%')
  const text = new Intl.NumberFormat(f.locale, {
    useGrouping: format.includes(','),
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(percent ? value * 100 : value)
  const { left, right } = around(format)
  return `${left ? `${left} ` : ''}${text}${percent ? ' %' : ''}${right ? ` ${right.trim()}` : ''}`
}
