// Files of the visitor. They are read here, remembered in the Excel file, and nothing leaves the page unasked.

import { expect, test } from '@playwright/test'
import { createApp } from '../../server/index.ts'
import { answer, csv, drop, filesOf, saved, total } from './hands.ts'

const nord = csv('Umsatz_Nord_Mai_2027.csv', 'Kunde;Rechnung;Datum;Betrag\nAdler GmbH;N-1;03.05.2027;1.200,00\nBiber KG;N-2;11.05.2027;800,50\nBiber KG;N-3;12.05.2027;99,50\nSumme;;;2.100,00\n')
const west = csv('Umsatz_West_Mai_2027.csv', 'Kunde;Rechnung;Datum;Betrag;Notiz\nDachs AG;W-1;04.05.2027;500,00;ging leider wieder an uns zurück\nEule GmbH;W-2;21.05.2027;300,00;Palette 4\nEule GmbH;W-3;28.05.2027;100,00;\n')

test('two files become a report, and nothing is sent anywhere', async ({ page }) => {
  const sent: string[] = []
  page.on('request', (r) => { if (r.method() !== 'GET' || !r.url().startsWith('http://localhost')) if (!/^(blob|data):/.test(r.url())) sent.push(`${r.method()} ${r.url()}`) })
  await page.goto('/')
  await drop(page, [nord, west])
  await page.locator('.skip').click()
  await expect(total(page)).toHaveAttribute('aria-label', '€3,000.00')
  await expect(page.locator('.report')).toContainText('no AI model is connected here')
  await saved(page, 'xlsx')
  await saved(page, 'pptx')
  expect(sent).toEqual([])
})

test('the saved Excel file remembers the answers', async ({ page }) => {
  await page.goto('/')
  await drop(page, [...filesOf('samples/2026-10'), ...filesOf('samples/2026-11')])
  await page.locator('.skip').click()
  // Without the language model nobody notices the note about the goods coming back.
  await answer(page, { 'Which date decides the month?': 'The invoice date', 'Are these the same customer?': 'The same customer' })
  await expect(total(page)).toHaveAttribute('aria-label', '€1,388,427.76')
  const { name, bytes } = await saved(page, 'xlsx')
  await drop(page, [{ name, mimeType: 'application/octet-stream', buffer: bytes }, ...filesOf('samples/2026-12')])
  await page.locator('.skip').click()
  await expect(page.locator('.result')).toContainText('Your answers from November are in use.')
  // December has a return of its own. The credit note for November counts now, because November had counted the sale.
  await answer(page, { 'Does a sale count if the goods are coming back?': 'No' })
  await expect(page.locator('.ask')).toHaveCount(0)
  await expect(total(page)).toHaveAttribute('aria-label', '€1,817,140.92')
})

test('says why a file cannot be read', async ({ page }) => {
  await page.goto('/')
  await drop(page, [{ ...nord, name: 'photo.xlsx', buffer: Buffer.from('no workbook') }])
  await expect(page.getByRole('alert')).toContainText('photo.xlsx')
  await expect(page.locator('.sketch')).toBeVisible()
  await drop(page, [nord, { ...nord, name: 'photo.xlsx', buffer: Buffer.from('no workbook') }])
  await page.locator('.skip').click()
  await expect(page.locator('.result')).toContainText('photo.xlsx')
  await expect(total(page)).toHaveAttribute('aria-label', '€2,100.00')
})

test('the language model gets exactly the lines the visitor ticks', async ({ page }) => {
  const got: unknown[] = []
  const app = createApp('dist', async (req, res) => {
    let body = ''
    for await (const part of req) body += part
    got.push(JSON.parse(body))
    const says = { notes: [{ n: 1, effect: 'returned', clue: 'none', en: 'went back to us', de: 'kam zurück' }] }
    res.setHeader('content-type', 'application/json').end(JSON.stringify({ answers: [JSON.stringify(says)] }))
  })
  const port = await new Promise((done) => app.listen(0, () => done((app.address() as { port: number }).port)))
  await page.goto(`http://localhost:${port}/`)
  await drop(page, [nord, west])
  await page.locator('.skip').click()
  await expect(page.locator('.offer')).toContainText('ging leider wieder an uns zurück')
  expect(got).toEqual([])
  await page.locator('.offer summary').click()
  await expect(page.locator('.offer .go')).toBeDisabled()
  await page.getByRole('checkbox', { name: 'ging leider wieder an uns zurück' }).check()
  await page.locator('.offer .go').click()
  await expect(page.locator('.heard')).toContainText('One question came of it.')
  expect(got).toEqual([{ task: 'read', month: '2027-05', notes: ['ging leider wieder an uns zurück'] }])
  await page.getByRole('button', { name: 'See the question' }).click()
  await answer(page, { 'Does a sale count if the goods are coming back?': 'No' })
  await expect(total(page)).toHaveAttribute('aria-label', '€2,500.00')
  app.close()
})
