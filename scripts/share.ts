// Takes the pictures for shared links: public/share-en.png and public/share-de.png.
//   node scripts/share.ts

import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { createServer as createVite } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
const out = process.argv[2] ?? `${root}public`
const vite = await createVite({
  root,
  appType: 'custom',
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false, ws: false },
})
const server = createServer((req, res) =>
  vite.middlewares(req, res, async () => {
    const lang = req.url!.includes('de') ? 'de' : 'en'
    res.setHeader('content-type', 'text/html')
    res.end(
      await vite.transformIndexHtml(
        req.url!,
        `<!doctype html><html lang="${lang}"><meta charset="utf-8"><div id="root"></div><script type="module" src="/scripts/share-page.tsx"></script></html>`,
      ),
    )
  }),
).listen(0)
await new Promise((ready) => server.once('listening', ready))

const browser = await chromium.launch()
for (const lang of ['en', 'de']) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, colorScheme: 'light' })
  // Vite looks for its own socket, which is switched off here.
  page.on('pageerror', (e) => /WebSocket/.test(e.message) || console.error(e))
  await page.goto(`http://localhost:${(server.address() as { port: number }).port}/?${lang}`, {
    waitUntil: 'networkidle',
  })
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await page.waitForTimeout(1600)
  await page.screenshot({ path: `${out}/share-${lang}.png` })
}
await browser.close()
server.close()
await vite.close()
