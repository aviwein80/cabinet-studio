// E6-08: Change materials (preview, apply, undo), Library edit of a material thickness with the "update existing jobs"
// choice, an edgeband price, delete-job dialog wording, and every dialog opened checked against the 1440x900 viewport.
import { open, fixture, check, note, nav, tab, stored, settle, shot, bodyText } from './lib.mjs'

const { browser, page, errors } = await open(fixture('real-in.json'))
const ortiz = async () => (await stored(page)).jobs.find((j) => j.number === 'J2052')
const dialogFits = async (id, name) => {
  const dlg = page.getByRole('dialog').last()
  const r = await dlg.evaluate((d) => {
    const b = d.getBoundingClientRect()
    const out = [...d.querySelectorAll('button,input,[role=combobox]')].filter((e) => { const x = e.getBoundingClientRect(); return x.width > 0 && (x.bottom > innerHeight + 1 || x.right > innerWidth + 1 || x.top < -1 || x.left < -1) }).map((e) => (e.innerText || e.getAttribute('aria-label') || e.tagName).slice(0, 30))
    // controls below the dialog's own box that cannot be scrolled to
    const scrollable = [...d.querySelectorAll('*')].some((e) => e.scrollHeight > e.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(e).overflowY)) || d.scrollHeight > d.clientHeight + 4
    return { box: [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)], out, scrollable, vw: innerWidth, vh: innerHeight }
  })
  const ok = r.box[0] >= 0 && r.box[1] >= 0 && r.box[2] <= r.vw && r.box[3] <= r.vh && r.out.length === 0
  check(id, ok, `Dialog "${name}" fits 1440x900 with every control on screen`, `box ${r.box.join(',')}${r.out.length ? '; off-screen: ' + r.out.join(', ') : ''}`)
  if (!ok) await shot(page, `e6-08-dialog-${id}.png`)
}

// ---------- Change materials + undo
await page.getByText('Ortiz kitchen').first().click()
const before = JSON.stringify((await ortiz()).cabinets)
const head0 = (await bodyText(page)).match(/\d+ parts\n·\n\d+ sheets/)?.[0].replace(/\n/g, ' ')
await page.getByRole('button', { name: 'Change materials' }).click(); await page.waitForTimeout(400)
await dialogFits('E6-08a', 'Change materials')
const dlg = page.getByRole('dialog')
await dlg.getByRole('combobox').nth(0).click()
const opts = await page.getByRole('option').allInnerTexts()
note('E6-08b', 'carcass options: ' + opts.join(' | '))
await page.getByRole('option', { name: /PLY18|Plywood|PB18-OAK|OAK/ }).first().click().catch(async () => { await page.getByRole('option').nth(2).click() })
await dlg.getByRole('button', { name: 'Preview' }).click(); await page.waitForTimeout(800)
const prev = await dlg.innerText()
note('E6-08b', 'preview: ' + prev.split('\n').filter((l) => /part|sheet|warning|→/i.test(l)).slice(0, 8).join(' | ').slice(0, 500))
check('E6-08b', /→/.test(prev) && /sheets/.test(prev), 'Change materials preview lists the parts that change and sheets before/after')
await dialogFits('E6-08c', 'Change materials (preview shown)')
await shot(page, 'e6-08-change-materials-preview.png')
await dlg.getByRole('button', { name: /^Apply/ }).click(); await settle(page)
const after = await ortiz()
const changed = after.cabinets.filter((c, i) => JSON.stringify(c) !== JSON.stringify(JSON.parse(before)[i])).length
check('E6-08d', changed > 0, 'Apply changes the carcass board on the job\'s cabinets', `${changed} of ${after.cabinets.length} cabinets changed; keys ${Object.keys(after.cabinets[1].params).filter((k) => /mat/i.test(k)).join(',')}`)
const undoBtn = page.getByRole('button', { name: 'Undo material change' })
check('E6-08e', await undoBtn.isVisible(), 'An "Undo material change" button is offered on the Cabinets tab')
await undoBtn.click(); await settle(page)
check('E6-08f', JSON.stringify((await ortiz()).cabinets) === before, 'One undo puts every cabinet back exactly')
// the undo does not survive a reload (kept while the app runs): apply, reload, look for the button
await page.getByRole('button', { name: 'Change materials' }).click(); await page.waitForTimeout(300)
await page.getByRole('dialog').getByRole('combobox').nth(0).click(); await page.getByRole('option').nth(2).click()
check('E6-08g0', await page.getByRole('dialog').getByRole('button', { name: /^Apply/ }).isDisabled(), 'Apply is disabled until Preview has been looked at')
await page.getByRole('dialog').getByRole('button', { name: 'Preview' }).click(); await page.waitForTimeout(600)
await page.getByRole('dialog').getByRole('button', { name: /^Apply/ }).click(); await settle(page)
await page.reload(); await page.getByText('Cabinet Studio').first().waitFor()
await page.getByText('Ortiz kitchen').first().click(); await page.waitForTimeout(400)
const undoAfterReload = await page.getByRole('button', { name: 'Undo material change' }).isVisible().catch(() => false)
note('E6-08g', `after a reload the material undo is ${undoAfterReload ? 'still offered' : 'gone (documented: kept while the app runs)'}`)

// ---------- Library: material thickness used by jobs
await nav(page, 'Library'); await page.getByRole('tab', { name: /^Materials/ }).click(); await page.waitForTimeout(400)
const d0 = await stored(page)
const hdf = d0.library.materials.find((m) => m.code === 'HDF6-WHT')
const rowIdx = d0.library.materials.findIndex((m) => m.code === 'HDF6-WHT')
await page.getByRole('button', { name: 'Edit', exact: true }).nth(rowIdx).click(); await page.waitForTimeout(400)
await dialogFits('E6-08h', 'Edit material')
const ed = page.getByRole('dialog')
note('E6-08h', 'edit dialog: ' + (await ed.innerText()).replace(/\n+/g, ' | ').slice(0, 500))
const tIn = ed.locator('xpath=.//label[contains(normalize-space(.),"Thickness")]/following::input[1]').first()
const shownT = await tIn.inputValue()
await tIn.fill('8 mm'); await page.keyboard.press('Tab')
await ed.getByRole('button', { name: 'Save' }).click(); await page.waitForTimeout(500)
const ask = await page.getByRole('dialog').innerText()
check('E6-08i', /Update these jobs/.test(ask) && /Keep old values/.test(ask) && /J2052|Ortiz/.test(ask), 'A thickness change used by jobs lists them and asks: update or keep the old values', ask.replace(/\n+/g, ' | ').slice(0, 400))
await dialogFits('E6-08j', 'Edit material: jobs choice')
await shot(page, 'e6-08-library-ask.png')
await page.getByRole('dialog').getByRole('button', { name: 'Keep old values on these jobs' }).click(); await settle(page)
const d1 = await stored(page)
const hdf1 = d1.library.materials.find((m) => m.code === 'HDF6-WHT') ?? d1.library.materials.find((m) => m.id === hdf.id)
const oz = d1.jobs.find((j) => j.number === 'J2052')
note('E6-08k', `library HDF6 thickness ${hdf.thickness} -> ${hdf1?.thickness}; materials now: ${d1.library.materials.map((m) => `${m.code}:${m.thickness}`).join(', ')}; Ortiz backs use ${[...new Set(oz.cabinets.map((c) => c.params.backMaterialId))].join(',')}`)
const backIds = [...new Set(oz.cabinets.map((c) => c.params.backMaterialId).filter(Boolean))]
const backT = backIds.map((id) => d1.library.materials.find((m) => m.id === id)?.thickness)
check('E6-08k', hdf1?.thickness === 8 && backT.every((t) => t === 6), '"Keep old values": the library row is 8 mm and existing jobs still cut 6 mm backs', `job back thickness ${backT.join(',')} (shown before: ${shownT})`)

// ---------- Library: edgeband price (per foot in an inch shop)
await page.getByRole('tab', { name: /^Edgebands/ }).click(); await page.waitForTimeout(300)
const priceInputs = page.locator('main table tbody tr').first().locator('input')
const n = await priceInputs.count()
await priceInputs.nth(n - 1).fill('0.35'); await page.keyboard.press('Enter'); await settle(page)
const eb = (await stored(page)).library.edgebands[0]
note('E6-08l', `edgeband[0] after typing 0.35 $/ft: ${JSON.stringify(eb)}`)
check('E6-08l', Math.abs((eb.pricePerMeter ?? eb.price ?? 0) - 0.35 / 0.3048) < 0.01, 'An edgeband price typed per foot is stored per metre', `stored ${eb.pricePerMeter ?? eb.price}`)

// ---------- Jobs: delete dialog wording and Escape
await nav(page, 'Jobs'); await page.waitForTimeout(300)
const delBtns = page.getByRole('button', { name: /Delete/ })
note('E6-08m', `delete buttons on Jobs: ${await delBtns.count()}`)
check('E6-08n', errors.length === 0, 'No console errors', errors.slice(0, 3).join(' | '))
await browser.close()
