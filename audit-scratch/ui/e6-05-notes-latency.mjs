// E6-05: typing latency in the job Notes box (Cabinets tab), small job vs 45- and 135-cabinet jobs.
// Per key: Event Timing API duration (input delay + handlers + next paint) and long tasks while typing 40 characters.
import { open, fixture, check, note, settle } from './lib.mjs'

async function measure(label, seed, jobText, patch) {
  const { browser, page, errors } = await open(seed, { patch })
  await page.getByText(jobText).first().click()
  await page.waitForTimeout(2500) // first job output
  const box = page.locator('textarea').first()
  await box.click()
  await page.evaluate(() => {
    window.__ev = []; window.__long = []
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === 'keydown' || e.name === 'input' || e.name === 'keypress') window.__ev.push({ n: e.name, d: e.duration, p: e.processingEnd - e.processingStart }) }).observe({ type: 'event', durationThreshold: 16, buffered: false })
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push(e.duration) }).observe({ type: 'longtask' })
  })
  const text = 'Delivery Tuesday; site contact 555-0100. '
  const rt = []
  for (const ch of text) {
    const t0 = Date.now()
    await page.keyboard.type(ch)
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    rt.push(Date.now() - t0)
  }
  await page.waitForTimeout(300)
  const { ev, long } = await page.evaluate(() => ({ ev: window.__ev, long: window.__long }))
  const value = await box.inputValue()
  const med = (a) => a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : 0
  const max = (a) => a.length ? Math.max(...a) : 0
  const proc = ev.filter((e) => e.n === 'input').map((e) => e.p)
  const dur = ev.map((e) => e.d)
  const r = { label, keys: text.length, typedOk: value.endsWith(text), roundTripMedian: med(rt), roundTripMax: max(rt), slowEvents: ev.length, inputHandlerMedian: Math.round(med(proc)), inputHandlerMax: Math.round(max(proc)), eventDurationMax: Math.round(max(dur)), longTasks: long.length, longTaskMax: Math.round(max(long)), longTaskTotal: Math.round(long.reduce((a, b) => a + b, 0)) }
  await settle(page, 900)
  await browser.close()
  return { r, errors }
}

const grow = (times) => (d) => {
  const j = d.jobs[0]
  const base = j.cabinets.slice()
  for (let k = 1; k < times; k++) for (const c of base) j.cabinets.push({ ...JSON.parse(JSON.stringify(c)), id: `${c.id}-x${k}`, number: `${c.number}x${k}` })
}
const many = (n) => (d) => {
  const j = d.jobs[0]
  for (let k = 1; k < n; k++) d.jobs.push({ ...JSON.parse(JSON.stringify(j)), id: `${j.id}-${k}`, number: `J9${String(k).padStart(3, '0')}`, name: `Old job ${k}` })
}
const runs = [
  await measure('8 cabinets (Ortiz kitchen)', fixture('real-in.json'), 'Ortiz kitchen'),
  await measure('45 cabinets', fixture('big-in.json'), 'Big job'),
  await measure('135 cabinets', fixture('big-in.json'), 'Big job', grow(3)),
  await measure('45 cabinets, 60 such jobs in the shop file', fixture('big-in.json'), 'Big job', many(60)),
]
for (const { r } of runs) note('E6-05', JSON.stringify(r))
const [small, big, huge, shop] = runs.map((x) => x.r)
check('E6-05a', runs.every((x) => x.r.typedOk), 'Every typed character lands in Notes (no dropped keys)')
check('E6-05b', big.roundTripMedian <= 50 && big.inputHandlerMax <= 50, 'Notes typing on a 45-cabinet job stays under 50 ms per key', `median key->paint ${big.roundTripMedian} ms (8 cabinets: ${small.roundTripMedian} ms), slowest input handler ${big.inputHandlerMax} ms, long tasks ${big.longTasks} (max ${big.longTaskMax} ms)`)
check('E6-05c', huge.roundTripMedian <= 100 && huge.inputHandlerMax <= 100, 'Notes typing on a 135-cabinet job stays under 100 ms per key', `median key->paint ${huge.roundTripMedian} ms, slowest input handler ${huge.inputHandlerMax} ms, long tasks ${huge.longTasks} (max ${huge.longTaskMax} ms, total ${huge.longTaskTotal} ms)`)
check('E6-05d', shop.roundTripMedian <= 100 && shop.longTaskMax <= 100, 'Notes typing stays under 100 ms per key when the shop file holds 60 jobs of 45 cabinets', `median key->paint ${shop.roundTripMedian} ms (max ${shop.roundTripMax}), slowest input handler ${shop.inputHandlerMax} ms, long tasks ${shop.longTasks} (max ${shop.longTaskMax} ms, total ${shop.longTaskTotal} ms)`)
