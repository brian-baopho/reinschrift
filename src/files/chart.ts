// Bar charts for Excel and PowerPoint: real ones that can be edited. Hatched like the bars on
// screen; what is only a comparison is an outline.

import { esc } from './xlsx.ts'

export interface Series {
  name: string
  /** Where the numbers stand, such as "'Report'!$B$6:$B$9". */
  from: string
  /** Undefined leaves a gap. */
  values: (number | undefined)[]
  look: 'hatched' | 'outline'
  /** Number format of the labels. Without one the bars have no labels. */
  labels?: string
}

export interface Chart {
  names: string[]
  from: string
  series: Series[]
  legend?: boolean
  size?: number
  /** In PowerPoint the numbers live in a small workbook inside the file. */
  embedded?: boolean
}

const INK = '1F39CF'
const LEAD = '565B6C'
const solid = (color: string) => `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill>`

const FILL = {
  hatched:
    `<a:pattFill prst="wdUpDiag"><a:fgClr><a:srgbClr val="${INK}"/></a:fgClr><a:bgClr>` +
    `<a:srgbClr val="FFFFFF"/></a:bgClr></a:pattFill><a:ln w="15875">${solid(INK)}</a:ln>`,
  outline: `<a:noFill/><a:ln w="12700">${solid(LEAD)}</a:ln>`,
}

export function bars({ names, from, series, legend, size = 1000, embedded }: Chart): string {
  const letters = (points: number, bold = false) =>
    `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr>` +
    `<a:defRPr sz="${points}" b="${bold ? 1 : 0}">${solid('141D4B')}<a:latin typeface="Calibri"/></a:defRPr>` +
    `</a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr>`
  const count = `<c:ptCount val="${names.length}"/>`
  // Room for the label of the longest bar on the left, which would otherwise touch the names.
  const all = series.flatMap((s) => s.values.map((v) => v ?? 0))
  const [lowest, highest] = [Math.min(0, ...all), Math.max(0, ...all)]
  const room = lowest ? `<c:min val="${Math.floor(lowest - (highest - lowest) * 0.25)}"/>` : ''
  const shows = (value: 0 | 1) =>
    `<c:showLegendKey val="0"/><c:showVal val="${value}"/><c:showCatName val="0"/><c:showSerName val="0"/>` +
    `<c:showPercent val="0"/><c:showBubbleSize val="0"/>`
  const list = series
    .map((s, i) => {
      const labels = s.labels
        ? `<c:dLbls><c:numFmt formatCode="${esc(s.labels)}" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/>` +
          `</a:ln></c:spPr>${letters(size)}<c:dLblPos val="outEnd"/>${shows(1)}</c:dLbls>`
        : ''
      return (
        `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx><c:v>${esc(s.name)}</c:v></c:tx>` +
        `<c:spPr>${FILL[s.look]}</c:spPr><c:invertIfNegative val="0"/>${labels}<c:cat><c:strRef>` +
        `<c:f>${esc(from)}</c:f>` +
        `<c:strCache>${count}${names.map((n, k) => `<c:pt idx="${k}"><c:v>${esc(n)}</c:v></c:pt>`).join('')}</c:strCache>` +
        `</c:strRef></c:cat><c:val><c:numRef><c:f>${esc(s.from)}</c:f><c:numCache>` +
        `<c:formatCode>General</c:formatCode>${count}${s.values.map((v, k) => (v === undefined ? '' : `<c:pt idx="${k}"><c:v>${v}</c:v></c:pt>`)).join('')}</c:numCache>` +
        `</c:numRef></c:val></c:ser>`
      )
    })
    .join('')
  const axis = `<c:spPr><a:ln w="15875">${solid(INK)}</a:ln></c:spPr>`
  return (
    `<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<c:roundedCorners val="0"/><c:chart><c:autoTitleDeleted val="1"/><c:plotArea><c:layout/><c:barChart>` +
    `<c:barDir val="bar"/><c:grouping val="clustered"/><c:varyColors val="0"/>${list}<c:gapWidth val="45"/>` +
    `<c:overlap val="-8"/><c:axId val="111"/><c:axId val="222"/></c:barChart><c:catAx><c:axId val="111"/>` +
    `<c:scaling><c:orientation val="maxMin"/></c:scaling><c:delete val="0"/><c:axPos val="l"/>` +
    `<c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/>` +
    `<c:minorTickMark val="none"/>` +
    `<c:tickLblPos val="low"/>${axis}${letters(size + 100, true)}<c:crossAx val="222"/>` +
    `<c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/>` +
    `<c:noMultiLvlLbl val="0"/></c:catAx><c:valAx><c:axId val="222"/><c:scaling>` +
    `<c:orientation val="minMax"/>${room}</c:scaling><c:delete val="1"/><c:axPos val="t"/>` +
    `<c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/>` +
    `<c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="111"/>` +
    `<c:crosses val="autoZero"/></c:valAx><c:spPr><a:noFill/></c:spPr>` +
    `</c:plotArea>${legend ? `<c:legend><c:legendPos val="t"/><c:overlay val="0"/>${letters(size)}</c:legend>` : ''}<c:plotVisOnly val="1"/>` +
    `<c:dispBlanksAs val="gap"/></c:chart><c:spPr>${embedded ? '<a:noFill/>' : solid('FFFFFF')}<a:ln>` +
    `<a:noFill/></a:ln>` +
    `</c:spPr>${embedded ? '<c:externalData r:id="rId1"><c:autoUpdate val="0"/></c:externalData>' : ''}</c:chartSpace>`
  )
}
