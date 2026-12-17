/** Area 3: Fill gap / Split, fraction rounding, "runs past a wall", which runs are offered a filler. */
import { describe, expect, it } from 'vitest'
import { buildCabinet } from '../../../src/core/construction/carcass'
import { fillersPastWall, FILL_GAP_MAX, pastWallTolerance } from '../../../src/core/room'
import type { Job } from '../../../src/core/types'
import { formatInches, parseLength } from '../../../src/core/units'
import { add, arrange, newJob, usBase } from '../../../tests/polish-2-jobs'
import { bookcase, cab, libraryJob } from '../../../tests/library-1-jobs'
import { DATA, LIB, byNo, clone, fillFirst, fpOf, gapsOf, inch, placer, problems, resize } from './_h'

/** Three bases (36 + 30 + 24 = 90") on a back wall `width` inches long. */
function run90(width: number, units: 'in' | 'mm' = 'in'): Job {
  const job = newJob('G', 'gap', { width: units === 'in' ? inch(width) : width, depth: inch(96), height: inch(96) })
  add(job, 'b', usBase(36)); add(job, 'b', usBase(30)); add(job, 'b', usBase(24))
  arrange(job, DATA)
  return job
}
const fillers = (job: Job) => job.cabinets.filter((c) => c.params.panel?.type === 'filler')
const runEnd = (job: Job) => Math.max(...job.cabinets.map((c) => fpOf(job, c.number).x + fpOf(job, c.number).w))
/** What the Width field does when the filler's shown width is typed back in (inch shop: nearest 1/16"). */
function retypeShown(job: Job, number: string) {
  const shown = formatInches(byNo(job, number).params.width)
  const v = parseLength(shown, 'in')!
  resize(job, number, (p) => (p.width = v))
  return shown
}
// walls 90" + a gap that is not a multiple of 1/16" (and a few that are)
const WIDTHS = [90.3, 91.03, 92.47, 93.7, 94.2813, 95.01, 96.99, 97.3, 98.53125, 99.97, 100.01, 101.9]

describe('Area 3 fill gap', () => {
  it('E3-10 one filler on a gap that is no multiple of 1/16": the run ends exactly on the wall, nothing flagged, no gap left', () => {
    for (const w of WIDTHS) {
      const job = run90(w)
      expect(fillFirst(job, 'one'), `wall ${w}`).toHaveLength(1)
      expect(problems(job), `wall ${w}`).toEqual({ overlaps: [], outside: [], blocked: [] })
      expect(Math.abs(runEnd(job) - job.room!.width), `wall ${w}`).toBeLessThan(0.001)
      expect(gapsOf(job), `wall ${w}`).toEqual([])
      expect(fillersPastWall(job.cabinets, job.room!, placer(job), 'in')).toEqual([])
    }
  })

  it('E3-11 split: a filler of half the gap at each end, both against their wall, nothing flagged', () => {
    for (const w of WIDTHS) {
      const job = run90(w)
      expect(fillFirst(job, 'split'), `wall ${w}`).toHaveLength(2)
      expect(problems(job), `wall ${w}`).toEqual({ overlaps: [], outside: [], blocked: [] })
      const [a, b] = fillers(job)
      expect(fpOf(job, a.number).x).toBe(0)
      expect(Math.abs(fpOf(job, b.number).x + b.params.width - job.room!.width)).toBeLessThan(0.002)
      expect(gapsOf(job), `wall ${w}`).toEqual([])
    }
  })

  it('E3-12 one filler typed back to the width the room shows (nearest 1/16"): no "runs past a wall", no overlap, no new gap offered', () => {
    const bad: string[] = []
    for (const w of WIDTHS) {
      const job = run90(w)
      fillFirst(job, 'one')
      const shown = retypeShown(job, fillers(job)[0].number)
      const p = problems(job)
      const g = gapsOf(job)
      if (p.outside.length || p.overlaps.length || g.length) bad.push(`wall ${w}" filler typed ${shown}: outside ${p.outside} overlaps ${p.overlaps} gap ${g.map((x) => x.total.toFixed(3))}`)
    }
    expect(bad).toEqual([])
  })

  it('E3-13 split fillers typed back to the widths the room shows: no "runs past a wall", no overlap, no new gap offered', () => {
    const bad: string[] = []
    for (const w of WIDTHS) {
      const job = run90(w)
      fillFirst(job, 'split')
      const shown = fillers(job).map((f) => retypeShown(job, f.number))
      const p = problems(job)
      const g = gapsOf(job)
      if (p.outside.length || p.overlaps.length || g.length) bad.push(`wall ${w}" fillers typed ${shown.join(' + ')}: outside [${p.outside}] overlaps [${p.overlaps}] gap offered [${g.map((x) => `${x.total.toFixed(3)} mm`)}]`)
    }
    expect(bad).toEqual([])
  })

  it('E3-14 a gap is only offered a filler that can be made (the Width field refuses a filler under 3 mm)', () => {
    // a run 1/16" (1.5875 mm) short of its wall
    const job = run90(90 + 1 / 16)
    const g = gapsOf(job)
    expect(g.map((x) => x.total).filter((t) => t < 3)).toEqual([])
  })

  it('E3-15 the gap limits: over 12" is room for a cabinet (not offered); a run past its wall is not a gap', () => {
    expect(gapsOf(run90(90 + 12.01))).toEqual([])
    expect(gapsOf(run90(101.99)).map((g) => g.total)).toEqual([expect.closeTo(FILL_GAP_MAX - 0.254, 3)])
    // (a gap of exactly 12" is not offered: 2590.8 - 2286 is 304.8000000000002 > 12 * 25.4 in floating point)
    expect(gapsOf(run90(102))).toEqual([])
    expect(gapsOf(run90(89))).toEqual([])
    expect(problems(run90(89)).outside).toEqual([])   // the 24" base returns on the left wall instead
  })

  it('E3-16 metric shop: fillers on 1 mm and 0.5 mm gaps land exactly; the past-wall tolerance is 0.5 mm', () => {
    expect(pastWallTolerance('mm')).toBe(0.5)
    expect(pastWallTolerance('in')).toBeCloseTo(25.4 / 32, 9)
    for (const w of [2286 + 37, 2286 + 101.5, 2286 + 250.3]) {
      const job = run90(w, 'mm')
      fillFirst(job, 'one')
      expect(problems(job, 'mm'), `wall ${w}`).toEqual({ overlaps: [], outside: [], blocked: [] })
      expect(Math.abs(runEnd(job) - w)).toBeLessThan(0.001)
    }
  })

  it('E3-17 a run on a side wall or the front wall that is short of its wall (no corner cabinet) is offered Fill gap too', () => {
    // the Hartley library: T5 made 44" wide, so the left-wall run T5/T4 stops 4" from the window (48")
    const job = libraryJob()
    const t5 = byNo(job, 'T5')
    t5.params.width = inch(44)
    t5.placement = { ...t5.placement!, y: inch(52) }
    const walls = gapsOf(job).map((g) => g.wall)
    expect(problems(job)).toEqual({ overlaps: [], outside: [], blocked: [] })
    // expected: the left-wall run (4" short of the window W1) is listed; actual: side walls are only listed
    // when a corner cabinet stands in the back corner, and the front wall never (RunGap.wall has no 'front')
    expect(walls).toContain('left')
  })

  it('E3-18 a filler in a job of open cabinets is cut from a board the job already uses (not a door board no cabinet has a door in)', () => {
    const job = newJob('OB', 'open', { width: inch(112), depth: inch(120), height: inch(96) })
    // three open bookcases in white carcass board whose (unused) door board is still the template's oak
    const other = LIB.materials.find((m) => m.id !== bookcase().carcassMaterialId && m.thickness === LIB.materials.find((x) => x.id === bookcase().carcassMaterialId)!.thickness)!
    for (const n of ['T1', 'T2', 'T3']) job.cabinets.push(cab(n, { ...bookcase(), doorMaterialId: other.id }))
    arrange(job, DATA)
    const used = new Set(job.cabinets.flatMap((c) => buildCabinet(c, LIB).parts.map((p) => p.materialId)))
    expect(used.has(other.id)).toBe(false)
    fillFirst(job, 'one')
    const f = fillers(job)[0]
    const fillerBoards = buildCabinet(f, LIB).parts.map((p) => p.materialId)
    for (const m of fillerBoards) expect(used.has(m), `filler part cut from ${m}, the job's cabinets use ${[...used]}`).toBe(true)
  })

  it('E3-19 split in a job with two door boards: both fillers take the same board (the one most cabinets with fronts use)', () => {
    const job = run90(97.3)
    const other = LIB.materials.find((m) => m.id !== job.cabinets[0].params.doorMaterialId && m.thickness === 18) ?? LIB.materials[1]
    job.cabinets[2].params.doorMaterialId = other.id   // the right-hand neighbour has another door board
    fillFirst(job, 'split')
    const [a, b] = fillers(job)
    expect(a.params.doorMaterialId).toBe(job.cabinets.find((c) => c.number === 'B1')!.params.doorMaterialId)
    expect(b.params.doorMaterialId).toBe(a.params.doorMaterialId)
    expect(b.params.doorMaterialId).not.toBe(other.id)
  })
})
