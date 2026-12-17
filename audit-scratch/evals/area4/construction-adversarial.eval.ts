/**
 * Area 4 — cabinet construction rules: adversarial and extreme cases, and the library/job links.
 * Each test asserts the CORRECT behaviour; the ones tagged [A4-xx] fail today (see findings/area-2-4.md).
 * Read-only on the product: nothing is saved, no output switch is touched.
 */
import { describe, expect, it } from 'vitest'
import { makeEntity, newPart, resizePart } from '../../../src/cam/doc'
import { polyline, pt } from '../../../src/cam/geom'
import { BUILTIN_TEMPLATES, KITCHEN_PRESETS, defaultAppData } from '../../../src/core/defaults'
import { DEFAULT_FEATURES } from '../../../src/core/features'
import { applyKeep, applyTemplateToJobs, listConsumers } from '../../../src/core/library/propagate'
import { mprFiles, runJob } from '../../../src/core/pipeline'
import type { AppData, CabinetInstance, CarcassParams, DrillOp, Job, Part } from '../../../src/core/types'
import { job } from '../../../tests/helpers'
import { usTall } from '../../../tests/polish-2-jobs'
import { byKey, gen } from './lib'

const lib = defaultAppData().library
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T
const tpl = (id: string) => clone([...BUILTIN_TEMPLATES, ...KITCHEN_PRESETS].find((t) => t.id === id)!.params)
const cab = (params: CarcassParams, id = 'c1', number = 'B1'): CabinetInstance => ({ id, number, name: 'Cab', templateId: null, qty: 1, params, overrides: {} })
const drills = (p: Part, purpose?: string) => p.ops.filter((o): o is DrillOp => o.kind === 'drill' && (!purpose || o.purpose === purpose))
const errors = (j: Job, d: AppData = defaultAppData()) => runJob(j, d).issues.filter((i) => i.severity === 'error')
const flagged = (p: CarcassParams, d: AppData = defaultAppData()) => {
  const out = runJob(job([cab(p)]), d)
  return out.issues.filter((i) => i.severity === 'error' || i.code === 'CONSTRUCTION')
}

/** Convex/concave polygon overlap by area: do two closed outlines share interior points? (sampled) */
function outlinesOverlap(a: { x: number; y: number }[], b: { x: number; y: number }[]) {
  const inside = (poly: { x: number; y: number }[], x: number, y: number) => {
    let c = false
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const p = poly[i], q = poly[j]
      if (p.y > y !== q.y > y && x < ((q.x - p.x) * (y - p.y)) / (q.y - p.y) + p.x) c = !c
    }
    return c
  }
  const xs = [...a, ...b].map((p) => p.x), ys = [...a, ...b].map((p) => p.y)
  for (let x = Math.min(...xs) + 2.5; x < Math.max(...xs); x += 5) for (let y = Math.min(...ys) + 2.5; y < Math.max(...ys); y += 5) if (inside(a, x, y) && inside(b, x, y)) return true
  return false
}

describe('Area 1/4: a custom part resized with a drawn outline (Polish-1 item 17 re-check)', () => {
  const penta = (qty: number, lengthTyped: number) => {
    const e = makeEntity({ t: 'contour', c: polyline([pt(0, 0), pt(600, 0), pt(700, 200), pt(600, 400), pt(0, 400)], true) }, 'outline')
    const cp = newPart({ id: 'cp1', name: 'Penta', length: 700, width: 400, thickness: 18, materialId: 'mat-pb18-white', qty, entities: [e], outlineId: e.id, updatedAt: '2026-10-01T00:00:00.000Z' })
    // what the Part designer's Length field does (src/cam/doc.ts:289 `resizePart`): the drawn outline is kept
    return resizePart(cp, { length: lengthTyped })
  }
  it('E4-24 [A4-01] typing a shorter Length on a part with a drawn outline must not make the nest overlap the parts', () => {
    const d = defaultAppData()
    expect(DEFAULT_FEATURES.camMprOutput).toBe(false) // output switches as shipped
    const j = { ...job([]), camParts: [penta(4, 300)] }
    const out = runJob(j, d)
    const errs = out.issues.filter((i) => i.severity === 'error')
    // the cut-out contours as they are written to the MPR (sheet coordinates)
    const cuts = out.programs.flatMap((p) => p.ops.filter((o) => o.kind === 'contour').map((o) => (o as unknown as { points: { x: number; y: number }[] }).points))
    expect(cuts.length).toBe(4)
    let overlapping = 0
    for (let i = 0; i < cuts.length; i++) for (let k = i + 1; k < cuts.length; k++) if (outlinesOverlap(cuts[i], cuts[k])) overlapping++
    const files = mprFiles(j, d, out)
    // correct: either the layout keeps the real outlines apart, or the export check refuses the job
    expect(overlapping === 0 || errs.length > 0, `${overlapping} pair(s) of cut-outs overlap, ${errs.length} error(s), ${files.length} MPR file(s) written`).toBe(true)
  })
  it('E4-25 the same mismatch at the sheet edge IS caught: a cut-out that leaves the sheet is refused (OUT_OF_SHEET)', () => {
    const d = defaultAppData()
    const e2 = makeEntity({ t: 'contour', c: polyline([pt(0, 0), pt(3900, 0), pt(3900, 400), pt(1000, 400), pt(0, 400)], true) }, 'outline')
    const cp2 = resizePart(newPart({ id: 'cp3', name: 'Long5', length: 3900, width: 400, thickness: 18, materialId: 'mat-pb18-white', qty: 1, entities: [e2], outlineId: e2.id, updatedAt: '2026-10-01T00:00:00.000Z' }), { length: 3000 })
    const out = runJob({ ...job([]), camParts: [cp2] }, d)
    expect(out.issues.some((i) => i.severity === 'error' && i.code === 'OUT_OF_SHEET')).toBe(true)
  })
  it('E4-25b [A4-01] the cut list, label and small-part check use the typed size, not the outline that is cut', () => {
    const d = defaultAppData()
    const out = runJob({ ...job([]), camParts: [penta(1, 300)] }, d)
    const cut = out.programs[0].ops.find((o) => o.kind === 'contour') as unknown as { points: { x: number; y: number }[] }
    const cutLen = Math.max(...cut.points.map((q) => q.x)) - Math.min(...cut.points.map((q) => q.x))
    expect(cutLen).toBe(700)
    expect(out.cutList[0].cutLength, 'cut list length for a part that is cut 700 long').toBe(700) // actual 300
  })
})

describe('Area 4: tall cabinets and the toe kick', () => {
  it('E4-26 [A4-02] a tall cabinet with "Toe kick" on is built on a toe kick like the bases beside it', () => {
    const p = usTall(24) // toeKick { enabled: true, height 4", setback 3" }: "on the base toe kick" (tests/polish-2-jobs.ts)
    expect(p.toeKick.enabled).toBe(true)
    const g = gen(p, lib)
    const side = byKey(g.parts, 'side-left')!
    const door = byKey(g.parts, 'door-left')!
    // correct: sides notched 4" x 3", the doors start at the toe kick (as on a base)
    expect(side.outline, 'side has a toe-kick notch').toBeTruthy()
    expect(door.length).toBeCloseTo(2133.6 - 101.6 - 3, 1) // actual 2130.6: the door runs to 1.5 mm off the floor
  })
  it('E4-27 [A4-02] the tall END PANEL preset is notched for a toe kick, so the tall cabinet beside it should have one too', () => {
    const panel = byKey(gen(tpl('tpl-us-end-tall'), lib).parts, 'end-panel')!
    const tallSide = byKey(gen(usTall(24), lib).parts, 'side-left')!
    expect(!!panel.outline).toBe(!!tallSide.outline) // actual: panel notched, cabinet side not
  })
})

describe('Area 4: hinge plate screws sharing the shelf-pin row', () => {
  const plateDepthAt = (p: CarcassParams) => {
    const g = gen(p, lib)
    const door = byKey(g.parts, 'door-left')!
    const side = byKey(g.parts, 'side-left')!
    const tk = p.toeKick.enabled ? p.toeKick.height : 0
    return drills(door, 'hinge-cup').flatMap((c) => [-16, 16].map((dz) => drills(side).filter((o) => Math.abs(o.x - (tk + c.x + dz)) < 0.01 && Math.abs(side.width - o.y - 37) < 0.01)))
  }
  it('E4-28 [A4-03] shallower pin holes (8 mm, allowed 5-16) must not shorten the 11 mm plate screw holes', () => {
    const p = tpl('tpl-base-2door')
    p.shelfPins = { ...p.shelfPins, depth: 8 }
    for (const holes of plateDepthAt(p)) expect(Math.max(...holes.map((h) => h.depth))).toBeGreaterThanOrEqual(11) // actual: 3 of 4 are 8 deep
  })
  it('E4-29 [A4-03] 1/4" shelf pins: the Ø5 plate screw is not drilled inside a Ø6.35 pin hole without a word', () => {
    const d = defaultAppData()
    d.machine.tools.push({ id: 't-635', number: 206, type: 'drill-vertical', name: 'Drill 1/4"', diameter: 6.35, maxDepth: 35 }) // in memory only
    const p = tpl('tpl-base-2door')
    p.shelfPins = { ...p.shelfPins, diameter: 6.35 }
    const side = byKey(gen(p, lib).parts, 'side-left')!
    const pins = drills(side, 'shelf-pin'), plates = drills(side, 'mounting-plate')
    const concentric = plates.filter((m) => pins.some((q) => Math.hypot(q.x - m.x, q.y - m.y) < 0.01)).length
    const said = flagged(p, d).length
    expect(concentric === 0 || said > 0, `${concentric} plate screw hole(s) drilled inside a pin hole, ${said} warning(s)/error(s)`).toBe(true)
  })
  it('E4-30 [A4-03] a 25 mm pin pitch (allowed 16-64): plate screws and pin holes must not overlap unnoticed', () => {
    const p = tpl('tpl-base-2door')
    p.shelfPins = { ...p.shelfPins, pitch: 25 }
    const g = gen(p, lib)
    const overlaps = g.violations.filter((v) => v.rule === 'HOLES_OVERLAP').length
    const said = flagged(p).length
    expect(overlaps === 0 || said > 0, `${overlaps} overlapping hole pair(s) (3.5 mm apart), ${said} warning(s)/error(s)`).toBe(true)
  })
})

describe('Area 4: sizes that cannot be built', () => {
  it('E4-31 [A4-04] a cabinet narrower than its two sides is refused or warned about, not built from mirrored sizes', () => {
    for (const width of [30, -600]) {
      const p = { ...tpl('tpl-base-2door'), width }
      const g = gen(p, lib)
      const said = flagged(p).length
      // actual: W=30 gives a 10 mm bottom, 6 mm rails, 12 mm doors (|30 - 36| etc.), no warning, no error
      expect(said, `width ${width}: parts ${g.parts.map((x) => `${x.key} ${x.length}x${x.width}`).slice(2, 5).join(', ')}`).toBeGreaterThan(0)
    }
  })
  it('E4-32 [A4-04] a Ø35 cup that breaks out of the door edge is an error (cup centre 10 mm; library allows 1-40)', () => {
    const p = tpl('tpl-base-2door')
    p.doors = { ...p.doors, cupEdgeDistance: 10 } // as "Update these jobs" writes it from the hinge row's "Cup centre from the edge"
    const out = runJob(job([cab(p)]), defaultAppData())
    expect(out.issues.filter((i) => i.severity === 'error').length, 'cup reaches 7.5 mm past the door edge').toBeGreaterThan(0)
  })
  it('E4-33 [A4-04] a 50 mm wide two-door cabinet (22 mm doors, cups hanging 16 mm off them) does not pass the export check', () => {
    expect(errors(job([cab({ ...tpl('tpl-base-2door'), width: 50 })])).length).toBeGreaterThan(0)
  })
  it('E4-34 [A4-05] a size that is not a number is reported, it does not throw out of the job', () => {
    expect(() => runJob(job([cab({ ...tpl('tpl-base-2door'), width: NaN })]), defaultAppData())).not.toThrow() // actual: "notch on side-left is not at a corner"
  })
  it('E4-35 [A4-06] two doors on a 150 mm cabinet (the editor\'s minimum; the room inspector allows 100): a warning, as a blind corner gives', () => {
    const g = gen({ ...tpl('tpl-base-2door'), width: 150 }, lib)
    expect(byKey(g.parts, 'door-left')!.width).toBe(72)
    expect(g.warnings.length).toBeGreaterThan(0)
  })
  it('E4-36 [A4-07] a 150 mm deep base (the editor\'s minimum) with 100 mm rails: the two rails must not occupy the same space', () => {
    const g = gen({ ...tpl('tpl-base-2door'), depth: 150 }, lib)
    const front = byKey(g.parts, 'rail-front')!, back = byKey(g.parts, 'rail-back')!
    const inside = 150 - 12 - 6.5
    expect(front.width + back.width <= inside || g.warnings.length > 0, `rails ${front.width} + ${back.width} in ${inside} mm`).toBe(true)
  })
  it('E4-37 [A4-08] drawer fronts 60-70 mm tall: the box (min 50) must not be taller than Blum allows (front - 20) without a warning', () => {
    const p = { ...tpl('tpl-base-drawers'), height: 500, drawers: { ...tpl('tpl-base-drawers').drawers, count: 6 } } // 6 is the editor's maximum
    const g = gen(p, lib)
    const front = byKey(g.parts, 'drawer-front-1')!, side = byKey(g.parts, 'drawer-1-side-l')!
    expect(side.width <= front.length - 20 + 1e-6 || g.warnings.length > 0, `front ${front.length}, box side ${side.width}`).toBe(true)
  })
  it('E4-38 a hinge cup deeper than the door is thick is an error (6 mm door board)', () => {
    const e = errors(job([cab({ ...tpl('tpl-base-2door'), doorMaterialId: 'mat-hdf6-white' })]))
    expect(e.some((i) => i.code === 'DEPTH')).toBe(true)
  })
  it('E4-39 dado or back groove as deep as the board is an error; a part too long for the sheet is not nested', () => {
    expect(errors(job([cab({ ...tpl('tpl-base-2door'), dadoDepth: 18 })])).some((i) => i.code === 'DEPTH')).toBe(true)
    expect(errors(job([cab({ ...usTall(24), height: 3700 })])).some((i) => i.code === 'NOT_NESTED')).toBe(true)
    expect(errors(job([cab({ ...tpl('tpl-base-2door'), width: 4000 })])).some((i) => i.code === 'NOT_NESTED')).toBe(true)
  })
  it('E4-40 a part override to a board of another thickness is refused (THICKNESS)', () => {
    const c = cab(tpl('tpl-base-2door'))
    c.overrides = { 'door-left': { materialId: 'mat-pb16-white' } }
    expect(errors(job([c])).some((i) => i.code === 'THICKNESS')).toBe(true)
  })
})

describe('Area 4: construction design questions', () => {
  it('E4-41 [A4-09] joinery "screw" on a cabinet with dado joints gives it connectors (a wall cabinet has none at all)', () => {
    const p = tpl('tpl-wall-2door')
    expect(p.joinery).toBe('screw')
    const g = gen(p, lib)
    const fixings = g.parts.flatMap((x) => x.ops).filter((o) => o.kind !== 'groove' && ['screw-pilot', 'dowel', 'confirmat'].includes(o.purpose)).length
    expect(fixings + (g.hardware.find((h) => h.hardwareCode === 'SCREW-4x50')?.qty ?? 0), 'screws or pilot holes on the wall cabinet').toBeGreaterThan(0)
  })
  it('E4-42 [A4-10] a drawer box has a way to hold its bottom and its corners (groove, holes or a warning)', () => {
    const g = gen(tpl('tpl-base-drawers'), lib)
    const box = g.parts.filter((x) => /^drawer-1-(side|subfront|back)/.test(x.key))
    const bottom = byKey(g.parts, 'drawer-1-bottom')!
    const grooves = box.flatMap((x) => x.ops).filter((o) => o.kind === 'groove').length
    const joints = box.flatMap((x) => x.ops).filter((o) => o.kind !== 'groove' && o.purpose !== 'slide').length
    // actual: the 6 mm bottom is cut to the exact inside size (522 x 425) with no groove, and the box has no joint machining
    expect(grooves + joints + g.warnings.length, `bottom ${bottom.length}x${bottom.width}, inside 522x425`).toBeGreaterThan(0)
  })
})

describe('Area 4: library and job links', () => {
  it('E4-43 [A4-11] an edgeband that is no longer in the library is reported, not silently left out of the cut size', () => {
    const d = defaultAppData()
    d.library.edgebands = d.library.edgebands.filter((e) => e.id !== 'eb-white-1') // e.g. a library bundle imported over the shop's
    const out = runJob(job([cab(tpl('tpl-base-2door'))]), d)
    const door = out.cutList.find((r) => r.name === 'Left door')!
    const said = out.issues.filter((i) => /edgeband|band|eb-white-1/i.test(i.message)).length
    // actual: door cut 767 x 297 (finished size, no 1 mm deduction), still listed as banded "eb-white-1", no issue
    expect(said > 0 || door.cutLength < door.finishedLength, `door cut ${door.cutLength}x${door.cutWidth}, edges ${JSON.stringify(door.edges)}, ${said} issue(s)`).toBe(true)
  })
  it('E4-44 [A4-12] editing the drawer-box board lists the jobs whose drawer boxes are made of it', () => {
    const d = defaultAppData()
    d.jobs = [job([cab(tpl('tpl-base-drawers'))])]
    const pb16 = d.library.materials.find((m) => m.id === 'mat-pb16-white')! // the default 16 mm drawer-box board
    const built = runJob(d.jobs[0], d).instances.filter((i) => i.materialId === 'mat-pb16-white').length
    expect(built).toBe(12) // 3 boxes x (2 sides + subfront + back)
    expect(listConsumers(d.jobs, 'material', pb16).length, 'jobs listed as using PB16-WHT').toBe(1)
  })
  it('E4-45 [A4-12] ...also when the box material is chosen on the cabinet, and "Keep old values" keeps it', () => {
    const d = defaultAppData()
    const p = tpl('tpl-base-drawers')
    p.drawers = { ...p.drawers, boxMaterialId: 'mat-mdf18' }
    d.jobs = [job([cab(p)])]
    const mdf = d.library.materials.find((m) => m.id === 'mat-mdf18')!
    expect.soft(listConsumers(d.jobs, 'material', mdf).length).toBe(1)
    applyKeep(d, 'material', mdf, { ...mdf, thickness: 12 })
    const side = byKey(gen(d.jobs[0].cabinets[0].params, d.library).parts, 'drawer-1-side-l')!
    expect(side.thickness, 'drawer side after "Keep old values on these jobs"').toBe(18) // actual 12
  })
  it('E4-46 [A4-12] ...and the jobs whose custom parts are cut from it (the Hartley table, MDF38)', async () => {
    const { libraryJob } = await import('../../../tests/library-1-jobs')
    const d = defaultAppData()
    d.jobs = [libraryJob()]
    const m38 = d.library.materials.find((m) => m.id === 'mat-mdf38')!
    expect(d.jobs[0].camParts!.every((c) => c.materialId === 'mat-mdf38')).toBe(true)
    expect(listConsumers(d.jobs, 'material', m38).length).toBe(1)
  })
  it('E4-47 [A4-13] "Update existing jobs" from a template keeps the sizes a job gave its copy', () => {
    const d = defaultAppData()
    const c = cab(tpl('tpl-base-2door'))
    c.templateId = 'tpl-base-2door'
    c.params.width = 750 // resized in the job after it was added
    d.jobs = [job([c])]
    d.library.templates.find((t) => t.id === 'tpl-base-2door')!.params.shelves.count = 2 // the template edit to roll out
    applyTemplateToJobs(d, 'tpl-base-2door')
    expect(d.jobs[0].cabinets[0].params.shelves.count).toBe(2)
    expect(d.jobs[0].cabinets[0].params.width, 'job width after the update').toBe(750) // actual 600
  })
})
