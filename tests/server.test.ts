import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { get as ask } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brotliCompressSync } from 'node:zlib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../server/index.ts'

const root = mkdtempSync(join(tmpdir(), 'reinschrift-'))
mkdirSync(join(root, 'de'))
mkdirSync(join(root, 'assets'))
writeFileSync(
  join(root, 'index.html'),
  '<html lang="en"><head><meta property="og:image" content="/share-en.png" /></head>English</html>',
)
writeFileSync(join(root, 'de/index.html'), '<html lang="de"><head></head>Deutsch</html>')
writeFileSync(join(root, 'assets/app.js'), 'let x = 1')
writeFileSync(join(root, 'assets/app.js.br'), brotliCompressSync('let x = 1'))
writeFileSync(join(root, 'assets/Süd.xlsx'), 'cells')

const apps = {
  quiet: createApp(root),
  speaking: createApp(root, async (_, res) => void res.end('{"answers":["yes"]}')),
}
let [quiet, speaking] = ['', '']
beforeAll(async () => {
  const start = (app: typeof apps.quiet) =>
    new Promise<string>((done) => app.listen(0, () => done(`http://localhost:${(app.address() as AddressInfo).port}`)))
  ;[quiet, speaking] = await Promise.all([start(apps.quiet), start(apps.speaking)])
})
afterAll(() => Object.values(apps).forEach((app) => app.close()))
const get = (path: string, headers = {}, from = quiet) => fetch(from + path, { headers, redirect: 'manual' })

describe('server', () => {
  it('gives German to those who read German, unless they chose English', async () => {
    expect(await (await get('/', { 'accept-language': 'fr,en' })).text()).toContain('English')
    const res = await get('/', { 'accept-language': 'de-AT,de;q=0.9' })
    expect([res.status, res.headers.get('location')]).toEqual([302, '/de/'])
    expect(await (await get('/?lang=en', { 'accept-language': 'de' })).text()).toContain('English')
    expect(await (await get('/de/')).text()).toContain('Deutsch')
  })
  it('hands out packed files, umlauts included, and lets browsers keep them', async () => {
    const js = await get('/assets/app.js', { 'accept-encoding': 'br' })
    expect([js.headers.get('content-encoding'), js.headers.get('cache-control'), await js.text()]).toEqual([
      'br',
      'public, max-age=31536000, immutable',
      'let x = 1',
    ])
    expect((await get('/assets/app.js', { 'if-none-match': js.headers.get('etag')! })).status).toBe(304)
    expect(await (await get(`/assets/${encodeURIComponent('Süd.xlsx'.normalize('NFD'))}`)).text()).toBe('cells')
  })
  it('stays inside its folder', async () => {
    for (const path of ['/..%2f..%2fpackage.json', '/%2e%2e/package.json', '/assets/app.js.br', '/%E0%A4%A'])
      expect((await get(path)).status, path).toBeGreaterThanOrEqual(400)
    expect((await fetch(quiet, { method: 'POST', body: 'x' })).status).toBe(405)
  })
  it('keeps running, whatever address it is asked for', async () => {
    for (const path of ['//', '//[', '///x', 'http://[', '*'])
      await new Promise((done, fail) => ask(quiet, { path }, (res) => done(res.resume())).on('error', fail))
    expect((await get('/healthz')).status).toBe(200)
  })
  it('allows the page to talk to nobody but this server', async () => {
    const policy = (await get('/')).headers.get('content-security-policy')!
    expect(policy).toContain("connect-src 'self'")
    expect(policy).toContain("script-src 'self';")
  })
  it('gives link previews a full address, and believes only names', async () => {
    const page = (host: string) =>
      new Promise<string>((done) =>
        ask(speaking, { headers: { host } }, (res) => {
          let text = ''
          res.on('data', (part) => (text += part)).on('end', () => done(text))
        }),
      )
    expect(await page('reinschrift.example.com')).toContain('content="https://reinschrift.example.com/share-en.png"')
    expect(await page('x.com"><script>alert(1)</script>')).toContain('content="/share-en.png"')
  })
  it('says on the page whether a language model is connected', async () => {
    expect(await (await get('/')).text()).not.toContain('language-model')
    expect((await fetch(`${quiet}/api/model`, { method: 'POST', body: '{}' })).status).toBe(404)
    expect(await (await get('/', {}, speaking)).text()).toContain('<meta name="language-model"')
    expect(await (await fetch(`${speaking}/api/model`, { method: 'POST', body: '{}' })).json()).toEqual({
      answers: ['yes'],
    })
  })
})
