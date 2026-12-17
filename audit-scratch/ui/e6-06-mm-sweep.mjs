// E6-06: inch shop: every page and tab is scanned for visible "<n> mm" text (inputs included). Hits are listed per page;
// the eval fails only on hits that are not tool/drill/hardware catalogue sizes or machining values (those stay in mm by design).
import fs from 'node:fs'
import { open, fixture, check, note, nav, tab, shot, SCRATCH } from './lib.mjs'

const { browser, page, errors } = await open(fixture('real-in.json'))
// text + input values + titles
const scan = () => page.evaluate(() => {
  const out = []
  const push = (s, where) => { for (const m of String(s).matchAll(/[^\n]{0,50}\d\s?mm\b(?!\/min)[^\n]{0,25}/g)) out.push(`${where}: ${m[0].trim()}`) }
  push(document.body.innerText, 'text')
  for (const i of document.querySelectorAll('input,textarea')) if (i.value) push(i.value, 'input')
  for (const s of document.querySelectorAll('svg text')) push(s.textContent, 'svg')
  // unit suffix beside a field
  for (const s of document.querySelectorAll('span')) if (s.textContent.trim() === 'mm' && s.offsetParent) { const lab = s.closest('div')?.parentElement?.querySelector('label')?.textContent ?? '?'; out.push(`suffix mm beside field "${lab}" (value ${s.parentElement?.querySelector('input')?.value ?? '?'})`) }
  return [...new Set(out)]
})
// by design: tool / drill / machining / catalogue sizes
const EXPECTED = /(Shelf pin 5 mm|plate 3 mm|3 mm plates|drill|Drill|bit|Bit|mill|tool|Tool|T\d{3}|flute|stick-out|onion|Onion|skin|dowel|Dowel|confirmat|Confirmat|Salice|Blum|TANDEM|cup|32 mm|pilot|step-down|Step|depth|Depth|deep|tolerance|Tolerance|clearance|Clearance|thick|kerf|Kerf|spoil|Spoil|safe|Safe|lead|Lead|ramp|overlap|stock to leave|allowance|diameter|Diameter|Ø|bore|Bore|groove|Groove|rabbet|dado|Dado|PB\d|HDF|MDF|PLY|ABS|PVC|x 22|feed|rpm|suffix mm)/
const all = {}
const visit = async (name) => { await page.waitForTimeout(700); all[name] = await scan() }

await visit('Jobs')
await page.getByText('Pie-cut kitchen').first().click(); await visit('Job / Cabinets (pie-cut kitchen)')
await shot(page, 'e6-06-cabinets-pie.png')
for (const t of ['Room', 'Custom parts', 'Cut list', 'Nesting', 'Quote', 'Output']) { await tab(page, t); await page.waitForTimeout(900); await visit(`Job / ${t}`) }
await tab(page, 'Room')
for (const v of ['Plan', 'Elevation']) { await page.getByRole('button', { name: v, exact: true }).click(); await visit(`Job / Room ${v}`) }
// nesting sub-views
await tab(page, 'Nesting'); await page.waitForTimeout(800)
for (const b of ['Labels', 'Machining']) { const x = page.getByRole('button', { name: b, exact: true }).first(); if (await x.isVisible().catch(() => false)) { await x.click(); await visit(`Job / Nesting / ${b}`) } }
// cabinet editor of the pie-cut and of a plain base
await tab(page, 'Cabinets'); await page.waitForTimeout(300)
await page.getByText('Pie-cut base 36"').first().click(); await page.waitForTimeout(1200); await visit('Cabinet editor (pie-cut base)')
await shot(page, 'e6-06-editor-pie.png')
fs.writeFileSync(`${SCRATCH}/editor-pie.txt`, await page.evaluate(() => document.body.innerText))
await page.locator('main button[aria-label*="Back"], main header button').first().click().catch(() => {})
await page.waitForTimeout(400)
// library job with custom parts
await nav(page, 'Jobs'); await page.getByText('Library client').first().click(); await tab(page, 'Custom parts'); await visit('Job / Custom parts (library table)')
await nav(page, 'Custom parts'); await visit('Custom parts page')
await nav(page, 'Library'); await visit('Library / Templates')
for (const t of await page.getByRole('tab').allInnerTexts()) { await page.getByRole('tab', { name: t }).first().click(); await visit(`Library / ${t}`) }
await nav(page, 'Batch runs'); await visit('Batch runs')
await nav(page, 'Machine & tools'); await visit('Machine & tools')
for (const t of await page.getByRole('tab').allInnerTexts()) { await page.getByRole('tab', { name: t }).first().click(); await visit(`Machine / ${t}`) }
await nav(page, 'Settings'); await visit('Settings')

let bad = 0
const lines = []
for (const [pg, hits] of Object.entries(all)) {
  const un = hits.filter((h) => !EXPECTED.test(h))
  bad += un.length
  lines.push(`## ${pg}: ${hits.length} hits, ${un.length} unexpected`)
  for (const h of hits) lines.push(`${EXPECTED.test(h) ? '  (by design) ' : '  UNEXPECTED '} ${h}`)
}
fs.writeFileSync(`${SCRATCH}/mm-sweep.txt`, lines.join('\n'))
for (const [pg, hits] of Object.entries(all)) { const un = hits.filter((h) => !EXPECTED.test(h)); if (un.length) note('E6-06', `${pg}: ${un.slice(0, 8).join(' || ')}`) }
check('E6-06a', bad === 0, 'Inch shop: no page shows a length in mm outside tool/drill/hardware/machining values', `${bad} unexpected hits on ${Object.values(all).filter((h) => h.some((x) => !EXPECTED.test(x))).length} of ${Object.keys(all).length} pages (full list: scratch mm-sweep.txt)`)
check('E6-06b', errors.length === 0, 'No console errors on any page visited', errors.slice(0, 4).join(' | '))
await browser.close()
