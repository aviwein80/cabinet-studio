/** Area 3: a width or depth change and the run beside it (neighbour push), at every turn; template updates. */
import { describe, expect, it } from 'vitest'
import { defaultAppData } from '../../../src/core/defaults'
import { applyTemplateToJobs } from '../../../src/core/library/propagate'
import { openingConflicts } from '../../../src/core/openings'
import { planBoxes, segmentOf, snapBackToWall } from '../../../src/core/room'
import type { CabinetInstance, CabinetPlacement, Job } from '../../../src/core/types'
import { add, arrange, newJob, usBase, usTall, usWall, vanity } from '../../../tests/polish-2-jobs'
import { cab, libraryJob } from '../../../tests/library-1-jobs'
import { DATA, LIB, byNo, clone, fpOf, inch, pl, placer, problems, resize } from './_h'

const room = { width: inch(144), depth: inch(120), height: inch(96) }
/** Three 30" bases butted along the wall each turn stands against (back to that wall). */
function runAt(rotation: CabinetPlacement['rotation']): Job {
  const job = newJob(`R${rotation}`, 'run', { ...room })
  const at = (i: number): CabinetPlacement =>
    rotation === 0 ? pl(30 + 30 * i, 96, 0) : rotation === 180 ? pl(30 + 30 * i, 0, 180) : rotation === 270 ? pl(0, 20 + 30 * i, 270) : pl(120, 20 + 30 * i, 90)
  for (let i = 0; i < 3; i++) job.cabinets.push(cab(`B${i + 1}`, usBase(30), at(i)))
  return job
}
const onItsWall = (job: Job, c: CabinetInstance) => {
  const back = snapBackToWall(c, c.placement!, job.room!)
  return Math.abs(back.x - c.placement!.x) < 0.01 && Math.abs(back.y - c.placement!.y) < 0.01
}

describe('Area 3 width and depth changes', () => {
  it('E3-20 a run on each wall (turn 0, 90, 180, 270): the middle cabinet 6" wider or narrower keeps every back on its wall and the run closed', () => {
    for (const rotation of [0, 90, 180, 270] as const) for (const w of [24, 36]) {
      const job = runAt(rotation)
      const r = resize(job, 'B2', (p) => (p.width = inch(w)))
      expect(problems(job), `turn ${rotation} to ${w}"`).toEqual({ overlaps: [], outside: [], blocked: [] })
      for (const c of job.cabinets) expect(onItsWall(job, c), `turn ${rotation} ${c.number}`).toBe(true)
      // still butted: total span = 30 + w + 30
      const along = rotation === 0 || rotation === 180 ? 'x' : 'y'
      const fps = job.cabinets.map((c) => fpOf(job, c.number))
      const lo = Math.min(...fps.map((f) => f[along]))
      const hi = Math.max(...fps.map((f) => f[along] + (along === 'x' ? f.w : f.d)))
      expect(hi - lo, `turn ${rotation} to ${w}"`).toBeCloseTo(inch(60 + w), 6)
      expect(r.moved.length, `turn ${rotation}`).toBe(1)
      expect(r.text).toContain(w > 30 ? 'wider' : 'narrower')
    }
  })

  it('E3-21 depth changes: the back stays on the wall at every turn', () => {
    for (const rotation of [0, 90, 180, 270] as const) {
      const job = runAt(rotation)
      resize(job, 'B2', (p) => (p.depth = inch(21)))
      expect(onItsWall(job, byNo(job, 'B2')), `turn ${rotation}`).toBe(true)
      expect(problems(job).overlaps, `turn ${rotation}`).toEqual([])
    }
  })

  it('E3-22 real job (Hartley library): each bookcase 6" narrower keeps its back on its wall, moves only its own run, nothing overlaps', () => {
    for (const n of ['T1', 'T3', 'T11', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9']) {
      const job = libraryJob()
      const wallBefore = Object.fromEntries(job.cabinets.map((c) => [c.number, onItsWall(job, c)]))
      const w = byNo(job, n).params.width
      const r = resize(job, n, (p) => (p.width = w - inch(6)))
      expect(problems(job), n).toEqual({ overlaps: [], outside: [], blocked: [] })
      for (const c of job.cabinets) expect(onItsWall(job, c), `${n}: ${c.number}`).toBe(wallBefore[c.number])
      // only cabinets on the same wall move
      const seg = (c: CabinetInstance) => c.placement!.rotation
      for (const m of r.moved) expect(seg(byNo(job, m)), `${n} moved ${m}`).toBe(seg(byNo(job, n)))
    }
  })

  it('E3-23 real job (Hartley library): a bookcase widened towards the window is flagged as standing in it', () => {
    const job = libraryJob()
    resize(job, 'T5', (p) => (p.width = inch(60)))   // left wall, its back-corner end held: grows towards the window (12"..48")
    const place = placer(job)
    const hits = openingConflicts(job.cabinets, (c) => planBoxes(c as CabinetInstance, place(c as CabinetInstance)), job.room!)
    expect(hits.filter((h) => !h.intended).map((h) => [byNo(job, 'T5').id === h.cabinet, h.opening])).toEqual([[true, 'op-window']])
  })

  it('E3-24 a room still as Arrange left it re-arranges itself (Patel vanity: 36" narrowed to 30" brings the drawer base back)', () => {
    const job = vanity(clone(DATA))
    resize(job, 'B1', (p) => (p.width = inch(36)))
    expect(byNo(job, 'B2').placement!.rotation).toBe(270)
    resize(job, 'B1', (p) => (p.width = inch(30)))
    expect(byNo(job, 'B2').placement!.rotation).toBe(0)
    expect(problems(job)).toEqual({ overlaps: [], outside: [], blocked: [] })
  })

  it('E3-25 hand-laid room: a base widened beside a tall with a wall cabinet beyond it leaves nothing overlapping', () => {
    const job = newJob('P1', 'p', { ...room })
    job.cabinets.push(cab('B1', usBase(30), pl(1, 96)))
    job.cabinets.push(cab('T1', usTall(24), pl(31, 96)))
    job.cabinets.push(cab('W1', usWall(30), pl(55, 108, 0, 54)))
    job.cabinets.push(cab('B2', usBase(30), pl(55, 96)))
    expect(problems(job).overlaps).toEqual([])
    const r = resize(job, 'B1', (p) => (p.width = inch(36)))
    expect(r.moved.sort()).toEqual(['B2', 'T1'])
    // expected: the wall cabinet the tall is pushed into moves along too (or the push stops); actual: T1 ends up 6" inside W1
    expect(problems(job).overlaps).toEqual([])
  })

  it('E3-26 a template pushed to existing jobs ("Update existing jobs") with a new width and depth keeps a placed run closed and on its wall', () => {
    const d = defaultAppData()
    const t = d.library.templates.find((x) => x.params.kind === 'base' && !x.params.panel && !x.params.corner)!
    const job = newJob('TP', 'tp', { ...room })
    for (let i = 0; i < 3; i++) job.cabinets.push({ id: `c${i}`, number: `B${i + 1}`, name: t.name, templateId: i === 1 ? t.id : null, qty: 1, params: clone(t.params), overrides: {} })
    arrange(job, d)
    d.jobs.push(job)
    t.params.width += 100
    t.params.depth += 50
    applyTemplateToJobs(d, t.id)
    expect(byNo(job, 'B2').params.width).toBe(t.params.width)
    // expected: as for a width typed in the room or the cabinet editor, the run moves along and the back stays on the wall
    expect(problems(job, 'mm', d.library)).toEqual({ overlaps: [], outside: [], blocked: [] })
    expect(segmentOf(byNo(job, 'B2'), byNo(job, 'B2').placement!, job.room!)).toBe('back')
  })

  it('E3-28 hand-laid room: a back-wall base beside the left-wall return made 3" deeper leaves nothing overlapping', () => {
    const job = newJob('D', 'd', { width: inch(96), depth: inch(120), height: inch(96) })
    add(job, 'b', usBase(36)); add(job, 'b', usBase(36)); add(job, 'b', usBase(36)); add(job, 'b', usBase(12))
    arrange(job, DATA)   // B1, B2 on the back wall; B3, B4 returned on the left wall, B3 butted against B1's front
    expect(byNo(job, 'B3').placement!.rotation).toBe(270)
    // laid by hand since: B4 pulled 2" along the wall
    byNo(job, 'B4').placement = { ...byNo(job, 'B4').placement!, y: byNo(job, 'B4').placement!.y - inch(2) }
    expect(problems(job).overlaps).toEqual([])
    resize(job, 'B1', (p) => (p.depth = inch(27)))
    // expected: the return moves towards the front by the 3" (as it does when the room is still as Arrange left it); actual: B1's front is 3" inside B3
    expect(problems(job).overlaps).toEqual([])
  })

  it('E3-27 adversarial widths: zero, negative and huge never give NaN placements or throw', () => {
    for (const w of [0, -100, 1e7, 0.001]) {
      const job = runAt(0)
      expect(() => resize(job, 'B2', (p) => (p.width = w))).not.toThrow()
      for (const c of job.cabinets) expect(Number.isFinite(c.placement!.x) && Number.isFinite(c.placement!.y), `width ${w}`).toBe(true)
    }
    void LIB
  })
})
