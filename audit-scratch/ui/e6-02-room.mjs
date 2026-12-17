// E6-02: Room tab on the Hartley library job (inch shop): typed fields, fractions, turned-unit width, stale focused field,
// Height off the floor 1/2, X/Y/Turn, Snap back, Copy, Undo/Redo, reload persistence.
import { open, fixture, check, note, bodyText, tab, stored, settle, shot, mmHits } from './lib.mjs'

const IN = 25.4
const near = (a, b, tol = 0.02) => Math.abs(a - b) <= tol
const { browser, page, errors } = await open(fixture('real-in.json'))
await page.getByText('Library client').first().click()
await tab(page, 'Room')
await page.getByRole('button', { name: 'Plan', exact: true }).click()
await page.waitForTimeout(500)
const panel = page.locator('[data-room-panel]')
const f = (label) => panel.locator(`xpath=.//label[normalize-space(.)="${label}"]/following::input[1]`).first()
const job = async () => (await stored(page)).jobs.find((j) => j.id === 'job-library')
const cabOf = async (n) => (await job()).cabinets.find((c) => c.number === n)
const cabs = page.locator('svg g.cursor-grab')
const order = ['T1', 'T2', 'T3', 'T10', 'T11', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'S1']
const pick = async (n) => { await cabs.nth(order.indexOf(n)).locator('rect').first().click({ force: true }); await page.waitForTimeout(250) }
const selNumber = () => panel.locator('span.font-mono').first().innerText()
const type = async (label, text, key = 'Enter') => { const i = f(label); await i.click(); await i.fill(text); if (key) await page.keyboard.press(key); await settle(page) }

await pick('T4')
check('E6-02a', (await selNumber()) === 'T4', 'Clicking a cabinet in the plan selects it', await selNumber())

// --- turned unit (270, back on the left wall): width change keeps the back on the wall
const before = await cabOf('T4')
await type('Width', '30')
let t4 = await cabOf('T4')
check('E6-02b', near(t4.params.width, 30 * IN) && near(t4.placement.x, 0) && t4.placement.rotation === 270, 'Turned unit T4: width 36" -> 30" keeps its back on the left wall', `width ${t4.params.width} x ${t4.placement.x} y ${t4.placement.y} (was y ${before.placement.y})`)
const notice = await page.locator('[data-testid=room-notice]').innerText().catch(() => '')
note('E6-02b', 'notice: ' + notice.replace(/\n/g, ' ').slice(0, 200))
const t5 = await cabOf('T5')
note('E6-02b', `T5 after: y ${t5.placement.y} (60" = ${60 * IN}); T4 y ${t4.placement.y} + w ${t4.params.width} = ${t4.placement.y + t4.params.width}`)

// --- fractions / mixed numbers / explicit unit in the Width field
for (const [txt, mm] of [['30 1/2', 30.5 * IN], ['30-1/2', 30.5 * IN], ['31.25', 31.25 * IN], ['762 mm', 762], ['762mm', 762], ['30 1/2"', 30.5 * IN], ['2\' 6"', 30 * IN], ['30½', 30.5 * IN], ['30,5', 30.5 * IN]]) {
  // start from a known other value so "same as shown" can't mask a failure
  await type('Width', '33')
  await type('Width', txt)
  const c = await cabOf('T4')
  const shown = await f('Width').inputValue()
  const invalid = await f('Width').getAttribute('aria-invalid')
  check(`E6-02c[${txt}]`, near(c.params.width, mm), `Width field takes "${txt}" as ${(mm / IN).toFixed(3)}"`, `stored ${c.params.width} mm, shows ${shown}, aria-invalid=${invalid}`)
}
// garbage and out-of-range: refused, the value stays
await type('Width', '33')
for (const txt of ['abc', '-5', '0', '1/0', '99999', '1e3', '']) {
  await type('Width', txt)
  const c = await cabOf('T4')
  check(`E6-02d[${txt || 'empty'}]`, near(c.params.width, 33 * IN), `Width field refuses "${txt}" and keeps 33"`, `stored ${c.params.width}, shows "${await f('Width').inputValue()}"`)
}
await type('Width', '36')

// --- Height off the floor typing 1/2
await type('Height off the floor', '1/2')
t4 = await cabOf('T4')
check('E6-02e', near(t4.placement.z, 12.7), 'Height off the floor takes 1/2 as 1/2"', `z ${t4.placement.z}, shows ${await f('Height off the floor').inputValue()}`)
await type('Height off the floor', '0')

// --- Tab applies as Enter does
await f('Height').click(); await f('Height').fill('80'); await page.keyboard.press('Tab'); await settle(page)
t4 = await cabOf('T4')
check('E6-02f', near(t4.params.height, 80 * IN), 'Tab applies a typed Height', `height ${t4.params.height}`)
await type('Height', '84')

// --- stale focused field: type into T4's Width, do not commit, pick T5
const t5w = (await cabOf('T5')).params.width
await f('Width').click(); await f('Width').fill('20')
await pick('T5')
await settle(page)
const t5b = await cabOf('T5'), t4b = await cabOf('T4')
check('E6-02g', near(t5b.params.width, t5w), 'A width typed for T4 and left focused is not applied to the next cabinet picked (T5)', `T5 width ${t5b.params.width} (was ${t5w}); T4 width ${t4b.params.width}; selected ${await selNumber()}; field shows ${await f('Width').inputValue()}`)
note('E6-02g', `T4 after the uncommitted "20" + click elsewhere: ${t4b.params.width} mm (${t4b.params.width / IN} in)`)
// put T4 back if the blur committed it
await pick('T4'); await type('Width', '36')

// --- X / Y / Turn / Snap back
await pick('T2')
const t2a = await cabOf('T2')
await type('Y from the front wall', '100')
let t2 = await cabOf('T2')
check('E6-02h', near(t2.placement.y, 100 * IN), 'Typed Y moves the cabinet', `y ${t2.placement.y}`)
const snapBtn = panel.locator('[data-testid=snap-back]')
check('E6-02i', !(await snapBtn.isDisabled()) && /Snap back to the back wall/.test(await snapBtn.innerText()), '"Snap back to the wall" is offered once the cabinet is off its wall', await snapBtn.innerText())
await snapBtn.click(); await settle(page)
t2 = await cabOf('T2')
check('E6-02j', near(t2.placement.y, t2a.placement.y) && near(t2.placement.x, t2a.placement.x), 'Snap back puts T2 back on the back wall', `x ${t2.placement.x} y ${t2.placement.y} (was ${t2a.placement.x}, ${t2a.placement.y})`)
await type('X from the left wall', '36 1/2')
t2 = await cabOf('T2')
check('E6-02k', near(t2.placement.x, 36.5 * IN), 'Typed X takes a mixed number', `x ${t2.placement.x}`)
const alert1 = await page.getByRole('alert').innerText().catch(() => '')
check('E6-02l', /overlap/.test(alert1), 'Overlap after a typed X is flagged', alert1.replace(/\n/g, ' ').slice(0, 160))

// --- Undo / Redo with the keyboard
await page.locator('body').click({ position: { x: 700, y: 60 } })
await page.keyboard.press('Control+z'); await settle(page)
t2 = await cabOf('T2')
check('E6-02m', near(t2.placement.x, t2a.placement.x), 'Ctrl+Z undoes the typed X', `x ${t2.placement.x}`)
await page.keyboard.press('Control+Shift+z'); await settle(page)
t2 = await cabOf('T2')
check('E6-02n', near(t2.placement.x, 36.5 * IN), 'Ctrl+Shift+Z redoes it', `x ${t2.placement.x}`)
await page.keyboard.press('Control+z'); await settle(page)

// Ctrl+Z while a text field has focus: does it undo the room (and lose typed text)?
await f('Width').click(); await f('Width').fill('20')
const cntBefore = JSON.stringify((await job()).cabinets.map((c) => c.placement))
await page.keyboard.press('Control+z'); await settle(page)
const cntAfter = JSON.stringify((await job()).cabinets.map((c) => c.placement))
note('E6-02o', `Ctrl+Z inside a focused field: room ${cntBefore === cntAfter ? 'unchanged' : 'CHANGED (room undo fired while typing)'}; field now "${await f('Width').inputValue()}"`)
await page.keyboard.press('Escape'); await f('Width').fill('36'); await page.keyboard.press('Enter'); await settle(page)

// --- Turn
await pick('T11')
const t11a = await cabOf('T11')
await panel.locator('xpath=.//label[normalize-space(.)="Turn"]/following::button[@role="combobox"][1]').click()
const opts = await page.getByRole('option').allInnerTexts()
note('E6-02p', 'Turn options: ' + opts.join(' | '))
await page.getByRole('option').nth(1).click(); await settle(page)
let t11 = await cabOf('T11')
check('E6-02p', t11.placement.rotation !== t11a.placement.rotation, 'Turn select turns the cabinet', `rotation ${t11a.placement.rotation} -> ${t11.placement.rotation}; x ${t11.placement.x} y ${t11.placement.y}`)
await page.locator('[data-testid=room-undo]').click(); await settle(page)
t11 = await cabOf('T11')
check('E6-02q', t11.placement.rotation === t11a.placement.rotation && near(t11.placement.x, t11a.placement.x), 'Undo button puts the turn back')

// --- Copy with no free space beside the original (T9 on the front wall, the entry door 30" away)
await pick('T9')
const n0 = (await job()).cabinets.length
const ids0 = new Set((await job()).cabinets.map((c) => c.id))
await panel.getByRole('button', { name: 'Copy' }).click(); await settle(page)
const j1 = await job()
const copy = j1.cabinets.find((c) => !ids0.has(c.id))
const t9 = j1.cabinets.find((c) => c.number === 'T9')
const notice2 = await page.locator('[data-testid=room-notice]').innerText().catch(() => '')
const alert2 = await page.getByRole('alert').innerText().catch(() => '')
check('E6-02r', j1.cabinets.length === n0 + 1 && !!copy && /No free space beside T9/.test(notice2) && (await selNumber()) === copy.number, 'Copy of T9 (no room beside it): the copy is selected and a notice says it overlaps', `copy ${copy?.number} at x ${(copy.placement.x / IN).toFixed(2)}" y ${(copy.placement.y / IN).toFixed(2)}" rot ${copy.placement.rotation}; T9 x ${(t9.placement.x / IN).toFixed(2)}" y ${(t9.placement.y / IN).toFixed(2)}"`)
const R = j1.room
const inside = copy.placement.x >= -0.01 && copy.placement.y >= -0.01 && copy.placement.x + (copy.placement.rotation % 180 ? copy.params.depth : copy.params.width) <= R.width + 0.01 && copy.placement.y + (copy.placement.rotation % 180 ? copy.params.width : copy.params.depth) <= R.depth + 0.01
check('E6-02r2', inside, 'The fallback copy is set inside the room', `alert: "${alert2.replace(/\n/g, ' ').slice(0, 160)}"`)
await shot(page, 'e6-02-copy-no-space.png')
await page.keyboard.press('Control+z'); await settle(page)
check('E6-02s', (await job()).cabinets.length === n0, 'Ctrl+Z removes the copy')

// --- mm text on the Room tab (plan + inspector), inch mode
check('E6-02t', (await mmHits(page)).length === 0, 'Room plan + inspector show no "<n> mm" in inch mode', (await mmHits(page)).join(' | ').slice(0, 300))

// --- persistence: reload keeps placements, openings, unit
const saved = JSON.stringify((await job()).cabinets.map((c) => [c.number, c.params.width, c.placement]))
await page.reload(); await page.getByText('Cabinet Studio').first().waitFor(); await settle(page)
const after = JSON.stringify((await job()).cabinets.map((c) => [c.number, c.params.width, c.placement]))
const d = await stored(page)
check('E6-02u', saved === after && d.settings.units === 'in' && d.jobs.find((j) => j.id === 'job-library').room.openings.length === 2, 'Reload keeps placements, openings and the unit')
const route = (await bodyText(page)).includes('jobs on this machine')
note('E6-02u', `after reload the app is on the ${route ? 'Jobs list (route not persisted, as documented)' : 'same page'}`)
check('E6-02v', errors.length === 0, 'No console errors on the Room tab', errors.slice(0, 3).join(' | '))
await browser.close()
