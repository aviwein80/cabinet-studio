// E6-07: cabinet editor: typed lengths (fractions, explicit unit) in an inch shop and a mm shop, Enter/Tab apply,
// L-part inside corner radius in inches, Done returns to the job, reload persistence.
import { open, fixture, check, note, tab, stored, settle, shot, nav, bodyText } from './lib.mjs'

const IN = 25.4
const near = (a, b, tol = 0.02) => Math.abs(a - b) <= tol
for (const unit of ['in', 'mm']) {
  const { browser, page, errors } = await open(fixture(`real-${unit}.json`))
  const T = `E6-07-${unit}`
  await page.getByText('Ortiz kitchen').first().click()
  await page.getByText(unit === 'in' ? 'Sink base 36"' : 'Sink base 36"').first().click()
  await page.waitForTimeout(1200)
  const f = (label) => page.locator(`xpath=//main//label[normalize-space(.)="${label}"]/following::input[1]`).first()
  const cab = async () => (await stored(page)).jobs.find((j) => j.number === 'J2052').cabinets.find((c) => c.number === 'B3')
  const type = async (label, text, key = 'Enter') => { const i = f(label); await i.click(); await i.fill(text); await page.keyboard.press(key); await settle(page) }
  const labels = await page.locator('main label').allInnerTexts()
  note(T, 'editor labels: ' + labels.slice(0, 40).join(' | '))
  const cases = unit === 'in'
    ? [['Width', '33 3/8', 33.375 * IN, 'Enter'], ['Width', '900 mm', 900, 'Enter'], ['Width', '36', 36 * IN, 'Tab'], ['Depth', '23-1/2', 23.5 * IN, 'Enter'], ['Depth', '24"', 24 * IN, 'Enter']]
    : [['Width', '900', 900, 'Enter'], ['Width', '36"', 36 * IN, 'Enter'], ['Width', '35 1/2 in', 35.5 * IN, 'Tab'], ['Width', '914,4', 914.4, 'Enter'], ['Depth', '600.5', 600.5, 'Enter'], ['Depth', '24"', 24 * IN, 'Enter']]
  for (const [label, txt, mm, key] of cases) {
    await type(label, txt, key)
    const c = await cab()
    const v = label === 'Width' ? c.params.width : c.params.depth
    check(`${T}a[${label} ${txt} ${key}]`, near(v, mm), `Editor ${label} takes "${txt}" + ${key} as ${mm.toFixed(2)} mm`, `stored ${v}; shows ${await f(label).inputValue()}`)
  }
  // drift: show the same value again after switching units, nothing stored changes
  const before = JSON.stringify((await cab()).params)
  await page.locator('aside button', { hasText: unit === 'in' ? 'Millimetres' : 'Inches' }).click(); await settle(page)
  await f('Width').click(); await page.keyboard.press('Tab'); await f('Depth').click(); await page.keyboard.press('Enter'); await settle(page)
  await page.locator('aside button', { hasText: unit === 'in' ? 'Inches' : 'Millimetres' }).click(); await settle(page)
  await f('Width').click(); await page.keyboard.press('Tab'); await settle(page)
  check(`${T}b`, JSON.stringify((await cab()).params) === before, 'Switching the unit and tabbing through fields does not change the stored millimetres')
  await page.getByRole('button', { name: 'Done' }).click(); await page.waitForTimeout(400)
  check(`${T}c`, await page.getByRole('tab', { name: 'Cabinets' }).isVisible(), 'Done returns to the job')

  if (unit === 'in') {
    // L-part inside corner radius, per part, in the pie-cut editor
    await nav(page, 'Jobs'); await page.getByText('Pie-cut kitchen').first().click(); await page.getByText('Pie-cut base 36"').first().click(); await page.waitForTimeout(1200)
    const r = page.getByLabel('Bottom inside corner radius')
    await r.scrollIntoViewIfNeeded()
    const title = await r.locator('xpath=ancestor::span[@title][1]').getAttribute('title')
    await r.fill('1/2'); await page.keyboard.press('Enter'); await settle(page)
    const pc = (await stored(page)).jobs.find((j) => j.number === 'J3001').cabinets.find((c) => c.number === 'B2')
    const ov = Object.values(pc.overrides).find((o) => o.cornerRadius !== undefined)
    check(`${T}d`, !!ov && near(ov.cornerRadius, 12.7) && /inches/.test(title ?? ''), 'L-part inside corner radius (per part) is typed and shown in inches', `stored ${ov?.cornerRadius}; shows "${await r.inputValue()}"; title "${title}"`)
    await r.fill('6 mm'); await page.keyboard.press('Enter'); await settle(page)
    const pc2 = (await stored(page)).jobs.find((j) => j.number === 'J3001').cabinets.find((c) => c.number === 'B2')
    const ov2 = Object.values(pc2.overrides).find((o) => o.cornerRadius !== undefined)
    check(`${T}e`, !!ov2 && near(ov2.cornerRadius, 6), 'An explicit "6 mm" wins in an inch shop', `stored ${ov2?.cornerRadius}; shows "${await r.inputValue()}"`)
    await shot(page, 'e6-07-pie-radius.png')
    await page.getByRole('button', { name: 'Done' }).click(); await page.waitForTimeout(400)
    const jr = page.locator('xpath=//main//label[contains(normalize-space(.),"Inside corner radius of L parts")]/following::input[1]').first()
    const jrv = await jr.inputValue()
    check(`${T}f`, /"/.test(jrv) && !/mm/.test(jrv), 'The job\'s L-part inside corner radius shows in inches', `shows ${jrv}`)
  }
  check(`${T}g`, errors.length === 0, 'No console errors in the editor', errors.slice(0, 3).join(' | '))
  await browser.close()
}
