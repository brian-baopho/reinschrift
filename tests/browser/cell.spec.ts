// The last word is the reader's: what became of a cell, and taking it out or counting it anyway.

import { expect, test } from '@playwright/test'
import { createApp } from '../../server/index.ts'
import { RIGHT, run, settle, total } from './hands.ts'

const line = (text: string) => ({ hasText: text })

test('a cell says what became of it, and can be overruled', async ({ page }) => {
  await run(page)
  await settle(page)
  const card = page.locator('.fate')
  // From the line of the calculation to its cell, and from there to the card.
  await page.locator('.sum button', line('4,810 × 1.45')).click()
  await page.locator('.source').getByRole('button', { name: 'G21' }).click()
  await expect(card).toContainText('€6,974.50 counts for North')
  await expect(card).toContainText('4,810 × 1.45 makes 6,974.50, not 69,745.00.')
  await card.getByRole('button', { name: 'Leave it out' }).click()
  await expect(total(page)).toHaveAttribute('aria-label', '€1,316,633.26')
  await expect(page.locator('.sum')).toContainText('North: one amount was left out by hand.')
  await expect(page.locator('.settled')).toContainText('G21 in Umsatz Nord November 2026.xlsx does not count.')
  await card.getByRole('button', { name: 'Undo' }).click()
  await expect(total(page)).toHaveAttribute('aria-label', RIGHT.november)
  await page.keyboard.press('ArrowDown')
  await expect(card).toContainText('Cell G22')
  await page.keyboard.press('Escape')
  await expect(card).toHaveCount(0)
})

test('a click on the sheet asks about the amount in that row', async ({ page }) => {
  await run(page)
  await page.locator('.sum button', line('total of the 41 rows')).click()
  const cell = page.locator('.sheet.front td', { hasText: '449,203.40' })
  await cell.click()
  await expect(page.locator('.fate')).toContainText('Row 46 is the total of the 41 rows above it.')
  await page.getByRole('button', { name: 'Count it anyway' }).first().click()
  await expect(page.locator('.sum')).not.toContainText('row 46 is the total')
  await expect(page.locator('.fate')).toContainText('€449,203.40 counts for North')
})

test('a whole file can be left out, or counted although the app would not', async ({ page }) => {
  await run(page)
  await settle(page)
  await page.getByRole('button', { name: 'Leave it out: Sales Switzerland 11-2026.xlsx' }).click()
  await expect(total(page)).toHaveAttribute('aria-label', '€1,075,506.60')
  await page.getByRole('button', { name: 'Undo: Sales Switzerland 11-2026.xlsx' }).click()
  await expect(total(page)).toHaveAttribute('aria-label', RIGHT.november)
  await page.getByRole('button', { name: 'Count it anyway: Süd_Nov_final.xlsx' }).click()
  await expect(page.locator('.settled')).toContainText('Süd_Nov_final.xlsx counts.')
  await expect(total(page)).not.toHaveAttribute('aria-label', RIGHT.november)
})

test('the model can read the notes of the sample again', async ({ page }) => {
  const app = createApp('dist', async (req, res) => {
    let body = ''
    for await (const part of req) body += part
    const notes = (JSON.parse(body) as { notes: string[] }).notes
    // This time it has nothing to say, so its question goes away.
    res
      .setHeader('content-type', 'application/json')
      .end(JSON.stringify({ answers: notes.length ? ['{"notes":[]}'] : [] }))
  })
  const port = await new Promise((done) => app.listen(0, () => done((app.address() as { port: number }).port)))
  await run(page, `http://localhost:${port}/`)
  await expect(page.locator('.result')).toContainText(
    'Three questions are open, so the grey digits may still change. It can be anything from −7.0% to −2.5%.',
  )
  await page
    .locator('.report section', { hasText: 'saved on' })
    .getByRole('button', { name: 'Ask the model again now' })
    .click()
  await expect(page.locator('.result')).toContainText('Two questions are open, so')
  await expect(page.locator('.report')).toContainText('just now')
  app.close()
})
