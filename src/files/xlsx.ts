// Writes .xlsx files: cells with formulas and their results, styles, tables, links and charts.
// Only what the report needs, in the order the file format asks for.

import { strToU8, zipSync } from 'fflate'
import { address, columnLetter } from '../engine/read.ts'

export interface Style {
  bold?: boolean
  strike?: boolean
  size?: number
  color?: string
  fill?: string
  format?: string
  align?: string
  indent?: number
  wrap?: boolean
  vertical?: 'top' | 'center'
  /** Lines above and below, as in a sum: "thin", "medium" or "double". */
  top?: string
  bottom?: string
}

export interface OutCell {
  value?: string | number
  /** The formula, without the equals sign. `value` is then its result, for programs that do not calculate. */
  formula?: string
  style?: Style
  /** A place in this file, such as "'Nord'!G21". */
  link?: string
}

export interface OutSheet {
  name: string
  rows: (OutCell | undefined)[][]
  widths?: number[]
  heights?: Record<number, number>
  /** Height of all rows without their own. */
  height?: number
  /** Rows that stay in sight. */
  frozen?: number
  merges?: string[]
  /** Header row, last row and number of columns. */
  table?: { name: string; from: number; to: number; columns: number }
  charts?: { from: [number, number]; to: [number, number]; xml: string }[]
  hidden?: 'hidden' | 'veryHidden'
  grid?: boolean
  tab?: string
  wide?: boolean
  /** Printed on a single page. */
  single?: boolean
}

export interface OutBook {
  title: string
  author: string
  sheets: OutSheet[]
  /** Names for single cells, such as Rate_CHF. */
  names?: Record<string, string>
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const PKG = 'http://schemas.openxmlformats.org/package/2006'

// Characters XML does not allow would make the whole file unreadable.
export const esc = (text: string | number) =>
  String(text)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

/** 'Süd Nov'!G4 */
export const at = (sheet: string, row: number, column: number, fixed = false) =>
  `'${sheet.replace(/'/g, "''")}'!${fixed ? `$${columnLetter(column)}$${row + 1}` : address(row, column)}`

/** A sheet name Excel accepts, and that is not taken yet. */
export function sheetName(wish: string, taken: string[]): string {
  const clean =
    wish
      .replace(/[:\\/?*[\]]/g, ' ')
      .replace(/^'+|'+$/g, '')
      .trim()
      .slice(0, 31) || 'Sheet'
  for (let i = 1; ; i++) {
    const name = i === 1 ? clean : `${clean.slice(0, 27)} (${i})`
    if (!taken.some((t) => t.toLowerCase() === name.toLowerCase())) return name
  }
}

export function writeBook(book: OutBook): Uint8Array {
  const styles = new Styles()
  const files: Record<string, string> = {}
  const types: string[] = []
  const add = (path: string, type: string, xml: string) => {
    files[path] = XML + xml
    types.push(`<Override PartName="/${path}" ContentType="application/vnd.openxmlformats-${type}+xml"/>`)
  }
  let [tables, charts] = [0, 0]
  book.sheets.forEach((sheet, i) => {
    const links: string[] = []
    let extra = ''
    if (sheet.charts?.length) {
      const first = charts + 1
      for (const c of sheet.charts) add(`xl/charts/chart${++charts}.xml`, 'officedocument.drawingml.chart', c.xml)
      add(`xl/drawings/drawing${i + 1}.xml`, 'officedocument.drawing', drawing(sheet.charts))
      files[`xl/drawings/_rels/drawing${i + 1}.xml.rels`] =
        XML + rels(sheet.charts.map((_, k) => ['chart', `../charts/chart${first + k}.xml`]))
      links.push('drawing', `../drawings/drawing${i + 1}.xml`)
      extra += '<drawing r:id="rId1"/>'
    }
    if (sheet.table) {
      add(`xl/tables/table${++tables}.xml`, 'officedocument.spreadsheetml.table', tableXml(sheet, tables))
      links.push('table', `../tables/table${tables}.xml`)
      extra += `<tableParts count="1"><tablePart r:id="rId${links.length / 2}"/></tableParts>`
    }
    add(
      `xl/worksheets/sheet${i + 1}.xml`,
      'officedocument.spreadsheetml.worksheet',
      sheetXml(sheet, styles, extra, i === 0),
    )
    if (links.length)
      files[`xl/worksheets/_rels/sheet${i + 1}.xml.rels`] =
        XML + rels(Array.from({ length: links.length / 2 }, (_, k) => [links[k * 2], links[k * 2 + 1]]))
  })
  // Long tables repeat their header on every printed page.
  const titles = book.sheets
    .map((s, i) =>
      s.table && s.frozen
        ? `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${esc(`${at(s.name, 0, 0).split('!')[0]}!$1:$${s.frozen}`)}</definedName>`
        : '',
    )
    .join('')
  const names =
    titles +
    Object.entries(book.names ?? {})
      .map(([name, to]) => `<definedName name="${name}">${esc(to)}</definedName>`)
      .join('')
  add(
    'xl/workbook.xml',
    'officedocument.spreadsheetml.sheet.main',
    `<workbook xmlns="${MAIN}" xmlns:r="${REL}"><bookViews>` +
      `<workbookView xWindow="0" yWindow="0" windowWidth="28800" windowHeight="16000"/></bookViews>` +
      `<sheets>${book.sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}"${s.hidden ? ` state="${s.hidden}"` : ''} r:id="rId${i + 1}"/>`).join('')}</sheets>${names && `<definedNames>${names}</definedNames>`}<calcPr calcId="191029" fullCalcOnLoad="1"/>` +
      `</workbook>`,
  )
  files['xl/_rels/workbook.xml.rels'] =
    XML + rels([...book.sheets.map((_, i) => ['worksheet', `worksheets/sheet${i + 1}.xml`]), ['styles', 'styles.xml']])
  add('xl/styles.xml', 'officedocument.spreadsheetml.styles', styles.xml())
  add(
    'docProps/app.xml',
    'officedocument.extended-properties',
    `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">` +
      `<Application>Reinschrift</Application></Properties>`,
  )
  files['docProps/core.xml'] =
    `${XML}<cp:coreProperties xmlns:cp="${PKG}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
    `<dc:title>${esc(book.title)}</dc:title><dc:creator>${esc(book.author)}</dc:creator>` +
    `<dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().slice(0, 19)}Z</dcterms:created>` +
    `</cp:coreProperties>`
  types.push(
    `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>`,
  )
  files['_rels/.rels'] =
    `${XML}<Relationships xmlns="${PKG}/relationships">` +
    `<Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/>` +
    `<Relationship Id="rId2" Type="${PKG}/relationships/metadata/core-properties" Target="docProps/core.xml"/>` +
    `<Relationship Id="rId3" Type="${REL}/extended-properties" Target="docProps/app.xml"/></Relationships>`
  files['[Content_Types].xml'] =
    `${XML}<Types xmlns="${PKG}/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>${types.join('')}</Types>`
  return zipSync(Object.fromEntries(Object.entries(files).map(([path, text]) => [path, strToU8(text)])), { level: 6 })
}

const rels = (list: string[][]) =>
  `<Relationships xmlns="${PKG}/relationships">${list.map(([type, target], i) => `<Relationship Id="rId${i + 1}" Type="${REL}/${type}" Target="${target}"/>`).join('')}</Relationships>`

function sheetXml(sheet: OutSheet, styles: Styles, extra: string, first: boolean): string {
  const links: string[] = []
  const rows = sheet.rows
    .map((row, r) => {
      const cells = row
        .map((cell, c) => {
          if (!cell) return ''
          const ref = address(r, c)
          if (cell.link)
            links.push(`<hyperlink ref="${ref}" location="${esc(cell.link)}" display="${esc(cell.value ?? '')}"/>`)
          const style = cell.style ? ` s="${styles.id(cell.style)}"` : ''
          const text = typeof cell.value === 'string'
          if (cell.formula)
            return (
              `<c r="${ref}"${style}${text ? ' t="str"' : ''}><f>${esc(cell.formula)}</f><v>${esc(cell.value ?? 0)}</v>` +
              `</c>`
            )
          if (cell.value === undefined || cell.value === '') return style && `<c r="${ref}"${style}/>`
          return text
            ? `<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${esc(cell.value)}</t></is></c>`
            : `<c r="${ref}"${style}><v>${cell.value}</v></c>`
        })
        .join('')
      const high = sheet.heights?.[r] ?? sheet.height
      const height = high ? ` ht="${high}" customHeight="1"` : ''
      return cells || height ? `<row r="${r + 1}"${height}>${cells}</row>` : ''
    })
    .join('')
  const pane = sheet.frozen
    ? `<pane ySplit="${sheet.frozen}" topLeftCell="A${sheet.frozen + 1}" activePane="bottomLeft" state="frozen"/>` +
      `<selection pane="bottomLeft" activeCell="A${sheet.frozen + 1}" sqref="A${sheet.frozen + 1}"/>`
    : ''
  const cols = sheet.widths?.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')
  return (
    `<worksheet xmlns="${MAIN}" xmlns:r="${REL}">` +
    `<sheetPr>${sheet.tab ? `<tabColor rgb="FF${sheet.tab}"/>` : ''}<pageSetUpPr fitToPage="1"/></sheetPr>` +
    `<sheetViews>` +
    `<sheetView${sheet.grid === false ? ' showGridLines="0"' : ''}${first ? ' tabSelected="1"' : ''} workbookViewId="0">${pane}</sheetView>` +
    `</sheetViews>` +
    `<sheetFormatPr defaultRowHeight="${sheet.height ?? 15}"${sheet.height ? ' customHeight="1"' : ''}/>${cols ? `<cols>${cols}</cols>` : ''}<sheetData>${rows}</sheetData>${sheet.merges?.length ? `<mergeCells count="${sheet.merges.length}">${sheet.merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}${links.length ? `<hyperlinks>${links.join('')}</hyperlinks>` : ''}<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>` +
    `<pageSetup paperSize="9" orientation="${sheet.wide ? 'landscape' : 'portrait'}" fitToHeight="${sheet.single ? 1 : 0}"/>` +
    // At the bottom of every printed page: the sheet, and which page of how many.
    `<headerFooter><oddFooter>&amp;L&amp;A&amp;R&amp;P / &amp;N</oddFooter></headerFooter>${extra}</worksheet>`
  )
}

function tableXml(sheet: OutSheet, id: number): string {
  const { name, from, to, columns } = sheet.table!
  const ref = `${address(from, 0)}:${address(to, columns - 1)}`
  const titles = sheet.rows[from].slice(0, columns)
  return (
    `<table xmlns="${MAIN}" id="${id}" name="${name}" displayName="${name}" ref="${ref}" totalsRowShown="0">` +
    `<autoFilter ref="${ref}"/>` +
    `<tableColumns count="${columns}">${titles.map((t, i) => `<tableColumn id="${i + 1}" name="${esc(t!.value!)}"/>`).join('')}</tableColumns>` +
    `<tableStyleInfo showFirstColumn="0" showLastColumn="0" showRowStripes="0" showColumnStripes="0"/>` +
    `</table>`
  )
}

function drawing(charts: NonNullable<OutSheet['charts']>): string {
  const mark = (tag: string, [column, row]: [number, number]) =>
    `<xdr:${tag}><xdr:col>${column}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${row}</xdr:row>` +
    `<xdr:rowOff>0</xdr:rowOff></xdr:${tag}>`
  return `<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">${charts.map((c, i) => `<xdr:twoCellAnchor>${mark('from', c.from)}${mark('to', c.to)}<xdr:graphicFrame macro="">` + `<xdr:nvGraphicFramePr><xdr:cNvPr id="${i + 2}" name="Chart ${i + 1}"/><xdr:cNvGraphicFramePr/>` + `</xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic>` + `<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">` + `<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="${REL}" r:id="rId${i + 1}"/>` + `</a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`).join('')}</xdr:wsDr>`
}

/** Collects every style once and hands out its number. */
class Styles {
  private fonts = ['<font><sz val="11"/><color rgb="FF161A2B"/><name val="Calibri"/><family val="2"/></font>']
  private fills = [
    '<fill><patternFill patternType="none"/></fill>',
    '<fill><patternFill patternType="gray125"/></fill>',
  ]
  private borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>']
  private formats = new Map<string, number>()
  private cells = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>']
  private known = new Map<string, number>()

  id(style: Style): number {
    const key = JSON.stringify(style)
    const old = this.known.get(key)
    if (old !== undefined) return old
    const {
      bold,
      strike,
      size = 11,
      color = '#161A2B',
      fill,
      format,
      align,
      indent,
      wrap,
      vertical,
      top,
      bottom,
    } = style
    const rgb = (hex: string) => `FF${hex.replace('#', '').toUpperCase().padStart(6, '0').slice(-6)}`
    const line = (side: string, kind?: string) =>
      kind ? `<${side} style="${kind}"><color rgb="FF1F39CF"/></${side}>` : `<${side}/>`
    const font = once(
      this.fonts,
      `<font>${bold ? '<b/>' : ''}${strike ? '<strike/>' : ''}<sz val="${size}"/><color rgb="${rgb(color)}"/>` +
        `<name val="Calibri"/><family val="2"/></font>`,
    )
    const paint = fill
      ? once(
          this.fills,
          `<fill><patternFill patternType="solid"><fgColor rgb="${rgb(fill)}"/><bgColor indexed="64"/>` +
            `</patternFill></fill>`,
        )
      : 0
    const border = once(
      this.borders,
      `<border><left/><right/>${line('top', top)}${line('bottom', bottom)}<diagonal/></border>`,
    )
    if (format && !this.formats.has(format)) this.formats.set(format, 164 + this.formats.size)
    const place =
      align || wrap || indent || vertical
        ? `<alignment${align || indent ? ` horizontal="${align ?? 'left'}"` : ''} vertical="${vertical ?? (wrap ? 'top' : 'center')}"${wrap ? ' wrapText="1"' : ''}${indent ? ` indent="${indent}"` : ''}/>`
        : ''
    const id =
      this.cells.push(
        `<xf numFmtId="${format ? this.formats.get(format) : 0}" fontId="${font}" fillId="${paint}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"${place ? ` applyAlignment="1">${place}</xf>` : '/>'}`,
      ) - 1
    this.known.set(key, id)
    return id
  }

  xml(): string {
    const list = (tag: string, items: string[]) => `<${tag} count="${items.length}">${items.join('')}</${tag}>`
    const formats = [...this.formats].map(([code, id]) => `<numFmt numFmtId="${id}" formatCode="${esc(code)}"/>`)
    return (
      `<styleSheet xmlns="${MAIN}">${formats.length ? list('numFmts', formats) : ''}${list('fonts', this.fonts)}${list('fills', this.fills)}${list('borders', this.borders)}<cellStyleXfs count="1">` +
      `<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>` +
      `</cellStyleXfs>${list('cellXfs', this.cells)}<cellStyles count="1">` +
      `<cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`
    )
  }
}

function once(list: string[], item: string): number {
  const i = list.indexOf(item)
  return i >= 0 ? i : list.push(item) - 1
}
