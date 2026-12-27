// The way through the sample: the wrong sum, the questions, the report, both files, the next month.

import { expect, test } from '@playwright/test'
import { strFromU8, unzipSync } from 'fflate'
import { readFile } from '../../src/engine/read.ts'
import { answer, RIGHT, run, saved, settle, total } from './hands.ts'

test('from the wrong sum to a signed report and two files', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Excel says sales grew in November. They fell.')
  await expect(page.locator('.sketch .written')).toHaveAttribute('aria-label', '€1,913,730.60')
  await run(page)
  await expect(total(page)).toHaveAttribute('aria-label', /^Between /)
  await settle(page)
  await expect(total(page)).toHaveAttribute('aria-label', RIGHT.november)
  await expect(page.locator('.result')).toContainText('No open questions.')
  const headline = 'November sales are 7.0% below October, West region still missing'
  await expect(page.locator('.report h2')).toHaveText(headline)

  await page.getByLabel('Checked and approved by').fill('Mira Lenz')
  await page.getByRole('button', { name: 'Sign' }).click()
  await expect(page.locator('.approval')).toContainText('Mira Lenz')

  const excel = await saved(page, 'xlsx')
  expect(excel.name).toBe('Monthly report November 2026.xlsx')
  const cells = readFile(excel.name, new Uint8Array(excel.bytes))
    .sheets.flatMap((s) => s.rows.flat())
    .filter((c) => !!c)
  expect(cells.some((c) => c.formula && c.value === 1323607.76)).toBe(true)
  expect(cells.some((c) => String(c.value).includes('Mira Lenz'))).toBe(true)

  const slides = await saved(page, 'pptx')
  expect(slides.name).toBe('Monthly report November 2026.pptx')
  const parts = unzipSync(new Uint8Array(slides.bytes))
  const texts = Object.keys(parts)
    .filter((f) => /slides\/slide\d+\.xml$/.test(f))
    .map((f) => strFromU8(parts[f]))
  expect(texts).toHaveLength(5)
  expect(texts.join()).toContain(headline)
  expect(Object.keys(parts).filter((f) => /charts\/chart\d+\.xml$/.test(f)).length).toBeGreaterThanOrEqual(2)
})

test('an answer changes the number, and can be taken back', async ({ page }) => {
  await run(page)
  await answer(page, {
    'Which date decides the month?': 'The invoice date',
    'Are these the same customer?': 'Two customers',
    'Does a sale count if the goods are returned?': 'Yes',
  })
  await expect(total(page)).not.toHaveAttribute('aria-label', RIGHT.november)
  for (let i = 0; i < 3; i++) await page.locator('.settled button', { hasText: 'Change' }).first().click()
  await settle(page)
  await expect(total(page)).toHaveAttribute('aria-label', RIGHT.november)
  await expect(page.locator('.settled')).toContainText('otherwise €38,640.00 more')
})

test("last month's number shows last month's file", async ({ page }) => {
  await run(page)
  await settle(page)
  const north = page.locator('.squares .bar', { hasText: 'North' })
  await north.locator('.before').click()
  await expect(page.locator('.source b')).toHaveText('Monatsbericht Oktober 2026.xlsx')
  await north.locator('b').click()
  await expect(page.locator('.source b')).toHaveText('Umsatz Nord November 2026.xlsx')
})

test('every number of the report leads to cells', async ({ page }) => {
  await run(page)
  await settle(page)
  const numbers = page.locator('.sum button, .report button[title]')
  const count = await numbers.count()
  expect(count).toBeGreaterThan(20)
  for (let i = 0; i < count; i++) {
    await numbers.nth(i).evaluate((el: HTMLElement) => el.click())
    await expect(page.locator('.source b')).toHaveText(/\.xlsx/)
    await expect(page.locator('.sheet.front .lit').first()).toBeAttached()
  }
})

test('the next month asks nothing', async ({ page }) => {
  await run(page)
  await settle(page)
  await page.getByRole('button', { name: 'On to December' }).click()
  await page.locator('.skip').click()
  await expect(total(page)).toHaveAttribute('aria-label', RIGHT.december)
  await expect(page.locator('.ask')).toHaveCount(0)
  await expect(page.locator('.result')).toContainText('Your answers from last month still hold.')
  await page.getByRole('button', { name: 'Back to the first month' }).click()
  await page.locator('.skip').click()
  await expect(total(page)).toHaveAttribute('aria-label', /^Between /)
})

test('German without starting again', async ({ page }) => {
  await run(page)
  await page.getByRole('link', { name: 'Deutsch' }).first().click()
  await expect(page).toHaveURL(/\/de\/$/)
  await expect(page.locator('html')).toHaveAttribute('lang', 'de')
  await answer(page, {
    'Welches Datum bestimmt den Monat?': 'Lieferdatum',
    'Ist das derselbe Kunde?': 'Derselbe Kunde',
    'Zählt ein Umsatz, wenn die Ware zurückkommt?': 'Nein',
  })
  await expect(total(page)).toHaveAttribute('aria-label', /^1\.323\.607,76\s€$/)
})

test('who made it is one click away', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Pho Duc Gia Bao' }).click()
  const card = page.getByRole('dialog')
  await expect(card).toContainText('FAU Erlangen-Nürnberg')
  await expect(card).toContainText('controlling')
  await expect(card.getByRole('link', { name: 'GitHub' })).toHaveAttribute('href', 'https://github.com/brian-baopho')
  await expect(card.getByRole('link', { name: 'LinkedIn' })).toHaveAttribute('href', /linkedin\.com\/in\/brian-baopho/)
  await expect(card.getByRole('link', { name: /@/ })).toHaveAttribute('href', 'mailto:brian.baopho@gmail.com')
})
