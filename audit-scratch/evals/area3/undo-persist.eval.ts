/** Area 3: Room Undo / Redo across mixed actions, save and reload, corrupt placements, custom parts in the room. */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { elevationOf, planNumberLabels } from '../../../src/core/elevation'
import { normalizeData } from '../../../src/core/normalize'
import { newOpening } from '../../../src/core/openings'
import { mprFiles, runJob } from '../../../src/core/pipeline'
import { copyCabinet, roomProblems, snapBackToWall, turnedTo } from '../../../src/core/room'
import { groupOf, moveGroup, newRoomPart, placedParts, planShapes, roomPartBox, roomPartSolids, turnGroup } from '../../../src/core/roomParts'
import { ROOM_UNDO_LIMIT } from '../../../src/core/roomUndo'
import type { CabinetInstance, Job } from '../../../src/core/types'
import { add, newJob, ortizKitchen, usBase } from '../../../tests/polish-2-jobs'
import { cab, libraryData, libraryJob } from '../../../tests/library-1-jobs'
import { DATA, LIB, RoomHistory, arrangeAll, byNo, clone, fillFirst, inch, pl, placer, problems, resize, roomState } from './_h'

/** A session of mixed Room-tab actions on the library job; returns the history and the state after each step. */
function session(job: Job) {
  const h = new RoomHistory(job)
  const states = [roomState(job)]
  const step = (label: string, fn: (j: Job) => void) => {
    if (h.edit(label, fn)) states.push(roomState(job))
  }
  step('Move T1', (j) => (byNo(j, 'T1').placement = { ...byNo(j, 'T1').placement!, x: inch(2), y: inch(100) }))
  step('Snap T1 back', (j) => (byNo(j, 'T1').placement = snapBackToWall(byNo(j, 'T1'), byNo(j, 'T1').placement!, j.room!)))
  step('Width of T3', (j) => void resize(j, 'T3', (p) => (p.width = inch(30))))
  step('Copy T6', (j) => void copyCabinet(j, byNo(j, 'T6').id, j.room!, LIB, () => 'copy-1'))
  step('Turn T9', (j) => (byNo(j, 'T9').placement = turnedTo(byNo(j, 'T9'), byNo(j, 'T9').placement!, 270)))
  step('Add window', (j) => (j.room = { ...j.room!, openings: [...(j.room!.openings ?? []), newOpening('window', 'right', j.room!, 'op-w2')] }))
  step('Width of W2', (j) => (j.room = { ...j.room!, openings: j.room!.openings!.map((o) => (o.id === 'op-w2' ? { ...o, width: inch(30), placeholder: undefined } : o)) }))
  step('Remove entry door', (j) => (j.room = { ...j.room!, openings: j.room!.openings!.filter((o) => o.id !== 'op-entry') }))
  step('Room width', (j) => (j.room = { ...j.room!, width: inch(167.5) }))
  step('Unmark S1', (j) => void delete byNo(j, 'S1').slidingDoor)
  step('Place table top', (j) => (j.roomParts = [...(j.roomParts ?? []), newRoomPart(j.camParts![0], j.room!, 'rp-top', 'Table'), { ...newRoomPart(j.camParts![1], j.room!, 'rp-leg', 'Table'), stand: 'end' }]))
  step('Turn Table', (j) => { j.roomParts = j.roomParts!.map((r) => ({ ...r })); turnGroup(j, groupOf(j, 'rp-top')) })
  step('Move Table', (j) => { j.roomParts = j.roomParts!.map((r) => ({ ...r })); moveGroup(groupOf(j, 'rp-top'), inch(5), -inch(3), 0) })
  step('Height of T2', (j) => (byNo(j, 'T2').params.height = inch(80)))
  step('Doors of T2', (j) => (byNo(j, 'T2').params.doors.count = 2))
  step('Height off the floor of T10', (j) => (byNo(j, 'T10').placement = { ...byNo(j, 'T10').placement!, z: inch(0.5) }))
  step('Remove leg', (j) => (j.roomParts = j.roomParts!.filter((r) => r.id !== 'rp-leg')))
  step('Arrange', (j) => arrangeAll(j))
  return { h, states }
}

describe('Area 3 undo and redo', () => {
  it('E3-70 eighteen mixed actions on the Hartley library: undo steps back through every state to the start, redo forward to the end', () => {
    const job = libraryJob()
    const { h, states } = session(job)
    expect(states.length).toBe(19)
    for (let i = states.length - 2; i >= 0; i--) {
      const r = h.undoOne()!
      expect(r.skipped, `undo ${r.label}`).toBe(0)
      expect(roomState(job), `after undoing "${r.label}"`).toEqual(states[i])
    }
    expect(h.undoOne()).toBeNull()
    expect(roomState(job)).toEqual(roomState(libraryJob()))
    for (let i = 1; i < states.length; i++) {
      const r = h.redoOne()!
      expect(r.skipped, `redo ${r.label}`).toBe(0)
      expect(roomState(job), `after redoing "${r.label}"`).toEqual(states[i])
    }
    expect(h.redoOne()).toBeNull()
  })

  it('E3-71 a random walk of undo and redo (200 moves) always lands on a recorded state', () => {
    const job = libraryJob()
    const { h, states } = session(job)
    let at = states.length - 1
    let seed = 7
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
    for (let k = 0; k < 200; k++) {
      if (rnd() < 0.55 ? at > 0 : at >= states.length - 1) {
        if (at === 0) continue
        h.undoOne(); at--
      } else {
        h.redoOne(); at++
      }
      expect(roomState(job), `move ${k} at state ${at}`).toEqual(states[at])
    }
  })

  it('E3-72 real kitchen: Arrange, Fill gap, a width change and a split are each one step, undone in order', () => {
    const job = newJob('UK', 'undo kitchen', { width: inch(97.3), depth: inch(96), height: inch(96) })
    add(job, 'b', usBase(36)); add(job, 'b', usBase(30)); add(job, 'b', usBase(24))
    const h = new RoomHistory(job)
    const s0 = roomState(job)
    h.edit('Arrange', (j) => arrangeAll(j))
    const s1 = roomState(job)
    h.edit('Fill gap', (j) => void fillFirst(j, 'one'))
    expect(job.cabinets).toHaveLength(4)
    h.edit('Width of B2', (j) => void resize(j, 'B2', (p) => (p.width = inch(27))))
    h.edit('Split gap', (j) => void fillFirst(j, 'split'))
    expect(job.cabinets.filter((c) => c.params.panel).length).toBe(3)
    h.undoOne(); h.undoOne(); h.undoOne()
    expect(roomState(job)).toEqual(s1)
    h.undoOne()
    expect(roomState(job)).toEqual(s0)
    expect(job.cabinets.every((c) => !c.placement)).toBe(true)
  })

  it('E3-73 a setting changed elsewhere since the step is left alone and counted (the cabinet editor changed the same cabinet)', () => {
    const job = libraryJob()
    const h = new RoomHistory(job)
    h.edit('Width of T3', (j) => void resize(j, 'T3', (p) => (p.width = inch(30))))
    byNo(job, 'T3').params.shelves.count = 3   // the cabinet editor, not a room step
    const r = h.undoOne()!
    expect(r.skipped).toBe(1)
    // the neighbours went back, T3 kept its new width: the room shows the gap, nothing is lost silently
    expect(byNo(job, 'T3').params.width).toBe(inch(30))
    expect(byNo(job, 'T10').placement!.x).toBeCloseTo(inch(108), 3)
    expect(problems(job).overlaps).toEqual([])
  })

  it('E3-74 the history keeps the documented 50 steps per job', () => {
    expect(ROOM_UNDO_LIMIT).toBe(50)
    const src = fs.readFileSync(path.resolve(__dirname, '../../../src/app/store.ts'), 'utf8')
    const limits = [...src.matchAll(/\.slice\(-ROOM_UNDO_LIMIT( \* \d+)?\)/g)].map((m) => m[0])
    expect(limits.length).toBeGreaterThan(0)
    // roomUndo.ts:121 "Steps kept per job (the oldest are dropped)" = 50; the store keeps the last 200 of ALL jobs together
    for (const l of limits) expect(l).toBe('.slice(-ROOM_UNDO_LIMIT)')
  })
})

describe('Area 3 save, reload and corrupt data', () => {
  it('E3-80 real job: the Hartley library saved and loaded back (JSON, normalizeData) keeps every placement, opening, sliding unit and placed part exactly', () => {
    const d = libraryData()
    d.jobs[0].roomParts = [newRoomPart(d.jobs[0].camParts![0], d.jobs[0].room!, 'rp-top', 'Table')]
    byNo(d.jobs[0], 'T10').placement!.z = inch(0.5)
    const back = normalizeData(JSON.parse(JSON.stringify(d)))
    expect(roomState(back.jobs[0])).toEqual(roomState(d.jobs[0]))
    expect(problems(back.jobs[0])).toEqual(problems(d.jobs[0]))
    // twice is the same as once
    expect(roomState(normalizeData(JSON.parse(JSON.stringify(back))).jobs[0])).toEqual(roomState(back.jobs[0]))
  })

  it('E3-81 an old job with no room and no placements loads with the default room and arranges clean', () => {
    const d = clone(DATA)
    const job = ortizKitchen(clone(DATA))
    delete job.room
    for (const c of job.cabinets) delete c.placement
    d.jobs = [job]
    const back = normalizeData(JSON.parse(JSON.stringify(d)))
    expect(back.jobs[0].room).toMatchObject({ width: 3657.6, depth: 3048, height: 2438.4 })
    expect(problems(back.jobs[0]).overlaps).toEqual([])
  })

  it('E3-82 a damaged placement in a saved file (a turn that is not 0/90/180/270, NaN, a missing height) is repaired or reported on load, and never breaks the drawings', () => {
    const d = clone(DATA)
    const job = newJob('BAD', 'bad', { width: inch(144), depth: inch(120), height: inch(96) })
    job.cabinets.push(cab('B1', usBase(30), { x: null as unknown as number, y: inch(96), rotation: 0, z: 0 }))   // NaN is saved as null
    job.cabinets.push(cab('B2', usBase(30), { x: inch(40), y: inch(96), rotation: 45 as 0, z: 0 }))
    job.cabinets.push(cab('B3', usBase(30), { x: inch(80), y: inch(96), rotation: 0 } as never))
    job.cabinets.push(cab('B4', usBase(30), pl(80, 96)))   // exactly where B3 is
    d.jobs = [job]
    const back = normalizeData(JSON.parse(JSON.stringify(d))).jobs[0]
    const place = placer(back)
    const bad: string[] = []
    try { planNumberLabels(back.cabinets, place, 80) } catch (e) { bad.push(`plan labels throw: ${String(e)}`) }
    try { for (const w of ['back', 'left', 'right', 'front'] as const) elevationOf(back.cabinets, back.room!, w, place, LIB) } catch (e) { bad.push(`elevation throws: ${String(e)}`) }
    const pr = roomProblems(back.cabinets, back.room!, place, LIB, 'in')
    if (!pr.overlaps.some((p) => p.includes(byNo(back, 'B3').id) && p.includes(byNo(back, 'B4').id))) bad.push('B3 (no height off the floor) and B4 in the same place: no overlap reported')
    for (const c of back.cabinets) {
      const p = place(c)
      if (![p.x, p.y, p.z].every((v) => typeof v === 'number' && Number.isFinite(v)) || ![0, 90, 180, 270].includes(p.rotation)) bad.push(`${c.number} loaded as ${JSON.stringify(p)}`)
    }
    expect(bad).toEqual([])
  })
})

describe('Area 3 custom parts in the room (display only)', () => {
  it('E3-85 real job: the table placed in the Hartley library changes no cut size, nest or program', () => {
    const d = libraryData()
    const j = d.jobs[0]
    const before = runJob(j, d)
    const filesBefore = mprFiles(j, d, before).map((f) => [f.name, f.text])
    j.roomParts = [newRoomPart(j.camParts![0], j.room!, 'top', 'Table'), ...[0, 1, 2, 3].map((i) => ({ ...newRoomPart(j.camParts![1], j.room!, `leg${i}`, 'Table'), stand: 'end' as const, x: inch(60 + i) }))]
    turnGroup(j, groupOf(j, 'top'))
    const after = runJob(j, d)
    expect(after.instances.map((i) => [i.uid, i.cutLength, i.cutWidth, i.materialId])).toEqual(before.instances.map((i) => [i.uid, i.cutLength, i.cutWidth, i.materialId]))
    expect(mprFiles(j, d, after).map((f) => [f.name, f.text])).toEqual(filesBefore)
    expect(after.programs.length).toBe(before.programs.length)
  })

  it('E3-86 a group turned four times is back where it was; a moved group keeps its shape; a deleted part\'s placements are left out', () => {
    const j = libraryJob()
    j.roomParts = [newRoomPart(j.camParts![0], j.room!, 'top', 'Table'), { ...newRoomPart(j.camParts![1], j.room!, 'leg', 'Table'), stand: 'end', x: inch(57), y: inch(55) }, { ...newRoomPart(j.camParts![2], j.room!, 'apron', 'Table'), stand: 'edge', z: inch(24) }]
    const start = clone(j.roomParts)
    for (let i = 0; i < 4; i++) turnGroup(j, groupOf(j, 'top'))
    for (const [i, r] of j.roomParts.entries()) {
      expect(r.rotation).toBe(start[i].rotation)
      expect(r.x).toBeCloseTo(start[i].x, 2)
      expect(r.y).toBeCloseTo(start[i].y, 2)
    }
    const boxes = () => j.roomParts!.map((r) => roomPartBox(j.camParts!.find((p) => p.id === r.partId)!, r))
    const b0 = boxes()
    moveGroup(groupOf(j, 'leg'), 100, -50, 25)
    for (const [i, b] of boxes().entries()) expect([b.x - b0[i].x, b.y - b0[i].y, b.z0 - b0[i].z0].map((v) => Math.round(v))).toEqual([100, -50, 25])
    j.camParts = j.camParts!.filter((p) => p.id !== 'cp-leg')
    expect(placedParts(j).map((x) => x.rp.id)).toEqual(['top', 'apron'])
    expect(roomPartSolids(j)).toHaveLength(2)
    expect(planShapes(j)).toHaveLength(2)
  })
})
