// E6-01..: New job -> cabinets -> room (arrange, fill gap) -> cut list -> nesting -> output ZIP, in inch and mm.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { open, fixture, check, note, bodyText, tab, stored, settle, shot, mmHits, SCRATCH } from './lib.mjs'

for (const unit of ['in', 'mm']) {
  const T = `E6-01-${unit}`
  const { browser, page, errors } = await open(fixture(`empty-${unit}.json`))
  await page.getByRole('button', { name: 'New job' }).first().click()
  const inputs = page.getByRole('dialog').locator('input')
  await inputs.nth(0).fill(unit === 'in' ? 'A100' : 'A200')
  await inputs.nth(1).fill('Audit kitchen')
  await inputs.nth(2).fill('Audit "client", Ltd; ünïcode')
  await page.keyboard.press('Enter')
  await page.getByRole('tab', { name: 'Cabinets' }).waitFor()
  check(`${T}a`, true, 'New job dialog creates a job with Enter')

  const picks = unit === 'in'
    ? ['End panel, base', 'Base cabinet, 2 doors', 'Blind corner base 36"', 'Sink base', 'Base cabinet, 3 drawers', 'Wall cabinet, 2 doors', 'Pie-cut corner wall 24" x 24"']
    : ['Base cabinet, 2 doors', 'Base cabinet, 1 door', 'Sink base', 'Base cabinet, 3 drawers', 'Wall cabinet, 2 doors']
  for (const p of picks) {
    if (!(await page.getByRole('dialog').isVisible().catch(() => false))) await page.getByRole('button', { name: 'Add cabinet' }).first().click()
    await page.getByRole('dialog').getByText(p, { exact: true }).click()
    await page.waitForTimeout(250)
    // adding may route into the editor; come back to the job if so
    if (!(await page.getByRole('tab', { name: 'Cabinets' }).isVisible().catch(() => false))) {
      note(T, `after adding "${p}" the app left the job page; going back`)
      await page.locator('header button').first().click()
      await page.waitForTimeout(250)
    }
  }
  if (await page.getByRole('dialog').isVisible().catch(() => false)) await page.keyboard.press('Escape')
  await settle(page)
  let d = await stored(page)
  check(`${T}b`, d.jobs[0].cabinets.length === picks.length, `Add cabinet from templates x${picks.length}`, `stored ${d.jobs[0].cabinets.length}`)

  await tab(page, 'Room')
  await page.waitForTimeout(800)
  const arrangeBtn = page.getByRole('button', { name: /Arrange|Re-arrange/ }).first()
  await arrangeBtn.click()
  await page.waitForTimeout(600)
  const fill = page.getByRole('button', { name: /Fill gap/ }).first()
  const hadFill = await fill.isVisible().catch(() => false)
  if (hadFill) {
    await fill.click(); await page.waitForTimeout(400)
    const one = page.getByRole('menuitem').first()
    if (await one.isVisible().catch(() => false)) { await one.click(); await page.waitForTimeout(400) }
  }
  await settle(page)
  d = await stored(page)
  const placed = d.jobs[0].cabinets.filter((c) => c.placement).length
  check(`${T}c`, placed === d.jobs[0].cabinets.length, 'Arrange places every cabinet', `${placed}/${d.jobs[0].cabinets.length}; fill gap offered=${hadFill}; cabinets now ${d.jobs[0].cabinets.length}`)
  const roomText = await bodyText(page)
  note(T, 'room notices: ' + (roomText.match(/[^\n]*(past a wall|short of|overlap|stands in)[^\n]*/gi) ?? []).join(' | ').slice(0, 400))
  if (unit === 'in') { const hits = await mmHits(page); check(`${T}c2`, hits.length === 0, 'Room tab has no "<n> mm" text in inch mode', hits.join(' | ').slice(0, 300)) }

  await tab(page, 'Cut list')
  await page.waitForTimeout(800)
  const cl = await bodyText(page)
  const rows = await page.locator('table tbody tr').count()
  check(`${T}d`, rows > 5, 'Cut list shows part rows', `${rows} rows`)
  if (unit === 'in') { const hits = await mmHits(page); check(`${T}d2`, hits.length === 0, 'Cut list tab has no "<n> mm" text in inch mode', hits.join(' | ').slice(0, 300)) }

  await tab(page, 'Nesting')
  await page.waitForTimeout(1500)
  const nt = await bodyText(page)
  const sheets = [...nt.matchAll(/^Sheet (\d+)$/gm)].length
  check(`${T}e`, sheets > 0, 'Nesting shows sheets', `${sheets} sheets`)
  if (unit === 'in') { const hits = await mmHits(page); check(`${T}e2`, hits.length === 0, 'Nesting tab has no "<n> mm" text in inch mode', hits.join(' | ').slice(0, 300)) }

  await tab(page, 'Quote')
  await page.waitForTimeout(600)
  if (unit === 'in') { const hits = await mmHits(page); check(`${T}q2`, hits.length === 0, 'Quote tab has no "<n> mm" text in inch mode', hits.join(' | ').slice(0, 300)) }

  await tab(page, 'Output')
  await page.waitForTimeout(1200)
  const ot = await bodyText(page)
  const errs = Number(ot.match(/(\d+) errors?/)?.[1] ?? -1)
  note(T, `validation: ${ot.match(/\d+ errors?\n\d+ warnings?\n\d+ info/)?.[0].replace(/\n/g, ', ')}`)
  if (unit === 'in') { const hits = await mmHits(page); note(T, 'Output tab mm text in inch mode: ' + hits.join(' | ').slice(0, 600)) }
  const exportBtn = page.getByRole('button', { name: 'Export all to folder' })
  const disabledBefore = await exportBtn.isDisabled()
  check(`${T}f`, disabledBefore, 'Export is disabled until "I will simulate" is ticked')
  await page.getByText('I will simulate every program in woodWOP before running it').click()
  await page.waitForTimeout(200)
  const t0 = Date.now()
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), exportBtn.click()])
  const zip = path.join(SCRATCH, `export-${unit}.zip`)
  await dl.saveAs(zip)
  const ms = Date.now() - t0
  const dir = path.join(SCRATCH, `export-${unit}`)
  fs.rmSync(dir, { recursive: true, force: true })
  execFileSync('unzip', ['-q', '-o', zip, '-d', dir])
  const files = fs.readdirSync(dir, { recursive: true }).filter((f) => fs.statSync(path.join(dir, f)).isFile()).map(String)
  note(T, `zip ${dl.suggestedFilename()} in ${ms} ms: ${files.map((f) => path.basename(f)).join(', ')}`)
  const mpr = files.filter((f) => f.endsWith('.mpr'))
  check(`${T}g`, mpr.length === sheets, 'ZIP holds one .mpr per sheet', `${mpr.length} mpr vs ${sheets} sheets`)
  const need = { labelsPdf: /labels.*\.pdf$/i, maps: /(map|sheet).*\.pdf$/i, zpl: /\.zpl$/i, cut: /cut.*\.csv$/i, bom: /bom.*\.csv$/i, areas: /(area|cost).*\.csv$/i, quote: /quote.*\.pdf$/i }
  for (const [k, re] of Object.entries(need)) check(`${T}h-${k}`, files.some((f) => re.test(path.basename(f))), `ZIP holds ${k}`)
  for (const f of mpr) {
    const buf = fs.readFileSync(path.join(dir, f))
    const txt = buf.toString('latin1')
    const ok = txt.startsWith('[H') && /VERSION="4\.0/.test(txt) && txt.includes('\r\n') && txt.trimEnd().endsWith('!')
    if (!ok) check(`${T}i`, false, `MPR ${f} has header / CRLF / end mark`, txt.slice(0, 80).replace(/\r?\n/g, '\\n') + ' ... ' + txt.slice(-20).replace(/\r?\n/g, '\\n'))
  }
  check(`${T}i`, true, `MPR files have [H header, VERSION 4.0, CRLF and end mark (${mpr.length} files)`)
  check(`${T}j`, errors.length === 0, 'No console errors or uncaught exceptions through the flow', errors.slice(0, 3).join(' | '))
  await shot(page, `e6-01-output-${unit}.png`)
  await browser.close()
}
