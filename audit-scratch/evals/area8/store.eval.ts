/**
 * Audit Area 8/9: the real zustand store (src/app/store.ts) driven in Node with a fake localStorage.
 * Read-only on the product: nothing is patched, the browser backend is used as shipped.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { outputKey, runJob, mprFiles } from '../../../src/core/pipeline'
import { ROOM_UNDO_LIMIT } from '../../../src/core/roomUndo'
import { defaultAppData } from '../../../src/core/defaults'
import { arrangeCabinets } from '../../../src/core/room'
import type { AppData, Job } from '../../../src/core/types'
import { add, inch, newJob, usBase, usDrawerBase, usTall, usWall } from '../../../tests/polish-2-jobs'

const LS_KEY = 'cabinet-studio-data-v1'
/** A localStorage with Chrome's quota: 5,242,880 UTF-16 code units for keys + values together. */
class FakeStorage {
  map = new Map<string, string>()
  quota = 5 * 1024 * 1024
  writes = 0
  failNext = false
  getItem(k: string) {
    return this.map.get(k) ?? null
  }
  setItem(k: string, v: string) {
    this.writes++
    let used = 0
    for (const [kk, vv] of this.map) if (kk !== k) used += kk.length + vv.length
    if (this.failNext || used + k.length + v.length > this.quota) {
      const e = new Error("Failed to execute 'setItem' on 'Storage': Setting the value exceeded the quota.")
      e.name = 'QuotaExceededError'
      throw e
    }
    this.map.set(k, v)
  }
  removeItem(k: string) {
    this.map.delete(k)
  }
}
const ls = new FakeStorage()
;(globalThis as unknown as { localStorage: FakeStorage }).localStorage = ls

function kitchen(n: number, number = `K${n}`): Job {
  const data = defaultAppData()
  const job = newJob(number, `Kitchen ${n}`, { width: inch(40 * n), depth: inch(144), height: inch(96) })
  for (let i = 0; i < n; i++) {
    const k = i % 5
    if (k === 0) add(job, 'Base 24"', usBase(24))
    else if (k === 1) add(job, 'Base 36"', usBase(36))
    else if (k === 2) add(job, 'Base 18" 3-drawer', usDrawerBase(18))
    else if (k === 3) add(job, 'Wall 30"', usWall(30))
    else add(job, 'Tall 24"', usTall(24))
  }
  const laid = arrangeCabinets(job.cabinets, job.room!, data.library)
  for (const c of job.cabinets) if (laid[c.id]) c.placement = laid[c.id]
  return job
}
const log = (m: string) => process.stdout.write(`  [area8] ${m}\n`)
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

let useStore: typeof import('../../../src/app/store').useStore
beforeAll(async () => {
  ;({ useStore } = await import('../../../src/app/store'))
  await useStore.getState().init()
})

describe('Area 8: what a room drag and a notes keystroke cost', () => {
  it('E8-01 a placement-only move (one pointer-move of a room drag) does not ask for the whole job to be worked out again', () => {
    const data = defaultAppData()
    const job = kitchen(10)
    const moved: Job = JSON.parse(JSON.stringify(job))
    moved.cabinets[3].placement = { ...moved.cabinets[3].placement!, x: moved.cabinets[3].placement!.x + 1 }
    // the output is the same: nothing in the pipeline reads a cabinet's place in the room
    const a = runJob(job, data)
    const b = runJob(moved, data)
    expect(mprFiles(moved, data, b).map((f) => f.text)).toEqual(mprFiles(job, data, a).map((f) => f.text))
    expect(JSON.stringify(b.cutList)).toBe(JSON.stringify(a.cutList))
    expect(JSON.stringify(b.labels)).toBe(JSON.stringify(a.labels))
    // ...so the key useJobOutput memoises runJob on should not change either (it does: every pointer move re-runs runJob)
    expect(outputKey(moved, data) === outputKey(job, data), 'output key unchanged by a placement-only move').toBe(true)
  })

  it('E8-02 a room-size or opening change does not change the output key either', () => {
    const data = defaultAppData()
    const job = kitchen(5)
    const changed: Job = JSON.parse(JSON.stringify(job))
    changed.room = { ...changed.room!, width: changed.room!.width + 100, openings: [{ id: 'o1', kind: 'window', wall: 'back', at: 500, width: 900, height: 1000, sill: 900 } as never] }
    expect(JSON.stringify(runJob(changed, data).cutList)).toBe(JSON.stringify(runJob(job, data).cutList))
    expect(outputKey(changed, data) === outputKey(job, data), 'output key unchanged by a room-only change').toBe(true)
  })

  it('E8-03 (regression check, Polish-2) typing in the notes does not change the output key', () => {
    const data = defaultAppData()
    const job = kitchen(5)
    expect(outputKey({ ...job, notes: 'call before delivery', updatedAt: 'later' }, data) === outputKey(job, data)).toBe(true)
  })

  it('E8-04 measured: the store work for one keystroke in Notes (mutate = deep copy of ALL shop data) on a 20-job shop', () => {
    const jobs = Array.from({ length: 20 }, (_, i) => kitchen(i === 0 ? 100 : 25, `S${i}`))
    useStore.getState().mutate((d) => void (d.jobs = jobs))
    const id = jobs[0].id
    const ts: number[] = []
    for (let i = 0; i < 31; i++) {
      const t0 = performance.now()
      useStore.getState().mutate((d) => {
        const j = d.jobs.find((x) => x.id === id)!
        j.notes += 'x'
        j.updatedAt = new Date().toISOString()
      })
      ts.push(performance.now() - t0)
    }
    const d = useStore.getState().data as AppData
    const keyTs: number[] = []
    for (let i = 0; i < 11; i++) {
      const t0 = performance.now()
      outputKey(d.jobs.find((x) => x.id === id)!, d)
      keyTs.push(performance.now() - t0)
    }
    const json = JSON.stringify(d)
    const pretty = JSON.stringify(d, null, 1)
    const st: number[] = []
    for (let i = 0; i < 11; i++) {
      const t0 = performance.now()
      JSON.stringify(d, null, 1)
      st.push(performance.now() - t0)
    }
    log(`20 jobs (1 x 100 cabinets, 19 x 25): shop data ${(json.length / 1024).toFixed(0)} KB compact (browser localStorage), ${(pretty.length / 1024).toFixed(0)} KB as the desktop file is written`)
    log(`per keystroke: mutate (deep copy) median ${median(ts).toFixed(2)} ms, worst ${Math.max(...ts).toFixed(2)} ms; outputKey (JSON of job + library + machine + settings) ${median(keyTs).toFixed(2)} ms; debounced save JSON.stringify ${median(st).toFixed(2)} ms`)
    expect(median(ts)).toBeLessThan(16) // one frame
  })
})

describe('Area 8/9: storage limits and failures', () => {
  it('E8-05 measured: how many 25-cabinet jobs fit in the browser quota (5 M characters)', async () => {
    const one = JSON.stringify(kitchen(25)).length
    const base = JSON.stringify(defaultAppData()).length
    log(`one 25-cabinet job is ${(one / 1024).toFixed(0)} KB of JSON; the empty shop (library, machine, settings) is ${(base / 1024).toFixed(0)} KB; the 5 MB quota holds about ${Math.floor((ls.quota - base) / one)} such jobs`)
    expect(one).toBeGreaterThan(0)
  })

  it('E9-01 a failed save is shown to the user (it is only logged to the console; the sidebar keeps saying "Saved")', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    await sleep(500) // let earlier saves finish
    const before = useStore.getState().lastSaved
    ls.failNext = true
    useStore.getState().mutate((d) => void (d.settings.shopName = 'After the disk filled up'))
    await sleep(600)
    ls.failNext = false
    const s = useStore.getState() as unknown as Record<string, unknown>
    expect(err).toHaveBeenCalled() // the save did fail
    err.mockRestore()
    // what App.tsx shows: saving ? 'Saving...' : lastSaved ? `Saved <time>` : 'All changes saved locally'
    const shown = s.saving ? 'Saving...' : s.lastSaved ? 'Saved <time>' : 'All changes saved locally'
    log(`after a failed save the sidebar reads: "${shown}" (lastSaved unchanged: ${s.lastSaved === before}); stored copy has the change: ${(ls.getItem(LS_KEY) ?? '').includes('After the disk filled up')}`)
    const errorFields = Object.keys(s).filter((k) => /error|failed|unsaved|dirty/i.test(k) && k !== 'loadError' && s[k])
    expect(errorFields, 'no field of the store says the last save failed').not.toEqual([])
  })

  it('E8-06 room undo keeps at most ROOM_UNDO_LIMIT steps per job, and its memory is bounded', () => {
    const job = kitchen(100, 'UNDO')
    useStore.getState().mutate((d) => void (d.jobs = [job]))
    const h0 = process.memoryUsage().heapUsed
    const ts: number[] = []
    for (let i = 0; i < 260; i++) {
      const t0 = performance.now()
      useStore.getState().editRoom(job.id, `Move ${i}`, (j) => {
        j.cabinets[i % 100].placement = { ...j.cabinets[i % 100].placement!, x: j.cabinets[i % 100].placement!.x + 1 }
      })
      ts.push(performance.now() - t0)
    }
    const steps = useStore.getState().roomUndo.filter((s) => s.jobId === job.id)
    const snapKB = JSON.stringify(steps[0].before).length / 1024
    const heapMB = (process.memoryUsage().heapUsed - h0) / 1024 / 1024
    log(`100-cabinet job: one undo step holds two snapshots of ${snapKB.toFixed(0)} KB (JSON) each; ${steps.length} steps kept after 260 edits; heap grew about ${heapMB.toFixed(0)} MB (not GC-forced); editRoom median ${median(ts).toFixed(1)} ms`)
    expect(steps.length).toBeLessThanOrEqual(ROOM_UNDO_LIMIT)
  })
})
