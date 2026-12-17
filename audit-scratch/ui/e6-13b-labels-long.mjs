// E6-13 (second half): label text fitting with long names and in a mm shop (longer scribe text in the filler footer).
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { open, fixture, check, nav, tab, SCRATCH, HERE } from './lib.mjs'

const long = (d) => {
  for (const j of d.jobs) {
    if (j.number === 'J2052') { j.name = 'Vandersteen-Montgomery residence, kitchen & butler\'s pantry (rev C)'; j.customer = 'Vandersteen-Montgomery Family Trust c/o Hartley & Weinreb Builders LLC' }
    for (const c of j.cabinets) if (j.number === 'J2052') c.name = `${c.name} with a long description typed by the designer`
  }
}
const pdfs = []
for (const [unit, patch, jobs, tag] of [['in', long, ['Vandersteen'], 'long-in'], ['mm', long, ['Vandersteen', 'Brooks pantry'], 'long-mm']]) {
  const { browser, page } = await open(fixture(`real-${unit}.json`), { patch })
  for (const [i, name] of jobs.entries()) {
    await nav(page, 'Jobs'); await page.getByText(name).first().click(); await tab(page, 'Output'); await page.waitForTimeout(1500)
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.locator('main button', { hasText: 'One page per label' }).click()])
    const zip = path.join(SCRATCH, `labels-${tag}-${i}.zip`); await dl.saveAs(zip)
    const dir = path.join(SCRATCH, `labels-${tag}-${i}`)
    execFileSync('rm', ['-rf', dir]); execFileSync('unzip', ['-q', '-o', '-j', zip, '-d', dir])
    const f = execFileSync('ls', [dir]).toString().trim().split('\n').find((x) => x.endsWith('.pdf'))
    // keep jobs apart in the checker's output
    const named = path.join(dir, `${tag}_${f}`); execFileSync('mv', [path.join(dir, f), named]); pdfs.push(named)
  }
  await browser.close()
}
process.stdout.write(execFileSync('python3', [path.join(HERE, 'e6-13-labels-check.py'), ...pdfs]).toString().replace(/E6-13/g, 'E6-13L'))
