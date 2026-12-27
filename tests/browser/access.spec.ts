// For everybody: keyboard, screen reader, quiet screens, every width, both languages, light and dark.

import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { drop, filesOf, RIGHT, run, total } from './hands.ts'

const faults = async (page: Page) =>
  (await new AxeBuilder({ page }).analyze()).violations.map(
    (v) =>
      `${v.id}: ${v.nodes
        .map((n) => n.target.join(' '))
        .slice(0, 4)
        .join(', ')}`,
  )

/** Every screen has a test of its own: they run side by side, and a fault says at once where it is. */
const SCREENS: Record<string, (page: Page) => Promise<void>> = {
  'first screen': async () => {},
  'about me': (page) => page.locator('.label').click(),
  'first question': (page) => page.locator('.sketch .go').click(),
  'finished report': async (page) => {
    await page.locator('.sketch .go').click()
    for (let i = 0; i < 3; i++) await page.locator('.answers button').first().click()
    await expect(page.locator('.ask')).toHaveCount(0)
  },
  'own files': async (page) => {
    await drop(page, filesOf('tests/blind/set-1/files'))
    await expect(page.locator('.source')).toBeVisible()
  },
}
for (const [address, scheme] of [
  ['/', 'light'],
  ['/', 'dark'],
  ['/de/', 'light'],
  ['/de/', 'dark'],
] as const) {
  for (const [screen, open] of Object.entries(SCREENS)) {
    test(`no barrier: ${screen}, ${address} ${scheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      await page.goto(address)
      await open(page)
      expect(await faults(page)).toEqual([])
    })
  }
}

test('the keyboard is enough', async ({ page, isMobile }) => {
  test.skip(isMobile)
  await page.goto('/')
  const press = async (name: RegExp) => {
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press('Tab')
      const at = await page.evaluate(() =>
        (document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '').trim(),
      )
      if (name.test(at)) return page.keyboard.press('Enter')
    }
    throw new Error(`no way to ${name}`)
  }
  await press(/^Find the mistakes/)
  await press(/^Skip/)
  await press(/^The delivery date/)
  await press(/^No/)
  await press(/^The same customer/)
  await expect(total(page)).toHaveAttribute('aria-label', RIGHT.november)
})

test('without motion the result is there at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.locator('.sketch .go').click()
  await expect(total(page)).toBeVisible({ timeout: 500 })
  expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)).toBe(0)
})

test('nothing sticks out at the side', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const width of isMobile ? [320, 360, 430] : [768, 900, 1024, 1280, 1920]) {
    await page.setViewportSize({ width, height: 800 })
    for (const address of ['/', '/de/']) {
      await page.goto(address)
      const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      expect(await wide(), `opening ${width}`).toBeLessThanOrEqual(0)
      await page.locator('.sketch .go').click()
      expect(await wide(), `report ${width}`).toBeLessThanOrEqual(0)
    }
  }
})

/** The window of a laptop is much lower than its screen: the browser needs a part of it too. */
for (const [width, height] of [
  [1280, 640],
  [1366, 641],
  [1536, 730],
  [1920, 940],
  [390, 760],
  [412, 840],
]) {
  test(`the first minute needs no scrolling at ${width} × ${height}`, async ({ page, isMobile }) => {
    test.skip(isMobile !== width < 900, 'the other device')
    const box = async (selector: string) => (await page.locator(selector).first().boundingBox())!
    const end = async (selector: string) => {
      const b = await box(selector)
      return b.y + b.height
    }
    await page.setViewportSize({ width, height })
    for (const address of ['/?lang=en', '/de/']) {
      await page.goto(address)
      expect(await end('.claim p'), `the paper covers no text, ${address}`).toBeLessThanOrEqual((await box('.pad')).y)
      expect(await end('.sketch .go'), `the button is in sight, ${address}`).toBeLessThanOrEqual(height)
      await run(page, address)
      await expect.poll(() => end('.ask'), `the question is in sight, ${address}`).toBeLessThanOrEqual(height + 1)
      await expect.poll(() => end('.result'), `the result is in sight, ${address}`).toBeLessThanOrEqual(height)
      expect((await box('.total')).y, `the total is in sight, ${address}`).toBeGreaterThanOrEqual(
        isMobile ? await end('.desk') : 0,
      )
    }
  })
}
