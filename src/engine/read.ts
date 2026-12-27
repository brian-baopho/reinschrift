// Turns the bytes of an .xlsx or .csv file into a Book. Everything happens on the reader's machine.
//
// A file from outside can be anything, so nothing in it is ever run: no macros, no formulas, no links
// to other files. Results of formulas are read as Excel saved them. Sizes are limited before unpacking.

import { strFromU8, unzipSync } from 'fflate'
import type { Book, Cell, Look, Sheet } from './types.ts'
import { all, at, type Node, parseXml } from './xml.ts'

const MAX_BYTES = 20e6
const MAX_UNPACKED = 150e6
const MAX_ROWS = 60_000
const MAX_COLUMNS = 200

export type Refusal = 'too_big' | 'old_excel' | 'not_a_table' | 'locked'

export class Refused extends Error {
  reason: Refusal
  constructor(reason: Refusal) {
    super(reason)
    this.reason = reason
  }
}

export function readFile(name: string, bytes: Uint8Array): Book {
  if (bytes.length > MAX_BYTES) throw new Refused('too_big')
  const start = String.fromCharCode(...bytes.subarray(0, 4))
  if (start === 'PK\x03\x04') return readXlsx(name, bytes)
  // Old .xls files and workbooks with a password share this signature.
  if (start === '\xd0\xcf\x11\xe0') throw new Refused(/\.xlsx$/i.test(name) ? 'locked' : 'old_excel')
  if (/\.(csv|tsv|txt)$/i.test(name)) return readCsv(name, bytes)
  throw new Refused('not_a_table')
}

// ---- Excel ----------------------------------------------------------------------------------------

function readXlsx(file: string, bytes: Uint8Array): Book {
  let unpacked = 0
  const parts = unzipSync(bytes, {
    filter: ({ name, originalSize }) => {
      const wanted =
        /^(xl\/.*\.(xml|rels)|docProps\/core\.xml)$/.test(name) &&
        !/^xl\/(media|drawings|charts|pivot|externalLinks|calcChain)/.test(name)
      if (wanted && (unpacked += originalSize) > MAX_UNPACKED) throw new Refused('too_big')
      return wanted
    },
  })
  const part = (path: string) => (parts[path] ? parseXml(strFromU8(parts[path])) : undefined)
  const workbook = at(part('xl/workbook.xml'), 'workbook')
  if (!workbook) throw new Refused('not_a_table')

  const target = new Map(
    all(at(part('xl/_rels/workbook.xml.rels'), 'Relationships'), 'Relationship').map((r) => [r.attr.Id, r.attr.Target]),
  )
  const strings = all(at(part('xl/sharedStrings.xml'), 'sst'), 'si').map(plainText)
  const looks = readLooks(
    at(part('xl/styles.xml'), 'styleSheet'),
    at(part('xl/theme/theme1.xml'), 'theme', 'themeElements', 'clrScheme'),
  )
  const shift = isOn(at(workbook, 'workbookPr')?.attr.date1904) ? 1462 : 0
  const sheets: Sheet[] = []
  for (const s of all(at(workbook, 'sheets'), 'sheet')) {
    const path = (target.get(s.attr.id) ?? '').replace(/^\/?(xl\/)?/, 'xl/')
    const sheet = at(part(path), 'worksheet')
    if (!sheet) continue
    const links = all(at(part(path.replace(/([^/]+)$/, '_rels/$1.rels')), 'Relationships'), 'Relationship').map(
      (r) => r.attr.Target,
    )
    const comments = links
      .filter((l) => /comment/i.test(l))
      .map((l) => part(l.startsWith('/') ? l.slice(1) : l.replace(/^(\.\.\/)+/, 'xl/')))
    sheets.push({
      ...readSheet(sheet, s.attr.name, (s.attr.state ?? 'visible') !== 'visible', strings, looks, shift),
      ...readComments(comments),
    })
  }
  const core = at(part('docProps/core.xml'), 'coreProperties')
  return {
    file,
    sheets,
    looks,
    author: at(core, 'lastModifiedBy')?.text || at(core, 'creator')?.text || undefined,
    modified: at(core, 'modified')?.text || undefined,
  }
}

/** Excel writes 1, other programs write true. */
const isOn = (value: string | undefined) => value === '1' || value === 'true'

const plainText = (node: Node): string =>
  node.name === 't'
    ? node.text.replace(/_x000D_/g, '')
    : node.name === 'rPh'
      ? ''
      : node.children.map(plainText).join('')

export function columnIndex(ref: string): number {
  let n = 0
  for (const c of ref) if (c >= 'A' && c <= 'Z') n = n * 26 + c.charCodeAt(0) - 64
  return n - 1
}

export function columnLetter(index: number): string {
  return index < 26
    ? String.fromCharCode(65 + index)
    : columnLetter(Math.floor(index / 26) - 1) + String.fromCharCode(65 + (index % 26))
}

/** Row and column counted from zero, as Excel writes it: (20, 6) is G21. */
export const address = (row: number, column: number) => columnLetter(column) + (row + 1)

function readSheet(sheet: Node, name: string, hidden: boolean, strings: string[], looks: Look[], shift: number): Sheet {
  const result: Sheet = { name, hidden, rows: [], hiddenRows: [], widths: [], merges: [] }
  for (const col of all(at(sheet, 'cols'), 'col')) {
    for (let c = Number(col.attr.min) - 1; c < Math.min(Number(col.attr.max), MAX_COLUMNS); c++)
      result.widths[c] = isOn(col.attr.hidden) ? 0 : Number(col.attr.width)
  }
  let next = 0
  for (const row of all(at(sheet, 'sheetData'), 'row')) {
    const r = row.attr.r ? Number(row.attr.r) - 1 : next
    next = r + 1
    if (r >= MAX_ROWS) {
      if (at(row, 'c')) throw new Refused('too_big')
      break
    }
    const cells: (Cell | undefined)[] = []
    for (const c of all(row, 'c')) {
      const column = c.attr.r ? columnIndex(c.attr.r) : cells.length
      const cell = column < MAX_COLUMNS ? readCell(c, strings, looks, shift) : undefined
      if (cell) cells[column] = cell
    }
    result.rows[r] = cells
    if (isOn(row.attr.hidden)) result.hiddenRows.push(r)
  }
  for (let r = 0; r < result.rows.length; r++) result.rows[r] ??= []
  for (const m of all(at(sheet, 'mergeCells'), 'mergeCell')) {
    const [a, b = a] = m.attr.ref.split(':')
    result.merges.push([
      Number(a.replace(/\D/g, '')) - 1,
      columnIndex(a),
      Number(b.replace(/\D/g, '')) - 1,
      columnIndex(b),
    ])
  }
  return result
}

/** Notes pinned to cells. Newer Excel versions store a conversation, and a copy of it for older ones. */
function readComments(parts: (Node | undefined)[]): Pick<Sheet, 'comments'> {
  const talks = parts
    .flatMap((p) => all(at(p, 'ThreadedComments'), 'threadedComment'))
    .map((c) => [c.attr.ref, at(c, 'text')?.text ?? ''])
  const plain = parts
    .flatMap((p) => all(at(p, 'comments', 'commentList'), 'comment'))
    .map((c) => [c.attr.ref, plainText(at(c, 'text') ?? c)])
  const list = [...talks, ...plain.filter(([ref]) => !talks.some(([r]) => r === ref))].map(
    ([ref, text]): [number, number, string] => [
      Number(ref.replace(/\D/g, '')) - 1,
      columnIndex(ref),
      // Excel puts the name of the author on the first line.
      text
        .replace(/^[^\n:]{1,40}:\s*\n/, '')
        .replace(/\s+/g, ' ')
        .trim(),
    ],
  )
  return list.length ? { comments: list.filter(([, , text]) => text) } : {}
}

function readCell(c: Node, strings: string[], looks: Look[], shift: number): Cell | undefined {
  const look = Number(c.attr.s ?? 0)
  const f = at(c, 'f')
  const formula = f ? f.text || 'shared' : undefined
  const raw = at(c, 'v')?.text ?? ''
  const cell = (value: string | number, kind: Cell['kind']): Cell => ({
    value,
    kind,
    look,
    ...(formula && { formula }),
  })
  switch (c.attr.t) {
    case 's':
      return text(strings[Number(raw)] ?? '')
    case 'inlineStr':
      return text(plainText(at(c, 'is') ?? c))
    case 'str':
      return text(raw)
    case 'b':
      return cell(raw === '1' ? 'TRUE' : 'FALSE', 'text')
    case 'e':
      return cell(raw || '#REF!', 'error')
    case 'd':
      return cell(Date.parse(raw.slice(0, 10)) / 864e5 + 25569, 'date')
    default: {
      if (raw === '') return formula || looks[look]?.fill ? cell('', 'text') : undefined
      const value = Number(raw)
      return isDateFormat(looks[look]?.format ?? '') ? cell(value + shift, 'date') : cell(value, 'number')
    }
  }
  function text(value: string) {
    return cell(value, 'text')
  }
}

/** Formats that every Excel knows by number and files do not spell out. */
const BUILT_IN: Record<number, string> = {
  1: '0',
  2: '0.00',
  3: '#,##0',
  4: '#,##0.00',
  5: '#,##0 €',
  6: '#,##0 €',
  7: '#,##0.00 €',
  8: '#,##0.00 €',
  9: '0%',
  10: '0.00%',
  11: '0.00E+00',
  14: 'dd.mm.yyyy',
  15: 'd-mmm-yy',
  16: 'd-mmm',
  17: 'mmm-yy',
  18: 'h:mm',
  19: 'h:mm:ss',
  20: 'h:mm',
  21: 'h:mm:ss',
  22: 'dd.mm.yyyy h:mm',
  37: '#,##0',
  38: '#,##0',
  39: '#,##0.00',
  40: '#,##0.00',
  41: '#,##0',
  42: '#,##0 €',
  43: '#,##0.00',
  44: '#,##0.00 €',
  45: 'mm:ss',
  46: 'h:mm:ss',
  47: 'mm:ss',
  49: '@',
}

export const isDateFormat = (format: string) =>
  /[dmy]/i.test(format.replace(/"[^"]*"|\\.|\[[^\]]*\]|general|standard/gi, ''))

function readLooks(styles: Node | undefined, scheme: Node | undefined): Look[] {
  const formats = new Map(all(at(styles, 'numFmts'), 'numFmt').map((n) => [Number(n.attr.numFmtId), n.attr.formatCode]))
  // Theme colours are numbered in an order of their own: light 1, dark 1, light 2, dark 2, then the accents.
  const theme = (scheme?.children ?? []).map((c) => c.children[0]?.attr.lastClr ?? c.children[0]?.attr.val)
  const order = [1, 0, 3, 2, 4, 5, 6, 7, 8, 9, 10, 11]
  const colour = (node?: Node) => {
    const hex = node?.attr.rgb?.slice(-6) ?? (node?.attr.theme ? theme[order[Number(node.attr.theme)]] : undefined)
    if (!hex || !/^[\da-f]{6}$/i.test(hex)) return undefined
    const tint = Number(node?.attr.tint ?? 0)
    const channels = [0, 2, 4]
      .map((i) => parseInt(hex.slice(i, i + 2), 16))
      .map((v) => Math.round(tint > 0 ? v + (255 - v) * tint : v * (1 + tint)))
    return '#' + channels.map((v) => v.toString(16).padStart(2, '0')).join('')
  }
  const fonts = all(at(styles, 'fonts'), 'font').map((f) => ({
    bold: at(f, 'b') && at(f, 'b')!.attr.val !== '0' ? true : undefined,
    strike: at(f, 'strike') && at(f, 'strike')!.attr.val !== '0' ? true : undefined,
    size: Number(at(f, 'sz')?.attr.val) || undefined,
    color: colour(at(f, 'color')),
  }))
  const fills = all(at(styles, 'fills'), 'fill').map((f) =>
    at(f, 'patternFill')?.attr.patternType === 'solid' ? colour(at(f, 'patternFill', 'fgColor')) : undefined,
  )
  const looks = all(at(styles, 'cellXfs'), 'xf').map((xf): Look => {
    const id = Number(xf.attr.numFmtId ?? 0)
    return {
      format: formats.get(id) ?? BUILT_IN[id] ?? '',
      ...fonts[Number(xf.attr.fontId ?? 0)],
      fill: fills[Number(xf.attr.fillId ?? 0)],
      align: at(xf, 'alignment')?.attr.horizontal,
    }
  })
  return looks.length ? looks : [{ format: '' }]
}

// ---- CSV ------------------------------------------------------------------------------------------

function readCsv(file: string, bytes: Uint8Array): Book {
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    // Not UTF-8, so it comes from an older Windows program.
    text = new TextDecoder(bytes[0] === 0xff ? 'utf-16le' : 'windows-1252').decode(bytes)
  }
  // Excel for Mac can still end its lines the old way.
  if (!text.includes('\n')) text = text.replaceAll('\r', '\n')
  const lines = text.split(/\r?\n/).filter(Boolean).slice(0, 40)
  const said = /^sep=(.)/i.exec(lines[0] ?? '')
  if (said) text = text.slice(text.indexOf('\n') + 1)
  // The separator that cuts most lines into the same number of pieces.
  const score = (s: string) => {
    const counts = lines.map((l) => l.replace(/"[^"]*"/g, '').split(s).length - 1)
    const usual = [...counts].sort((a, b) => a - b)[Math.floor(counts.length / 2)]
    return usual && counts.filter((n) => n === usual).length * 10 + usual
  }
  const separator =
    said?.[1] ?? [';', '\t', ',', '|'].map((s) => [s, score(s)] as const).sort((a, b) => b[1] - a[1])[0][0]
  const rows = splitCsv(text, separator)
  if (rows.length > MAX_ROWS) throw new Refused('too_big')
  const cells = rows.map((row) =>
    row
      .slice(0, MAX_COLUMNS)
      .map((v): Cell | undefined =>
        v.trim() ? { value: v.trim(), kind: /^#[A-Z/0!?]+$/.test(v.trim()) ? 'error' : 'text', look: 0 } : undefined,
      ),
  )
  if (!cells.length) throw new Refused('not_a_table')
  return {
    file,
    sheets: [{ name: 'CSV', hidden: false, rows: cells, hiddenRows: [], widths: [], merges: [] }],
    looks: [{ format: '' }],
  }
}

function splitCsv(text: string, separator: string): string[][] {
  const rows: string[][] = [[]]
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c !== '"') field += c
      else if (text[i + 1] === '"') field += text[++i]
      else quoted = false
    } else if (c === '"' && !field) quoted = true
    else if (c === separator || c === '\n') {
      rows[rows.length - 1].push(field.replace(/\r$/, ''))
      field = ''
      if (c === '\n') rows.push([])
    } else field += c
  }
  if (field || rows[rows.length - 1].length) rows[rows.length - 1].push(field)
  return rows
}
