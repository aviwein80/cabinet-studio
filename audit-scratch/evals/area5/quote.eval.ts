/** Area 5: quote maths recomputed independently; "price not set"; CSV blocks; areas-and-costs units. */
import Papa from 'papaparse'
import { beforeAll, describe, expect, it } from 'vitest'
import { areasCsv, jobCosts } from '../../../src/core/areas'
import { defaultAppData } from '../../../src/core/defaults'
import { buildFiles } from '../../../src/core/output'
import { runJob } from '../../../src/core/pipeline'
import { bandPriceShown, bandPriceStored, jobQuote, money, quoteCsv, round2, unitPrice } from '../../../src/core/quote'
import { quotePdf } from '../../../src/core/quotePdf'
import { cabinet, job } from '../../../tests/helpers'
import { priced, realJobs, type Case } from './_jobs'

const parse = (csv: string) => Papa.parse<string[]>(csv, { skipEmptyLines: false }).data
const cents = (v: number) => Math.round(v * 100)

let cases: Case[] = []
beforeAll(() => {
  cases = realJobs()
})

describe('Area 5: quote maths', () => {
  it('E5-20 a fully priced quote equals an independent recomputation (real jobs, inch and mm)', () => {
    for (const c of cases) {
      const d = priced(JSON.parse(JSON.stringify(c.data)))
      const j = { ...c.job, quote: { markupPct: 22.5, taxPct: 8.875, lines: [{ id: 'l1', description: 'Install', qty: 6.5, unitPrice: 85, taxable: false }, { id: 'l2', description: 'Delivery', qty: 1, unitPrice: 149.99, taxable: true }] } }
      const out = runJob(j, d)
      const q = jobQuote(j, out, d)
      expect(q.complete, c.name).toBe(true)
      // board: whole sheets at area x price per m2 (20), each sheet rounded to the cent
      let board = 0
      for (const s of out.nest.sheets) board += Math.round(((s.sheetLength * s.sheetWidth) / 1e6) * 20 * 100) / 100
      expect(cents(q.lines[0].amount), `${c.name} board`).toBe(cents(board))
      // edgeband: BOM length shown (0.01 m / 0.1 ft) x price per unit shown
      const inch = d.settings.units === 'in'
      let band = 0
      for (const e of out.edgebands) {
        const qty = inch ? Math.round((e.length / 304.8) * 10) / 10 : Math.round(e.length / 10) / 100
        band += Math.round(qty * (inch ? 0.5 * 0.3048 : 0.5) * 100 + 1e-7) / 100
      }
      expect(cents(q.lines[1].amount), `${c.name} band`).toBe(cents(band))
      const hw = out.hardware.reduce((n, h) => n + Math.round(h.qty * 1.25 * 100 + 1e-7) / 100, 0)
      expect(cents(q.lines[2].amount), `${c.name} hardware`).toBe(cents(hw))
      // labour: placeholder times 60/20/10/15 min at 60 per hour = 1 per minute
      const cabs = j.cabinets.filter((x) => !x.params.panel).reduce((n, x) => n + Math.max(1, x.qty), 0)
      const drawers = out.instances.filter((i) => i.part.key.startsWith('drawer-front-')).length
      const doors = out.instances.filter((i) => i.part.role === 'door').length
      const labour = cabs * 60 + drawers * 20 + doors * 10 + out.nest.sheets.length * 15
      expect(cents(q.lines[3].amount), `${c.name} labour`).toBe(cents(labour))
      const subtotal = round2(board + band + hw + labour)
      expect(cents(q.subtotal)).toBe(cents(subtotal))
      const markup = round2(subtotal * 0.225)
      expect(cents(q.markup)).toBe(cents(markup))
      const manual = round2(6.5 * 85) + 149.99
      expect(cents(q.manual.amount)).toBe(cents(manual))
      // tax on subtotal + markup + the taxable line only; the manual lines are not marked up
      const tax = round2(((subtotal + markup + 149.99) * 8.875) / 100)
      expect(cents(q.tax), `${c.name} tax`).toBe(cents(tax))
      expect(cents(q.total), `${c.name} total`).toBe(cents(subtotal + markup + manual + tax))
      // every line is the sum of its items as printed
      for (const l of q.lines) expect(cents(l.amount)).toBe(l.items.reduce((n, i) => n + cents(i.amount!), 0))
    }
  })

  it('E5-21 "price not set" is never $0: unpriced items are left out, the total says incomplete, and nothing priced shows no amounts', () => {
    const c = cases[1]
    const q0 = jobQuote(c.job, c.out, c.data)
    expect(q0.complete).toBe(false)
    expect(q0.lines.every((l) => l.items.every((i) => i.amount === null && i.price === null))).toBe(true)
    const rows0 = parse(quoteCsv(q0))
    const total0 = rows0.find((r) => r[0] === 'Total')!
    expect(total0[6]).toBe('')
    expect(total0[7]).toMatch(/incomplete/)
    expect(quoteCsv(q0)).not.toMatch(/,0\.00,/)
    // one material priced: an amount, still incomplete
    const d = JSON.parse(JSON.stringify(c.data)) as typeof c.data
    d.library.materials.find((m) => m.code === 'PB18-WHT')!.cost = { by: 'area', price: 10 }
    const q1 = jobQuote(c.job, runJob(c.job, d), d)
    expect(q1.complete).toBe(false)
    expect(q1.total).toBeGreaterThan(0)
    const rows1 = parse(quoteCsv(q1))
    expect(rows1.find((r) => r[0] === 'Total')![7]).toMatch(/incomplete: \d+ prices not set/)
    expect(rows1.find((r) => r[0] === 'Line total' && r[1] === 'Board')![7]).toMatch(/price not set for \d of \d items/)
    // costing by weight without a density is "not set", not 0
    d.library.materials.find((m) => m.code === 'PB18-WHT')!.cost = { by: 'weight', price: 2 }
    const q2 = jobQuote(c.job, runJob(c.job, d), d)
    expect(q2.lines[0].items.find((i) => i.code === 'PB18-WHT')!.amount).toBeNull()
    expect(q2.unpriced.some((u) => /density/.test(u.label))).toBe(true)
  })

  it('E5-22 a price of 0 typed on purpose is a price (free item), and the quote can be complete', () => {
    const d = priced(defaultAppData())
    for (const h of d.library.hardware) h.price = 0
    const j = job([cabinet('tpl-base-2door')])
    const q = jobQuote(j, runJob(j, d), d)
    expect(q.complete).toBe(true)
    expect(q.lines[2].amount).toBe(0)
  })

  it('E5-23 edgeband priced per foot in an inch shop: the price typed comes back the same and the amount is qty x price', () => {
    for (const typed of [0.1, 0.35, 0.035, 1.2, 12.99]) {
      const stored = bandPriceStored(typed, 'in')!
      expect(bandPriceShown(stored, 'in')!).toBeCloseTo(typed, 10)
      expect(unitPrice(bandPriceShown(stored, 'in')!)).toBe(typed < 1 && Math.round(typed * 100) !== typed * 100 ? String(typed) : typed.toFixed(2))
    }
    const c = cases[1]
    const d = JSON.parse(JSON.stringify(c.data)) as typeof c.data
    for (const e of d.library.edgebands) e.price = bandPriceStored(0.35, 'in')
    const out = runJob(c.job, d)
    const q = jobQuote(c.job, out, d)
    for (const i of q.lines[1].items) expect(cents(i.amount!), i.code).toBe(Math.round(i.qty * 0.35 * 100))
  })

  it('E5-24 labour: the amount printed equals quantity x the price each printed (a customer can check the arithmetic)', () => {
    const d = priced(defaultAppData())
    d.settings.pricing = { shopRate: 52 }
    const c = cases[1]
    const dd = { ...c.data, settings: { ...c.data.settings, pricing: d.settings.pricing }, library: priced(JSON.parse(JSON.stringify(c.data))).library }
    const q = jobQuote(c.job, runJob(c.job, dd), dd)
    const bad = q.lines[3].items.filter((i) => cents(i.amount!) !== Math.round(i.qty * Number(unitPrice(i.price!)) * 100)).map((i) => `${i.name}: ${i.qty} x ${unitPrice(i.price!)} printed as ${i.amount!.toFixed(2)}`)
    expect(bad).toEqual([])
  })

  it('E5-25 hand-typed "Other" lines (Library-1 re-check): unpriced is not 0, no markup, tax only when taxable, discount lines', () => {
    const d = priced(defaultAppData())
    const base = job([cabinet('tpl-base-2door')])
    const out = runJob(base, d)
    const q0 = jobQuote({ ...base, quote: { markupPct: 10, taxPct: 10 } }, out, d)
    const lines = [
      { id: 'a', description: 'Install', qty: 2, unitPrice: 100, taxable: true },
      { id: 'b', description: 'Delivery', qty: 1, taxable: true }, // price not typed yet
      { id: 'c', description: '  ', qty: 3, unitPrice: 10, taxable: false },
    ]
    const q = jobQuote({ ...base, quote: { markupPct: 10, taxPct: 10, lines } }, out, d)
    expect(q.markup).toBe(q0.markup) // not marked up
    expect(q.manual.amount).toBe(230)
    expect(q.manual.unpriced).toBe(1)
    expect(q.complete).toBe(false)
    expect(cents(q.tax)).toBe(cents(round2((q0.subtotal + q0.markup + 200) * 0.1)))
    expect(cents(q.total)).toBe(cents(q0.subtotal + q0.markup + 230 + q.tax))
    expect(q.manual.items[2].name).toBe('Line 3')
    // a discount (negative price) lowers the total and, when taxable, the tax
    const qd = jobQuote({ ...base, quote: { markupPct: 10, taxPct: 10, lines: [{ id: 'd', description: 'Discount', qty: 1, unitPrice: -50, taxable: true }] } }, out, d)
    expect(cents(qd.total)).toBe(cents(q0.total - 50 - 5))
    const rows = parse(quoteCsv(q))
    for (const r of rows.filter((x) => x.length > 1)) expect(r.length).toBe(8)
    expect(rows.find((r) => r[0] === 'Other' && r[2] === 'Delivery')![7]).toBe('price not set')
    expect(rows.find((r) => r[0] === 'Other' && r[2] === 'Line 3')![7]).toBe('no tax')
  })

  it('E5-26 corrupt quote numbers (NaN / text markup or tax, NaN or huge quantity) never give a NaN total', () => {
    const d = priced(defaultAppData())
    const base = job([cabinet('tpl-base-2door')])
    const out = runJob(base, d)
    const bad: unknown[] = [Number.NaN, 'ten', null, Number.POSITIVE_INFINITY]
    for (const v of bad) {
      const q = jobQuote({ ...base, quote: { markupPct: v as number, taxPct: v as number, lines: [{ id: 'a', description: 'x', qty: Number.NaN, unitPrice: 5, taxable: true }] } }, out, d)
      expect(Number.isFinite(q.total), `markup/tax ${String(v)} -> total ${q.total}`).toBe(true)
      expect(quoteCsv(q)).not.toMatch(/NaN|Infinity/)
    }
  })

  it('E5-27 money and unit prices: thousands, negatives, half cents', () => {
    expect(money(1234567.891)).toBe('$1,234,567.89')
    expect(money(-12.5, '€')).toBe('-€12.50')
    expect(money(0)).toBe('$0.00')
    expect(round2(1.005)).toBe(1.01)
    expect(round2(2.675)).toBe(2.68)
    expect(round2(-1.005)).toBe(-1.01)
    expect(unitPrice(8.666666)).toBe('8.67')
    expect(unitPrice(0.035)).toBe('0.035')
    expect(unitPrice(0.5)).toBe('0.50')
    // a rounded negative zero must not print as "-$0.00"
    expect(money(round2(-0.001))).toBe('$0.00')
  })

  it('E5-28 cabinets made more than once and panels: labour counts follow the copies; fillers and end panels are not "cabinets"', () => {
    const c = cases.find((x) => x.name.startsWith('Brooks'))!
    const d = priced(JSON.parse(JSON.stringify(c.data)))
    const q = jobQuote(c.job, c.out, d)
    expect(q.labour.counts.cabinet).toBe(3) // three pantries; two end panels and two fillers are not counted
    const two = cabinet('tpl-base-drawers')
    two.qty = 2
    const j = job([two])
    const o = runJob(j, d)
    const qq = jobQuote(j, o, d)
    expect(qq.labour.counts.cabinet).toBe(2)
    expect(qq.labour.counts.drawer).toBe(o.instances.filter((i) => i.part.key.startsWith('drawer-front-')).length)
    expect(qq.labour.counts.drawer % 2).toBe(0)
  })
})

describe('Area 5: quote and areas files', () => {
  it('E5-29 areas-and-costs CSV in an inch shop is in ft2 with matching values (known item re-check); m2 in a mm shop', () => {
    for (const c of cases) {
      const f = buildFiles(['areas-csv'], c.job, c.data, c.out)[0].data as string
      const rows = parse(f)
      const inch = c.data.settings.units === 'in'
      expect(rows[0].join(','), c.name).toContain(inch ? 'Area ft2' : 'Area m2')
      expect(rows[0].join(',')).not.toContain(inch ? 'm2' : 'ft2')
      const sheet = rows.find((r) => r[0] === 'Sheet')!
      const s = c.out.nest.sheets.find((x) => String(x.index) === sheet[1])!
      const want = (s.sheetLength * s.sheetWidth) / (inch ? 304.8 * 304.8 : 1e6)
      expect(Number(sheet[3]), c.name).toBeCloseTo(want, 3)
      // sheet = parts + remnants + scrap on every sheet row
      for (const r of rows.filter((x) => x[0] === 'Sheet')) expect(Number(r[4]) + Number(r[5]) + Number(r[6])).toBeCloseTo(Number(r[3]), 2)
      // 12 columns on every row of the areas block
      const end = rows.findIndex((r) => r[0] === 'Total')
      for (const r of rows.slice(0, end + 1)) expect(r.length, `${c.name}: ${r.join('|')}`).toBe(12)
    }
  })

  it('E5-30 areas-and-costs CSV: a material code with a comma keeps 12 columns', () => {
    const d = priced(defaultAppData())
    d.library.materials[0].code = 'PB18,WHT'
    const j = job([cabinet('tpl-base-2door')])
    const out = runJob(j, d)
    const rows = parse(areasCsv(jobCosts(out.nest, out.instances, d.library), out.instances, d.library, '$', 'mm')).filter((r) => r.length > 1)
    expect(rows.filter((r) => r.length !== 12).map((r) => r.join('|'))).toEqual([])
  })

  it('E5-31 areas-and-costs: the sheet costs add up to the quote board line (same sheets, same prices)', () => {
    for (const c of cases) {
      const d = priced(JSON.parse(JSON.stringify(c.data)))
      const out = runJob(c.job, d)
      const costs = jobCosts(out.nest, out.instances, d.library)
      const q = jobQuote(c.job, out, d)
      expect(Math.abs(costs.total.sheetCost - q.lines[0].amount), c.name).toBeLessThan(0.01 * out.nest.sheets.length + 0.005)
      // parts + remnants + scrap = sheets, in money too
      expect(costs.total.partsCost + costs.total.remnantValue + costs.total.scrapCost).toBeCloseTo(costs.total.sheetCost, 6)
    }
  })

  it('E5-32 quote PDF generates for every real job (priced, unpriced, 60 hand-typed lines, hostile text) and is deterministic', () => {
    for (const c of cases) {
      for (const d of [c.data, priced(JSON.parse(JSON.stringify(c.data)))]) {
        const lines = Array.from({ length: 60 }, (_, k) => ({ id: `l${k}`, description: k === 3 ? 'A very long description of an installation line that goes on and on, far past the width of the item column of the quote' : `Line "${k}" <b>&amp;</b> é`, qty: k, ...(k % 7 ? { unitPrice: k * 1.11 } : {}), taxable: k % 2 === 0 }))
        const j = { ...c.job, quote: { markupPct: 15, taxPct: 7, lines } }
        const out = runJob(j, d)
        const a = quotePdf(j, jobQuote(j, out, d), 'Shop "Name" & Sons')
        const b = quotePdf(j, jobQuote(j, out, d), 'Shop "Name" & Sons')
        expect(new TextDecoder('latin1').decode(a.slice(0, 5))).toBe('%PDF-')
        expect(a.length).toBeGreaterThan(1500)
        expect(Buffer.from(a).equals(Buffer.from(b)), `${c.name} deterministic`).toBe(true)
        const pages = (new TextDecoder('latin1').decode(a).match(/\/Type \/Page\b/g) ?? []).length
        expect(pages).toBeGreaterThanOrEqual(2)
      }
    }
  })
})
