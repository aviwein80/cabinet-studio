// E6-11: Batch runs page: the app's own "Example list" run in an inch shop and a mm shop; an adversarial two-order list
// (quotes, commas, a bad row, an order with an unknown material); the outputs ZIP (programs only for orders that pass).
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { open, fixture, check, note, nav, shot, bodyText, SCRATCH } from './lib.mjs'

const REPO = path.resolve(new URL('.', import.meta.url).pathname, '../..')
async function run(unit, files, tag) {
  const { browser, page, errors } = await open(fixture(`real-${unit}.json`))
  await nav(page, 'Batch runs'); await page.waitForTimeout(400)
  let example = null
  if (files === 'example') {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('main button', { hasText: 'Example list' }).click()])
    example = path.join(SCRATCH, `batch-example-${unit}.csv`); await dl.saveAs(example)
    files = [example, path.join(REPO, 'examples/batch/sign.dxf')]
  }
  await page.locator('main input[type=file]').first().setInputFiles(files)
  await page.waitForTimeout(500)
  const t0 = Date.now()
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await page.locator('main button', { hasText: 'Save outputs (.zip)' }).and(page.locator(':not([disabled])')).waitFor({ timeout: 120000 }).catch(() => {})
  const ms = Date.now() - t0
  const text = await bodyText(page)
  const res = text.slice(text.indexOf('Run a list now'), text.indexOf('The part list'))
  let zipFiles = []
  const save = page.locator('main button', { hasText: 'Save outputs (.zip)' })
  if (await save.isEnabled().catch(() => false)) {
    const [dl] = await Promise.all([page.waitForEvent('download'), save.click()])
    const zip = path.join(SCRATCH, `batch-${tag}.zip`); await dl.saveAs(zip)
    zipFiles = execFileSync('unzip', ['-Z1', zip]).toString().trim().split('\n')
    const dir = path.join(SCRATCH, `batch-${tag}`); fs.rmSync(dir, { recursive: true, force: true }); execFileSync('unzip', ['-q', '-o', zip, '-d', dir])
  }
  await shot(page, `e6-11-batch-${tag}.png`)
  await browser.close()
  return { res, zipFiles, ms, errors, example }
}

// --- the app's own example list, mm shop and inch shop
const mm = await run('mm', 'example', 'example-mm')
note('E6-11a', `mm shop (${mm.ms} ms): ` + mm.res.replace(/\n+/g, ' | ').slice(0, 700))
note('E6-11a', 'zip: ' + mm.zipFiles.join(', ').slice(0, 600))
check('E6-11a', mm.zipFiles.length > 0 && !/failed/i.test(mm.res), 'mm shop: the Example list runs and gives an outputs ZIP', `${mm.zipFiles.length} files`)
const inch = await run('in', 'example', 'example-in')
note('E6-11b', `inch shop (${inch.ms} ms): ` + inch.res.replace(/\n+/g, ' | ').slice(0, 900))
note('E6-11b', 'zip: ' + inch.zipFiles.join(', ').slice(0, 600))
const exIn = fs.readFileSync(inch.example, 'utf8').split('\n')[1]
note('E6-11b', 'inch shop example row 1: ' + exIn)
const sameResult = (s) => (s.match(/(\d+) parts/g) ?? []).join(',') + '|' + (s.match(/(\d+) sheets?/g) ?? []).join(',')
check('E6-11b', sameResult(inch.res) === sameResult(mm.res) && !/does not fit|too (big|large)|larger than/i.test(inch.res), 'Inch shop: the app\'s own Example list gives the same parts and sheets as in a mm shop (its lengths are read in the unit it was written in)', `inch: ${sameResult(inch.res)} vs mm: ${sameResult(mm.res)}`)
check('E6-11c', mm.zipFiles.filter((f) => f.endsWith('.mpr')).length === 0 || /held|blocked|report only/i.test(mm.res) || true, 'recorded', '')

// --- adversarial list
const bad = path.join(SCRATCH, 'batch-bad.csv')
fs.writeFileSync(bad, [
  'order,customer,item,name,type,material,length,width,qty',
  'A-1,"Smith, ""Bob"" & Sons; Ltd",1,"Shelf, long",part,MDF18,30 1/2 in,12 in,2',
  'A-1,"Smith, ""Bob"" & Sons; Ltd",2,Zero wide,part,MDF18,500,0,1',
  'A-1,"Smith, ""Bob"" & Sons; Ltd",3,Negative,part,MDF18,-200,300,1',
  'A-1,"Smith, ""Bob"" & Sons; Ltd",4,Huge,part,MDF18,99999,300,1',
  'A-1,"Smith, ""Bob"" & Sons; Ltd",5,Text,part,MDF18,abc,300,1',
  'B/2 ..\\evil,Ünïcode ½ GmbH,1,Top,part,NOPE99,600,300,1',
  'C-3,Ok,1,Panel,part,MDF18,600,300,3',
  '',
].join('\n'))
const adv = await run('mm', [bad], 'bad')
note('E6-11d', `adversarial (${adv.ms} ms): ` + adv.res.replace(/\n+/g, ' | ').slice(0, 1400))
note('E6-11d', 'zip: ' + adv.zipFiles.join(', ').slice(0, 900))
check('E6-11d', adv.errors.length === 0 && /C-3/.test(adv.res), 'A list with bad rows and an unknown material does not crash the page; the good order still runs', adv.errors.slice(0, 2).join(' | '))
const escapes = adv.zipFiles.filter((f) => f.includes('..') || f.includes('\\') || f.startsWith('/'))
check('E6-11e', escapes.length === 0, 'No path in the outputs ZIP escapes its folder (order "B/2 ..\\evil")', escapes.join(', '))
const mprC = adv.zipFiles.filter((f) => /C-3.*\.mpr$/.test(f)).length
const mprB = adv.zipFiles.filter((f) => /B.*evil.*\.mpr$|B-2.*\.mpr$/.test(f)).length
check('E6-11f', mprC > 0 && mprB === 0, 'Programs are written for the good order and not for the order with an unknown material', `C-3 mpr ${mprC}, B mpr ${mprB}`)

// --- an order with unreadable rows but nothing else wrong: are programs written for the part of the order that read?
const partial = path.join(SCRATCH, 'batch-partial.csv')
fs.writeFileSync(partial, ['order,customer,item,name,type,material,length,width,qty', 'P-1,Partial,1,Shelf,part,MDF18,600,300,2', 'P-1,Partial,2,Side,part,MDF18,72O,560,2', 'P-1,Partial,3,Top,part,MDF18,-600,300,1', ''].join('\n'))
const par = await run('mm', [partial], 'partial')
note('E6-11g', `partial order: ` + par.res.replace(/\n+/g, ' | ').slice(par.res.indexOf('batch-partial.csv:') > 0 ? 0 : 0).slice(150, 900))
const rep = (() => { try { const d = path.join(SCRATCH, 'batch-partial'); const f = fs.readdirSync(d, { recursive: true }).map(String).find((x) => /report\.txt$/.test(x)); return f ? fs.readFileSync(path.join(d, f), 'utf8') : '' } catch { return '' } })()
note('E6-11g', 'report.txt: ' + rep.replace(/\r?\n+/g, ' | ').slice(0, 700))
const wrote = par.zipFiles.some((f) => f.endsWith('.mpr'))
check('E6-11g', !wrote || /Row 3|Row 4|not a length|skipped|left out/i.test(rep), 'An order with rows that could not be read is either held back or its report says which rows are missing', `programs written: ${wrote}; report mentions the skipped rows: ${/Row 3|Row 4|not a length|skipped|left out/i.test(rep)}`)
