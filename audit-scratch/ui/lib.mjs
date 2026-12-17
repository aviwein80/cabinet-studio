// Audit Area 6 shared Playwright helpers. Playwright is the pre-installed global one (Apache-2.0); nothing is added to the repo.
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
const require = createRequire(import.meta.url)
export const { chromium } = require('playwright')

export const BASE = process.env.AUDIT_BASE ?? 'http://127.0.0.1:41732/'
export const HERE = path.dirname(new URL(import.meta.url).pathname)
export const SHOTS = path.join(HERE, 'shots')
export const SCRATCH = process.env.AUDIT_SCRATCH ?? '/tmp/claude-0/s/474220892681/scratchpad/ui'
fs.mkdirSync(SHOTS, { recursive: true })
fs.mkdirSync(SCRATCH, { recursive: true })
export const LS_KEY = 'cabinet-studio-data-v1'

export const fixture = (name) => fs.readFileSync(path.join(HERE, 'fixtures', name), 'utf8')

/** Opens the app with `seed` (an AppData JSON string or null for a fresh shop) in localStorage. Seeds once, so reloads keep what the app saved. */
export async function open(seed, { patch } = {}) {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true })
  const page = await ctx.newPage()
  const errors = []
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  let json = seed
  if (json && patch) { const d = JSON.parse(json); patch(d); json = JSON.stringify(d) }
  await page.goto(BASE)
  if (json) { await page.evaluate(([k, v]) => localStorage.setItem(k, v), [LS_KEY, json]); await page.reload() }
  await page.getByText('Cabinet Studio').first().waitFor()
  return { browser, ctx, page, errors }
}

export const results = []
export function check(id, ok, what, extra = '') {
  const line = `${id} ${ok ? 'PASS' : 'FAIL'} ${what}${extra ? ' :: ' + extra : ''}`
  results.push({ id, ok, what, extra })
  console.log(line)
  return ok
}
export const note = (id, what) => console.log(`${id} INFO ${what}`)

export const stored = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), LS_KEY)
/** Waits for the 400 ms debounced save to land. */
export const settle = (page, ms = 700) => page.waitForTimeout(ms)
export const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name) })
export const nav = (page, label) => page.locator('aside nav button', { hasText: label }).click()
export const openJob = async (page, text) => { await nav(page, 'Jobs'); await page.getByText(text, { exact: false }).first().click() }
export const tab = (page, name) => page.getByRole('tab', { name }).click()
export const bodyText = (page) => page.evaluate(() => document.body.innerText)
/** Visible "<number> mm" hits, with a little context. */
export async function mmHits(page) {
  const t = await bodyText(page)
  const out = []
  for (const m of t.matchAll(/[^\n]{0,40}\d\s?mm\b[^\n]{0,20}/g)) out.push(m[0].trim())
  return out
}
/** The input that follows a label text (labels aren't linked to inputs). */
export const field = (page, label, nth = 0) => page.locator(`xpath=//*[self::label or self::span or self::div][normalize-space(text())="${label}"]/following::input[1]`).nth(nth)
