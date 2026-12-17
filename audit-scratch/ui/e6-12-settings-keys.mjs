// E6-12: Settings pricing fields, unit switch persistence, quote follows the prices, Escape cancels dialogs without
// changing data, delete-job confirmation wording. API-key fields are never touched.
import { open, fixture, check, note, nav, tab, stored, settle, shot, bodyText } from './lib.mjs'

const { browser, page, errors } = await open(fixture('real-in.json'))
await nav(page, 'Settings'); await page.waitForTimeout(500)
const rate = page.getByLabel(/Shop rate per hour/).first()
await rate.scrollIntoViewIfNeeded()
await rate.fill('85'); await page.keyboard.press('Enter'); await settle(page)
let d = await stored(page)
check('E6-12a', d.settings.pricing?.shopRate === 85, 'Shop rate typed + Enter is stored', JSON.stringify(d.settings.pricing))
for (const bad of ['-10', 'abc', '1e9999']) {
  await rate.fill(bad); await page.keyboard.press('Enter'); await settle(page)
  d = await stored(page)
  check(`E6-12b[${bad}]`, d.settings.pricing?.shopRate === 85 || d.settings.pricing?.shopRate === undefined, `Shop rate refuses "${bad}"`, `stored ${JSON.stringify(d.settings.pricing?.shopRate)}; field shows "${await rate.inputValue()}"`)
}
await rate.fill('85'); await page.keyboard.press('Enter'); await settle(page)
const f = (label) => page.locator(`xpath=//main//label[normalize-space(.)="${label}"]/following::input[1]`).first()
await f('Labour per cabinet').fill('45'); await page.keyboard.press('Tab'); await settle(page)
d = await stored(page)
note('E6-12c', 'pricing: ' + JSON.stringify(d.settings.pricing))
check('E6-12c', Object.values(d.settings.pricing ?? {}).includes(45) || JSON.stringify(d.settings.pricing).includes('45'), 'Labour per cabinet typed + Tab is stored')
await f('Labour per cabinet').fill('1 1/2'); await page.keyboard.press('Enter'); await settle(page)
note('E6-12c', `"1 1/2" minutes -> ${JSON.stringify((await stored(page)).settings.pricing)}; field shows "${await f('Labour per cabinet').inputValue()}"`)

// --- unit switch persists
await page.locator('aside button', { hasText: 'Millimetres' }).click(); await settle(page)
await page.reload(); await page.getByText('Cabinet Studio').first().waitFor(); await settle(page)
d = await stored(page)
check('E6-12d', d.settings.units === 'mm' && d.settings.pricing?.shopRate === 85, 'Unit switch and pricing survive a reload', `units ${d.settings.units}`)
await page.getByText('Ortiz kitchen').first().click(); await page.waitForTimeout(600)
const dims = (await bodyText(page)).match(/[^\n]*×[^\n]*/g)?.slice(0, 2).join(' | ')
check('E6-12e', !/"/.test(dims ?? '"'), 'After switching to mm, cabinet sizes read in mm (no inch marks)', dims)
await page.locator('aside button', { hasText: 'Inches' }).click(); await settle(page)

// --- quote follows the labour price
await tab(page, 'Quote'); await page.waitForTimeout(800)
const q = await bodyText(page)
const labour = q.split('\n').find((l) => /^Labour/.test(l)) ?? q.match(/Labour[\s\S]{0,200}/)?.[0].replace(/\n/g, ' ')
note('E6-12f', 'quote labour row: ' + (labour ?? '').slice(0, 200))
check('E6-12f', /\$\s?[\d,]+\.\d\d/.test(q.slice(q.indexOf('Labour'), q.indexOf('Subtotal'))), 'With a shop rate set, the quote prices labour')

// --- Escape cancels dialogs and changes nothing
await tab(page, 'Cabinets'); await page.waitForTimeout(300)
const before = JSON.stringify((await stored(page)).jobs)
await page.getByRole('button', { name: 'Add cabinet' }).first().click(); await page.waitForTimeout(300)
await page.keyboard.press('Escape'); await page.waitForTimeout(300)
const c1 = !(await page.getByRole('dialog').isVisible().catch(() => false))
await page.getByRole('button', { name: 'Change materials' }).click(); await page.waitForTimeout(300)
await page.getByRole('dialog').getByRole('combobox').nth(0).click(); await page.getByRole('option').nth(2).click()
await page.keyboard.press('Escape'); await page.waitForTimeout(300)
const c2 = !(await page.getByRole('dialog').isVisible().catch(() => false))
await settle(page)
check('E6-12g', c1 && c2 && JSON.stringify((await stored(page)).jobs) === before, 'Escape closes Add cabinet and Change materials and changes nothing')

// --- delete a cabinet / a job: confirmation and wording
await nav(page, 'Jobs'); await page.waitForTimeout(300)
const card = page.locator('main').getByText('Patel vanity').first()
await card.hover()
const del = page.getByRole('button', { name: /Delete/ })
note('E6-12h', 'delete buttons: ' + (await del.count()) + ' labels: ' + (await del.evaluateAll((e) => e.slice(0, 3).map((x) => x.getAttribute('aria-label') ?? x.innerText))).join(' | '))
await del.nth(4).click(); await page.waitForTimeout(300)
const txt = await page.getByRole('alertdialog').or(page.getByRole('dialog')).innerText().catch(() => '')
note('E6-12h', 'delete dialog: ' + txt.replace(/\n+/g, ' | ').slice(0, 300))
check('E6-12h', /will be removed/.test(txt), 'Deleting a job asks first')
await page.keyboard.press('Escape'); await settle(page)
check('E6-12i', (await stored(page)).jobs.length === 7, 'Escape on the delete confirmation keeps the job')
check('E6-12j', errors.length === 0, 'No console errors', errors.slice(0, 3).join(' | '))
await browser.close()
