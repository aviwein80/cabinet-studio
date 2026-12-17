/**
 * Area 4 — cabinet construction rules: normal and real-job cases (expected to pass).
 * Sizes are checked against hand calculations from the rules in src/core/construction and
 * src/core/hardware/specs.ts (Salice 110°, Blum TANDEM 563H). Read-only on the product.
 */
import { describe, expect, it } from 'vitest'
import { expandJob } from '../../../src/core/cutlist'
import { BUILTIN_TEMPLATES, KITCHEN_PRESETS, defaultAppData } from '../../../src/core/defaults'
import { applyKeep, applyUpdate, listConsumers } from '../../../src/core/library/propagate'
import { runJob } from '../../../src/core/pipeline'
import type { CabinetInstance, CarcassParams, DrillOp, Part } from '../../../src/core/types'
import { job } from '../../../tests/helpers'
import { libraryJob } from '../../../tests/library-1-jobs'
import { usBase, usDrawerBase, usTall, usWall } from '../../../tests/polish-2-jobs'
import { byKey, gen, summarize } from './lib'

const lib = defaultAppData().library
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T
const tpl = (id: string) => clone([...BUILTIN_TEMPLATES, ...KITCHEN_PRESETS].find((t) => t.id === id)!.params)
const cab = (params: CarcassParams, id = 'c1', number = 'B1', qty = 1): CabinetInstance => ({ id, number, name: 'Cab', templateId: null, qty, params, overrides: {} })
const drills = (p: Part, purpose?: string) => p.ops.filter((o): o is DrillOp => o.kind === 'drill' && (!purpose || o.purpose === purpose))
const dims = (p: Part | undefined) => (p ? [p.length, p.width, p.thickness] : null)

describe('Area 4: carcass sizes (hand-checked)', () => {
  it('E4-01 base 600 x 870 x 560, 18 mm, dado 8, grooved 6 mm back, rails, toe kick 100/60', () => {
    const g = gen(tpl('tpl-base-2door'), lib)
    expect(g.warnings).toEqual([])
    expect(g.violations).toEqual([])
    expect(g.parts.map((p) => p.key)).toEqual(['side-left', 'side-right', 'bottom', 'rail-front', 'rail-back', 'back', 'shelf-1', 'door-left', 'door-right'])
    expect(dims(byKey(g.parts, 'side-left'))).toEqual([870, 560, 18])
    expect(dims(byKey(g.parts, 'bottom'))).toEqual([600 - 36 + 16, 560, 18]) // between the sides + both dados
    expect(dims(byKey(g.parts, 'rail-front'))).toEqual([564, 100, 18])
    // back: 0.5 clear of each groove bottom; from the bottom's groove to the cabinet top (rails)
    expect(dims(byKey(g.parts, 'back'))).toEqual([600 - 36 + 16 - 1, 870 - (100 + 18 - 8 + 0.5), 6])
    // shelf: 1 mm clear each side; from the front setback (20) to 2 mm off the back (back face at 560-12-6.5)
    expect(dims(byKey(g.parts, 'shelf-1'))).toEqual([562, 541.5 - 20 - 2, 18])
    // two full-overlay doors: 3 mm gap, base door from the toe kick to 3 mm under the top
    expect(dims(byKey(g.parts, 'door-left'))).toEqual([870 - 3 - 100, (600 - 6) / 2, 18])
    // toe-kick notch 100 x 60 at the bottom front corner of each side
    expect(byKey(g.parts, 'side-right')!.outline).toEqual([{ x: 100, y: 0 }, { x: 870, y: 0 }, { x: 870, y: 560 }, { x: 0, y: 560 }, { x: 0, y: 60 }, { x: 100, y: 60 }])
  })
  it('E4-02 wall 600 x 720 x 320: full top and bottom in dados, doors 1.5 mm inside top and bottom', () => {
    const g = gen(tpl('tpl-wall-2door'), lib)
    expect(g.violations).toEqual([])
    expect(dims(byKey(g.parts, 'top'))).toEqual([580, 320, 18])
    expect(dims(byKey(g.parts, 'back'))).toEqual([579, 720 - 2 * (18 - 8 + 0.5), 6])
    expect(dims(byKey(g.parts, 'door-left'))).toEqual([717, 297, 18])
    expect(byKey(g.parts, 'side-left')!.outline).toBeUndefined()
  })
  it('E4-03 back variants: rabbet (no setback) and applied (carcass shortened by the back)', () => {
    const r = gen({ ...tpl('tpl-base-2door'), back: { ...tpl('tpl-base-2door').back, type: 'rabbet' } }, lib)
    expect(r.violations).toEqual([])
    const groove = byKey(r.parts, 'side-right')!.ops.find((o) => o.kind === 'groove' && o.purpose === 'back-groove')
    expect(groove && groove.kind === 'groove' && groove.open.y2).toBe(true) // open to the back edge
    const a = gen({ ...tpl('tpl-base-2door'), back: { ...tpl('tpl-base-2door').back, type: 'applied' } }, lib)
    expect(a.violations).toEqual([])
    expect(dims(byKey(a.parts, 'side-left'))).toEqual([870, 554, 18])
    expect(dims(byKey(a.parts, 'back'))).toEqual([600, 770, 6])
    expect(byKey(a.parts, 'side-left')!.ops.some((o) => o.kind === 'groove' && o.purpose === 'back-groove')).toBe(false)
  })
  it('E4-04 butt joints: dowels, confirmats and screws are drilled in pairs (side face + panel end) and counted', () => {
    for (const joinery of ['dowel', 'confirmat', 'screw'] as const) {
      const g = gen({ ...tpl('tpl-base-2door'), bottomJoint: 'butt', joinery, top: 'full' }, lib)
      expect(g.violations, joinery).toEqual([])
      const sideHoles = drills(byKey(g.parts, 'side-left')!, joinery === 'screw' ? 'screw-pilot' : joinery).length
      expect(sideHoles).toBe(6) // 3 along the 560 depth for the bottom and for the top
      const code = { dowel: 'DOWEL-8x30', confirmat: 'CONFIRMAT-7x50', screw: 'SCREW-4x50' }[joinery]
      expect(g.hardware.find((h) => h.hardwareCode === code)?.qty).toBe(12)
      const ends = byKey(g.parts, 'bottom')!.ops.filter((o) => o.kind === 'hdrill')
      expect(ends.length).toBe(joinery === 'screw' ? 0 : 6)
      for (const h of ends) if (h.kind === 'hdrill') expect(h.z).toBe(9) // centred in the 18 mm board
    }
  })
})

describe('Area 4: 32 mm system, hinges and slides', () => {
  it('E4-05 shelf pins: two rows per side on a 32 mm pitch, mirrored left/right, clear of grooves and edges', () => {
    for (const p of [tpl('tpl-base-2door'), tpl('tpl-wall-2door'), usTall(24), usBase(36), usWall(30)]) {
      const g = gen(p, lib)
      const L = byKey(g.parts, 'side-left')!
      const R = byKey(g.parts, 'side-right')!
      const pl = drills(L, 'shelf-pin')
      const pr = drills(R, 'shelf-pin')
      expect(pl.length).toBeGreaterThan(0)
      expect(pl.length).toBe(pr.length)
      // the same heights on both sides; front/back distances mirrored across the side's width
      const key = (o: DrillOp, w: number, mirror: boolean) => `${o.x}/${(mirror ? w - o.y : o.y).toFixed(3)}`
      expect(pl.map((o) => key(o, L.width, true)).sort()).toEqual(pr.map((o) => key(o, R.width, false)).sort())
      const xs = [...new Set(pl.map((o) => o.x))].sort((a, b) => a - b)
      for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeCloseTo(32, 6)
      expect(pr.every((o) => Math.abs(o.y - 37) < 1e-6 || o.y > 37)).toBe(true) // front row on the 37 mm line
      expect(g.violations).toEqual([])
    }
  })
  it('E4-06 hinge cups: Ø35 x 13.5 at 20.5 from the door edge; count by door height (2/3/4/5)', () => {
    const cases: [number, number][] = [[870, 2], [1100, 3], [1800, 4], [2133.6, 5]]
    for (const [h, n] of cases) {
      const p = { ...tpl('tpl-wall-2door'), height: h }
      const g = gen(p, lib)
      const d = byKey(g.parts, 'door-left')!
      const cups = drills(d, 'hinge-cup')
      expect(cups.length, `door ${h}`).toBe(n)
      for (const c of cups) {
        expect(c.diameter).toBe(35)
        expect(c.depth).toBe(13.5)
        expect(c.y).toBeCloseTo(20.5, 6)
      }
      expect(drills(byKey(g.parts, 'door-right')!, 'hinge-cup').every((c) => Math.abs(c.y - (d.width - 20.5)) < 1e-6)).toBe(true)
      expect(g.hardware.find((x) => x.hardwareCode === 'SALICE-110-SC')?.qty).toBe(2 * n)
      expect(g.hardware.find((x) => x.hardwareCode === 'SALICE-B2VGV-H3')?.qty).toBe(2 * n)
    }
  })
  it('E4-07 every hinge cup has its two plate screws on the hinge-side panel: 37 back, ±16 about the cup centre', () => {
    for (const p of [tpl('tpl-base-2door'), tpl('tpl-base-1door'), tpl('tpl-wall-2door'), usTall(24), tpl('tpl-us-blind-base-36')]) {
      const g = gen(p, lib)
      const tk = p.kind === 'base' && p.toeKick.enabled ? p.toeKick.height : 0
      const z0 = p.kind === 'base' ? tk : p.doors.gap / 2
      for (const door of g.parts.filter((x) => x.role === 'door')) {
        const cups = drills(door, 'hinge-cup')
        const leftHinged = cups[0].y < door.width / 2
        const side = byKey(g.parts, leftHinged ? 'side-left' : 'side-right')!
        const holes = drills(side) // plate screws share the 37 mm row with the shelf pins (same Ø5 hole)
        const front = (o: DrillOp) => (leftHinged ? side.width - o.y : o.y)
        for (const c of cups) {
          const z = z0 + c.x
          for (const dz of [-16, 16]) {
            const hit = holes.find((o) => Math.abs(o.x - (z + dz)) < 0.01 && Math.abs(front(o) - 37) < 0.01 && o.diameter === 5)
            expect(hit, `${door.key}: plate screw at ${z + dz}`).toBeTruthy()
          }
        }
      }
    }
  })
  it('E4-08 Blum TANDEM by inside depth: 15/18/21 in at 404/480/557 mm; holes on the 37 line; box sizes', () => {
    const base = () => tpl('tpl-base-drawers')
    const insideOf = (depth: number) => depth - 12 - 6.5
    const cases: [number, string][] = [[404 + 18.5, '563H3810B'], [480 + 18.5, '563H4570B'], [556.9 + 18.5, '563H4570B'], [557 + 18.5, '563H5330B'], [609.6, '563H5330B']]
    for (const [depth, code] of cases) {
      const g = gen({ ...base(), depth }, lib)
      expect(g.hardware.some((h) => h.hardwareCode === code && h.qty === 3), `depth ${depth} inside ${insideOf(depth)}`).toBe(true)
      expect(g.warnings).toEqual([])
      expect(g.violations).toEqual([])
    }
    const g = gen(base(), lib) // 560 deep: 18 in runner, holes 261 and 453 from the front, 37 above each opening
    const R = byKey(g.parts, 'side-right')!
    const L = byKey(g.parts, 'side-left')!
    const sl = drills(R, 'slide')
    expect([...new Set(sl.map((o) => o.y))].sort((a, b) => a - b)).toEqual([261, 453])
    expect(drills(L, 'slide').map((o) => `${o.x}/${(L.width - o.y).toFixed(3)}`).sort()).toEqual(sl.map((o) => `${o.x}/${o.y.toFixed(3)}`).sort())
    const frontH = (870 - 3 - 100 - 2 * 3) / 3
    expect([...new Set(sl.map((o) => o.x))].sort((a, b) => a - b).map((x) => +x.toFixed(2))).toEqual([0, 1, 2].map((i) => +(100 + i * (frontH + 3) + 37).toFixed(2)))
    // box: inside width = opening - 42, sides 16 mm, box height = front - 14 - 6, length = runner
    expect(dims(byKey(g.parts, 'drawer-1-subfront'))).toEqual([600 - 36 - 42, +(frontH - 20).toFixed(3), 16])
    expect(dims(byKey(g.parts, 'drawer-1-side-l'))).toEqual([457, +(frontH - 20).toFixed(3), 16])
    expect(dims(byKey(g.parts, 'drawer-front-1'))).toEqual([+frontH.toFixed(3), 597, 18])
    const hooks = drills(byKey(g.parts, 'drawer-1-back')!, 'slide')
    expect(hooks.map((o) => [o.x, o.y, o.diameter, o.depth])).toEqual([[7, 11, 6, 10], [515, 11, 6, 10]])
  })
  it('E4-09 too shallow for any runner, and an 18 mm box side, are warned about (inch shop text)', () => {
    const p = { ...tpl('tpl-base-drawers'), depth: 300 }
    expect(gen(p, lib, 'in').warnings.join(' ')).toMatch(/under the 15-29\/32"|minimum inside depth/)
    const q = { ...tpl('tpl-base-drawers'), drawers: { ...tpl('tpl-base-drawers').drawers, boxMaterialId: 'mat-pb18-white' } }
    expect(gen(q, lib).warnings.join(' ')).toMatch(/Blum TANDEM allows drawer sides up to 16 mm/)
  })
})

describe('Area 4: edgeband cut-size compensation', () => {
  it('E4-10 a door banded all round with 1 mm is cut 2 mm smaller each way; its cups move with it', () => {
    const d = defaultAppData()
    const j = job([cab(tpl('tpl-base-2door'))])
    const inst = expandJob(j, d.library, d.settings).instances.find((i) => i.part.key === 'door-left')!
    expect([inst.part.length, inst.part.width]).toEqual([767, 297])
    expect([inst.cutLength, inst.cutWidth]).toEqual([765, 295])
    expect(inst.ops.filter((o) => o.kind === 'drill').map((o) => (o.kind === 'drill' ? [o.x, o.y] : []))).toEqual([[88, 19.5], [664, 19.5]])
  })
  it('E4-11 pre-mill adds to every banded edge only; unbanded edges and their holes do not move', () => {
    const d = defaultAppData()
    d.settings.nesting.premill = 0.5
    const j = job([cab(tpl('tpl-base-2door'))])
    const insts = expandJob(j, d.library, d.settings).instances
    const door = insts.find((i) => i.part.key === 'door-left')!
    expect([door.cutLength, door.cutWidth]).toEqual([766, 296])
    const side = insts.find((i) => i.part.key === 'side-right')! // front edge (L1) banded 1 mm
    expect([side.cutLength, side.cutWidth]).toEqual([870, 559.5])
    const shelf = insts.find((i) => i.part.key === 'shelf-1')! // front banded 0.4 mm
    expect([shelf.cutLength, shelf.cutWidth]).toEqual([562, 519.6])
    const back = insts.find((i) => i.part.key === 'back')!
    expect([back.cutLength, back.cutWidth]).toEqual([back.part.length, back.part.width])
    // the side's toe-kick notch and front pin row are measured from the finished (banded) front edge
    expect(side.outline).toContainEqual({ x: 100, y: 59.5 })
    expect(side.ops.some((o) => o.kind === 'drill' && Math.abs(o.y - 36.5) < 1e-6)).toBe(true)
  })
  it('E4-12 quantity: a cabinet made 3 times gives 3x the parts and hardware, numbered B1.1..B1.3', () => {
    const d = defaultAppData()
    const one = expandJob(job([cab(tpl('tpl-base-2door'))]), d.library, d.settings)
    const three = expandJob(job([cab(tpl('tpl-base-2door'), 'c1', 'B1', 3)]), d.library, d.settings)
    expect(three.instances.length).toBe(3 * one.instances.length)
    expect(new Set(three.instances.map((i) => i.uid)).size).toBe(three.instances.length)
    expect([...new Set(three.instances.map((i) => i.cabinetNumber))]).toEqual(['B1.1', 'B1.2', 'B1.3'])
    for (const h of one.hardware) expect(three.hardware.find((x) => x.code === h.code)!.qty).toBe(3 * h.qty)
  })
})

describe('Area 4: corners, fillers and end panels', () => {
  it('E4-13 blind corner (left and right, base and wall): one door on the open side, panel over the blind part, face adds up', () => {
    for (const id of ['tpl-us-blind-base-36', 'tpl-us-blind-wall-24']) {
      for (const blindSide of ['left', 'right'] as const) {
        const p = tpl(id)
        p.corner = { ...(p.corner as Extract<CarcassParams['corner'], { type: 'blind' }>), blindSide }
        const g = gen(p, lib)
        expect(g.violations, `${id} ${blindSide}`).toEqual([])
        const door = byKey(g.parts, 'door')!
        const panel = byKey(g.parts, 'blind-panel')!
        expect(door.width + panel.width + 1.5 * p.doors.gap).toBeCloseTo(p.width, 6)
        const cups = drills(door, 'hinge-cup')
        // hinged on the open side: blind left = hinge right
        expect(cups.every((c) => (blindSide === 'left' ? c.y > door.width / 2 : c.y < door.width / 2))).toBe(true)
        expect(drills(byKey(g.parts, blindSide === 'left' ? 'side-right' : 'side-left')!, 'mounting-plate').length + drills(byKey(g.parts, blindSide === 'left' ? 'side-right' : 'side-left')!, 'shelf-pin').length).toBeGreaterThan(0)
      }
    }
    const withDrawers = { ...tpl('tpl-us-blind-base-36'), drawers: { count: 2, frontHeight: 150, slide: 'auto' as const } }
    expect(gen(withDrawers, lib).warnings.join(' ')).toMatch(/Drawers are left out of a blind corner/)
  })
  it('E4-14 pie-cut corner (left and right, base and wall): L bottom/top/shelves, two backs, two doors, all holes on the parts', () => {
    for (const id of ['tpl-us-pie-base-36', 'tpl-us-pie-wall-24']) {
      for (const side of ['left', 'right'] as const) {
        for (const backType of ['groove', 'rabbet', 'applied'] as const) {
          const p = tpl(id)
          p.corner = { ...(p.corner as Extract<CarcassParams['corner'], { type: 'pie-cut' }>), side }
          p.back = { ...p.back, type: backType }
          const g = gen(p, lib)
          expect(g.violations, `${id} ${side} ${backType}: ${summarize(g.violations)}`).toEqual([])
          for (const k of ['bottom', 'top', 'shelf-1']) expect(byKey(g.parts, k)!.shape, k).toBe('L')
          expect(g.parts.filter((x) => x.role === 'door').length).toBe(2)
          expect(g.parts.filter((x) => x.role === 'back').length).toBe(2)
          const shelves = g.parts.filter((x) => x.role === 'shelf').length
          expect(g.hardware.find((h) => h.hardwareCode === 'PIN-5')?.qty).toBe(4 * shelves)
        }
      }
    }
    const short = tpl('tpl-us-pie-base-36')
    short.width = 500
    const g = gen(short, lib)
    expect(g.parts).toEqual([])
    expect(g.warnings.join(' ')).toMatch(/nothing is built/)
  })
  it('E4-15 fillers: strip in the door board from the toe kick up, return in the carcass board, scribe on the wall side', () => {
    const p = tpl('tpl-us-filler-3')
    p.panel = { type: 'filler', returnDepth: 76.2, returnSide: 'left', scribe: 12.7, scribeSide: 'right' }
    const g = gen(p, lib)
    const strip = byKey(g.parts, 'filler')!
    expect([strip.length, strip.width]).toEqual([774.7, 88.9])
    expect(strip.scribe?.amount).toBe(12.7)
    expect(strip.edges[strip.scribe!.edge]).toBeUndefined() // never banded on the scribed edge
    expect(Object.values(strip.edges).filter(Boolean).length).toBe(1)
    expect(dims(byKey(g.parts, 'filler-return'))).toEqual([774.7, 76.2, 18])
    expect(gen({ ...p, width: 0 }, lib).warnings).toEqual(['A filler needs a width.'])
    const both = gen({ ...p, width: 20, panel: { ...p.panel!, returnSide: 'both' } as CarcassParams['panel'] }, lib)
    expect(both.warnings.join(' ')).toMatch(/too narrow/)
  })
  it('E4-16 end panels: flush/proud front, scribe at the back, toe-kick notch on a base, none on a wall panel', () => {
    const b = gen(tpl('tpl-us-end-base'), lib)
    const e = byKey(b.parts, 'end-panel')!
    expect([e.length, e.width, e.thickness]).toEqual([876.3, 640.3, 18])
    expect(e.outline).toBeTruthy()
    const proud = tpl('tpl-us-end-base')
    proud.panel = { ...(proud.panel as Extract<CarcassParams['panel'], { type: 'end-panel' }>), front: 'proud', proud: 6.35 }
    expect(byKey(gen(proud, lib).parts, 'end-panel')!.width).toBeCloseTo(609.6 + 18 + 12.7 + 6.35, 6)
    const w = gen(tpl('tpl-us-end-wall'), lib)
    expect(byKey(w.parts, 'end-panel')!.outline).toBeUndefined()
    expect(Object.values(byKey(w.parts, 'end-panel')!.edges).filter(Boolean).length).toBe(3) // front, top and underside
  })
})

describe('Area 4: real jobs', () => {
  it('E4-17 Hartley library: 12 open bookcases build with no warnings; each has 5 shelves, no doors, sound holes', () => {
    const d = defaultAppData()
    const j = libraryJob()
    const ex = expandJob(j, d.library, d.settings)
    expect(ex.warnings).toEqual([])
    for (const c of j.cabinets) {
      const g = gen(c.params, d.library, 'in')
      expect(g.violations, c.number).toEqual([])
      if (c.params.panel) continue
      expect(g.parts.filter((p) => p.role === 'shelf').length, c.number).toBe(c.params.shelves.count)
      expect(g.parts.filter((p) => p.role === 'door').length, c.number).toBe(c.params.doors.count)
    }
    const out = runJob(j, d)
    expect(out.issues.filter((i) => i.severity === 'error')).toEqual([])
    expect(out.instances.filter((i) => i.cam).length).toBe(9) // table: top, 4 legs, 2 + 2 aprons
  })
  it('E4-18 a US kitchen run and a metric vanity: every cabinet passes the geometric checks and the export check', () => {
    const us = [usBase(36), usBase(18), usDrawerBase(18), usDrawerBase(24), usWall(30), usWall(15), usTall(24), tpl('tpl-us-blind-base-36'), tpl('tpl-us-pie-base-36'), tpl('tpl-us-filler-3'), tpl('tpl-us-end-base')]
    const metric = [{ ...tpl('tpl-sink-base'), width: 900, depth: 480 }, { ...tpl('tpl-base-drawers'), width: 450, depth: 480 }, { ...tpl('tpl-base-1door'), width: 300, depth: 480 }]
    for (const [units, list] of [['in', us], ['mm', metric]] as const) {
      const d = defaultAppData()
      d.settings.units = units
      for (const p of list) expect(gen(p, d.library, units).violations).toEqual([])
      const out = runJob(job(list.map((p, i) => cab(p, `c${i}`, `B${i + 1}`))), d)
      expect(out.issues.filter((i) => i.severity === 'error').map((i) => `${i.code} ${i.message}`)).toEqual([])
      expect(out.instances.every((i) => i.cutLength > 0 && i.cutWidth > 0)).toBe(true)
    }
  })
  it('E4-19 realistic size sweep (widths 9"-48", depths 12"-30", heights 12"-96"): no hole off its part, in a groove, or through', () => {
    const bad: string[] = []
    for (const w of [9, 12, 15, 18, 21, 24, 27, 30, 33, 36, 42, 48])
      for (const make of [usBase, usWall, usTall, usDrawerBase] as const)
        for (const depth of make === usWall ? [12, 15] : [12, 18, 21, 24, 30]) {
          const p = make(w)
          p.depth = depth * 25.4
          const g = gen(p, lib)
          if (g.violations.length) bad.push(`${make.name} ${w}x${depth}: ${summarize(g.violations)}`)
        }
    for (const h of [12, 15, 18, 24, 30, 36, 42, 84, 90, 96]) {
      const g = gen({ ...usWall(30), height: h * 25.4 }, lib)
      if (g.violations.length) bad.push(`wall h${h}: ${summarize(g.violations)}`)
    }
    expect(bad).toEqual([])
  })
})

describe('Area 4: library edits that propagate to existing jobs', () => {
  it('E4-20 "Update these jobs": a thicker carcass board changes the parts of an existing job', () => {
    const d = defaultAppData()
    d.jobs = [job([cab(tpl('tpl-base-2door'))])]
    const before = d.library.materials.find((m) => m.id === 'mat-pb18-white')!
    expect(listConsumers(d.jobs, 'material', before).map((u) => u.cabinets.length)).toEqual([1])
    applyUpdate(d, 'material', before, { ...before, thickness: 19 })
    const g = gen(d.jobs[0].cabinets[0].params, d.library)
    expect(byKey(g.parts, 'side-left')!.thickness).toBe(19)
    expect(byKey(g.parts, 'bottom')!.length).toBe(600 - 38 + 16)
  })
  it('E4-21 "Keep old values": the job moves to a kept copy and builds as before; new work uses the edit', () => {
    const d = defaultAppData()
    d.jobs = [job([cab(tpl('tpl-base-2door'))])]
    const before = d.library.materials.find((m) => m.id === 'mat-pb18-white')!
    applyKeep(d, 'material', before, { ...before, thickness: 19 })
    const p = d.jobs[0].cabinets[0].params
    expect(p.carcassMaterialId).not.toBe('mat-pb18-white')
    expect(byKey(gen(p, d.library).parts, 'side-left')!.thickness).toBe(18)
    expect(byKey(gen(tpl('tpl-base-2door'), d.library).parts, 'side-left')!.thickness).toBe(19)
  })
  it('E4-22 hardware: a plate setback edit is pinned on "keep" and followed on "update"; hinge cups are written to the doors', () => {
    const d = defaultAppData()
    d.jobs = [job([cab(tpl('tpl-base-1door'))])]
    const plate = d.library.hardware.find((h) => h.id === 'hw-plate')!
    const next = { ...plate, plateSetback: 40 }
    const keep = clone(d)
    applyKeep(keep, 'hardware', plate, next)
    const c = keep.jobs[0].cabinets[0]
    expect(c.pin?.hardware?.['hw-plate']?.plateSetback ?? 37).toBe(37)
    const upd = clone(d)
    applyUpdate(upd, 'hardware', plate, next)
    expect(upd.jobs[0].cabinets[0].pin?.hardware?.['hw-plate']).toBeUndefined()
    const hinge = d.library.hardware.find((h) => h.id === 'hw-hinge')!
    applyUpdate(upd, 'hardware', hinge, { ...hinge, cupCentre: 22.5 })
    expect(upd.jobs[0].cabinets[0].params.doors.cupEdgeDistance).toBe(22.5)
  })
  it('E4-23 a board deleted while a part still points at it: the part is not nested and the export is refused', () => {
    const d = defaultAppData()
    const c = cab(tpl('tpl-base-2door'))
    c.overrides = { 'shelf-1': { materialId: 'gone' } }
    const out = runJob(job([c]), d)
    expect(out.issues.some((i) => i.severity === 'error' && i.code === 'NOT_NESTED')).toBe(true)
  })
})
