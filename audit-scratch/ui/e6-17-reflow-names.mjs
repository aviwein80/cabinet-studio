// E6-17: (a) a width change on the back wall reflows the neighbours (no overlap), wider and narrower; (b) a job number
// with spaces, slashes, quotes and non-ASCII exports with safe, distinct file names; (c) empty and duplicate job numbers.
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { open, fixture, check, note, nav, tab, stored, settle, shot, bodyText, SCRATCH } from './lib.mjs'

const IN = 25.4
{
  const { browser, page, errors } = await open(fixture('real-in.json'))
  await page.getByText('Ortiz kitchen').first().click(); await tab(page, 'Room'); await page.waitForTimeout(600)
  await page.getByRole('button', { name: 'Plan', exact: true }).click(); await page.waitForTimeout(300)
  const job = async () => (await stored(page)).jobs.find((j) => j.number === 'J2052')
  const panel = page.locator('[data-room-panel]')
  const wIn = panel.locator('xpath=.//label[normalize-space(.)="Width"]/following::input[1]').first()
  const j0 = await job()
  const order = [...j0.cabinets.filter((c) => c.params.kind !== 'wall'), ...j0.cabinets.filter((c) => c.params.kind === 'wall')].map((c) => c.number)
  const pick = async (n) => { await page.locator('svg g.cursor-grab').nth(order.indexOf(n)).locator('rect').first().click({ force: true }); await page.waitForTimeout(200) }
  const overlapsOf = (j) => {
    // back-wall run (rotation 0): intervals along x must not overlap
    const run = j.cabinets.filter((c) => c.placement.rotation === 0).map((c) => ({ n: c.number, a: c.placement.x, b: c.placement.x + c.params.width })).sort((p, q) => p.a - q.a)
    const out = []
    for (let i = 1; i < run.length; i++) if (run[i].a < run[i - 1].b - 0.05) out.push(`${run[i - 1].n}/${run[i].n} by ${(run[i - 1].b - run[i].a).toFixed(2)} mm`)
    return { out, run }
  }
  for (const [n, w] of [['B3', '33'], ['B3', '39 1/2'], ['B4', '21'], ['B5', '24']]) {
    await pick(n)
    await wIn.click(); await wIn.fill(w); await page.keyboard.press('Enter'); await settle(page)
    const j = await job()
    const { out, run } = overlapsOf(j)
    const alert = await page.getByRole('alert').innerText().catch(() => '')
    const notice = await page.locator('[data-testid=room-notice]').innerText().catch(() => '')
    check(`E6-17a[${n}=${w}]`, out.length === 0 && !/overlap/.test(alert), `Back wall: ${n} set to ${w}" wide, the run reflows with no overlap`, `${out.join('; ')} alert "${alert.replace(/\n/g, ' ').slice(0, 120)}" notice "${notice.replace(/\n/g, ' ').slice(0, 140)}"`)
  }
  await shot(page, 'e6-17-reflow.png')
  check('E6-17a-console', errors.length === 0, 'No console errors', errors.join(' | '))
  await browser.close()
}
{
  const { browser, page, errors } = await open(fixture('empty-in.json'))
  // --- empty job number
  await page.getByRole('button', { name: 'New job' }).first().click()
  let inputs = page.getByRole('dialog').locator('input')
  await inputs.nth(1).fill('No number')
  const create = page.getByRole('dialog').getByRole('button', { name: 'Create job' })
  const disabled = await create.isDisabled()
  if (!disabled) { await create.click(); await page.waitForTimeout(300) }
  let d = await stored(page)
  await settle(page); d = await stored(page)
  check('E6-17b', disabled || d.jobs.length === 0 || d.jobs[0].number.trim() !== '', 'A job cannot be created with an empty job number (it prefixes every file name)', `button disabled: ${disabled}; jobs ${d.jobs.length}; number "${d.jobs[0]?.number}"`)
  if (await page.getByRole('dialog').isVisible().catch(() => false)) await page.keyboard.press('Escape')
  await nav(page, 'Jobs'); await page.waitForTimeout(200)
  // --- awkward job numbers: ASCII punctuation, then one non-ASCII letter
  const mk = async (num, name) => {
    await nav(page, 'Jobs')
    await page.getByRole('button', { name: 'New job' }).first().click()
    const inputs = page.getByRole('dialog').locator('input')
    await inputs.nth(0).fill(num); await inputs.nth(1).fill(name); await page.keyboard.press('Enter')
    await page.getByRole('tab', { name: 'Cabinets' }).waitFor()
    await page.getByRole('button', { name: 'Add cabinet' }).first().click()
    await page.getByRole('dialog').getByText('Base cabinet, 2 doors', { exact: true }).click(); await page.waitForTimeout(300)
    if (await page.getByRole('dialog').isVisible().catch(() => false)) await page.keyboard.press('Escape')
    await tab(page, 'Output'); await page.waitForTimeout(1500)
    await page.getByText('I will simulate every program in woodWOP before running it').click()
  }
  const exportAll = async (tag, button = page.getByRole('button', { name: 'Export all to folder' })) => {
    const dlP = page.waitForEvent('download', { timeout: 8000 }).catch(() => null)
    const failP = page.locator('[data-sonner-toast]', { hasText: 'Export failed' }).first().waitFor({ timeout: 8000 }).then(() => 'failed').catch(() => null)
    await button.click()
    const first = await Promise.race([dlP, failP])
    const dl = first && first !== 'failed' ? first : null
    const toast = (await page.locator('[data-sonner-toast]').allInnerTexts()).join(' | ').replace(/\n/g, ' ')
    if (!dl) return { names: [], toast, zipName: '' }
    const zip = path.join(SCRATCH, `${tag}.zip`); await dl.saveAs(zip)
    return { names: execFileSync('unzip', ['-Z1', zip]).toString().trim().split('\n'), toast, zipName: dl.suggestedFilename() }
  }
  const num = 'K 20/41 "x\\..'
  await mk(num, 'Awkward')
  let r = await exportAll('awkward')
  note('E6-17c', `job number ${JSON.stringify(num)} -> zip "${r.zipName}": ${r.names.join(', ')} ${r.toast}`)
  const unsafe = r.names.filter((n) => /[^\x20-\x7e]|["\\:*?<>|]|\.\./.test(n) || n.split('/').length > 2)
  check('E6-17c', r.names.length > 0 && unsafe.length === 0, 'Export file names for a job number with spaces, a slash, a quote, a backslash and dots are plain and stay in one folder', unsafe.join(', ') || r.toast)
  const mprName = r.names.find((n) => n.endsWith('.mpr')) ?? ''
  check('E6-17d', /^[^/]+\/[A-Za-z0-9_.-]+\.mpr$/.test(mprName), 'The MPR file name holds only letters, digits, "_", "-" and "."', mprName)
  // one non-ASCII letter in the job number
  await mk('Küche-12', 'Umlaut')
  const before = await bodyText(page)
  const warned = before.split('\n').filter((l) => /barcode|job number|non-ASCII|character/i.test(l) && /ERROR|WARN|cannot|not valid|invalid/i.test(l))
  r = await exportAll('umlaut')
  note('E6-17g', `job number "Küche-12": export all -> ${r.names.length} files; toast: ${r.toast.slice(0, 300)}; warned beforehand: ${warned.join(' | ').slice(0, 200) || 'no'}`)
  check('E6-17g', r.names.length > 0 || warned.length > 0, 'A job number with a non-ASCII letter (Küche-12) exports, or the export check says beforehand what is wrong', r.toast.slice(0, 240))
  if (!r.names.length) await shot(page, 'e6-17-export-failed-umlaut.png')
  const mprOnly = await exportAll('umlaut-mpr', page.locator('main button', { hasText: 'One woodWOP 4.0 file per sheet' }))
  note('E6-17g', `"MPR programs" alone for Küche-12: ${mprOnly.names.join(', ') || mprOnly.toast}`)
  const lab = await exportAll('umlaut-labels', page.locator('main button', { hasText: 'One page per label' }))
  note('E6-17g', `"Labels PDF" alone for Küche-12: ${lab.names.join(', ') || lab.toast.slice(0, 200)}`)
  // --- duplicate job number
  await nav(page, 'Jobs')
  await page.getByRole('button', { name: 'New job' }).first().click()
  const inputs2 = page.getByRole('dialog').locator('input')
  await inputs2.nth(0).fill('Küche-12'); await inputs2.nth(1).fill('Twin'); await page.keyboard.press('Enter'); await page.waitForTimeout(500)
  await settle(page)
  d = await stored(page)
  const twins = d.jobs.filter((j) => j.number === 'Küche-12').length
  const said = await page.locator('[data-sonner-toast], [role=alert]').allInnerTexts()
  check('E6-17e', twins < 2 || said.some((t) => /already|duplicate|same number|in use/i.test(t)), 'A second job with a job number already in use is refused or warned about (both write the same MPR file names)', `${twins} jobs with that number; messages: ${said.join(' | ').slice(0, 160)}`)
  check('E6-17f', errors.length === 0, 'No console errors', errors.join(' | '))
  await browser.close()
}
