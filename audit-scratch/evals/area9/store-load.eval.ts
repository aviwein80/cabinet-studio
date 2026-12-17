/**
 * Audit Area 9 (error handling in the untested store, src/app/store.ts): what happens to the saved shop
 * when it cannot be loaded. The real store and browser backend are used with a fake localStorage.
 * (Area 7 may report the same thing from the UI side; this is the store-level proof.)
 */
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { defaultAppData } from '../../../src/core/defaults'
import { cabinet, job } from '../../../tests/helpers'

const LS_KEY = 'cabinet-studio-data-v1'
const map = new Map<string, string>()
;(globalThis as unknown as { localStorage: unknown }).localStorage = {
  getItem: (k: string) => map.get(k) ?? null,
  setItem: (k: string, v: string) => void map.set(k, v),
  removeItem: (k: string) => void map.delete(k),
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

// a real shop file with two jobs; the second job lost its cabinets list (a hand edit, a half-written sync copy, an old version)
const shop = defaultAppData()
shop.jobs = [job([cabinet('tpl-base-2door')], 'J-GOOD'), { ...job([], 'J-BAD'), cabinets: undefined as never }]
const saved = JSON.stringify(shop)

let useStore: typeof import('../../../src/app/store').useStore
beforeAll(async () => {
  map.set(LS_KEY, saved)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  ;({ useStore } = await import('../../../src/app/store'))
  await useStore.getState().init()
})

describe('Area 9: a shop file that does not load', () => {
  it('E9-13 one damaged job does not hide the whole shop (the good job is still there after loading)', () => {
    const s = useStore.getState()
    process.stdout.write(`  [area9] loadError: ${JSON.stringify(s.loadError)}; jobs shown: ${s.data?.jobs.length}\n`)
    expect(s.data?.jobs.map((j) => j.number)).toContain('J-GOOD')
  })

  it('E9-14 after a load error the next edit does not replace the saved shop with an empty one', async () => {
    const s = useStore.getState()
    expect(s.loadError, 'this case needs the load to have failed').not.toBeNull()
    // the user sees an empty job list and does anything at all (here: types a shop name)
    s.updateSettings((x) => void (x.shopName = 'typed after the load error'))
    await sleep(700)
    const now = map.get(LS_KEY) ?? ''
    process.stdout.write(`  [area9] saved shop before: ${saved.length} chars with J-GOOD; after one edit: ${now.length} chars, still has J-GOOD: ${now.includes('J-GOOD')}\n`)
    expect(now.includes('J-GOOD'), 'the saved file still holds the job that was in it').toBe(true)
  })
})
