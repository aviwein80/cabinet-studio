import { open, fixture, shot, nav, bodyText, SCRATCH } from './lib.mjs'
import fs from 'node:fs'
const { browser, page, errors } = await open(fixture('real-in.json'))
const dump = async (name) => { await page.screenshot({ path: `${SCRATCH}/recon-${name}.png` }); fs.writeFileSync(`${SCRATCH}/recon-${name}.txt`, await bodyText(page)) }
await dump('jobs')
await page.getByText('Ortiz kitchen').first().click()
await page.waitForTimeout(500)
await dump('job-cabinets')
const tabs = await page.getByRole('tab').allInnerTexts()
console.log('tabs', tabs)
for (const t of tabs) { await page.getByRole('tab', { name: t }).first().click(); await page.waitForTimeout(1500); await dump('job-' + t.toLowerCase().replace(/\W+/g, '-')) }
for (const n of ['Custom parts', 'Library', 'Batch runs', 'Machine & tools', 'Settings']) { await nav(page, n); await page.waitForTimeout(800); await dump('nav-' + n.toLowerCase().replace(/\W+/g, '-')) }
console.log('errors', errors)
await browser.close()
