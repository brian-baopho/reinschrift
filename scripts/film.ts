// Films the built app for the README, picture by picture. The page gets a clock that only moves
// when a picture is taken, so the film is smooth on any computer and the same every time.
//   npm run build && node scripts/film.ts docs/film          needs ffmpeg

import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { chromium, type Page } from '@playwright/test'
import { createApp } from '../server/index.ts'

const [out = 'docs/film', lang = 'en', share] = process.argv.slice(2)
// Three browsers play the whole film, and each takes the pictures of one stretch of it.
const [FPS, WIDTH, HEIGHT, PARTS, STRETCH] = [30, 1280, 720, 3, 216]
const frames = `${out}/frames-${lang}`

/** Runs in the page before the app: its own clock for timers, drawings and transitions. */
function slowClock() {
  const real = { timeout: window.setTimeout, frame: window.requestAnimationFrame }
  const [timers, draws] = [new Map<number, { at: number; run: () => void }>(), new Map<number, FrameRequestCallback>()]
  const moves = new WeakMap<Animation, number>()
  let [now, id] = [0, 1e6]
  performance.now = () => now
  window.setTimeout = ((run: (...a: unknown[]) => void, ms = 0, ...a: unknown[]) => (
    timers.set(++id, { at: now + ms, run: () => run(...a) }),
    id
  )) as typeof setTimeout
  window.clearTimeout = (n) => void timers.delete(n as number)
  window.requestAnimationFrame = (run) => (draws.set(++id, run), id)
  window.cancelAnimationFrame = (n) => void draws.delete(n)
  const settle = () => new Promise<void>((done) => real.frame.call(window, () => real.timeout.call(window, done, 0)))
  Object.assign(window, {
    async step(ms: number) {
      const to = now + ms
      for (;;) {
        const next = [...timers].filter(([, t]) => t.at <= to).sort((a, b) => a[1].at - b[1].at)[0]
        if (!next) break
        now = next[1].at
        timers.delete(next[0])
        next[1].run()
        await settle()
      }
      now = to
      const due = [...draws.values()]
      draws.clear()
      due.forEach((run) => run(now))
      await settle()
      for (const move of document.getAnimations()) {
        if (!moves.has(move)) moves.set(move, now)
        const [passed, end] = [now - moves.get(move)!, Number(move.effect!.getComputedTiming().endTime)]
        move.pause()
        if (passed >= end) move.finish()
        else move.currentTime = passed
      }
    },
  })
  // Smooth scrolling has a clock of its own, too.
  Element.prototype.scrollIntoView = function (how) {
    if ((how as ScrollIntoViewOptions).block !== 'start') return
    const [from, to, begin] = [scrollY, scrollY + this.getBoundingClientRect().top - 20, now]
    const move = () => {
      const p = Math.min(1, (now - begin) / 900)
      scrollTo(0, from + (to - from) * (p * p * (3 - 2 * p)))
      if (p < 1) requestAnimationFrame(move)
    }
    move()
  }
  addEventListener('DOMContentLoaded', () => {
    const hand = document.createElement('div')
    hand.id = 'hand'
    hand.innerHTML =
      '<svg width="30" height="34" viewBox="0 0 30 34"><path d="M3 2v23l6-5.500 4 9.500 4.500-2-4-9.300h8.200Z" fill="#111" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>'
    hand.style.cssText =
      'position:fixed;left:0;top:0;z-index:999;pointer-events:none;filter:drop-shadow(0 2px 4px rgb(0 0 0/.35))'
    document.body.append(hand)
  })
}

async function film(part: number, address: string) {
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1.5 })
  await page.addInitScript(slowClock)
  await page.goto(address, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  let [count, x, y] = [0, WIDTH * 0.62, HEIGHT * 0.52]

  const take = async () => {
    await page.evaluate(
      ([ms, x, y]) => {
        document.getElementById('hand')!.style.transform = `translate(${x}px, ${y}px)`
        return (window as unknown as { step(ms: number): Promise<void> }).step(ms)
      },
      [1000 / FPS, x, y],
    )
    if (Math.min(PARTS - 1, Math.floor(count / STRETCH)) === part)
      await page.screenshot({
        path: `${frames}/${String(count).padStart(4, '0')}.jpg`,
        type: 'jpeg',
        quality: 95,
        animations: 'allow',
        caret: 'initial',
      })
    count++
  }
  const wait = async (ms: number) => {
    for (let t = 0; t < ms; t += 1000 / FPS) await take()
  }
  /** Moves the hand to a button the way a hand does. */
  const point = async (button: string, ms = 620) => {
    const box = (await page.locator(button).boundingBox())!
    const [a, b, to] = [x, y, { x: box.x + box.width * 0.55, y: box.y + box.height * 0.6 }]
    for (let t = 0; t <= ms; t += 1000 / FPS) {
      const p = 1 - (1 - Math.min(1, t / ms)) ** 3
      ;[x, y] = [a + (to.x - a) * p, b + (to.y - b) * p]
      await page.mouse.move(x, y)
      await take()
    }
  }
  const click = async (button: string, ms?: number) => {
    await point(button, ms)
    await page.mouse.click(x, y)
  }
  await scene(page, { wait, point, click })
  await browser.close()
}

interface Hands {
  wait: (ms: number) => Promise<void>
  point: (button: string, ms?: number) => Promise<void>
  click: (button: string, ms?: number) => Promise<void>
}

/** From five messy files to the finished report, with the three questions answered by hand, and back to the cells. */
async function scene(page: Page, { wait, point, click }: Hands) {
  await wait(1400)
  await click('.sketch .go')
  while (!(await page.locator('.ask').count())) {
    await wait(100)
    // Time to draw, so that every browser sees the question in the same picture.
    await page.waitForTimeout(60)
  }
  await wait(800)
  // The other answer first, only to see what it would change.
  await point('.answers button:last-child', 560)
  await wait(900)
  for (let i = 0; i < 3; i++) {
    await click('.answers button:first-child', 560)
    await wait(i < 2 ? 700 : 2200)
  }
  // Every number leads to its cells.
  await click('.comment button:has-text("673")')
  await wait(1700)
}

if (share === undefined) {
  mkdirSync(frames, { recursive: true })
  const server = createApp('dist').listen(0)
  await new Promise((ready) => server.once('listening', ready))
  const address = `http://localhost:${(server.address() as { port: number }).port}/${lang === 'de' ? 'de/' : '?lang=en'}`
  await Promise.all(
    Array.from(
      { length: PARTS },
      (_, i) =>
        new Promise<void>((done, fail) =>
          spawn(process.execPath, [import.meta.filename, out, lang, String(i)], {
            stdio: 'inherit',
            env: { ...process.env, FILM: address },
          }).on('exit', (code) => (code ? fail(new Error(`part ${i}: ${code}`)) : done())),
        ),
    ),
  )
  server.close()
  const pictures = ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', `${frames}/%04d.jpg`]
  execFileSync('ffmpeg', [
    ...pictures,
    '-c:v',
    'libx264',
    '-crf',
    '19',
    '-preset',
    'slow',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    `${out}/reinschrift-${lang}.mp4`,
  ])
  execFileSync('ffmpeg', [
    ...pictures,
    '-vf',
    'fps=12,scale=880:-1:flags=lanczos',
    '-c:v',
    'libwebp_anim',
    '-quality',
    '60',
    '-compression_level',
    '6',
    '-loop',
    '0',
    `${out}/reinschrift-${lang}.webp`,
  ])
  console.log(existsSync(`${out}/reinschrift-${lang}.webp`) ? `${out} is ready` : 'no film')
} else await film(Number(share), process.env.FILM!)
