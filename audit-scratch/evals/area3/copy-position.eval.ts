/** Area 3: copies, typed X / Y / Turn, snap back to the wall, snapping, overlap and past-wall detection. */
import { describe, expect, it } from 'vitest'
import { copyCabinet, footprint, nextRotation, pastWallTolerance, placeCopy, roomProblems, segmentOf, snapBackToWall, snapPlacement, turnedTo, wallBehind } from '../../../src/core/room'
import type { CabinetInstance, CabinetPlacement, Job } from '../../../src/core/types'
import { commitFieldText, parseLength } from '../../../src/core/units'
import { add, newJob, usBase, usTall, usWall } from '../../../tests/polish-2-jobs'
import { cab, libraryJob } from '../../../tests/library-1-jobs'
import { LIB, byNo, fpOf, inch, pl, placer, problems } from './_h'

const room = { width: inch(144), depth: inch(120), height: inch(96) }
const one = (p: CabinetPlacement, params = usBase(30)): Job => ({ ...newJob('C', 'c', { ...room }), cabinets: [cab('B1', params, p)] })

describe('Area 3 copies', () => {
  it('E3-30 a copy lands beside the original on its wall at every turn (its right seen from the front), same turn, nothing overlapping', () => {
    const cases: [CabinetPlacement, 'x' | 'y', number][] = [
      [pl(40, 96, 0), 'x', 70],
      [pl(120, 40, 90), 'y', 10],
      [pl(40, 0, 180), 'x', 10],
      [pl(0, 40, 270), 'y', 70],
    ]
    for (const [p, axis, want] of cases) {
      const job = one(p)
      const r = copyCabinet(job, job.cabinets[0].id, job.room!, LIB, () => 'copy')
      expect(r?.how, `turn ${p.rotation}`).toBe('beside')
      const c = job.cabinets[1]
      expect(c.number).toBe('B2')
      expect(c.placement!.rotation).toBe(p.rotation)
      expect(c.placement![axis]).toBeCloseTo(inch(want), 3)
      expect(problems(job)).toEqual({ overlaps: [], outside: [], blocked: [] })
    }
  })

  it('E3-31 real job (Hartley library): a copy of each bookcase is either beside it with nothing overlapping, or reported as set in front', () => {
    for (const n of ['T1', 'T2', 'T11', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'S1']) {
      const job = libraryJob()
      const before = JSON.stringify(job.cabinets.map((c) => c.placement))
      const r = copyCabinet(job, byNo(job, n).id, job.room!, LIB, () => 'copy')!
      const p = problems(job)
      if (r.how === 'beside') expect(p, n).toEqual({ overlaps: [], outside: [], blocked: [] })
      else expect(p.overlaps.some((o) => o.includes(byNo(job, n).number)), n).toBe(true)
      // nothing else moved
      expect(JSON.stringify(job.cabinets.filter((c) => c.id !== 'copy').map((c) => c.placement))).toBe(before)
      // the copy keeps its wall
      const c = job.cabinets.find((x) => x.id === 'copy')!
      expect(c.placement!.rotation).toBe(byNo(job, n).placement!.rotation)
    }
  })

  it('E3-32 a copy with no free space on its wall is set in front of the original but stays inside the room', () => {
    const outside: string[] = []
    for (const n of ['T1', 'T11', 'T4', 'T5', 'T8', 'T9', 'S1']) {
      const job = libraryJob()
      const r = copyCabinet(job, byNo(job, n).id, job.room!, LIB, () => 'copy')!
      if (r.how !== 'offset') continue
      const c = job.cabinets.find((x) => x.id === 'copy')!
      const f = footprint(c.params.width, c.params.depth, c.placement!)
      if (f.x < -0.5 || f.y < -0.5 || f.x + f.w > job.room!.width + 0.5 || f.y + f.d > job.room!.depth + 0.5) outside.push(`${n}: copy at x ${(f.x / 25.4).toFixed(1)}"..${((f.x + f.w) / 25.4).toFixed(1)}" y ${(f.y / 25.4).toFixed(1)}"`)
    }
    expect(outside).toEqual([])
  })

  it('E3-33 a copy keeps out of a door on its wall, and an arranged room (no placements) is left to Arrange', () => {
    const job = libraryJob()
    const spot = placeCopy(job.cabinets, byNo(job, 'T9').id, job.room!, LIB)!
    // T9 stands at x 0..36" on the front wall; the entry door is x 66..102"
    if (spot.how === 'beside') expect(spot.placement.x + inch(36) <= inch(66) + 0.5 || spot.placement.x >= inch(102) - 0.5).toBe(true)
    const arranged = newJob('A', 'a', { ...room })
    add(arranged, 'b', usBase(30)); add(arranged, 'b', usBase(30))
    expect(placeCopy(arranged.cabinets, arranged.cabinets[0].id, arranged.room!, LIB)).toBeNull()
    const r = copyCabinet(arranged, arranged.cabinets[0].id, arranged.room!, LIB, () => 'copy')
    expect(r?.how).toBe('arranged')
    expect(arranged.cabinets.map((c) => c.id)[1]).toBe('copy')
    expect(arranged.cabinets.every((c) => !c.placement)).toBe(true)
    expect(problems(arranged)).toEqual({ overlaps: [], outside: [], blocked: [] })
  })

  it('E3-34 adversarial: copying an unknown id does nothing; copies made one after another fill the wall without overlapping, then the next is set in front', () => {
    const job = one(pl(0, 96, 0), usBase(12))
    expect(copyCabinet(job, 'nope', job.room!, LIB, () => 'x')).toBeNull()
    let last = job.cabinets[0].id
    for (let i = 0; i < 11; i++) last = copyCabinet(job, last, job.room!, LIB, () => `c${i}`)!.id   // 12 x 12" = 144": the wall is full
    expect(problems(job)).toEqual({ overlaps: [], outside: [], blocked: [] })
    expect(copyCabinet(job, last, job.room!, LIB, () => 'over')!.how).toBe('offset')
  })
})

describe('Area 3 position, turn, snap', () => {
  it('E3-40 snap back to the wall: at each turn the back lands on the wall behind it, the position along the wall and the height stay', () => {
    for (const rotation of [0, 90, 180, 270] as const) {
      const c = cab('B1', usBase(30))
      const p: CabinetPlacement = { x: inch(50.3125), y: inch(40.0625), rotation, z: inch(3) }
      const b = snapBackToWall(c, p, room)
      const f = footprint(c.params.width, c.params.depth, b)
      const wall = wallBehind(rotation)
      if (wall === 'back') expect(f.y + f.d).toBeCloseTo(room.depth, 3)
      if (wall === 'front') expect(f.y).toBe(0)
      if (wall === 'left') expect(f.x).toBe(0)
      if (wall === 'right') expect(f.x + f.w).toBeCloseTo(room.width, 3)
      expect(b.z).toBe(p.z)
      expect(rotation === 0 || rotation === 180 ? b.x : b.y).toBe(rotation === 0 || rotation === 180 ? p.x : p.y)
      if (wall !== 'front') expect(segmentOf(c, b, room)).toBe(wall)
    }
  })

  it('E3-41 Turn keeps the middle of the footprint; four turns come back to the start', () => {
    const c = cab('B1', usBase(33))
    let p: CabinetPlacement = { x: inch(50.3125), y: inch(40.0625), rotation: 0, z: 0 }
    const start = { ...p }
    const mid = (q: CabinetPlacement) => { const f = footprint(c.params.width, c.params.depth, q); return [f.x + f.w / 2, f.y + f.d / 2] }
    const m0 = mid(p)
    for (let i = 0; i < 4; i++) {
      p = turnedTo(c, p, nextRotation(p.rotation))
      expect(mid(p)[0]).toBeCloseTo(m0[0], 9)
      expect(mid(p)[1]).toBeCloseTo(m0[1], 9)
    }
    expect(p.rotation).toBe(0)
    expect(p.x).toBeCloseTo(start.x, 9)
    expect(p.y).toBeCloseTo(start.y, 9)
  })

  it('E3-42 typed X and Y (the field commit with the Room tab limits): fractions and negatives apply, garbage and out-of-range are refused, never NaN', () => {
    const read = (t: string) => parseLength(t, 'in')
    const lim = { min: -room.width, max: 2 * room.width }
    expect(commitFieldText('65 1/2', 0, read, lim).value).toBeCloseTo(inch(65.5), 6)
    expect(commitFieldText('-4', 0, read, lim).value).toBeCloseTo(-inch(4), 6)
    expect(commitFieldText('1651 mm', 0, read, lim).value).toBeCloseTo(1651, 6)
    for (const bad of ['', 'abc', '1/0', 'NaN', 'Infinity', '1e9', '--5', '12 feet', '99999']) expect(commitFieldText(bad, 5, read, lim).value, bad).toBeNull()
  })

  it('E3-43 overlap detection: touching edges and up to 0.5 mm are clear, more is an overlap; a wall cabinet over a base is clear, a tall into a wall cabinet is not', () => {
    const at = (x: number, extra: Partial<CabinetPlacement> = {}): CabinetPlacement => ({ x, y: inch(96), rotation: 0, z: 0, ...extra })
    const two = (bx: number): Job => ({ ...newJob('O', 'o', { ...room }), cabinets: [cab('B1', usBase(30), at(0)), cab('B2', usBase(30), at(bx))] })
    expect(problems(two(inch(30))).overlaps).toEqual([])
    expect(problems(two(inch(30) - 0.4)).overlaps).toEqual([])
    expect(problems(two(inch(30) - 0.6)).overlaps).toEqual(['B1+B2'])
    const stack: Job = { ...newJob('S', 's', { ...room }), cabinets: [cab('B1', usBase(30), at(0)), cab('W1', usWall(30), { x: 0, y: inch(108), rotation: 0, z: inch(54) }), cab('T1', usTall(24), at(inch(20)))] }
    expect(problems(stack).overlaps.sort()).toEqual(['B1+T1', 'T1+W1'])
    // a wall cabinet resting on a base's top (z = 34-1/2") touches, no overlap
    const rest: Job = { ...newJob('S', 's', { ...room }), cabinets: [cab('B1', usBase(30), at(0)), cab('W1', usWall(30), { x: 0, y: inch(108), rotation: 0, z: inch(34.5) })] }
    expect(problems(rest).overlaps).toEqual([])
  })

  it('E3-44 "runs past a wall": exactly on the wall is clear; inch shop tolerates up to 1/32", a millimetre shop 0.5 mm; every side is checked', () => {
    const j = (p: CabinetPlacement) => one(p)
    expect(problems(j(pl(114, 96, 0))).outside).toEqual([])
    expect(problems(j({ x: inch(114) + 0.7, y: inch(96), rotation: 0, z: 0 }), 'in').outside).toEqual([])
    expect(problems(j({ x: inch(114) + 0.7, y: inch(96), rotation: 0, z: 0 }), 'mm').outside).toEqual(['B1'])
    expect(problems(j({ x: inch(114) + 0.9, y: inch(96), rotation: 0, z: 0 }), 'in').outside).toEqual(['B1'])
    expect(pastWallTolerance('in')).toBeLessThanOrEqual(25.4 / 32)
    for (const p of [pl(-1, 50), pl(50, -1), pl(120, 50), pl(50, 100)]) expect(problems(j(p)).outside, JSON.stringify(p)).toEqual(['B1'])
  })

  it('E3-45 a cabinet through the ceiling or below the floor is reported, as one past a wall is', () => {
    const job: Job = { ...newJob('Z', 'z', { ...room }), cabinets: [
      cab('W1', usWall(30), { x: 0, y: inch(108), rotation: 0, z: inch(90) }),       // 30" high at 90": its top at 120" in a 96" room
      cab('T1', usTall(24), { x: inch(40), y: inch(96), rotation: 0, z: inch(20) }),  // 84" tall raised 20": top at 104"
      cab('B1', usBase(24), { x: inch(80), y: inch(96), rotation: 0, z: -inch(10) }), // 10" below the floor
    ] }
    const pr = roomProblems(job.cabinets, job.room!, placer(job), LIB, 'in')
    const flagged = [...pr.outside, ...pr.overlaps.flat()].map((id) => job.cabinets.find((c) => c.id === id)!.number).sort()
    expect(flagged).toEqual(['B1', 'T1', 'W1'])
  })

  it('E3-46 a drag in the plan (x and y only) never changes the height off the floor', () => {
    // the Room tab's plan drag: snapTo(c, { ...place(c), x, y }, snapOn) = snapPlacement(..., { enabled, height }) (RoomTab.tsx 306-307, 349)
    const libRoom = { width: inch(168), depth: inch(144), height: inch(96) }
    const others = [{ x: 0, y: inch(120), w: inch(36), d: inch(24), z: 0, h: inch(34.5) }]
    const drag = (z: number) => snapPlacement({ x: inch(65.3), y: inch(40), rotation: 180, z }, inch(38), inch(12), others, libRoom, 12.7, { enabled: true, height: inch(84) }).z
    // a unit typed 1/2" off the floor (the Library-1 "Height off the floor" case), then nudged in the plan
    expect(drag(inch(0.5))).toBe(inch(0.5))
    expect(drag(inch(0.25))).toBe(inch(0.25))
    // a shelf unit typed 34" up, beside a 34-1/2" base somewhere else in the room
    expect(drag(inch(34))).toBe(inch(34))
  })

  it('E3-47 snapping: off returns the placement untouched; on pulls to a wall, a neighbour and an opening edge within 1/2", not beyond', () => {
    const p: CabinetPlacement = { x: inch(30) + 10, y: inch(96) - 9, rotation: 0, z: 0 }
    const others = [{ x: 0, y: inch(96), w: inch(30), d: inch(24), z: 0, h: inch(34.5) }]
    expect(snapPlacement(p, inch(30), inch(24), others, room, 12.7, { enabled: false })).toEqual(p)
    const s = snapPlacement(p, inch(30), inch(24), others, room)
    expect(s.x).toBeCloseTo(inch(30), 6)
    expect(s.y).toBeCloseTo(inch(96), 6)
    const far = snapPlacement({ ...p, x: inch(30) + 20 }, inch(30), inch(24), others, room)
    expect(far.x).toBeCloseTo(inch(30) + 20, 6)
    // an opening edge is a zero-size target on its wall
    const edge = snapPlacement({ x: inch(66) - inch(30) - 5, y: inch(96), rotation: 0, z: 0 }, inch(30), inch(24), [{ x: inch(66), y: room.depth, w: 0, d: 0 }], room)
    expect(edge.x + inch(30)).toBeCloseTo(inch(66), 6)
  })
})
