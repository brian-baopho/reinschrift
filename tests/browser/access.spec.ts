// For everybody: keyboard, screen reader, quiet screens, every width, both languages, light and dark.

import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { drop, filesOf, RIGHT, total } from './hands.ts'

const faults = async (page: Page) => (await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(', ')}`)

for (const [address, scheme] of [['/', 'light'], ['/', 'dark'], ['/de/', 'light'], ['/de/', 'dark']] as const) {
  test(`no barrier on any screen: ${address} ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    await page.goto(address)
    expect(await faults(page)).toEqual([])
    await page.locator('.label').click()
    expect(await faults(page)).toEqual([])
    await page.keyboard.press('Escape')
    await page.locator('.sketch .go').click()
    expect(await faults(page)).toEqual([])
    await page.locator('.answers button').first().click()
    await page.locator('.answers button').first().click()
    await page.locator('.answers button').first().click()
    expect(await faults(page)).toEqual([])
    await drop(page, filesOf('tests/blind/set-1/files'))
    await expect(page.locator('.source')).toBeVisible()
    expect(await faults(page)).toEqual([])
  })
}

test('the keyboard is enough', async ({ page, isMobile }) => {
  test.skip(isMobile)
  await page.goto('/')
  const press = async (name: RegExp) => {
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press('Tab')
      const at = await page.evaluate(() => (document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '').trim())
      if (name.test(at)) return page.keyboard.press('Enter')
    }
    throw new Error(`no way to ${name}`)
  }
  await press(/^Write the clean copy/)
  await press(/^Skip/)
  await press(/^The invoice date/)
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
