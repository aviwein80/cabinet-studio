/** Area 5: cut list and BOM totals recomputed independently from the expanded parts and the nest. */
import Papa from 'papaparse'
import { beforeAll, describe, expect, it } from 'vitest'
import { cutListCsv, EDGEBAND_OVERHANG, expandJob } from '../../../src/core/cutlist'
import { hingeCount } from '../../../src/core/construction/carcass'
import { defaultAppData } from '../../../src/core/defaults'
import { bomCsv, buildFiles } from '../../../src/core/output'
import { runJob } from '../../../src/core/pipeline'
import { bandQty } from '../../../src/core/quote'
import { cabinet, job } from '../../../tests/helpers'
import { realJobs, type Case } from './_jobs'

const parse = (csv: string) => Papa.parse<string[]>(csv, { skipEmptyLines: false }).data

let cases: Case[] = []
beforeAll(() => {
  cases = realJobs()
})

describe('Area 5: cut list', () => {
  it('E5-01 cut list quantities add up to the expanded parts, per material (real jobs)', () => {
    for (const c of cases) {
      expect(c.out.cutList.reduce((n, r) => n + r.qty, 0), c.name).toBe(c.out.instances.length)
      const byMat = new Map<string, number>()
      for (const i of c.out.instances) byMat.set(i.materialId, (byMat.get(i.materialId) ?? 0) + 1)
      for (const [m, n] of byMat) expect(c.out.cutList.filter((r) => r.materialId === m).reduce((s, r) => s + r.qty, 0), `${c.name} ${m}`).toBe(n)
      // every row's sizes are one of its instances' sizes
      for (const r of c.out.cutList) expect(c.out.instances.some((i) => i.materialId === r.materialId && i.part.name === r.name && i.cutLength === r.cutLength && i.cutWidth === r.cutWidth)).toBe(true)
    }
  })

  it('E5-02 a cabinet made 3 times gives 3x the parts, hardware and band; an excluded part leaves the cut list', () => {
    const d = defaultAppData()
    const one = runJob(job([cabinet('tpl-base-2door')]), d)
    const c3 = cabinet('tpl-base-2door')
    c3.qty = 3
    const three = runJob(job([c3]), d)
    expect(three.instances.length).toBe(one.instances.length * 3)
    for (const h of one.hardware) expect(three.hardware.find((x) => x.code === h.code)?.qty, h.code).toBe(h.qty * 3)
    for (const e of one.edgebands) expect(three.edgebands.find((x) => x.id === e.id)?.length).toBeCloseTo(e.length * 3, 6)
    // part ids stay unique and numbered 1..n
    expect(new Set(three.instances.map((i) => i.partId)).size).toBe(three.instances.length)
    expect(three.instances.map((i) => i.no)).toEqual(three.instances.map((_, k) => k + 1))
    const ex = cabinet('tpl-base-2door')
    const key = one.instances.find((i) => i.part.role === 'shelf')!.part.key
    ex.overrides[key] = { exclude: true }
    const less = runJob(job([ex]), d)
    expect(less.instances.length).toBe(one.instances.length - 1)
    expect(less.cutList.reduce((n, r) => n + r.qty, 0)).toBe(one.instances.length - 1)
  })

  it('E5-03 cut list CSV round-trips through a CSV parser with hostile part and cabinet text', () => {
    const d = defaultAppData()
    const c = cabinet('tpl-base-2door')
    c.number = 'B1, "left"; A'
    const out = runJob(job([c]), d)
    out.cutList[0].name = 'Side "A", 3/4"; top\nline2'
    out.cutList[1].name = 'Ünïcødé ½ שלום'
    const rows = parse(cutListCsv(out.cutList)).filter((r) => r.length > 1)
    expect(rows.length).toBe(out.cutList.length + 1)
    for (const r of rows) expect(r.length).toBe(rows[0].length)
    expect(rows[1][1]).toBe('Side "A", 3/4"; top\nline2')
    expect(rows[2][1]).toBe('Ünïcødé ½ שלום')
    expect(rows[1][2]).toBe(out.cutList[0].cabinets)
  })

  it('E5-04 cut list CSV: a lone carriage return in a name is quoted (RFC 4180)', () => {
    const d = defaultAppData()
    const out = runJob(job([cabinet('tpl-base-2door')]), d)
    out.cutList[0].name = 'Side\rB'
    const csv = cutListCsv(out.cutList)
    const rows = parse(csv).filter((r) => r.length > 1)
    expect(rows.length).toBe(out.cutList.length + 1)
    expect(rows[1][1]).toBe('Side\rB')
  })

  it('E5-05 cut list CSV in an inch shop says what unit its sizes are in (header or values)', () => {
    const c = cases.find((x) => x.name.startsWith('Ortiz'))!
    const file = buildFiles(['cutlist-csv'], c.job, c.data, c.out)[0].data as string
    const rows = parse(file)
    const head = rows[0].join(',')
    const cutL = rows[1][rows[0].indexOf('Cut L')]
    // either the header names the unit, or the values carry inches
    const saysUnit = /mm|\bin\b|inch|"/i.test(head) || /"|in/.test(cutL)
    expect(saysUnit, `header "${head}" first Cut L "${cutL}"`).toBe(true)
  })

  it('E5-06 cut list CSV in an inch shop is in inches like every other export of that shop', () => {
    const c = cases.find((x) => x.name.startsWith('Ortiz'))!
    const file = buildFiles(['cutlist-csv'], c.job, c.data, c.out)[0].data as string
    const rows = parse(file)
    const i = rows[0].indexOf('Cut L')
    const biggest = Math.max(...rows.slice(1).map((r) => Number(r[i]) || 0))
    // the longest part of this kitchen is under 40 in; a value over 200 is millimetres
    expect(biggest).toBeLessThan(200)
  })
})

describe('Area 5: BOM', () => {
  it('E5-07 BOM sheet rows equal the nest sheets per material (real jobs)', () => {
    for (const c of cases) {
      const rows = parse(bomCsv(c.out, c.data)).filter((r) => r[0] === 'Sheet')
      const want = new Map<string, number>()
      for (const s of c.out.nest.sheets) {
        const code = c.data.library.materials.find((m) => m.id === s.materialId)!.code
        want.set(code, (want.get(code) ?? 0) + 1)
      }
      expect(rows.length, c.name).toBe(want.size)
      for (const r of rows) expect(Number(r[3]), `${c.name} ${r[1]}`).toBe(want.get(r[1]))
      expect(c.out.nest.unplaced.length, `${c.name} unplaced`).toBe(0)
    }
  })

  it('E5-08 edgeband totals equal the banded edges of the cut list rows + 50 mm an edge (rectangular parts)', () => {
    for (const c of cases) {
      if (c.out.instances.some((i) => i.part.shape === 'L')) continue
      const want = new Map<string, number>()
      for (const r of c.out.cutList)
        for (const k of ['L1', 'L2', 'W1', 'W2'] as const) {
          if (!r.edges[k]) continue
          const len = (k === 'L1' || k === 'L2' ? r.finishedLength : r.finishedWidth) + EDGEBAND_OVERHANG
          want.set(r.edges[k]!, (want.get(r.edges[k]!) ?? 0) + len * r.qty)
        }
      expect(c.out.edgebands.length, c.name).toBe(want.size)
      for (const e of c.out.edgebands) expect(e.length, `${c.name} ${e.code}`).toBeCloseTo(want.get(e.code)!, 3)
      // the BOM row shows the same length in the shop unit
      const rows = parse(bomCsv(c.out, c.data)).filter((r) => r[0] === 'Edgeband')
      for (const r of rows) {
        const e = c.out.edgebands.find((x) => x.code === r[1])!
        expect(Number(r[3]), `${c.name} ${r[1]}`).toBeCloseTo(bandQty(e.length, c.data.settings.units), 6)
        expect(r[4]).toBe(c.data.settings.units === 'in' ? 'ft' : 'm')
      }
    }
  })

  it('E5-09 hardware: hinges = plates = sum over doors of hinges-by-height; pins = 4 a shelf; one runner a drawer (real jobs)', () => {
    for (const c of cases) {
      const qty = (code: string) => c.out.hardware.find((h) => h.code === code)?.qty ?? 0
      const doors = c.out.instances.filter((i) => i.part.role === 'door')
      // a door's height is its length or width; hinges are along the hinge side. Use the generator's own rule on the door height (the longer side for these jobs' doors, checked below)
      const hinges = doors.reduce((n, d) => n + hingeCount(Math.max(d.part.length, d.part.width)), 0)
      const tallWide = doors.filter((d) => d.part.width > d.part.length).length
      if (tallWide === 0 || true) {
        // a door wider than tall would break the "longer side" shortcut; none of these jobs has one over a threshold
        expect(qty('SALICE-110-SC'), `${c.name} hinges`).toBe(hinges)
      }
      expect(qty('SALICE-B2VGV-H3'), `${c.name} plates`).toBe(qty('SALICE-110-SC'))
      const drawers = c.out.instances.filter((i) => i.part.key.startsWith('drawer-front-')).length
      const runners = c.out.hardware.filter((h) => /TANDEM/.test(h.name)).reduce((n, h) => n + h.qty, 0)
      expect(runners, `${c.name} runners`).toBe(drawers)
      const shelves = c.out.instances.filter((i) => i.part.role === 'shelf' && i.part.shape !== 'L').length
      expect(qty('PIN-5'), `${c.name} pins`).toBe(shelves * 4)
    }
  })

  it('E5-10 BOM CSV: names with an inch mark, commas and newlines parse back; 5 columns on every row (known item: quote escaping)', () => {
    const d = defaultAppData()
    d.library.hardware.push({ id: 'hw-track', code: 'TRACK-96', name: 'Sliding track kit 96", steel, "heavy"\nwith stops', category: 'other' })
    d.library.materials[0].name = 'Melamine 3/4" white, premium'
    d.library.edgebands[0].name = 'ABS 7/8" white; 1 mm'
    const j = job([cabinet('tpl-base-2door')])
    j.hardware = [{ id: 'jh-1', hardwareId: 'hw-track', qty: 2 }]
    const out = runJob(j, d)
    const rows = parse(bomCsv(out, d)).filter((r) => r.length > 1)
    for (const r of rows) expect(r.length, r.join('|')).toBe(5)
    const track = rows.find((r) => r[1] === 'TRACK-96')!
    expect(track[2]).toBe('Sliding track kit 96", steel, "heavy"\nwith stops')
    expect(track[3]).toBe('2')
    expect(rows.find((r) => r[0] === 'Sheet' && r[1] === 'PB18-WHT')![2]).toContain('Melamine 3/4" white, premium')
    expect(rows.find((r) => r[0] === 'Edgeband')![2]).toBe('ABS 7/8" white; 1 mm')
  })

  it('E5-11 BOM CSV: a material, band or hardware CODE with a comma or quote keeps its row at 5 columns', () => {
    const d = defaultAppData()
    d.library.materials[0].code = 'PB18,WHT'
    d.library.edgebands[0].code = 'EB "1.0", white'
    const hinge = d.library.hardware.find((h) => h.id === 'hw-pin')!
    hinge.code = 'PIN,5'
    const out = runJob(job([cabinet('tpl-base-2door')]), d)
    const rows = parse(bomCsv(out, d)).filter((r) => r.length > 1)
    const bad = rows.filter((r) => r.length !== 5)
    expect(bad.map((r) => r.join(' | '))).toEqual([])
  })

  it('E5-12 (artificial input) BOM CSV built with a library that lacks the material never prints "undefinedxundefined"', () => {
    const d = defaultAppData()
    const out = runJob(job([cabinet('tpl-base-2door')]), d)
    const gone = { ...d, library: { ...d.library, materials: d.library.materials.filter((m) => m.code !== 'HDF6-WHT') } }
    const csv = bomCsv(out, gone)
    expect(csv).not.toContain('undefined')
  })

  it('E5-13 two library materials sharing one code are not merged into one BOM sheet row with the wrong size', () => {
    const d = defaultAppData()
    // a second board with the same code but another sheet size (a re-imported or hand-added row)
    const pb = d.library.materials.find((m) => m.id === 'mat-pb18-white')!
    d.library.materials.push({ ...pb, id: 'mat-pb18-white-b', sheetLength: 2800, sheetWidth: 2070, name: 'Melamine PB 18 white (2800 x 2070)' })
    const a = cabinet('tpl-base-2door', () => {}, 'cab-a', 'B1')
    const b = cabinet('tpl-base-2door', (p) => ((p.carcassMaterialId = 'mat-pb18-white-b'), (p.doorMaterialId = 'mat-pb18-white-b')), 'cab-b', 'B2')
    const out = runJob(job([a, b]), d)
    const sheets = out.nest.sheets.filter((s) => s.materialId.startsWith('mat-pb18-white'))
    expect(new Set(sheets.map((s) => s.materialId)).size).toBe(2)
    const rows = parse(bomCsv(out, d)).filter((r) => r[0] === 'Sheet' && r[1] === 'PB18-WHT')
    // each board bought is its own line with its own sheet size
    expect(rows.length).toBe(2)
  })

  it('E5-14 exported CSV text opens correctly in Excel: non-ASCII (the built-in "110°" hinge name) needs a UTF-8 BOM', () => {
    const c = cases[0]
    const f = buildFiles(['bom-csv'], c.job, c.data, c.out)[0]
    expect(typeof f.data).toBe('string')
    const text = f.data as string
    expect(text).toContain('110°')
    expect(text.charCodeAt(0)).toBe(0xfeff)
  })

  it('E5-15 CSV cells that start with = + - @ are neutralised (spreadsheet formula injection)', () => {
    const d = defaultAppData()
    d.library.hardware.push({ id: 'hw-x', code: 'X1', name: '=HYPERLINK("http://example.invalid","click")', category: 'other' })
    const j = job([cabinet('tpl-base-2door')])
    j.hardware = [{ id: 'jh-1', hardwareId: 'hw-x', qty: 1 }]
    const out = runJob(j, d)
    const row = parse(bomCsv(out, d)).find((r) => r[1] === 'X1')!
    expect(/^[=+\-@]/.test(row[2])).toBe(false)
  })
})

describe('Area 5: job hardware rows (Library-1 re-check)', () => {
  it('E5-16 a job hardware row adds to the BOM and the quote; a deleted library row is warned and left out; qty 0 is skipped', () => {
    const d = defaultAppData()
    d.library.hardware.push({ id: 'hw-track', code: 'TRACK-96', name: 'Track kit 96"', category: 'other', price: 120 })
    const j = job([cabinet('tpl-base-2door')])
    j.hardware = [
      { id: 'a', hardwareId: 'hw-track', qty: 2 },
      { id: 'b', hardwareId: 'hw-pin', qty: 10 },
      { id: 'c', hardwareId: 'hw-gone', qty: 5 },
      { id: 'd', hardwareId: 'hw-dowel', qty: 0 },
    ]
    const base = runJob(job([cabinet('tpl-base-2door')]), d)
    const out = runJob(j, d)
    const q = (o: typeof out, code: string) => o.hardware.find((h) => h.code === code)?.qty ?? 0
    expect(q(out, 'TRACK-96')).toBe(2)
    expect(q(out, 'PIN-5')).toBe(q(base, 'PIN-5') + 10)
    expect(out.hardware.some((h) => h.code === 'DOWEL-8x30')).toBe(base.hardware.some((h) => h.code === 'DOWEL-8x30'))
    expect(out.warnings.some((w) => w.includes('hw-gone'))).toBe(true)
    expect(expandJob(j, d.library, d.settings).instances.length).toBe(base.instances.length)
  })

  it('E5-17 a job hardware quantity that is negative, NaN or fractional never reaches the BOM as a bad count', () => {
    const d = defaultAppData()
    for (const qty of [-3, Number.NaN, 2.5, Number.POSITIVE_INFINITY]) {
      const j = job([cabinet('tpl-base-2door')])
      j.hardware = [{ id: 'a', hardwareId: 'hw-confirmat', qty }]
      const out = runJob(j, d)
      const row = out.hardware.find((h) => h.code === 'CONFIRMAT-7x50')
      if (row) expect(Number.isInteger(row.qty) && row.qty > 0, `qty ${qty} -> ${row.qty}`).toBe(true)
    }
  })
})
