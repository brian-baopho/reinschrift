// A very small XML reader. Workers have no DOMParser, and Excel files need nothing fancy.
// It ignores document types on purpose, so tricks with entities do not work.

export interface Node {
  name: string
  attr: Record<string, string>
  children: Node[]
  text: string
}

const TOKEN = new RegExp(
  '<!--[\\s\\S]*?-->|<\\?[\\s\\S]*?\\?>|<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|<![^>]*>|' +
    '<(\\/?)([\\w.:-]+)((?:\\s+[\\w.:-]+\\s*=\\s*(?:"[^"]*"|\'[^\']*\'))*)\\s*(\\/?)>|([^<]+)',
  'g',
)
const ATTRIBUTE = /([\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

const local = (name: string) => name.slice(name.indexOf(':') + 1)

export function decode(text: string): string {
  if (!text.includes('&')) return text
  return text.replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|(\w+));/gi, (all, hex, dec, name) => {
    if (name) return NAMED[name] ?? all
    const code = hex ? parseInt(hex, 16) : Number(dec)
    return code <= 0x10ffff ? String.fromCodePoint(code) : ''
  })
}

export function parseXml(xml: string): Node {
  const root: Node = { name: '', attr: {}, children: [], text: '' }
  const open = [root]
  for (const [, cdata, close, name, attributes, empty, text] of xml.matchAll(TOKEN)) {
    const parent = open[open.length - 1]
    if (text !== undefined) parent.text += decode(text)
    else if (cdata !== undefined) parent.text += cdata
    else if (close && name) {
      if (open.length > 1) open.pop()
    } else if (name) {
      const node: Node = { name: local(name), attr: {}, children: [], text: '' }
      if (attributes) for (const [, key, a, b] of attributes.matchAll(ATTRIBUTE)) node.attr[local(key)] = decode(a ?? b)
      parent.children.push(node)
      if (!empty) open.push(node)
    }
  }
  // A file that ends in the middle has lost rows. Reading half of it would give a wrong total.
  if (open.length > 1) throw new Error('the file is cut off')
  return root
}

/** The first child of a child of a child: at(node, 'workbook', 'sheets'). */
export function at(node: Node | undefined, ...path: string[]): Node | undefined {
  for (const name of path) node = node?.children.find((c) => c.name === name)
  return node
}

export const all = (node: Node | undefined, name: string) => node?.children.filter((c) => c.name === name) ?? []
