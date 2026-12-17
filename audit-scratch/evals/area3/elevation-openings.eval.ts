/** Area 3: elevations per wall, openings, plan and elevation labels. */
import { describe, expect, it } from 'vitest'
import { buildCabinet } from '../../../src/core/construction/carcass'
import { alongWall, elevationOf, frontDivisions, labelWidth, narrowLabelRows, placementFromElevation, planNumberLabels, WALLS, type WallId } from '../../../src/core/elevation'
import { blockedSpans, intendedText, newOpening, openingConflicts, openingConflictText, openingRoomSpan, openingsOutside, openingUnconfirmed, overlapWithOpening } from '../../../src/core/openings'
import { arrangeCabinets, footprint, planBoxes, wallBehind } from '../../../src/core/room'
import type { CabinetInstance, CabinetPlacement, Job, Room, RoomOpening } from '../../../src/core/types'
import { add, laundry, newJob, usBase, usTall, usWall } from '../../../tests/polish-2-jobs'
import { bookcase, cab, libraryJob } from '../../../tests/library-1-jobs'
import { DATA, LIB, clone, inch, pl, placer, problems } from './_h'

const room: Room = { width: inch(144), depth: inch(120), height: inch(96) }
const elev = (job: Job, wall: WallId) => elevationOf(job.cabinets, job.room!, wall, placer(job), LIB)
/** The walls on which a cabinet shows facing the viewer. */
const facedOn = (job: Job, n: string) => WALLS.map((w) => w.id).filter((w) => elev(job, w).some((e) => e.number === n && e.faces))

describe('Area 3 elevations', () => {
  it('E3-60 a cabinet with its back on a wall shows, facing you, in that wall\'s elevation, also when it stands in a corner of the room', () => {
    const job = newJob('EC', 'corners', { ...room })
    // turned to the left wall, in the back-left and the front-left corner; turned to the right wall in both right corners
    job.cabinets.push(cab('T1', bookcase(36), pl(0, 120 - 36, 270)))
    job.cabinets.push(cab('T2', bookcase(36), pl(0, 0, 270)))
    job.cabinets.push(cab('T3', bookcase(36), pl(144 - 12, 120 - 36, 90)))
    job.cabinets.push(cab('T4', bookcase(36), pl(144 - 12, 0, 90)))
    // and one in the middle of the left wall, which works
    job.cabinets.push(cab('T5', bookcase(36), pl(0, 42, 270)))
    expect(problems(job)).toEqual({ overlaps: [], outside: [], blocked: [] })
    expect(facedOn(job, 'T5')).toEqual(['left'])
    const got = Object.fromEntries(['T1', 'T2', 'T3', 'T4'].map((n) => [n, facedOn(job, n)]))
    expect(got).toEqual({ T1: ['left'], T2: ['left'], T3: ['right'], T4: ['right'] })
  })

  it('E3-61 talls only, arranged: six 24" talls in a 96" x 72" room (four on the back wall, two returned on the left) all show facing you on their wall', () => {
    const job = newJob('TO', 'talls', { width: inch(96), depth: inch(72), height: inch(96) })
    for (let i = 0; i < 6; i++) add(job, 't', usTall(24))
    expect(problems(job)).toEqual({ overlaps: [], outside: [], blocked: [] })
    const laid = arrangeCabinets(job.cabinets, job.room!, LIB)
    expect(job.cabinets.map((c) => laid[c.id].rotation)).toEqual([0, 0, 0, 0, 270, 270])
    expect(elev(job, 'back').filter((e) => e.faces).map((e) => e.number)).toEqual(['T1', 'T2', 'T3', 'T4'])
    // expected T5 and T6; actual: T6 (in the front-left corner) is given to the front wall, drawn from the back, and is missing here
    expect(elev(job, 'left').filter((e) => e.faces).map((e) => e.number).sort()).toEqual(['T5', 'T6'])
  })

  it('E3-62 the same with bases (no talls): a return that reaches the front corner loses its last base from the left wall too', () => {
    const job = newJob('BO', 'bases', { width: inch(96), depth: inch(72), height: inch(96) })
    for (let i = 0; i < 6; i++) add(job, 'b', usBase(24))
    expect(elev(job, 'left').filter((e) => e.faces).map((e) => e.number).sort()).toEqual(['B5', 'B6'])
  })

  it('E3-63 real job (Reyes laundry: a tall and two wall cabinets, no bases): the tall is in the back wall\'s elevation, full height', () => {
    const job = laundry(clone(DATA))
    const back = elev(job, 'back')
    expect(back.map((e) => e.number)).toEqual(['T1', 'W1', 'W2'])
    expect(back[0]).toMatchObject({ z: 0, h: inch(84), faces: true })
    expect(back[0].divisions.filter((d) => d.kind === 'door')).toHaveLength(2)
  })

  it('E3-64 Doors set to None: the elevation drops the doors at once and an open cabinet shows its shelves where the construction puts them', () => {
    const job = newJob('DN', 'doors', { ...room })
    add(job, 'b', usBase(30)); add(job, 't', usTall(24)); add(job, 'w', usWall(30))
    const kinds = (n: string) => elev(job, 'back').find((e) => e.number === n)!.divisions.map((d) => d.kind)
    expect(kinds('B1').filter((k) => k === 'door')).toHaveLength(2)
    for (const c of job.cabinets) c.params.doors.count = 0   // the Room tab's Doors: None
    for (const c of job.cabinets) {
      const item = elev(job, 'back').find((e) => e.id === c.id)!
      expect(item.divisions.some((d) => d.kind === 'door'), c.number).toBe(false)
      const shelves = item.divisions.filter((d) => d.kind === 'shelf')
      expect(shelves.length, c.number).toBe(c.params.shelves.count)
      // each shelf line at the built shelf's height (its top face), on the cabinet's own floor height
      const built = buildCabinet(c, LIB).parts.filter((p) => p.role === 'shelf').map((p) => p.frame.origin[2]).sort((a, b) => a - b)
      expect(shelves.map((d) => d.z1 - item.z).sort((a, b) => a - b).map((v) => Math.round(v * 10) / 10), c.number).toEqual(built.map((v) => Math.round(v * 10) / 10))
    }
    // open with no shelves: an empty box, no divisions but the toe kick
    job.cabinets[0].params.shelves.count = 0
    expect(kinds('B1')).toEqual(['toe'])
  })

  it('E3-65 side walls read as seen from the room: on the left wall the front wall is on your left, on the right wall the back wall is', () => {
    const job = libraryJob()
    expect(elev(job, 'left').map((e) => e.number)).toEqual(['T5', 'T4'])     // T5 (nearer the front wall) first
    expect(elev(job, 'right').map((e) => e.number)).toEqual(['T6', 'T7'])    // T6 (nearer the back wall) first
    expect(elev(job, 'front').map((e) => e.number)).toEqual(['T8', 'S1', 'T9'])
    expect(elev(job, 'back').map((e) => e.number)).toEqual(['T1', 'T2', 'T3', 'T10', 'T11'])
    for (const w of WALLS) for (const e of elev(job, w.id)) expect(e.faces, `${w.id} ${e.number}`).toBe(true)
    // the entry door on the front wall is drawn where the sliding unit covers it (65"..103" over 66"..102")
    const s1 = elev(job, 'front').find((e) => e.number === 'S1')!
    const door = job.room!.openings!.find((o) => o.id === 'op-entry')!
    expect(s1.x).toBeLessThanOrEqual(door.at)
    expect(s1.x + s1.w).toBeGreaterThanOrEqual(door.at + door.width)
  })

  it('E3-66 site re-measure, room 2" wider and deeper: the placed cabinets are still shown on their walls, or the room says they no longer stand on them', () => {
    const job = libraryJob()
    const before = Object.fromEntries(WALLS.map((w) => [w.id, elev(job, w.id).filter((e) => e.faces).map((e) => e.number)]))
    job.room = { ...job.room!, width: inch(170), depth: inch(146) }
    const after = Object.fromEntries(WALLS.map((w) => [w.id, elev(job, w.id).filter((e) => e.faces).map((e) => e.number)]))
    const p = problems(job)
    const warned = p.outside.length + p.overlaps.length > 0
    // expected: same elevations, or a warning to act on; actual: the back and right walls' elevations are empty and nothing is said
    expect(warned || JSON.stringify(after) === JSON.stringify(before), `back ${after.back} right ${after.right} warnings ${JSON.stringify(p)}`).toBe(true)
  })

  it('E3-67 an elevation drag maps back to the placement on every wall (round trip), and a raised wall cabinet shows at its height', () => {
    for (const rotation of [0, 90, 180, 270] as const) {
      const c = cab('W1', usWall(30))
      const wall = wallBehind(rotation)
      const start: CabinetPlacement = rotation === 0 ? pl(40, 108, 0, 54) : rotation === 180 ? pl(40, 0, 180, 54) : rotation === 270 ? pl(0, 40, 270, 54) : pl(132, 40, 90, 54)
      const job: Job = { ...newJob('E', 'e', { ...room }), cabinets: [{ ...c, placement: start }] }
      const item = elev(job, wall).find((e) => e.number === 'W1')!
      expect(item).toMatchObject({ faces: true, z: inch(54), h: inch(30) })
      const moved = placementFromElevation(start, c.params.width, c.params.depth, wall, item.x + inch(7), inch(60), job.room!)
      job.cabinets[0].placement = moved
      const again = elev(job, wall).find((e) => e.number === 'W1')!
      expect(again.x).toBeCloseTo(item.x + inch(7), 6)
      expect(again.z).toBeCloseTo(inch(60), 6)
      // the back stays on the wall
      const f = footprint(c.params.width, c.params.depth, moved)
      expect(alongWall(wall, f, job.room!).w).toBeCloseTo(inch(30), 6)
    }
  })

  it('E3-68 plan numbers on runs of narrow cabinets (3", 6", 9", 12", two- and three-digit numbers) never overlap each other', () => {
    for (const [rw, w, n0] of [[240, 9, 10], [240, 12, 10], [400, 12, 100], [144, 6, 10], [144, 3, 1]] as const) {
      const job = newJob('PL', 'pl', { width: inch(rw), depth: inch(144), height: inch(96) })
      for (let i = 0; i < 8; i++) job.cabinets.push(cab(`B${n0 + i}`, usBase(w), pl(i * w, 120)))
      const font = Math.max(job.room!.width, job.room!.depth) / 42   // PlanView's font
      const labels = planNumberLabels(job.cabinets, placer(job), font)
      const boxes = [...labels.entries()].map(([id, l]) => {
        const c = job.cabinets.find((x) => x.id === id)!
        const hw = labelWidth(c.number, l.size) / 2
        return { n: c.number, x0: l.x - hw, x1: l.x + hw, y0: l.y - l.size * 0.5, y1: l.y + l.size * 0.5 }
      })
      const hits: string[] = []
      for (let i = 0; i < boxes.length; i++) for (let k = i + 1; k < boxes.length; k++) {
        const a = boxes[i], b = boxes[k]
        if (a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0) hits.push(`${a.n}/${b.n}`)
      }
      expect(hits, `${w}" cabinets in a ${rw}" room`).toEqual([])
    }
  })

  it('E3-69 elevation numbers above narrow items side by side take different rows', () => {
    const job = newJob('NL', 'nl', { ...room })
    for (let i = 0; i < 6; i++) job.cabinets.push(cab(`F${10 + i}`, usBase(3), pl(i * 3, 96)))
    const items = elev(job, 'back')
    const font = Math.max(job.room!.width, job.room!.height) / 36
    const rows = narrowLabelRows(items, font * 0.6, () => true)
    const placed = items.map((it) => ({ cx: it.x + it.w / 2, half: labelWidth(it.number, font * 0.6) / 2, row: rows.get(it.id)! }))
    for (let i = 0; i < placed.length; i++) for (let k = i + 1; k < placed.length; k++) {
      const a = placed[i], b = placed[k]
      if (a.row === b.row) expect(Math.abs(a.cx - b.cx) >= a.half + b.half - 0.01, `${items[i].number}/${items[k].number}`).toBe(true)
    }
  })
})

describe('Area 3 doors, windows and openings', () => {
  const O = (wall: RoomOpening['wall'], at: number, width = 36, height = 80, sill = 0, kind: RoomOpening['kind'] = 'door'): RoomOpening => ({ id: `o-${wall}`, kind, wall, at: inch(at), width: inch(width), height: inch(height), sill: inch(sill) })

  it('E3-50 an opening on each wall: a cabinet with its back on that wall standing in it is flagged by exactly its overlap; beside it, clear', () => {
    for (const rotation of [0, 90, 180, 270] as const) {
      const wall = wallBehind(rotation)
      const r: Room = { ...room, openings: [O(wall, 40)] }
      const [lo] = openingRoomSpan(r.openings![0], r)
      // a 30" base whose span along the wall starts 10" before the opening's low end: 20" in it
      const along = lo - inch(10)
      const p: CabinetPlacement = rotation === 0 ? { x: along, y: r.depth - inch(24), rotation, z: 0 } : rotation === 180 ? { x: along, y: 0, rotation, z: 0 } : rotation === 270 ? { x: 0, y: along, rotation, z: 0 } : { x: r.width - inch(24), y: along, rotation, z: 0 }
      const job: Job = { ...newJob('OP', 'op', r), cabinets: [cab('B1', usBase(30), p)] }
      const place = placer(job)
      const hits = openingConflicts(job.cabinets, (c) => planBoxes(c as CabinetInstance, place(c as CabinetInstance)), r)
      expect(hits, wall).toHaveLength(1)
      expect(hits[0].by, wall).toBeCloseTo(inch(20), 3)
      expect(openingConflictText(hits, r, () => 'B1', 'in')).toContain(`stands 20" in`)
      // moved clear of it: 30" before its low end
      const clear = { ...p, [rotation === 0 || rotation === 180 ? 'x' : 'y']: lo - inch(30) }
      job.cabinets[0].placement = clear
      expect(openingConflicts(job.cabinets, (c) => planBoxes(c as CabinetInstance, clear), r), wall).toEqual([])
      // the elevation's along-wall position of the cabinet and the opening's `at` use the same axis
      const item = elevationOf(job.cabinets, r, wall, () => clear, LIB)[0]
      const [a0, a1] = [item.x, item.x + item.w]
      expect(Math.min(a1, r.openings![0].at + r.openings![0].width) - Math.max(a0, r.openings![0].at), wall).toBeLessThanOrEqual(0.5)
    }
  })

  it('E3-51 height matters: a base under a window and a wall cabinet above a door are clear; a tall in front of a window is not', () => {
    const r: Room = { ...room, openings: [O('back', 0, 36, 48, 36, 'window'), { ...O('back', 60), id: 'door' }] }
    const box = (z0: number, z1: number, x = 0) => ({ x: inch(x), y: r.depth - inch(12), w: inch(30), d: inch(12), z0: inch(z0), z1: inch(z1) })
    expect(overlapWithOpening(box(0, 34.5), r.openings![0], r)).toBe(0)
    expect(overlapWithOpening(box(0, 36), r.openings![0], r)).toBe(0)
    expect(overlapWithOpening(box(0, 84), r.openings![0], r)).toBeGreaterThan(0)
    expect(overlapWithOpening(box(80, 96, 60), r.openings![1], r)).toBe(0)
    expect(overlapWithOpening(box(54, 84, 60), r.openings![1], r)).toBeGreaterThan(0)
    expect(blockedSpans(r, 'back', 0, inch(34.5))).toEqual([openingRoomSpan(r.openings![1], r)])
  })

  it('E3-52 adversarial openings: past the wall end, above the ceiling, negative, or wider than the wall are listed; a new one is a placeholder', () => {
    const r: Room = { ...room, openings: [
      { ...O('back', 130), id: 'past-end' },
      { ...O('left', 10, 36, 90, 10), id: 'ceiling' },
      { ...O('right', -5), id: 'negative' },
      { ...O('front', 0, 500), id: 'wider' },
      { ...O('back', 10), id: 'fine' },
    ] }
    expect(openingsOutside(r).sort()).toEqual(['ceiling', 'negative', 'past-end', 'wider'])
    const n = newOpening('window', 'left', r, 'new')
    expect(n.placeholder).toBe(true)
    expect(openingUnconfirmed(n, 'in')?.value).toContain('starting size')
    expect(n.at).toBeCloseTo((r.depth - n.width) / 2, 3)
    // on a wall shorter than the opening it starts at 0, never negative
    expect(newOpening('door', 'back', { width: 600, depth: 600 }, 'x').at).toBe(0)
  })

  it('E3-53 the sliding-door unit: over the entry on purpose (a note, no warning); unmarked, the same unit is a warning', () => {
    const job = libraryJob()
    const place = placer(job)
    const boxes = (c: Pick<CabinetInstance, 'id'>) => planBoxes(c as CabinetInstance, place(c as CabinetInstance))
    const hits = openingConflicts(job.cabinets, boxes, job.room!)
    expect(hits.map((h) => [job.cabinets.find((c) => c.id === h.cabinet)!.number, h.opening, h.intended])).toEqual([['S1', 'op-entry', true]])
    expect(intendedText(hits, job.room!, () => 'S1')).toContain('sliding-door unit')
    expect(openingConflictText(hits, job.room!, () => 'S1', 'in')).toBe('')
    delete job.cabinets.find((c) => c.number === 'S1')!.slidingDoor
    expect(openingConflictText(openingConflicts(job.cabinets, boxes, job.room!), job.room!, () => 'S1', 'in')).toContain('S1 stands')
  })
})
