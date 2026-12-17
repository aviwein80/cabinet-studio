// E6-09: a job with a blocking export error (the 35 mm hinge bit removed from the tool table): the Output tab says why,
// the MPR export is blocked on every route, and the count reads "1 error" not "1 errors".
import fs from 'node:fs'
import path from 'node:path'
import { open, fixture, check, note, tab, shot, bodyText, SCRATCH } from './lib.mjs'

const { browser, page, errors } = await open(fixture('real-in.json'), { patch: (d) => { d.machine.tools = d.machine.tools.filter((t) => t.number !== 204) } })
await page.getByText('Reyes laundry').first().click()
await page.waitForTimeout(1500)
const head = (await page.locator('main header, main > div > div').first().innerText()).replace(/\n/g, ' ')
const badge = (await bodyText(page)).match(/\d+ errors?/g) ?? []
note('E6-09', 'header: ' + badge.join(', '))
await tab(page, 'Output'); await page.waitForTimeout(1200)
const t = await bodyText(page)
const counts = t.match(/(\d+) (errors?)\n(\d+) (warnings?)/)
note('E6-09', `validation: ${counts?.[0].replace(/\n/g, ', ')}`)
const errLines = t.split('\n').filter((l) => /TOOL_MISSING|no tool|No tool|missing/i.test(l)).slice(0, 4)
check('E6-09a', Number(counts?.[1]) > 0 && errLines.length > 0, 'The Output tab lists the blocking error with its reason', errLines.join(' | ').slice(0, 300))
const n = Number(counts?.[1])
check('E6-09b', n === 1 ? counts[2] === 'error' : counts?.[2] === 'errors', `Error count is worded right ("${counts?.[1]} ${counts?.[2]}")`)
const fixLine = t.split('\n').find((l) => /before exporting MPR/.test(l)) ?? ''
note('E6-09b', 'block line: ' + fixLine)
await page.getByText('I will simulate every program in woodWOP before running it').click()
const all = page.getByRole('button', { name: 'Export all to folder' })
check('E6-09c', await all.isDisabled(), '"Export all to folder" is disabled while an error stands (even with the simulate box ticked)')
const mprBtn = page.locator('button', { hasText: 'One woodWOP 4.0 file per sheet' })
check('E6-09d', await mprBtn.isDisabled(), 'The "MPR programs" export is disabled while an error stands')
// every other enabled button on the page: none may hand out an .mpr
const got = []
page.on('download', async (dl) => { const p = path.join(SCRATCH, 'blocked-' + dl.suggestedFilename()); await dl.saveAs(p); got.push(p) })
const btns = page.locator('main button:not([disabled])')
const names = await btns.allInnerTexts()
note('E6-09e', 'enabled buttons on Output with an error: ' + names.map((x) => x.replace(/\n/g, ' ').slice(0, 30)).filter(Boolean).join(' | ').slice(0, 900))
for (const label of ['Labels PDF', 'Sheet maps PDF', 'Labels ZPL', 'Cut list CSV', 'BOM CSV', 'Areas and costs CSV', 'Quote PDF']) {
  const b = page.locator('main button', { hasText: label }).first()
  if (await b.isEnabled().catch(() => false)) { await b.click(); await page.waitForTimeout(700) }
}
// program manager routes (View / Save / Copy ...)
for (const label of ['Save', 'Save all', 'Copy to machine folder', 'Send', 'Export']) {
  const b = page.locator('main button', { hasText: new RegExp('^' + label) })
  for (let i = 0; i < Math.min(2, await b.count()); i++) if (await b.nth(i).isEnabled().catch(() => false)) { await b.nth(i).click().catch(() => {}); await page.waitForTimeout(600); await page.keyboard.press('Escape') }
}
await page.waitForTimeout(800)
let leaked = []
for (const p of got) {
  if (p.endsWith('.mpr')) leaked.push(path.basename(p))
  if (p.endsWith('.zip')) { const { execFileSync } = await import('node:child_process'); const list = execFileSync('unzip', ['-Z1', p]).toString(); if (/\.mpr/.test(list)) leaked.push(path.basename(p) + ' holds ' + list.split('\n').filter((x) => /\.mpr/.test(x)).join(',')) }
}
note('E6-09e', 'downloads while blocked: ' + got.map((p) => path.basename(p)).join(', '))
check('E6-09e', leaked.length === 0, 'No .mpr leaves the Output tab by any button while an error stands', leaked.join('; '))
await shot(page, 'e6-09-blocked.png')
check('E6-09f', errors.length === 0, 'No console errors', errors.slice(0, 3).join(' | '))
await browser.close()
