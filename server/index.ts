// The server of the app. It needs nothing but Node: it hands out the built files, compressed once at
// build time, and passes two kinds of requests on to the language model if it knows a way there.
//
//   MODEL_URL                                     address of the Worker (worker.ts), switches the model on
//   CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN   do the same without a Worker, but with a key
//   MODEL_DAILY_LIMIT                             requests to the model per day, for all visitors together
//   PORT                                          8080 if not set

import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { extname, join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'
import { createModel, throughWorker, withKey } from './model.ts'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
}

const HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  // The page may only talk to this server, so a visitor's file cannot go anywhere else.
  'content-security-policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self'; connect-src 'self'; frame-ancestors 'self'; base-uri 'self'; form-action 'none'; object-src 'none'",
}

/** Files are read once and stay in memory; all of them together are about one megabyte. */
function library(root: string) {
  const files = new Map(
    (readdirSync(root, { recursive: true }) as string[])
      .filter((f) => statSync(join(root, f)).isFile())
      .map((f) => [f.split(sep).join('/').normalize('NFC'), readFileSync(join(root, f))]),
  )
  return (name: string) => {
    const body = /\.(br|gz)$/.test(name) ? undefined : files.get(name)
    return body && { body, br: files.get(`${name}.br`), gzip: files.get(`${name}.gz`) }
  }
}
type Entry = NonNullable<ReturnType<ReturnType<typeof library>>>

export function createApp(root: string, model?: (req: IncomingMessage, res: ServerResponse) => Promise<void>): Server {
  const file = library(root)
  return createServer((req, res) => {
    // "//" is no address, and must not stop the server for everybody else.
    const url = URL.parse(`http://app/${(req.url ?? '').replace(/^\/+/, '')}`)
    const say = (status: number, text: string, more: Record<string, string> = {}) =>
      void res.writeHead(status, { ...HEADERS, 'content-type': TYPES['.txt'], ...more }).end(text)
    if (!url) return say(400, 'Not a valid address')
    if (url.pathname === '/api/model')
      return model ? void model(req, res) : say(404, 'There is no language model here.')
    if (url.pathname === '/healthz') return say(200, 'ok')
    if (req.method !== 'GET' && req.method !== 'HEAD') return say(405, 'GET only')

    const give = (entry: Entry, headers: Record<string, string>) => {
      const tag = `"${createHash('sha256').update(entry.body).digest('base64url').slice(0, 20)}"`
      const all = { ...HEADERS, etag: tag, vary: 'Accept-Encoding', ...headers }
      if (req.headers['if-none-match'] === tag) return void res.writeHead(304, all).end()
      const takes = String(req.headers['accept-encoding'] ?? '')
      const [encoding, body] =
        /\bbr\b/.test(takes) && entry.br
          ? ['br', entry.br]
          : /\bgzip\b/.test(takes) && entry.gzip
            ? ['gzip', entry.gzip]
            : ['', entry.body]
      res
        .writeHead(200, {
          ...all,
          ...(encoding && { 'content-encoding': encoding as string }),
          'content-length': String(body.length),
        })
        .end(req.method === 'HEAD' ? undefined : body)
    }

    if (url.pathname === '/' || url.pathname === '/de/') {
      // Whoever reads German gets German, unless they chose English.
      if (
        url.pathname === '/' &&
        !url.searchParams.has('lang') &&
        /^de\b/i.test(String(req.headers['accept-language'] ?? ''))
      )
        return say(302, '', { location: '/de/', vary: 'Accept-Language' })
      const entry = file(url.pathname === '/' ? 'index.html' : 'de/index.html')!
      // Only a real name goes into the page, never whatever else a request may call its host.
      const host = /^[\w-]+(\.[\w-]+)+$/.exec(String(req.headers.host))?.[0]
      if (!model && !host) return give(entry, { 'content-type': TYPES['.html'], 'cache-control': 'no-cache' })
      // The page says itself whether there is a model, and link previews need full addresses.
      const html = entry.body
        .toString('utf8')
        .replace('<head>', model ? '<head>\n    <meta name="language-model" content="on" />' : '<head>')
        .replaceAll('content="/', host ? `content="https://${host}/` : 'content="/')
      return give(pack(html), { 'content-type': TYPES['.html'], 'cache-control': 'no-cache' })
    }
    let name = ''
    try {
      name = decodeURIComponent(url.pathname).slice(1).normalize('NFC')
    } catch {
      return say(400, 'Not a valid address')
    }
    const entry = extname(name) === '.html' ? undefined : file(name)
    // Names in assets/ carry a fingerprint of the content, so they never go stale.
    if (entry)
      return give(entry, {
        'content-type': TYPES[extname(name)] ?? 'application/octet-stream',
        'cache-control': name.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
      })
    return extname(name) ? say(404, 'Not found') : say(302, '', { location: name.startsWith('de') ? '/de/' : '/' })
  })
}

const pages = new Map<string, Entry>()
/** Changed pages are compressed once per address. */
function pack(html: string): Entry {
  const known = pages.get(html)
  if (known) return known
  const body = Buffer.from(html)
  const entry = {
    body,
    br: brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }),
    gzip: gzipSync(body),
  }
  if (pages.size < 20) pages.set(html, entry)
  return entry
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { MODEL_URL, MODEL_DAILY_LIMIT, PORT = '8080' } = process.env
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env
  const root = fileURLToPath(new URL('../dist', import.meta.url))
  if (!existsSync(join(root, 'index.html'))) throw new Error('Build the app first: npm run build')
  const perDay = MODEL_DAILY_LIMIT ? Number(MODEL_DAILY_LIMIT) : undefined
  const way = MODEL_URL ? throughWorker(MODEL_URL) : account && token ? withKey({ account, token }) : undefined
  const model = way && perDay !== 0 ? createModel(way, perDay) : undefined
  createApp(root, model).listen(Number(PORT), () =>
    console.log(`Reinschrift on port ${PORT}, language model ${model ? 'on' : 'off'}`),
  )
}
