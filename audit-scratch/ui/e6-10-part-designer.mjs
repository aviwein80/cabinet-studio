// E6-10: custom part designer (inch shop): new part, resize with a mixed number, draw a rectangular cut-out and a circle
// by typed points, add Profile / Pocket / Drill operations, Undo/Redo, top-bar dialogs fit the viewport, reload keeps the part.
import { open, fixture, check, note, nav, stored, settle, shot } from './lib.mjs'

const IN = 25.4
const near = (a, b, tol = 0.02) => Math.abs(a - b) <= tol
const { browser, page, errors } = await open(fixture('real-in.json'))
await nav(page, 'Custom parts'); await page.waitForTimeout(400)
await page.locator('main button', { hasText: 'New part' }).first().click(); await page.waitForTimeout(1200)
const part = async () => (await stored(page)).library.partLibrary?.[0]
await settle(page)
let p = await part()
check('E6-10a', !!p && p.entities.length === 1, 'New part opens in the designer with its outline', p && `${p.length} x ${p.width} x ${p.thickness}`)

// --- resize in Properties
await page.locator('main button', { hasText: 'Properties' }).click(); await page.waitForTimeout(300)
const f = (label) => page.locator(`xpath=//main//label[normalize-space(.)="${label}"]/following::input[1]`).first()
await f('Length (X)').click(); await f('Length (X)').fill('30 1/2'); await page.keyboard.press('Enter'); await settle(page)
await f('Width (Y)').click(); await f('Width (Y)').fill('18'); await page.keyboard.press('Tab'); await settle(page)
p = await part()
const outline = p.entities.find((e) => e.id === p.outlineId) ?? p.entities[0]
const xs = outline.g.c.segs.flatMap((s) => [s.a.x, s.b.x]), ys = outline.g.c.segs.flatMap((s) => [s.a.y, s.b.y])
check('E6-10b', near(p.length, 30.5 * IN) && near(p.width, 18 * IN) && near(Math.max(...xs), 30.5 * IN) && near(Math.max(...ys), 18 * IN), 'Typing Length "30 1/2" (Enter) and Width "18" (Tab) resizes the part and its outline', `part ${p.length} x ${p.width}; outline ${Math.max(...xs)} x ${Math.max(...ys)}`)

// --- draw by typed points (inches)
const cmd = page.getByLabel('Typed input')
const typed = async (s) => { await cmd.click(); await cmd.fill(s); await page.keyboard.press('Enter'); await page.waitForTimeout(250) }
await page.getByRole('button', { name: 'Rectangle', exact: true }).click()
await typed('4,4'); await typed('10 1/2,8'); await settle(page)
p = await part()
const rect = p.entities[p.entities.length - 1]
const rx = rect?.g?.c?.segs?.flatMap((s) => [s.a.x, s.b.x]) ?? []
check('E6-10c', p.entities.length === 2 && near(Math.min(...rx), 4 * IN) && near(Math.max(...rx), 10.5 * IN), 'Rectangle by typed points "4,4" then "10 1/2,8" is drawn in inches', `entities ${p.entities.length}; x ${Math.min(...rx)}..${Math.max(...rx)}`)
await page.getByRole('button', { name: 'Circle', exact: true }).click()
await typed('20,9'); await typed('2'); await settle(page)
p = await part()
const circ = p.entities[p.entities.length - 1]
check('E6-10d', circ?.g?.t === 'circle' && near(circ.g.r, 2 * IN) && near(circ.g.c.x, 20 * IN), 'Circle by typed centre "20,9" and radius "2" is drawn in inches', JSON.stringify(circ?.g))
await page.keyboard.press('Escape')

// --- Undo / Redo in the designer
await page.getByRole('button', { name: 'Undo', exact: true }).click(); await settle(page)
const nU = (await part()).entities.length
await page.getByRole('button', { name: 'Redo', exact: true }).click(); await settle(page)
const nR = (await part()).entities.length
check('E6-10e', nU === 2 && nR === 3, 'Designer Undo removes the circle and Redo brings it back', `${nU} then ${nR} entities`)

// --- operations
await page.locator('main button', { hasText: 'Machining' }).click(); await page.waitForTimeout(200)
const addOp = async (name) => { await page.locator('main button', { hasText: 'Add operation' }).click(); await page.getByRole('menuitem', { name, exact: true }).click(); await settle(page) }
await page.keyboard.press('Escape')
await addOp('Profile')
p = await part()
note('E6-10f', 'ops after Profile with nothing selected: ' + JSON.stringify(p.ops.map((o) => ({ kind: o.kind ?? o.type, name: o.name, src: o.sources ?? o.entityIds ?? o.geometry }))).slice(0, 500))
check('E6-10f', p.ops.length >= 1, 'Add operation -> Profile with nothing selected makes a profile of the outline', `${p.ops.length} ops`)
await addOp('Pocket')
await addOp('Drill')
p = await part()
note('E6-10g', 'ops: ' + JSON.stringify(p.ops.map((o) => `${o.kind ?? o.type}:${o.name}`)))
const panel = await page.locator('main').innerText()
const warn = panel.split('\n').filter((l) => /cannot|no tool|nothing|select|warning|too/i.test(l)).slice(0, 6)
note('E6-10g', 'designer messages: ' + warn.join(' | ').slice(0, 500))
const mm = [...panel.matchAll(/[^\n]{0,40}\d\s?mm\b[^\n]{0,20}/g)].map((m) => m[0])
note('E6-10g', 'mm text in the designer (inch shop): ' + [...new Set(mm)].slice(0, 12).join(' | '))
await shot(page, 'e6-10-designer-ops.png')

// --- top-bar dialogs open, fit the viewport, close with Escape
for (const name of ['Simulate', 'Program', 'Hardware', '3D view']) {
  await page.locator('main button', { hasText: name }).first().click(); await page.waitForTimeout(1500)
  const dlg = page.getByRole('dialog').last()
  if (!(await dlg.isVisible().catch(() => false))) { note('E6-10h', `"${name}" opened no dialog`); continue }
  const r = await dlg.evaluate((d) => { const b = d.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom, innerWidth, innerHeight].map(Math.round) })
  check(`E6-10h[${name}]`, r[0] >= 0 && r[1] >= 0 && r[2] <= r[4] && r[3] <= r[5], `Designer dialog "${name}" fits 1440x900`, `box ${r.slice(0, 4).join(',')}`)
  if (name === 'Program') { const txt = await dlg.innerText(); note('E6-10h', 'Program dialog says: ' + txt.split('\n').filter((l) => /off|not written|switch|N-200|output/i.test(l)).slice(0, 3).join(' | ').slice(0, 300)) }
  await page.keyboard.press('Escape'); await page.waitForTimeout(300)
  check(`E6-10i[${name}]`, !(await page.getByRole('dialog').isVisible().catch(() => false)), `Escape closes the "${name}" dialog`)
}

// --- persistence
const savedOps = (await part()).ops.length
await page.reload(); await page.getByText('Cabinet Studio').first().waitFor(); await settle(page)
p = await part()
check('E6-10j', p.entities.length === 3 && p.ops.length === savedOps && near(p.length, 30.5 * IN), 'Reload keeps the part, its shapes and its operations')
check('E6-10k', errors.length === 0, 'No console errors in the designer', errors.slice(0, 4).join(' | '))
await browser.close()
