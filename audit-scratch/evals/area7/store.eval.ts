/**
 * Area 7: storage failures, through the app's own store (`src/app/store.ts`) and its browser backend
 * (localStorage), with localStorage replaced by an in-memory stand-in. The desktop backend runs the
 * same store code; there the main process copies the data file to backups/ before the first save of
 * a session (electron/main.ts:83-90), which this eval cannot exercise.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultAppData } from '../../../src/core/defaults'
import { sampleJob } from '../../../src/core/sample'

const LS_KEY = 'cabinet-studio-data-v1'

class MemoryStorage {
  map = new Map<string, string>()
  failWrites = false
  writes = 0
  getItem(k: string) {
    return this.map.has(k) ? this.map.get(k)! : null
  }
  setItem(k: string, v: string) {
    if (this.failWrites) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
    this.writes++
    this.map.set(k, v)
  }
  removeItem(k: string) {
    this.map.delete(k)
  }
}

let ls: MemoryStorage
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function freshStore() {
  vi.resetModules()
  vi.stubGlobal('localStorage', ls)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const { useStore } = await import('../../../src/app/store')
  return useStore
}

beforeEach(() => {
  ls = new MemoryStorage()
})

describe('Area 7: storage failures', () => {
  it('E7-20 normal path: a change is saved within a second and loads back the same', async () => {
    const good = defaultAppData()
    good.jobs = [sampleJob()]
    ls.map.set(LS_KEY, JSON.stringify(good))
    const store = await freshStore()
    await store.getState().init()
    expect(store.getState().loadError).toBeNull()
    expect(store.getState().data!.jobs.length).toBe(1)
    store.getState().createJob({ number: 'J2', name: 'Second', customer: 'C' })
    await wait(700)
    const saved = JSON.parse(ls.map.get(LS_KEY)!)
    expect(saved.jobs.map((j: { number: string }) => j.number)).toEqual(['J2', 'J1042'])
    expect(store.getState().lastSaved).not.toBeNull()
  })

  it('E7-21 a data file that cannot be read (cut short) is never overwritten by the defaults the app starts with', async () => {
    const good = defaultAppData()
    good.jobs = [sampleJob()]
    const damaged = JSON.stringify(good).slice(0, -40) // a save cut short
    ls.map.set(LS_KEY, damaged)
    const store = await freshStore()
    await store.getState().init()
    expect(store.getState().loadError).not.toBeNull()
    // the app is on defaults now (no jobs) and fully usable; the user clicks anything that changes data
    expect(store.getState().data!.jobs.length).toBe(0)
    store.getState().updateSettings((s) => (s.shopName = 'My shop'))
    await wait(700)
    expect(ls.map.get(LS_KEY), 'the unreadable file was replaced by an empty shop').toBe(damaged)
  })

  it('E7-22 a readable file with one damaged record (a job without its cabinets list) keeps its other jobs through the next save', async () => {
    const good = defaultAppData()
    good.jobs = [sampleJob(), { ...sampleJob(), id: 'job-2', number: 'J2000' }]
    const raw = JSON.parse(JSON.stringify(good))
    delete raw.jobs[1].cabinets
    ls.map.set(LS_KEY, JSON.stringify(raw))
    const store = await freshStore()
    await store.getState().init()
    store.getState().updateSettings((s) => (s.units = 'in'))
    await wait(700)
    const after = JSON.parse(ls.map.get(LS_KEY)!)
    expect(after.jobs.map((j: { number: string }) => j.number), `load error: ${store.getState().loadError}`).toContain('J1042')
  })

  it('E7-23 a save that fails (disk or storage full) is shown: the store does not go on saying the changes are saved', async () => {
    const good = defaultAppData()
    ls.map.set(LS_KEY, JSON.stringify(good))
    const store = await freshStore()
    await store.getState().init()
    ls.failWrites = true
    store.getState().createJob({ number: 'J9', name: 'Lost?', customer: 'C' })
    await wait(700)
    const s = store.getState() as unknown as Record<string, unknown>
    expect(JSON.parse(ls.map.get(LS_KEY)!).jobs.length).toBe(0) // nothing reached storage
    // the side bar reads `saving ? 'Saving...' : lastSaved ? 'Saved hh:mm' : 'All changes saved locally'` (src/App.tsx:109)
    const shown = s.saving ? 'Saving...' : s.lastSaved ? 'Saved' : 'All changes saved locally'
    const flagged = Object.keys(s).some((k) => /save(Error|Failed)|unsaved/i.test(k) && s[k])
    expect(flagged, `state after a failed save: side bar says "${shown}", no error field (keys: ${Object.keys(s).filter((k) => /sav|err/i.test(k)).join(', ')})`).toBe(true)
  })

  it('E7-24 a failed save is tried again: once storage works, the change made while it failed reaches it without another edit', async () => {
    const good = defaultAppData()
    ls.map.set(LS_KEY, JSON.stringify(good))
    const store = await freshStore()
    await store.getState().init()
    ls.failWrites = true
    store.getState().createJob({ number: 'J9', name: 'Lost?', customer: 'C' })
    await wait(700)
    ls.failWrites = false
    await wait(1500)
    expect(JSON.parse(ls.map.get(LS_KEY)!).jobs.length).toBe(1)
  })
})
