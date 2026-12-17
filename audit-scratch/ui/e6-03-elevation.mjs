// E6-03: elevation and plan drawing re-checks: tall with no bases, Doors -> None updates the elevation, open cabinets show
// shelf lines, plan/elevation labels on narrow cabinets, openings in plan + elevation.
import { open, fixture, check, note, tab, stored, settle, shot } from './lib.mjs'

const { browser, page, errors } = await open(fixture('real-in.json'))
const goJob = async (name) => { await page.locator('aside nav button', { hasText: 'Jobs' }).click(); await page.getByText(name).first().click(); await tab(page, 'Room'); await page.waitForTimeout(600) }
const view = async (v) => { await page.getByRole('button', { name: v, exact: true }).click(); await page.waitForTimeout(400) }
const panel = page.locator('[data-room-panel]')
const svg = page.locator('main svg.touch-none')
const texts = () => svg.locator('text').allTextContents()

// --- laundry: a tall and two wall cabinets, no bases
await goJob('Reyes laundry')
await view('Elevation')
let t = await texts()
check('E6-03a', t.some((x) => /^T1\b/.test(x)) && t.some((x) => /^W1\b/.test(x)) && t.some((x) => /^W2\b/.test(x)), 'Elevation of a job with no bases shows the tall cabinet and both wall cabinets', t.join(' | ').slice(0, 200))
await shot(page, 'e6-03-laundry-elevation.png')

// --- tall only: T1 with doors, T2 open (Doors = None) with 4 shelves
await goJob('Tall only')
await view('Elevation')
const shelves0 = await page.locator('[data-testid=elevation-shelf]').count()
check('E6-03b', shelves0 >= 4, 'An open cabinet (Doors: None) is drawn with its shelf lines in the elevation', `${shelves0} shelf rects`)
const rects0 = await svg.locator('g.cursor-grab').first().locator('rect').count()
await svg.locator('g.cursor-grab').first().locator('rect').first().click({ force: true })
await page.waitForTimeout(200)
await panel.locator('xpath=.//label[normalize-space(.)="Doors"]/following::button[@role="combobox"][1]').click()
await page.getByRole('option', { name: 'None' }).click(); await settle(page)
const shelves1 = await page.locator('[data-testid=elevation-shelf]').count()
const rects1 = await svg.locator('g.cursor-grab').first().locator('rect').count()
const d = await stored(page)
const t1 = d.jobs.find((j) => j.number === 'J3002').cabinets[0]
check('E6-03c', t1.params.doors.count === 0 && shelves1 > shelves0, 'Setting Doors to None in the room updates the elevation at once (doors go, shelves show)', `doors.count ${t1.params.doors.count}; shelf rects ${shelves0} -> ${shelves1}; T1 rects ${rects0} -> ${rects1}`)
await shot(page, 'e6-03-tall-doors-none.png')
// and back to 2 doors
await panel.locator('xpath=.//label[normalize-space(.)="Doors"]/following::button[@role="combobox"][1]').click()
await page.getByRole('option', { name: '2 doors' }).click(); await settle(page)
const shelves2 = await page.locator('[data-testid=elevation-shelf]').count()
check('E6-03d', shelves2 === shelves0, 'Setting Doors back to 2 redraws the doors', `shelf rects ${shelves2}`)

// --- narrow cabinets: plan and elevation labels must not run together (pie-cut kitchen has a 9" base and a 9" wall; Ortiz has E1/F1/E2)
const overlaps = async () => svg.locator('text').evaluateAll((els) => {
  const b = els.map((e) => ({ t: e.textContent, r: e.getBoundingClientRect() })).filter((x) => x.r.width > 0)
  const hit = []
  for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) {
    const a = b[i].r, c = b[j].r
    const ox = Math.min(a.right, c.right) - Math.max(a.left, c.left), oy = Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top)
    if (ox > 2 && oy > 2) hit.push(`"${b[i].t}" x "${b[j].t}" (${ox.toFixed(0)}x${oy.toFixed(0)} px)`)
  }
  return hit
})
for (const [jobName, key] of [['Ortiz kitchen', 'ortiz'], ['Pie-cut kitchen', 'pie'], ['Brooks pantry', 'pantry']]) {
  await goJob(jobName)
  await view('Plan')
  const po = await overlaps()
  check(`E6-03e-${key}-plan`, po.length === 0, `${jobName}: plan labels do not overlap each other`, po.slice(0, 6).join('; '))
  await shot(page, `e6-03-${key}-plan.png`)
  await view('Elevation')
  for (const w of ['Back wall', 'Left wall', 'Right wall']) {
    const b = page.getByRole('button', { name: w, exact: true })
    if (!(await b.isVisible().catch(() => false))) continue
    await b.click(); await page.waitForTimeout(300)
    const eo = await overlaps()
    check(`E6-03e-${key}-elev-${w.split(' ')[0].toLowerCase()}`, eo.length === 0, `${jobName}: ${w} elevation labels do not overlap each other`, eo.slice(0, 6).join('; '))
    if (eo.length) await shot(page, `e6-03-${key}-elev-${w.split(' ')[0].toLowerCase()}.png`)
  }
}
note('E6-03', 'wall buttons: ' + (await page.locator('button[aria-pressed]').allInnerTexts()).join(' | '))

// --- library: openings drawn in plan and elevations; sliding door note
await goJob('Library client')
await view('Plan')
check('E6-03f', (await page.locator('[data-testid^=plan-opening-]').count()) === 2, 'Plan draws the door and the window')
const slide = await page.locator('[data-testid=room-sliding-note]').innerText().catch(() => '')
check('E6-03g', /S1/.test(slide), 'A sliding-door unit over the entry door is a note, not a warning', slide.slice(0, 160))
const alert = await page.getByRole('alert').innerText().catch(() => '')
note('E6-03g', 'library room alert: ' + alert.replace(/\n/g, ' ').slice(0, 300))
await shot(page, 'e6-03-library-plan.png')
await view('Elevation')
await page.getByRole('button', { name: 'Front wall', exact: true }).click(); await page.waitForTimeout(300)
check('E6-03h', (await page.locator('[data-testid=elevation-opening-op-entry]').count()) === 1, 'Front wall elevation draws the entry door')
await shot(page, 'e6-03-library-front-elev.png')
await page.getByRole('button', { name: 'Left wall', exact: true }).click(); await page.waitForTimeout(300)
check('E6-03i', (await page.locator('[data-testid=elevation-opening-op-window]').count()) === 1, 'Left wall elevation draws the window')
const lo = await overlaps()
note('E6-03i', 'left wall label overlaps: ' + lo.join('; ').slice(0, 300))
await shot(page, 'e6-03-library-left-elev.png')
check('E6-03j', errors.length === 0, 'No console errors', errors.slice(0, 3).join(' | '))
await browser.close()
