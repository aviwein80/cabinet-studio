// E6-15: (a) retyping a rounded thickness shown in an inch shop; (b) Fill gap on walls with awkward fractions leaves no
// "runs past a wall"; (c) a hand-saved nesting layout is flagged after one of its parts changes size.
import { open, fixture, check, note, nav, tab, stored, settle, shot, bodyText } from './lib.mjs'

const IN = 25.4
{
  // ---------- (a) material thickness: what is shown vs what is stored
  const { browser, page, errors } = await open(fixture('real-in.json'))
  await nav(page, 'Library'); await page.getByRole('tab', { name: /^Materials/ }).click(); await page.waitForTimeout(400)
  const d0 = await stored(page)
  const idx = d0.library.materials.findIndex((m) => m.code === 'PB18-WHT')
  await page.getByRole('button', { name: 'Edit', exact: true }).nth(idx).click(); await page.waitForTimeout(400)
  const ed = page.getByRole('dialog')
  const tIn = ed.locator('xpath=.//label[contains(normalize-space(.),"Thickness")]/following::input[1]').first()
  const shown = await tIn.inputValue()
  note('E6-15a', `PB18-WHT (18 mm) thickness field shows "${shown}" in an inch shop`)
  // type the same number the field shows, without the inch mark, and leave the field
  await tIn.fill(shown.replace('"', '')); await page.keyboard.press('Tab'); await page.waitForTimeout(200)
  const after = await tIn.inputValue()
  await ed.getByRole('button', { name: 'Save' }).click(); await page.waitForTimeout(500)
  const asked = await page.getByRole('dialog').innerText().catch(() => '')
  if (/Jobs already use this/.test(asked)) await page.getByRole('dialog').getByRole('button', { name: 'Keep old values on these jobs' }).click()
  await settle(page)
  const m = (await stored(page)).library.materials.find((x) => x.id === d0.library.materials[idx].id)
  check('E6-15a', m.thickness === 18, 'Retyping the thickness exactly as the field shows it (11/16) does not change an 18 mm board', `stored ${m.thickness} mm; field then showed "${after}"; jobs prompt: ${/Jobs already use this/.test(asked)}`)
  check('E6-15a2', errors.length === 0, 'No console errors', errors.join(' | '))
  await browser.close()
}
{
  // ---------- (b) Fill gap with awkward wall widths
  for (const [w, tag] of [['121 3/16', '121_3_16'], ['120.3', '120_3'], ['3075 mm', '3075mm'], ['119 31/32', '119_31_32']]) {
    const { browser, page, errors } = await open(fixture('real-in.json'))
    await page.getByText('Ortiz kitchen').first().click(); await tab(page, 'Room'); await page.waitForTimeout(600)
    await page.getByRole('button', { name: 'Plan', exact: true }).click()
    const job = async () => (await stored(page)).jobs.find((j) => j.number === 'J2052')
    // take the old filler out first: select it and delete on the cabinets tab is slower; instead widen the room and re-fill
    const rw = page.locator('xpath=//main//label[normalize-space(.)="Room width"]/following::input[1]').first()
    await rw.click(); await rw.fill(w); await page.keyboard.press('Enter'); await settle(page)
    // a narrower room leaves the old filler past the wall: the room offers "Shrink F1 to ... to fit"; a wider one offers Fill gap
    const shrink = page.getByRole('button', { name: /^Shrink F1/ }).first()
    const fillBtn = page.getByRole('button', { name: /^Fill gap: one filler/ }).first()
    let label = ''
    if (await shrink.isVisible().catch(() => false)) { label = await shrink.innerText(); await shrink.click(); await settle(page) }
    else if (await fillBtn.isVisible().catch(() => false)) { label = await fillBtn.innerText(); await fillBtn.click(); await settle(page) }
    const j = await job()
    const alert = await page.getByRole('alert').innerText().catch(() => '')
    const still = await page.getByRole('button', { name: /^Fill gap/ }).count()
    const gapText = (await bodyText(page)).split('\n').filter((l) => /short of/.test(l)).join(' | ')
    const fl = j.cabinets.filter((c) => c.params.panel?.type === 'filler').map((c) => `${c.number} ${(c.params.width / IN).toFixed(4)}"`).join(', ')
    check(`E6-15b[${w}]`, !/past a wall/.test(alert) && still === 0, `Room ${w} wide: after "${label}" nothing runs past a wall and no gap is left`, `room ${j.room.width.toFixed(3)} mm; alert "${alert.replace(/\n/g, ' ').slice(0, 140)}"; gaps left: ${gapText.slice(0, 160)}; fillers: ${fl}`)
    if (/past a wall/.test(alert) || still) await shot(page, `e6-15-fill-${tag}.png`)
    await browser.close()
  }
}
{
  // ---------- (c) hand layout then a part changes size
  const { browser, page, errors } = await open(fixture('real-in.json'))
  await page.getByText('Patel vanity').first().click(); await tab(page, 'Nesting'); await page.waitForTimeout(1500)
  await page.getByRole('button', { name: 'Edit layout' }).click(); await page.waitForTimeout(800)
  const dlgText = await page.locator('main').innerText()
  note('E6-15c', 'layout editor buttons: ' + (await page.locator('main button').allInnerTexts()).map((x) => x.replace(/\n/g, ' ').trim()).filter(Boolean).slice(-16).join(' | '))
  // nudge one part so the layout is really a hand layout, then save
  const part = page.locator('main svg g[data-uid], main svg rect.cursor-grab, main svg g.cursor-grab').first()
  if (await part.count()) { const b = await part.boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2 + 3, b.y + b.height / 2 + 2, { steps: 3 }); await page.mouse.up() }
  await page.getByRole('button', { name: /^Save/ }).last().click(); await settle(page)
  let d = await stored(page)
  let j = d.jobs.find((x) => x.number === 'J2053')
  check('E6-15c', !!j.nestEdit, 'Saving the layout editor stores a hand layout on the job', Object.keys(j.nestEdit ?? {}).join(','))
  const banner0 = await page.locator('[data-testid=nest-changed-banner]').count()
  // change a cabinet's width on the Room tab
  await tab(page, 'Room'); await page.getByRole('button', { name: 'Plan', exact: true }).click(); await page.waitForTimeout(400)
  await page.locator('svg g.cursor-grab').first().locator('rect').first().click({ force: true })
  const wIn = page.locator('[data-room-panel]').locator('xpath=.//label[normalize-space(.)="Width"]/following::input[1]').first()
  await wIn.click(); await wIn.fill('27'); await page.keyboard.press('Enter'); await settle(page)
  await tab(page, 'Nesting'); await page.waitForTimeout(1500)
  const banner = await page.locator('[data-testid=nest-changed-banner]').innerText().catch(() => '')
  check('E6-15d', banner0 === 0 && /changed|size/i.test(banner), 'After a cabinet in a hand-saved layout changes width, the Nesting tab flags the layout', banner.replace(/\n/g, ' ').slice(0, 260))
  await shot(page, 'e6-15-hand-layout-flag.png')
  await tab(page, 'Output'); await page.waitForTimeout(1200)
  const ot = await bodyText(page)
  const flagged = ot.split('\n').filter((l) => /hand|layout|NEST_/i.test(l)).slice(0, 4)
  note('E6-15e', `Output tab after the change: ${ot.match(/\d+ errors?\n\d+ warnings?/)?.[0].replace(/\n/g, ', ')}; layout lines: ${flagged.join(' | ').slice(0, 400)}`)
  check('E6-15e', flagged.length > 0, 'The export check also says the hand layout is out of date (or has clashes) before export', flagged.join(' | ').slice(0, 300))
  check('E6-15f', errors.length === 0, 'No console errors', errors.slice(0, 3).join(' | '))
  await browser.close()
}
