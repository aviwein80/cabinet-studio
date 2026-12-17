/**
 * Audit Area 8: the cabinet pipeline on the real jobs of the round tests, timed phase by phase.
 * Numbers are medians of 3 runs after one warm-up; the box is shared with other audit workers, so
 * they are noisy (see findings/area-8-9-10.md for the fresh-process matrix).
 */
import { describe, expect, it } from 'vitest'
import { expandJob } from '../../../src/core/cutlist'
import { defaultAppData } from '../../../src/core/defaults'
import { placeLabels } from '../../../src/core/labels/placement'
import { buildAllPrograms, cutoutTool, nestJob } from '../../../src/core/machining'
import { buildFiles } from '../../../src/core/output'
import { runJob } from '../../../src/core/pipeline'
import { sampleJob } from '../../../src/core/sample'
import type { AppData, Job } from '../../../src/core/types'
import { validateJob } from '../../../src/core/validator'
import { libraryData, libraryJob } from '../../../tests/library-1-jobs'
import { ortizKitchen, pantryWall } from '../../../tests/polish-2-jobs'

const log = (m: string) => process.stdout.write(`  [area8] ${m}\n`)
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]
function med3<T>(fn: () => T): [T, number] {
  let v = fn() // warm-up
  const ts: number[] = []
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now()
    v = fn()
    ts.push(performance.now() - t0)
  }
  return [v, median(ts)]
}

function phases(job: Job, data: AppData) {
  const { library: lib, machine, settings } = data
  const cutter = cutoutTool(machine)
  const [expanded, tExpand] = med3(() => expandJob(job, lib, settings, { cutterRadius: cutter ? cutter.diameter / 2 : 0 }))
  const [nest, tNest] = med3(() => nestJob(expanded.instances, lib, machine, settings))
  const [programs, tProg] = med3(() => buildAllPrograms(job, nest, expanded.instances, lib, machine, { camOutput: false, cam3dOutput: false, cam25dOutput: false }))
  const [, tVal] = med3(() => validateJob(programs, nest, expanded.instances, lib, machine, settings))
  const byUid = new Map(expanded.instances.map((i) => [i.uid, i]))
  const [, tSpots] = med3(() => programs.map((p) => placeLabels(p.sheet, p, byUid, settings.labels.size, settings.labels.edgeClearance)))
  const [out, tRun] = med3(() => runJob(job, data))
  return { parts: expanded.instances.length, sheets: programs.length, tExpand, tNest, tProg, tVal, tSpots, tRun, out }
}

const JOBS: [string, () => { job: Job; data: AppData }][] = [
  ['sample kitchen J1042', () => ({ job: sampleJob(), data: defaultAppData() })],
  ['Ortiz kitchen (blind corner, end panels, filler)', () => ({ job: ortizKitchen(), data: defaultAppData() })],
  ['Brooks pantry wall (3 talls)', () => ({ job: pantryWall(), data: defaultAppData() })],
  ['Hartley library room (11 bookcases + table)', () => ({ job: libraryJob(), data: libraryData() })],
]

describe('Area 8: runJob on real jobs, by phase', () => {
  for (const [name, make] of JOBS) {
    it(`E8-10 measured: ${name}`, () => {
      const { job, data } = make()
      const p = phases(job, data)
      const [, tExport] = med3(() => buildFiles(['mpr', 'labels-pdf', 'sheetmap-pdf', 'labels-zpl', 'cutlist-csv', 'bom-csv', 'areas-csv', 'quote-pdf'], job, data, p.out))
      log(`${name}: ${p.parts} parts, ${p.sheets} sheets | runJob ${p.tRun.toFixed(0)} ms = expand ${p.tExpand.toFixed(0)} + nest ${p.tNest.toFixed(0)} + programs ${p.tProg.toFixed(0)} + validate ${p.tVal.toFixed(0)} + label spots ${p.tSpots.toFixed(0)} (${Math.round((100 * p.tSpots) / p.tRun)}% of runJob) | all export files ${tExport.toFixed(0)} ms`)
      expect(p.parts).toBeGreaterThan(0)
    })
  }

  it('E8-11 choosing where the label goes costs less than half of working the job out (Hartley library room)', () => {
    const p = phases(libraryJob(), libraryData())
    log(`library room: label spots ${p.tSpots.toFixed(0)} ms of runJob ${p.tRun.toFixed(0)} ms; nesting ${p.tNest.toFixed(0)} ms`)
    expect(p.tSpots / p.tRun).toBeLessThan(0.5)
  })

  it('E8-12 a real job is worked out fast enough to re-run on every edit (under 250 ms for the 43-part sample kitchen)', () => {
    const p = phases(sampleJob(), defaultAppData())
    log(`sample kitchen: runJob ${p.tRun.toFixed(0)} ms for ${p.parts} parts (it runs on the screen's thread on every change to the job)`)
    expect(p.tRun).toBeLessThan(250)
  })
})
