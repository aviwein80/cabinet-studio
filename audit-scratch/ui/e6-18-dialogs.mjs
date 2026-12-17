// E6-18: dialog sweep at 1440x900: for each dialog, is its primary button (Save / Create / Import / Apply) on screen
// without scrolling, and does the dialog box itself stay inside the viewport?
import { open, fixture, check, note, nav, tab, shot } from './lib.mjs'

const { browser, page, errors } = await open(fixture('real-in.json'))
const measure = async (id, name, primaryRe) => {
  const dlg = page.getByRole('dialog').or(page.getByRole('alertdialog')).last()
  if (!(await dlg.isVisible().catch(() => false))) { note(id, `"${name}": no dialog opened`); return }
  const r = await dlg.evaluate((d, src) => {
    const re = new RegExp(src)
    const b = d.getBoundingClientRect()
    const btn = [...d.querySelectorAll('button')].filter((x) => re.test(x.innerText.trim()))
    const vis = btn.map((x) => { const q = x.getBoundingClientRect(); const top = document.elementFromPoint(q.left + q.width / 2, Math.min(innerHeight - 1, Math.max(0, q.top + q.height / 2))); return { t: x.innerText.trim().slice(0, 28), on: q.top >= 0 && q.bottom <= innerHeight && q.bottom <= b.bottom + 1 && (x.disabled || top === x || x.contains(top)) } })
    return { box: [b.left, b.top, b.right, b.bottom].map(Math.round), vis, scroll: d.scrollHeight - d.clientHeight }
  }, primaryRe.source)
  const inView = r.box[0] >= 0 && r.box[1] >= 0 && r.box[2] <= 1440 && r.box[3] <= 900
  const ok = inView && r.vis.length > 0 && r.vis.every((v) => v.on)
  check(id, ok, `"${name}" dialog: inside 1440x900 and its ${r.vis.map((v) => v.t).join(' / ') || 'primary'} button visible without scrolling`, `box ${r.box.join(',')}; hidden: ${r.vis.filter((v) => !v.on).map((v) => v.t).join(', ') || 'none'}; dialog scrolls by ${r.scroll} px`)
  if (!ok) await shot(page, `e6-18-${id}.png`)
}
const esc = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(250) }

await page.getByRole('button', { name: 'New job' }).first().click(); await page.waitForTimeout(300)
await measure('E6-18a', 'New job', /^Create job$/); await esc()
await page.getByText('Ortiz kitchen').first().click(); await page.waitForTimeout(300)
await page.getByRole('button', { name: 'Add cabinet' }).first().click(); await page.waitForTimeout(300)
await measure('E6-18b', 'Add cabinet', /^Close$/); await esc()
await nav(page, 'Library'); await page.waitForTimeout(300)
for (const [tabName, id, name] of [['Materials', 'E6-18c', 'Edit material'], ['Edgebands', 'E6-18d', 'Edit edgeband'], ['Hardware', 'E6-18e', 'Edit hardware']]) {
  await page.getByRole('tab', { name: new RegExp('^' + tabName) }).click(); await page.waitForTimeout(300)
  await page.getByRole('button', { name: 'Edit', exact: true }).first().click(); await page.waitForTimeout(400)
  await measure(id, name, /^Save$/); await esc()
}
await page.getByRole('button', { name: /Import CSV/ }).click(); await page.waitForTimeout(400)
await measure('E6-18f', 'Import CSV / XLSX', /^(Import|Close|Cancel)/); await esc()
await nav(page, 'Machine & tools'); await page.waitForTimeout(500)
const mb = await page.locator('main button').allInnerTexts()
note('E6-18', 'Machine page buttons: ' + mb.map((x) => x.replace(/\n/g, ' ').trim()).filter(Boolean).slice(0, 30).join(' | '))
await nav(page, 'Custom parts'); await page.waitForTimeout(300)
for (const [btn, id, re] of [['Import drawing', 'E6-18g', /^(Import|Cancel|Close)/], ['Draft from customer drawing', 'E6-18h', /^(Cancel|Close|Draft|Read)/], ['Read a program', 'E6-18i', /^(Close|Cancel)/]]) {
  await page.locator('main button', { hasText: btn }).first().click(); await page.waitForTimeout(500)
  await measure(id, btn, re); await esc()
}
check('E6-18z', errors.length === 0, 'No console errors', errors.slice(0, 3).join(' | '))
await browser.close()
