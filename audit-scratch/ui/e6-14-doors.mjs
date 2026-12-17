// E6-14: Custom parts -> Doors dialog: the style preview keeps the door's proportions for a tall narrow and a short wide
// door; the dialog fits 1440x900; typed sizes take fractions; mm text in inch mode.
import { open, fixture, check, note, nav, shot, settle, stored } from './lib.mjs'

const { browser, page, errors } = await open(fixture('real-in.json'))
await nav(page, 'Custom parts'); await page.waitForTimeout(400)
await page.locator('main button', { hasText: /^Doors$/ }).or(page.getByRole('button', { name: 'Doors', exact: true })).first().click(); await page.waitForTimeout(800)
const dlg = page.getByRole('dialog')
const box = await dlg.evaluate((d) => { const b = d.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom, innerWidth, innerHeight].map(Math.round) })
const off = await dlg.evaluate((d) => [...d.querySelectorAll('button,input,[role=combobox]')].filter((e) => { const x = e.getBoundingClientRect(); if (!(x.width > 0 && (x.bottom > innerHeight + 1 || x.right > innerWidth + 1))) return false; for (let a = e.parentElement; a && a !== d; a = a.parentElement) if (/(auto|scroll)/.test(getComputedStyle(a).overflowY) && a.scrollHeight > a.clientHeight + 2) return false; return true }).map((e) => (e.innerText || e.getAttribute('aria-label') || e.tagName).slice(0, 24)))
check('E6-14a', box[1] >= 0 && box[3] <= box[5] && off.length === 0, 'Doors dialog fits 1440x900 (controls in its own scrolling column aside)', `box ${box.slice(0, 4).join(',')}; off-screen: ${off.join(', ')}`)
const labels = await dlg.locator('label').allInnerTexts()
note('E6-14', 'door fields: ' + labels.join(' | ').slice(0, 400))
const f = (label) => dlg.locator(`xpath=.//label[normalize-space(.)="${label}"]/following::input[1]`).first()
// the big preview svg is the last PartThumb in the left column
const preview = dlg.locator('div.min-h-56 svg').first()
const ratioOf = async () => preview.evaluate((svg) => {
  // drawn extent of the door outline inside the svg, in screen pixels
  const els = [...svg.querySelectorAll('path,rect,polygon,polyline')]
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9
  for (const e of els) { const b = e.getBoundingClientRect(); if (b.width < 2 || b.height < 2) continue; x0 = Math.min(x0, b.left); y0 = Math.min(y0, b.top); x1 = Math.max(x1, b.right); y1 = Math.max(y1, b.bottom) }
  return { w: x1 - x0, h: y1 - y0 }
})
const set = async (w, h) => { await f('Width').fill(w); await page.keyboard.press('Tab'); await f('Height').fill(h); await page.keyboard.press('Tab'); await page.waitForTimeout(500) }
const cases = [['12', '42', 12 / 42], ['30', '15', 30 / 15], ['15 1/2', '30 1/4', 15.5 / 30.25]]
for (const [w, h, want] of cases) {
  await set(w, h)
  const r = await ratioOf()
  const got = r.w / r.h
  const caption = (await dlg.locator('p', { hasText: 'seen from the front' }).innerText()).slice(0, 60)
  check(`E6-14b[${w}x${h}]`, Math.abs(got / want - 1) < 0.06, `Door preview for ${w}" x ${h}" keeps its proportions (w/h ${want.toFixed(3)})`, `drawn ${r.w.toFixed(0)} x ${r.h.toFixed(0)} px = ${got.toFixed(3)}; caption "${caption}"`)
  await shot(page, `e6-14-door-${w.replace(/\W+/g, '_')}x${h.replace(/\W+/g, '_')}.png`)
}
const txt = await dlg.innerText()
const mm = [...new Set([...txt.matchAll(/[^\n]{0,40}\d\s?mm\b[^\n]{0,20}/g)].map((m) => m[0]))]
note('E6-14c', 'mm text in the Doors dialog (inch shop): ' + mm.join(' | ').slice(0, 500))
check('E6-14d', errors.length === 0, 'No console errors', errors.slice(0, 3).join(' | '))
await browser.close()
