/** Area 3: Arrange along the walls (L and U kitchens, corners, fillers, end panels, openings, overflow). */
import { describe, expect, it } from 'vitest'
import { elevationOf } from '../../../src/core/elevation'
import { arrangeCabinets, cornerHints } from '../../../src/core/room'
import type { CarcassParams, Job } from '../../../src/core/types'
import { add, arrange, endPanel, newJob, ortizKitchen, usBase, usDrawerBase, usTall, usWall, vanity } from '../../../tests/polish-2-jobs'
import { BASE_PARAMS } from '../../../src/core/defaults'
import { DATA, LIB, clone, fillFirst, fpOf, gapsOf, inch, placer, preset, problems } from './_h'

const clean = (job: Job) => expect(problems(job)).toEqual({ overlaps: [], outside: [], blocked: [] })

describe('Area 3 arrange', () => {
  it('E3-01 L kitchen, blind-left base and wall corners: nothing overlaps or runs past a wall; the left run butts the blind panel face', () => {
    const job = newJob('L1', 'L', { width: inch(144), depth: inch(120), height: inch(96) })
    add(job, 'b', usBase(24)); add(job, 'b', usBase(30))
    add(job, 'blind', preset('tpl-us-blind-base-36'))
    add(job, 'b', usBase(36)); add(job, 'b', usBase(24)); add(job, 'd', usDrawerBase(18))
    add(job, 'w', usWall(30)); add(job, 'bw', preset('tpl-us-blind-wall-24')); add(job, 'w', usWall(36)); add(job, 'w', usWall(30))
    arrange(job, DATA)
    clean(job)
    const blind = fpOf(job, 'B3')
    const b2 = fpOf(job, 'B2')
    // pulled 3" off the left wall; the return butts the face of its blind panel (the door board in front of its box)
    expect(blind.x).toBeCloseTo(inch(3), 6)
    const doorT = LIB.materials.find((m) => m.id === job.cabinets[2].params.doorMaterialId)!.thickness
    expect(b2.y + b2.d).toBeCloseTo(blind.y - doorT, 6)
    // every cabinet has a wall elevation it faces from
    const place = placer(job)
    for (const c of job.cabinets) expect(['back', 'left', 'right'].some((w) => elevationOf(job.cabinets, job.room!, w as 'back', place, LIB).some((e) => e.id === c.id && e.faces)), c.number).toBe(true)
  })

  it('E3-02 L kitchen, blind-right: the mirror image (run on the right wall, turned 90)', () => {
    const job = newJob('L2', 'L', { width: inch(144), depth: inch(120), height: inch(96) })
    add(job, 'b', usBase(36)); add(job, 'b', usBase(24))
    const br = preset('tpl-us-blind-base-36')
    if (br.corner?.type === 'blind') br.corner.blindSide = 'right'
    add(job, 'blind', br)
    add(job, 'b', usBase(24)); add(job, 'b', usBase(30))
    arrange(job, DATA)
    clean(job)
    const blind = fpOf(job, 'B3')
    expect(blind.x + blind.w).toBeCloseTo(inch(144 - 3), 6)
    for (const n of ['B4', 'B5']) {
      expect(job.cabinets.find((c) => c.number === n)!.placement!.rotation).toBe(90)
      expect(fpOf(job, n).x + fpOf(job, n).w).toBeCloseTo(inch(144), 6)
    }
  })

  it('E3-03 U kitchen with a pie-cut in each back corner (bases and wall cabinets): clean, and both walls show each pie-cut', () => {
    const job = newJob('U1', 'U', { width: inch(132), depth: inch(120), height: inch(96) })
    add(job, 'b', usBase(24)); add(job, 'b', usBase(30))
    add(job, 'pie', preset('tpl-us-pie-base-36'))
    add(job, 'b', usBase(30)); add(job, 'b', usBase(30))
    const pr = preset('tpl-us-pie-base-36')
    if (pr.corner?.type === 'pie-cut') pr.corner.side = 'right'
    add(job, 'pie', pr)
    add(job, 'b', usBase(24)); add(job, 'b', usBase(18))
    add(job, 'w', usWall(30)); add(job, 'pw', preset('tpl-us-pie-wall-24')); add(job, 'w', usWall(36))
    const pwr = preset('tpl-us-pie-wall-24')
    if (pwr.corner?.type === 'pie-cut') pwr.corner.side = 'right'
    add(job, 'pwr', pwr); add(job, 'w', usWall(30))
    arrange(job, DATA)
    clean(job)
    expect(cornerHints(job.cabinets)).toEqual([])
    const place = placer(job)
    const on = (wall: 'back' | 'left' | 'right') => elevationOf(job.cabinets, job.room!, wall, place, LIB).map((e) => e.number)
    expect(on('left')).toEqual(expect.arrayContaining(['B1', 'B2', 'B3', 'W1', 'W2']))
    expect(on('right')).toEqual(expect.arrayContaining(['B6', 'B7', 'B8', 'W4', 'W5']))
    expect(on('back')).toEqual(expect.arrayContaining(['B3', 'B4', 'B5', 'B6', 'W2', 'W3', 'W4']))
    // the back run exactly fills the space between the two pie-cuts (36 + 30 + 30 + 36 = 132)
    expect(gapsOf(job)).toEqual([])
  })

  it('E3-04 a blind corner set to stand on the side wall (both hands): its blind end in the back corner, the back run butting its face', () => {
    for (const hand of ['left', 'right'] as const) {
      const job = newJob(`S-${hand}`, 'S', { width: inch(144), depth: inch(120), height: inch(96) })
      const b = preset('tpl-us-blind-base-36')
      // on the left wall the blind side is the cabinet's right (towards the back corner), and the other way round
      if (b.corner?.type === 'blind') Object.assign(b.corner, { wall: 'side', blindSide: hand === 'left' ? 'right' : 'left' })
      if (hand === 'left') { add(job, 'b', usBase(24)); add(job, 'blind', b); add(job, 'b', usBase(36)); add(job, 'b', usBase(30)) }
      else { add(job, 'b', usBase(36)); add(job, 'b', usBase(30)); add(job, 'blind', b); add(job, 'b', usBase(24)) }
      arrange(job, DATA)
      expect(problems(job), hand).toEqual({ overlaps: [], outside: [], blocked: [] })
      const corner = job.cabinets.find((c) => c.params.corner)!
      expect(corner.placement!.rotation).toBe(hand === 'left' ? 270 : 90)
      const f = fpOf(job, corner.number)
      // its blind end towards the back wall, pulled out by its pull-out clearance
      expect(f.y + f.d).toBeCloseTo(inch(120 - 3), 6)
    }
  })

  it('E3-05 real job (Ortiz kitchen: blind corner, end panels both ends, 121" wall, filled): clean, the run ends exactly on the wall', () => {
    const job = ortizKitchen(clone(DATA))
    clean(job)
    expect(gapsOf(job)).toEqual([])
    const back = job.cabinets.filter((c) => c.placement!.rotation === 0)
    const end = Math.max(...back.map((c) => fpOf(job, c.number).x + fpOf(job, c.number).w))
    expect(end).toBeCloseTo(job.room!.width, 6)
    // pressing Arrange again changes nothing
    const laid = arrangeCabinets(job.cabinets, job.room!, LIB)
    for (const c of job.cabinets) {
      expect(laid[c.id].x).toBeCloseTo(c.placement!.x, 3)
      expect(laid[c.id].y).toBeCloseTo(c.placement!.y, 3)
      expect(laid[c.id].rotation).toBe(c.placement!.rotation)
    }
  })

  it('E3-06 wall cabinets that do not fit on the back wall are still given a place against a wall (as the bases are, on the return)', () => {
    const job = newJob('W1', 'w', { width: inch(96), depth: inch(120), height: inch(96) })
    add(job, 'b', usBase(36)); add(job, 'b', usBase(36)); add(job, 'b', usBase(36))
    add(job, 'w', usWall(36)); add(job, 'w', usWall(36)); add(job, 'w', usWall(36)); add(job, 'w', usWall(30))
    const laid = arrangeCabinets(job.cabinets, job.room!, LIB)
    // the third base returns on the left wall, facing the room
    expect(laid[job.cabinets[2].id]).toMatchObject({ rotation: 270, x: 0 })
    // expected: every cabinet is laid out, none left at the fallback (0, 0) on top of each other
    const unplaced = job.cabinets.filter((c) => !laid[c.id]).map((c) => c.number)
    expect(unplaced).toEqual([])
    expect(problems(job).overlaps).toEqual([])
  })

  it('E3-07 openings in the way: Arrange keeps out of a door and of overlapping openings, and survives one wider than its wall', () => {
    const job = newJob('O1', 'o', { width: inch(144), depth: inch(120), height: inch(96) })
    job.room!.openings = [
      { id: 'd1', kind: 'door', wall: 'back', at: inch(30), width: inch(36), height: inch(80), sill: 0 },
      { id: 'o2', kind: 'opening', wall: 'back', at: inch(50), width: inch(30), height: inch(80), sill: 0 },
    ]
    add(job, 'b', usBase(30)); add(job, 'b', usBase(30)); add(job, 'b', usBase(24)); add(job, 'w', usWall(30)); add(job, 'w', usWall(30))
    const place = placer(job)
    for (const c of job.cabinets) {
      const f = fpOf(job, c.number)
      if (place(c).rotation !== 0) continue
      // nothing on the back wall stands in 30"..80"
      expect(f.x + f.w <= inch(30) + 0.5 || f.x >= inch(80) - 0.5, `${c.number} at ${f.x / 25.4}`).toBe(true)
    }
    expect(problems(job).overlaps).toEqual([])
    // adversarial: an opening wider than the wall, and one with a negative start: no throw, no endless loop
    job.room!.openings = [{ id: 'huge', kind: 'opening', wall: 'back', at: -inch(10), width: inch(400), height: inch(80), sill: 0 }]
    const laid = arrangeCabinets(job.cabinets, job.room!, LIB)
    expect(Object.keys(laid).length).toBeGreaterThan(0)
    for (const p of Object.values(laid)) expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true)
  })

  it('E3-08 real job, metric vanity in a 1200 mm alcove: 600 + 450 arranged, Fill gap leaves the run exactly wall to wall', () => {
    const job = newJob('MV', 'vanity', { width: 1200, depth: 1500, height: 2400 })
    const p = (w: number): CarcassParams => ({ ...clone(BASE_PARAMS), width: w })
    add(job, 'Vanity 600', p(600)); add(job, 'Drawers 450', p(450))
    arrange(job, DATA)
    expect(gapsOf(job).map((g) => g.total)).toEqual([150])
    fillFirst(job, 'one')
    expect(problems(job, 'mm')).toEqual({ overlaps: [], outside: [], blocked: [] })
    expect(gapsOf(job)).toEqual([])
    const f = job.cabinets.find((c) => c.params.panel?.type === 'filler')!
    expect(f.params.width).toBe(150)
    expect(fpOf(job, f.number).x + 150).toBe(1200)
  })

  it('E3-09 real job (Patel vanity, tall + walls laundry): the tour jobs still arrange clean', () => {
    clean(vanity(clone(DATA)))
    const job = newJob('LA', 'laundry', { width: inch(84), depth: inch(72), height: inch(96) })
    add(job, 't', usTall(24)); add(job, 'w', usWall(36)); add(job, 'w', usWall(24))
    clean(job)
    // the wall cabinets skip the tall's span
    expect(fpOf(job, 'W1').x).toBeCloseTo(inch(24), 6)
    void endPanel
  })
})
