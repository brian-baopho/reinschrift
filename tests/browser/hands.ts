// What a visitor does with the app, in a few words.

import { readdirSync, readFileSync } from 'node:fs'
import { expect, type Page } from '@playwright/test'

export const RIGHT = { november: '€1,323,607.76', december: '€1,870,180.92' }

/** Answers what is asked: the title of a question, and what to click. */
export async function answer(page: Page, answers: Record<string, string>) {
  for (let left = Object.keys(answers).length; left > 0; left--) {
    const title = await page.locator('.ask h2').textContent()
    expect(Object.keys(answers)).toContain(title)
    await page.locator('.answers button', { has: page.locator(`b:text-is("${answers[title!]}")`) }).click()
    await expect(page.locator('.ask h2', { hasText: title! })).toHaveCount(0)
  }
}

/** From the opening to the end of the calculation. */
export async function run(page: Page, address = '/') {
  await page.goto(address)
  await page.locator('.sketch .go').click()
  await page.locator('.skip').click()
  await expect(page.locator('.total')).toBeVisible()
}

/** Jumps to the end of the calculation. With two small files it can be over before the click. */
export async function skip(page: Page) {
  await page.locator('.skip, .result').first().waitFor()
  await page
    .locator('.skip')
    .click({ timeout: 2000 })
    .catch(() => undefined)
  await expect(page.locator('.result')).toBeVisible()
}

/** Every question of the first month, answered as the person in charge would. */
export const ANSWERS = {
  'Which date decides the month?': 'The delivery date',
  'Are these the same customer?': 'The same customer',
  'Does a sale count if the goods are returned?': 'No',
}
export const settle = (page: Page) => answer(page, ANSWERS)

export const total = (page: Page) => page.locator('.total')

const type = { xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv' }

export const filesOf = (folder: string) =>
  readdirSync(folder)
    .filter((f) => /\.(xlsx|csv|txt)$/.test(f))
    .map((f) => ({ name: f, mimeType: type.xlsx, buffer: readFileSync(`${folder}/${f}`) }))
export const csv = (name: string, text: string) => ({ name, mimeType: type.csv, buffer: Buffer.from(text) })

/** Puts files into the page like a visitor who picked them, and jumps to the end of the calculation. */
export async function drop(page: Page, files: { name: string; mimeType: string; buffer: Buffer }[]) {
  await page.locator('input[type=file]').first().setInputFiles(files)
}

export async function saved(page: Page, kind: 'xlsx' | 'pptx') {
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator(`.files .${kind}`).click()])
  return { name: download.suggestedFilename(), bytes: readFileSync(await download.path()) }
}
