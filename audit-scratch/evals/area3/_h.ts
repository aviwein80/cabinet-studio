/** Shared helpers for the Area 3 (room layout) evals. Audit-only; imports product code read-only. */
import { defaultAppData, KITCHEN_PRESETS } from '../../../src/core/defaults'
import { arrangeCabinets, describeResize, fillGap, footprint, placementOf, pushNeighbours, roomProblems, runGaps, DEFAULT_ROOM } from '../../../src/core/room'
import { redoOf, roomSnapshot, sameSnapshot, undoRoomStep, type RoomStep } from '../../../src/core/roomUndo'
import type { AppData, CabinetInstance, CabinetPlacement, CarcassParams, Job, UnitSystem } from '../../../src/core/types'
import { filler, inch } from '../../../tests/polish-2-jobs'

export { inch }
export const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T
export const preset = (id: string): CarcassParams => clone(KITCHEN_PRESETS.find((t) => t.id === id)!.params)
export const DATA: AppData = defaultAppData()
export const LIB = DATA.library

/** Each cabinet's own placement, else where Arrange puts it (as the Room tab's `place`). */
export function placer(job: Job, lib = LIB) {
  const laid = arrangeCabinets(job.cabinets, job.room!, lib)
  return (c: CabinetInstance) => placementOf(c, laid)
}
export const byNo = (job: Job, n: string) => job.cabinets.find((c) => c.number === n)!
export const fpOf = (job: Job, n: string) => {
  const c = byNo(job, n)
  return footprint(c.params.width, c.params.depth, placer(job)(c))
}
/** Room problems with cabinet numbers instead of ids. */
export function problems(job: Job, units: UnitSystem = 'in', lib = LIB) {
  const num = (id: string) => job.cabinets.find((c) => c.id === id)?.number ?? id
  const pr = roomProblems(job.cabinets, job.room!, placer(job, lib), lib, units)
  return { overlaps: pr.overlaps.map((p) => p.map(num).sort().join('+')), outside: pr.outside.map(num), blocked: pr.blocked.map((b) => `${num(b.corner)}<${num(b.by)}:${b.kind}`) }
}
export const gapsOf = (job: Job, lib = LIB) => runGaps(job.cabinets, job.room!, placer(job, lib), lib)

/** The Room tab's width/depth field (`resize` in RoomTab.tsx): change, push the run, describe. */
export function resize(job: Job, number: string, patch: (p: CarcassParams) => void, units: UnitSystem = 'in', lib = LIB) {
  const c = byNo(job, number)
  const laid = arrangeCabinets(job.cabinets, job.room!, lib)
  const before = Object.fromEntries(job.cabinets.map((x) => [x.id, placementOf(x, laid)]))
  const old = { width: c.params.width, depth: c.params.depth, pullOut: c.params.corner?.type === 'blind' ? c.params.corner.pullOut : undefined }
  patch(c.params)
  const moved = pushNeighbours(job.cabinets, c.id, old, job.room!, lib)
  return { moved: moved.map((id) => job.cabinets.find((x) => x.id === id)!.number), text: describeResize(before, job.cabinets, c.id, old.width, job.room!, units) }
}

let seq = 0
/** The Room tab's Fill gap / Split on the first gap (optionally of a wall). */
export function fillFirst(job: Job, mode: 'one' | 'split', wall?: 'back' | 'left' | 'right', lib = LIB) {
  const place = placer(job, lib)
  const gap = runGaps(job.cabinets, job.room!, place, lib).find((g) => !wall || g.wall === wall)
  if (!gap) return null
  return fillGap(job, gap, mode, filler(gap.level === 'wall' ? 'wall' : 'base'), job.room!, place, () => `fill-${++seq}`)
}

/** The Room tab's "Arrange along the back wall". */
export function arrangeAll(job: Job, lib = LIB) {
  const laid = arrangeCabinets(job.cabinets, job.room!, lib)
  for (const c of job.cabinets) if (laid[c.id]) c.placement = laid[c.id]
}

/** The store's editRoom / undoRoom (store.ts 307-336), without the store: one step per change. */
export class RoomHistory {
  undo: RoomStep[] = []
  redo: RoomStep[] = []
  constructor(public job: Job) {}
  edit(label: string, fn: (j: Job) => void) {
    const before = roomSnapshot(this.job, DEFAULT_ROOM)
    fn(this.job)
    const after = roomSnapshot(this.job, DEFAULT_ROOM)
    if (sameSnapshot(before, after)) return false
    this.undo.push({ jobId: this.job.id, label, before, after })
    this.redo = []
    return true
  }
  undoOne() {
    const step = this.undo.pop()
    if (!step) return null
    const r = undoRoomStep(this.job, step, DEFAULT_ROOM)
    this.redo.push(redoOf(step))
    return { label: step.label, ...r }
  }
  redoOne() {
    const step = this.redo.pop()
    if (!step) return null
    const r = undoRoomStep(this.job, step, DEFAULT_ROOM)
    this.undo.push(redoOf(step))
    return { label: step.label, ...r }
  }
}

/** What the room stores of a job (room, cabinets, placed parts), for state equality. */
export const roomState = (job: Job) => clone({ room: job.room, cabinets: job.cabinets, roomParts: job.roomParts ?? [] })
export const pl = (x: number, y: number, rotation: CabinetPlacement['rotation'] = 0, z = 0): CabinetPlacement => ({ x: inch(x), y: inch(y), rotation, z: inch(z) })
