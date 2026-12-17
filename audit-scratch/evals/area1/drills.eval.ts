/**
 * Area 1: drill matching (Polish-1 re-check): tolerance, the diameter written, the 6 mm drill.
 */
import { describe, expect, it } from 'vitest'
import { PLACEHOLDER_MACHINE } from '../../../src/core/defaults'
import { drillFits, findDrill } from '../../../src/core/machining'
import { field, parseMpr } from '../../../src/core/mpr/parser'
import { normalizeData } from '../../../src/core/normalize'
import { mprFiles, runJob } from '../../../src/core/pipeline'
import type { AppData, DrillOp, Job } from '../../../src/core/types'
import { cabinet, clone, defaultAppData, job, pieKitchenJob, sampleJob } from './_jobs'
import { probe } from './_probe'

const hole = (d: number, x = 100, y = 100, depth = 10): DrillOp => ({ kind: 'drill', id: `x-${d}-${x}`, x, y, diameter: d, depth, through: false, purpose: 'custom' })
const withHole = (d: number): Job => {
  const j = job([cabinet('tpl-base-2door')], 'D001')
  j.cabinets[0].overrides = { 'side-left': { extraOps: [hole(d)] } }
  return j
}
const drillsIn = (j: Job, d: AppData) => {
  const out = runJob(j, d)
  return { out, blocks: mprFiles(j, d, out).flatMap((f) => parseMpr(f.text).blocks.filter((b) => b.type === '102')) }
}

describe('Area 1: drill matching', () => {
  it('E1-20 a 5/16 in (7.938 mm) hole takes the 8 mm drill: DU="8" is written and the check says which drill was matched', () => {
    const d = defaultAppData()
    const { out, blocks } = drillsIn(withHole(7.938), d)
    const b = blocks.find((x) => /custom/.test(field(x, 'MNM') ?? ''))!
    expect(field(b, 'DU')).toBe('8')
    expect(field(b, 'MNM')).toContain('D7.938 drilled D8')
    expect(out.issues.filter((i) => i.severity === 'error')).toEqual([])
    expect(out.issues.some((i) => i.code === 'DRILL_MATCHED' && /T203/.test(i.message))).toBe(true)
  })

  it('E1-21 a hole outside the tolerance is refused (no drill is ever written for it silently)', () => {
    for (const dia of [5.2, 4.85, 7.5, 9, 34.8, 35.2]) {
      const p = probe(withHole(dia), defaultAppData())
      expect(p.codes, `D${dia}`).toContain('TOOL_MISSING')
    }
    // exactly on the tolerance: allowed, and the drill's own diameter is written
    const { out, blocks } = drillsIn(withHole(5.1), defaultAppData())
    expect(out.issues.filter((i) => i.severity === 'error')).toEqual([])
    expect(field(blocks.find((x) => /custom/.test(field(x, 'MNM') ?? ''))!, 'DU')).toBe('5')
    expect(drillFits({ drillTolerance: 0.1 }, 5, 5.1)).toBe(true)
    expect(drillFits({ drillTolerance: 0.1 }, 5, 5.101)).toBe(false)
    expect(drillFits({}, 8, 7.938)).toBe(true)
    expect(drillFits({ drillTolerance: -5 }, 8, 7.938)).toBe(true) // bad value falls back to 0.1
    expect(drillFits({ drillTolerance: NaN }, 8, 7.8)).toBe(false)
  })

  it('E1-22 the nearest drill wins, an exact one always first, and never one that cannot reach the depth', () => {
    const m = clone(PLACEHOLDER_MACHINE)
    m.tools.push({ id: 'a', number: 301, type: 'drill-vertical', name: '7.95', diameter: 7.95, maxDepth: 35 })
    expect(findDrill(m, 7.938, 10, 'drill-vertical')!.number).toBe(301)
    expect(findDrill(m, 8, 10, 'drill-vertical')!.number).toBe(203)
    expect(findDrill(m, 35, 15.01, 'drill-vertical')).toBeNull()
    expect(findDrill(m, 35, 15, 'drill-vertical')!.number).toBe(204)
    // tool-number addressing writes the matched drill's number
    const d = defaultAppData()
    d.machine.drillAddressing = 'tool-number'
    const { blocks } = drillsIn(withHole(7.938), d)
    const b = blocks.find((x) => /custom/.test(field(x, 'MNM') ?? ''))!
    expect(field(b, 'TNO')).toBe('203')
    expect(field(b, 'DU')).toBeUndefined()
  })

  it('E1-23 the 6 mm drill: TANDEM runner holes are drilled D6 by T205, and an old placeholder table gets the drill on load', () => {
    const d = defaultAppData()
    const j = job([cabinet('tpl-base-drawers')], 'D006')
    const { out, blocks } = drillsIn(j, d)
    expect(out.issues.filter((i) => i.severity === 'error')).toEqual([])
    const six = blocks.filter((b) => field(b, 'DU') === '6')
    expect(six.length).toBeGreaterThan(0)
    expect(out.issues.some((i) => i.code === 'DRILL_MATCHED')).toBe(false)
    // a placeholder table saved before the 6 mm drill existed
    const old = clone(d)
    old.machine.tools = old.machine.tools.filter((t) => t.number !== 205)
    expect(normalizeData(old).machine.tools.some((t) => t.number === 205 && t.diameter === 6)).toBe(true)
    // a real (confirmed) table without a 6 mm drill is NOT given one: the job is refused, not drilled at 5 or 7
    const real = clone(d)
    real.machine.placeholder = false
    real.machine.tools = real.machine.tools.filter((t) => t.number !== 205)
    const loaded = normalizeData(real)
    expect(loaded.machine.tools.some((t) => t.diameter === 6 && t.type === 'drill-vertical')).toBe(false)
    expect(probe(j, loaded).codes).toContain('TOOL_MISSING')
  })

  it('E1-24 every hole of the real kitchens is drilled with a drill of its own diameter (no silent substitution)', () => {
    for (const j of [sampleJob(), pieKitchenJob()]) {
      const d = defaultAppData()
      const { out, blocks } = drillsIn(j, d)
      expect(out.issues.some((i) => i.code === 'DRILL_MATCHED' || i.code === 'DRILL_TOLERANCE')).toBe(false)
      const want = new Map<number, number>()
      for (const i of out.instances) for (const o of i.ops) if (o.kind === 'drill') want.set(o.diameter, (want.get(o.diameter) ?? 0) + 1)
      const got = new Map<number, number>()
      for (const b of blocks) got.set(Number(field(b, 'DU')), (got.get(Number(field(b, 'DU'))) ?? 0) + 1)
      expect([...got.entries()].sort()).toEqual([...want.entries()].sort())
    }
  })

  it('E1-25 [design question] a drill up to 1 mm off (the largest tolerance the Machine page accepts) is only an "info" line', () => {
    const d = defaultAppData()
    d.machine.drillTolerance = 1
    d.machine.tools = d.machine.tools.filter((t) => t.number !== 201) // no 5 mm drill: shelf pins take the 6 mm drill
    const out = runJob(job([cabinet('tpl-base-2door')], 'D007'), d)
    const m = out.issues.filter((i) => i.code === 'DRILL_MATCHED')
    expect(m.length).toBeGreaterThan(0)
    // Expected: a 5 mm shelf-pin hole drilled 6 mm is at least a warning the operator must read.
    expect(m.every((i) => i.severity !== 'info'), 'a 1 mm oversize drill is reported as info only').toBe(true)
  })
})
