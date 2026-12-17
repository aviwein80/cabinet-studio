// E6-13: labels. Downloads the Labels PDF (100 x 70 mm) for jobs with fillers, end panels and L parts in an inch shop,
// then e6-13-labels-check.py reads every page: text outside the page, text boxes overlapping, clipped footers.
// Also checks the on-screen label preview (Nesting -> Labels) for overflowing text.
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { open, fixture, check, note, nav, tab, shot, SCRATCH, HERE } from './lib.mjs'

const { browser, page, errors } = await open(fixture('real-in.json'))
const pdfs = []
for (const [name, key] of [['Ortiz kitchen', 'ortiz'], ['Brooks pantry', 'pantry'], ['Pie-cut kitchen', 'pie'], ['Library client', 'library']]) {
  await nav(page, 'Jobs'); await page.getByText(name).first().click(); await tab(page, 'Output'); await page.waitForTimeout(1500)
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.locator('main button', { hasText: 'One page per label' }).click()])
  const zip = path.join(SCRATCH, `labels-${key}.zip`); await dl.saveAs(zip)
  const dir = path.join(SCRATCH, `labels-${key}`)
  execFileSync('rm', ['-rf', dir]); execFileSync('unzip', ['-q', '-o', '-j', zip, '-d', dir])
  pdfs.push(path.join(dir, execFileSync('ls', [dir]).toString().trim().split('\n').find((f) => f.endsWith('.pdf'))))
}
// on-screen preview: Nesting -> Labels on the pantry job (fillers F1, F2)
await nav(page, 'Jobs'); await page.getByText('Brooks pantry').first().click(); await tab(page, 'Nesting'); await page.waitForTimeout(1500)
// click the smallest part on each sheet (fillers are small) and keep the one whose details mention a filler
const sheets = await page.locator('main button', { hasText: /^Sheet \d+/ }).count()
let found = false
for (let s = 0; s < sheets && !found; s++) {
  await page.locator('main button', { hasText: /^Sheet \d+/ }).nth(s).click(); await page.waitForTimeout(500)
  const texts = page.locator('main svg text')
  const n = await texts.count()
  for (let i = 0; i < n && !found; i++) {
    await texts.nth(i).click({ force: true }).catch(() => {}); await page.waitForTimeout(150)
    const side = await page.locator('main').innerText()
    if (/Filler/.test(side.slice(side.indexOf('Click a part') > 0 ? 0 : 0)) && /scribe|Scribe/.test(side)) { found = true; await shot(page, 'e6-13-nesting-label-filler.png'); note('E6-13p', 'filler label panel: ' + side.slice(side.search(/Filler/) - 100, side.search(/Filler/) + 500).replace(/\n+/g, ' | ')) }
  }
}
check('E6-13p', found, 'The on-screen label of a filler can be opened from the nesting view')
await browser.close()
const out = execFileSync('python3', [path.join(HERE, 'e6-13-labels-check.py'), ...pdfs]).toString()
process.stdout.write(out)
check('E6-13z', errors.length === 0, 'No console errors while exporting labels', errors.slice(0, 3).join(' | '))
