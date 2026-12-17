/** Area 3: the Hartley library room (168" x 144" x 96") as a real job, its site re-measure, and timings. */
import { describe, expect, it } from 'vitest'
import { buildCabinet } from '../../../src/core/construction/carcass'
import { defaultAppData } from '../../../src/core/defaults'
import { elevationOf, WALLS } from '../../../src/core/elevation'
import { openingConflicts } from '../../../src/core/openings'
import { arrangeCabinets, fillersPastWall, planBoxes, pushNeighbours, roomProblems, runGaps, segmentOf, snapBackToWall, snapPlacement } from '../../../src/core/room'
import { roomSnapshot } from '../../../src/core/roomUndo'
import type { CabinetInstance, Job } from '../../../src/core/types'
import { add, arrange, newJob, usBase, usTall, usWall } from '../../../tests/polish-2-jobs'
import { libraryJob } from '../../../tests/library-1-jobs'
import { LIB, RoomHistory, arrangeAll, byNo, clone, gapsOf, inch, placer, problems, resize, roomState } from './_h'

describe('Area 3 real job: the Hartley library', () => {
  it('E3-90 as built: nothing overlaps or runs past a wall, the sliding door is a note, all twelve units show facing you on their four walls', () => {
    const job = libraryJob()
    expect(job.room).toMatchObject({ width: inch(168), depth: inch(144), height: inch(96) })
    expect(problems(job)).toEqual({ overlaps: [], outside: [], blocked: [] })
    const place = placer(job)
    const hits = openingConflicts(job.cabinets, (c) => planBoxes(c as CabinetInstance, place(c as CabinetInstance)), job.room!)
    expect(hits.filter((h) => !h.intended)).toEqual([])
    const faced = WALLS.flatMap((w) => elevationOf(job.cabinets, job.room!, w.id, place, LIB).filter((e) => e.faces).map((e) => e.number))
    expect(faced.sort()).toEqual(job.cabinets.map((c) => c.number).sort())
    // open bookcases: five shelf lines each
    for (const w of WALLS) for (const e of elevationOf(job.cabinets, job.room!, w.id, place, LIB)) expect(e.divisions.filter((d) => d.kind === 'shelf'), e.number).toHaveLength(5)
  })

  it('E3-91 site re-measure, the room is 167-1/2" wide: the four units now past the right wall are named, and can be put right from the Room tab', () => {
    const job = libraryJob()
    const h = new RoomHistory(job)
    const start = roomState(job)
    h.edit('Room width', (j) => (j.room = { ...j.room!, width: inch(167.5) }))
    expect(problems(job).outside.sort()).toEqual(['T11', 'T6', 'T7', 'T8'])
    // no filler is involved, so there is no "Shrink to fit" button; Fill gap offers nothing
    expect(fillersPastWall(job.cabinets, job.room!, placer(job), 'in')).toEqual([])
    expect(gapsOf(job)).toEqual([])
    // the right-wall units: Snap back to the wall (one click each)
    for (const n of ['T6', 'T7']) h.edit(`Snap ${n}`, (j) => (byNo(j, n).placement = snapBackToWall(byNo(j, n), byNo(j, n).placement!, j.room!)))
    // T11 (back wall, against the right wall): 1/2" narrower; its left end stays against T10
    h.edit('Width of T11', (j) => void resize(j, 'T11', (p) => (p.width = inch(23.5))))
    expect(byNo(job, 'T11').placement!.x).toBeCloseTo(inch(144), 6)
    // T8 (front wall, against the right wall): 1/2" narrower, then its X typed (see E3-93: the width alone leaves it past the wall)
    h.edit('Width of T8', (j) => void resize(j, 'T8', (p) => (p.width = inch(35.5))))
    h.edit('Move T8', (j) => (byNo(j, 'T8').placement = { ...byNo(j, 'T8').placement!, x: inch(132) }))
    expect(problems(job)).toEqual({ overlaps: [], outside: [], blocked: [] })
    for (const n of ['T6', 'T7']) expect(segmentOf(byNo(job, n), byNo(job, n).placement!, job.room!)).toBe('right')
    // and the whole revision undoes step by step
    expect(h.undo.length).toBe(6)
    while (h.undoOne());
    expect(roomState(job)).toEqual(start)
  })

  it('E3-93 site re-measure: a unit left 1/2" past a wall that moved in, made 1/2" narrower, ends on the wall', () => {
    const job = libraryJob()
    job.room = { ...job.room!, width: inch(167.5) }
    // T8 stands on the front wall, x 132"..168", its end against the right wall (now at 167-1/2")
    resize(job, 'T8', (p) => (p.width = inch(35.5)))
    const f = byNo(job, 'T8').placement!
    // expected: its wall end comes in to 167-1/2" (x stays 132"); actual: the end "held by the wall" stays at 168", x moves to 132-1/2"
    expect(problems(job).outside).not.toContain('T8')
    expect(f.x).toBeCloseTo(inch(132), 3)
  })

  it('E3-92 the warning bar\'s "Re-arrange along the back wall" on the hand-laid library: one undo brings the layout back', () => {
    const job = libraryJob()
    const h = new RoomHistory(job)
    const start = roomState(job)
    h.edit('Arrange', (j) => arrangeAll(j))
    // Arrange only knows the back wall and a left-wall return: the four-wall layout is gone
    expect(job.cabinets.filter((c) => c.placement!.rotation === 180 || c.placement!.rotation === 90)).toHaveLength(0)
    h.undoOne()
    expect(roomState(job)).toEqual(start)
  })
})

describe('Area 3 timings (measured, generous limits)', () => {
  it('E3-95 100 cabinets: arrange, room problems, gaps, an elevation, a neighbour push, a snap and an undo snapshot', () => {
    const d = defaultAppData()
    const job = newJob('PF', 'perf', { width: inch(2400), depth: inch(400), height: inch(96) })
    for (let i = 0; i < 100; i++) add(job, 'c', i % 3 === 0 ? usWall(30) : i % 7 === 0 ? usTall(24) : usBase(30))
    arrange(job, d)
    expect(job.cabinets.every((c) => c.placement)).toBe(true)
    d.jobs.push(job)
    for (let k = 0; k < 19; k++) d.jobs.push({ ...clone(job), id: `j${k}` })
    const place = (c: CabinetInstance) => c.placement!
    const ms: Record<string, number> = {}
    const t = (name: string, fn: () => void, n = 20) => {
      fn()
      const t0 = performance.now()
      for (let i = 0; i < n; i++) fn()
      ms[name] = Math.round(((performance.now() - t0) / n) * 100) / 100
    }
    t('arrangeCabinets', () => arrangeCabinets(job.cabinets, job.room!, d.library))
    t('roomProblems', () => roomProblems(job.cabinets, job.room!, place, d.library, 'in'))
    t('runGaps', () => runGaps(job.cabinets, job.room!, place, d.library))
    t('elevationOf(back)', () => elevationOf(job.cabinets, job.room!, 'back', place, d.library))
    t('snapPlacement (one drag move)', () => snapPlacement(job.cabinets[5].placement!, inch(30), inch(24), job.cabinets.map((o) => ({ x: o.placement!.x, y: o.placement!.y, w: o.params.width, d: o.params.depth, z: o.placement!.z, h: o.params.height })), job.room!, 12.7, { height: inch(34.5) }))
    t('buildCabinet x 100 (the Room tab rebuilds every cabinet on each change)', () => { for (const c of job.cabinets) buildCabinet(c, d.library) }, 5)
    t('JSON clone of the shop data, 20 jobs x 100 cabinets (the store clones it on every change, also each drag move)', () => void clone(d), 5)
    t('roomSnapshot (one undo step keeps two)', () => void roomSnapshot(job, job.room!), 10)
    const c0 = job.cabinets[1]
    t('pushNeighbours', () => { c0.params.width += 1; pushNeighbours(job.cabinets, c0.id, c0.params.width - 1, job.room!, d.library) }, 10)
    console.log('[area3 timings, ms per call, 100 cabinets]', JSON.stringify(ms, null, 1), 'undo snapshot bytes', JSON.stringify(roomSnapshot(job, job.room!)).length, 'shop data bytes', JSON.stringify(d).length)
    expect(ms.arrangeCabinets).toBeLessThan(20)
    expect(ms.roomProblems).toBeLessThan(50)
    expect(ms.pushNeighbours).toBeLessThan(50)
  })
})
