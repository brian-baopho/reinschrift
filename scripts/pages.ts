// The last step of the build. It writes the first screen and the first month of the sample into the
// page, once in English (index.html) and once in German (de/index.html). Then it packs every file
// once and for all, so that the server only has to hand them out.
//
//   node scripts/pages.ts        after `vite build`

import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'
import { createServer } from 'vite'
import { readFile } from '../src/engine/read.ts'
import { me } from '../src/me.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const dist = join(root, 'dist')
const attribute = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

const books = ['2026-10', '2026-11'].flatMap((month) =>
  readdirSync(join(root, 'samples', month))
    .filter((f) => f.endsWith('.xlsx'))
    .map((f) => f.normalize('NFC'))
    .sort()
    .map((f) => readFile(f, new Uint8Array(readFileSync(join(root, 'samples', month, f))))),
)

const vite = await createServer({
  root,
  appType: 'custom',
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false, ws: false },
})
try {
  const { render, words } = (await vite.ssrLoadModule('/src/page.tsx')) as typeof import('../src/page.tsx')
  const empty = readFileSync(join(dist, 'index.html'), 'utf8')
  const fonts = readdirSync(join(dist, 'assets')).filter((f) =>
    /^(ysabeau|playwrite-de-la-(?!names)|carlito-regular).*woff2$/.test(f),
  )
  for (const lang of ['en', 'de'] as const) {
    const { title, description } = words[lang]
    const image = `/share-${lang}.png`
    const head = [
      `<meta name="description" content="${attribute(description)}" />`,
      `<meta name="author" content="${me.name}" />`,
      `<link rel="alternate" hreflang="en" href="${lang === 'en' ? './' : '../'}" />`,
      `<link rel="alternate" hreflang="de" href="${lang === 'en' ? './de/' : './'}" />`,
      '<meta property="og:type" content="website" />',
      '<meta property="og:site_name" content="Reinschrift" />',
      `<meta property="og:title" content="${attribute(title)}" />`,
      `<meta property="og:description" content="${attribute(description)}" />`,
      `<meta property="og:image" content="${image}" />`,
      '<meta property="og:image:width" content="1200" />',
      '<meta property="og:image:height" content="630" />',
      '<meta name="twitter:card" content="summary_large_image" />',
      ...fonts.map((f) => `<link rel="preload" href="./assets/${f}" as="font" type="font/woff2" crossorigin />`),
    ]
    const start = { lang, books }
    const page = empty
      .replace('<html lang="en">', `<html lang="${lang}">`)
      .replace(/<title>.*<\/title>/, () => `<title>${attribute(title)}</title>`)
      .replace('<!--head-->', () => head.join('\n    '))
      // "<" would end the script early if a cell contained "</script>".
      .replace(
        '<div id="root"><!--app--></div>',
        () =>
          `<div id="root">${render(start)}</div>\n    <script type="application/json" id="start">${JSON.stringify(start).replace(/</g, '\\u003c')}</script>`,
      )
    if (lang === 'de') mkdirSync(join(dist, 'de'), { recursive: true })
    writeFileSync(
      join(dist, lang === 'en' ? 'index.html' : 'de/index.html'),
      lang === 'en' ? page : page.replaceAll('"./assets/', '"../assets/').replaceAll('"./icon', '"../icon'),
    )
  }
} finally {
  await vite.close()
}

const packed = (f: string) => ['.html', '.js', '.css', '.svg', '.json', '.txt'].includes(extname(f))
for (const f of (readdirSync(dist, { recursive: true }) as string[]).filter(
  (f) => statSync(join(dist, f)).isFile() && packed(f),
)) {
  const raw = readFileSync(join(dist, f))
  writeFileSync(
    join(dist, `${f}.br`),
    brotliCompressSync(raw, {
      params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: raw.length },
    }),
  )
  writeFileSync(join(dist, `${f}.gz`), gzipSync(raw, { level: 9 }))
}
const size = (f: string) => `${f} ${(statSync(join(dist, `${f}.br`)).size / 1000).toFixed(1)} kB`
console.log(`Packed: ${size('index.html')}, ${size('de/index.html')}`)
