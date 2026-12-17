/** Area 7: loading old, damaged or hostile shop files (`normalizeData`) and what the pipeline does with what it loads. */
import { describe, expect, it } from 'vitest'
import { Cancelled } from '../../../src/core/cancel'
import { defaultAppData } from '../../../src/core/defaults'
import { DEFAULT_FEATURES, featuresOf } from '../../../src/core/features'
import { normalizeData } from '../../../src/core/normalize'
import { buildFiles } from '../../../src/core/output'
import { mprFiles, runJob } from '../../../src/core/pipeline'
import { sampleJob } from '../../../src/core/sample'
import type { AppData } from '../../../src/core/types'
import { libraryData } from '../../../tests/library-1-jobs'
import { ortizKitchen } from '../../../tests/polish-2-jobs'
import { cabinet, clone, job } from '../../../tests/helpers'

const OUTPUT_SWITCHES = ['camMprOutput', 'cam3dMprOutput', 'cam25dMprOutput', 'nestSharedOutput', 'nestBridgeOutput', 'nestFlipOutput', 'batchMachinesOutput', 'scriptPostOutput', 'editedProgramOutput', 'rotaryPostOutput', 'positionalPostOutput', 'multiAxisPostOutput'] as const

describe('Area 7: loading shop data', () => {
  it('E7-01 nothing saved, an empty object and a version-1 file with only jobs all load to a usable shop', () => {
    for (const raw of [null, {}, { jobs: [] }, { version: 1, jobs: [sampleJob()] }]) {
      const d = normalizeData(raw as Partial<AppData> | null)
      expect(d.library.materials.length).toBeGreaterThan(3)
      expect(d.machine.tools.length).toBeGreaterThan(3)
      expect(d.settings.units).toBe('mm')
      for (const k of OUTPUT_SWITCHES) expect(featuresOf(d.settings)[k], k).toBe(false)
      for (const j of d.jobs) expect(() => runJob(j, d)).not.toThrow()
    }
  })

  it('E7-02 loading is stable: normalising twice, and a save/load cycle, change nothing (real jobs)', () => {
    const d0 = defaultAppData()
    const d = libraryData()
    d.jobs.push(sampleJob(), ortizKitchen(d0))
    const once = normalizeData(clone(d))
    const twice = normalizeData(clone(once))
    expect(JSON.stringify(twice)).toBe(JSON.stringify(once))
    // and the output of a job is the same before and after a save/load
    const a = runJob(d.jobs[0], d)
    const b = runJob(once.jobs[0], once)
    expect(mprFiles(once.jobs[0], once, b).map((f) => f.text)).toEqual(mprFiles(d.jobs[0], d, a).map((f) => f.text))
  })

  it('E7-03 one damaged record in a readable file does not make the whole shop file unloadable', () => {
    const good = defaultAppData()
    good.jobs = [sampleJob()]
    const cases: [string, (d: Record<string, unknown>) => void][] = [
      ['a job without a cabinets list', (d) => delete (d.jobs as Record<string, unknown>[])[0].cabinets],
      ['a null entry in jobs', (d) => (d.jobs as unknown[]).push(null)],
      ['jobs saved as an object', (d) => (d.jobs = { a: (d.jobs as unknown[])[0] })],
      ['a template without params', (d) => ((d.library as { templates: unknown[] }).templates.push({ id: 't-x', name: 'X', description: '', generator: 'carcass' }))],
      ['a null template', (d) => ((d.library as { templates: unknown[] }).templates.push(null))],
      ['library.materials null', (d) => ((d.library as Record<string, unknown>).materials = null)],
      ['library.templates null', (d) => ((d.library as Record<string, unknown>).templates = null)],
      ['machine.tools null', (d) => ((d.machine as Record<string, unknown>).tools = null)],
      ['a cabinet without params', (d) => delete ((d.jobs as { cabinets: Record<string, unknown>[] }[])[0].cabinets[0]).params],
      ['settings saved as text', (d) => (d.settings = 'x')],
      ['partLibrary with a null part', (d) => ((d.library as Record<string, unknown>).partLibrary = [null])],
      ['machines with a null entry', (d) => (d.machines = [null])],
    ]
    const failed: string[] = []
    for (const [name, damage] of cases) {
      const raw = clone(good) as unknown as Record<string, unknown>
      damage(raw)
      try {
        const d = normalizeData(JSON.parse(JSON.stringify(raw)))
        if (!Array.isArray(d.jobs)) failed.push(`${name}: loaded with jobs not a list`)
      } catch (e) {
        failed.push(`${name}: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
    expect(failed).toEqual([])
  })

  it('E7-04 a loaded cabinet with a missing field (an older or hand-edited file) does not crash the job', () => {
    const d = defaultAppData()
    const failed: string[] = []
    const damage: [string, (c: Record<string, unknown>) => void][] = [
      ['overrides missing', (c) => delete c.overrides],
      ['qty missing', (c) => delete c.qty],
      ['params.shelves missing', (c) => delete (c.params as Record<string, unknown>).shelves],
      ['params.doors missing', (c) => delete (c.params as Record<string, unknown>).doors],
      ['params.edgebands missing', (c) => delete (c.params as Record<string, unknown>).edgebands],
      ['params.toeKick missing', (c) => delete (c.params as Record<string, unknown>).toeKick],
      ['carcassMaterialId missing', (c) => delete (c.params as Record<string, unknown>).carcassMaterialId],
    ]
    for (const [name, fn] of damage) {
      const c = clone(cabinet('tpl-base-2door')) as unknown as Record<string, unknown>
      fn(c)
      const loaded = normalizeData({ ...clone(d), jobs: [{ ...job([]), cabinets: [c] }] } as unknown as Partial<AppData>)
      try {
        runJob(loaded.jobs[0], loaded)
      } catch (e) {
        failed.push(`${name}: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
    expect(failed).toEqual([])
  })

  it('E7-05 a saved size that is not a positive number (null from NaN, negative, zero) is refused: an error, never programs with 0 errors', () => {
    const d = defaultAppData()
    const silent: string[] = []
    for (const [name, width] of [['null (NaN saved as JSON)', null], ['-600', -600], ['0', 0], ['10', 10]] as const) {
      const c = cabinet('tpl-base-2door')
      ;(c.params as unknown as { width: unknown }).width = width
      const loaded = normalizeData({ ...clone(d), jobs: [JSON.parse(JSON.stringify(job([c])))] })
      let errors = -1
      let detail = ''
      try {
        const out = runJob(loaded.jobs[0], loaded)
        errors = out.issues.filter((i) => i.severity === 'error').length
        const door = out.instances.find((i) => i.part.role === 'door')
        const bottom = out.instances.find((i) => i.part.name === 'Bottom')
        detail = `programs ${mprFiles(loaded.jobs[0], loaded, out).length}, warnings ${out.warnings.length}, Bottom ${bottom?.part.length} x ${bottom?.part.width}, door cut ${door?.cutLength} x ${door?.cutWidth}`
      } catch {
        errors = 1 // refusing to build is fine
      }
      if (errors === 0) silent.push(`width ${name}: 0 errors; ${detail}`)
    }
    expect(silent).toEqual([])
  })

  it('E7-06 output switches: off by default; a switch saved as anything but true (text "false", 0, null) is off', () => {
    for (const k of OUTPUT_SWITCHES) expect(DEFAULT_FEATURES[k], k).toBe(false)
    const d = normalizeData({ settings: { features: { camMprOutput: 'false', nestSharedOutput: 0, scriptPostOutput: null } } } as unknown as Partial<AppData>)
    const f = featuresOf(d.settings) as unknown as Record<string, unknown>
    expect(!!f.nestSharedOutput).toBe(false)
    expect(!!f.scriptPostOutput).toBe(false)
    // the text "false" must not read as on
    expect(!!f.camMprOutput, `camMprOutput loaded as ${JSON.stringify(f.camMprOutput)}`).toBe(false)
  })

  it('E7-07 (characterisation) a shop file or database import with output switches on keeps them on: nothing resets or reports them', () => {
    const other = defaultAppData()
    other.settings.features = Object.fromEntries(OUTPUT_SWITCHES.map((k) => [k, true]))
    const loaded = normalizeData(JSON.parse(JSON.stringify(other)))
    const on = OUTPUT_SWITCHES.filter((k) => featuresOf(loaded.settings)[k])
    // documents today's behaviour (see finding A7-06): all twelve come through as on
    expect(on.length).toBe(12)
  })

  it('E7-08 hostile keys (__proto__, constructor) in a file do not pollute Object.prototype', () => {
    const raw = JSON.parse('{"__proto__":{"polluted":1},"settings":{"__proto__":{"polluted":2},"features":{"__proto__":{"camMprOutput":true}}},"library":{"__proto__":{"polluted":3}},"jobs":[]}')
    const d = normalizeData(raw)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect(featuresOf(d.settings).camMprOutput).toBe(false)
  })

  it('E7-09 huge text in a job (1 MB notes, 10 000-character names) loads and builds every file', () => {
    const d = defaultAppData()
    const j = { ...sampleJob(), notes: 'x'.repeat(1_000_000), name: 'N'.repeat(10_000), customer: 'C'.repeat(10_000) }
    const loaded = normalizeData({ ...clone(d), jobs: [j] })
    const out = runJob(loaded.jobs[0], loaded)
    const files = buildFiles(['mpr', 'labels-pdf', 'sheetmap-pdf', 'labels-zpl', 'cutlist-csv', 'bom-csv', 'quote-pdf'], loaded.jobs[0], loaded, out)
    expect(files.length).toBeGreaterThan(6)
    // the MPR comment lines must not carry 10 000 characters of name
    for (const f of files.filter((x) => x.name.endsWith('.mpr'))) expect(f.data.length).toBeLessThan(200_000)
  })

  it('E7-10 two cabinets with the same id (a merged or hand-edited file): every part in the cut list is also nested, or the job is refused', () => {
    const d = defaultAppData()
    const a = cabinet('tpl-base-2door', () => {}, 'cab-same', 'B1')
    const b = cabinet('tpl-base-2door', () => {}, 'cab-same', 'B2')
    const out = runJob(job([a, b]), d)
    const cut = out.cutList.reduce((n, r) => n + r.qty, 0)
    const placed = new Set(out.nest.sheets.flatMap((s) => s.placements.map((p) => p.uid))).size
    const placements = out.nest.sheets.reduce((n, s) => n + s.placements.length, 0)
    const errors = out.issues.filter((i) => i.severity === 'error').length
    expect(errors > 0 || (placements === cut && placed === cut), `cut list ${cut} parts, ${placements} placements of ${placed} different parts, labels ${out.labels.length}, errors ${errors}`).toBe(true)
  })

  it('E7-11 a cancelled run stops with Cancelled and gives no partial output', () => {
    const d = defaultAppData()
    let calls = 0
    expect(() => runJob(sampleJob(), d, { isCancelled: () => ++calls > 0 })).toThrow(Cancelled)
    expect(calls).toBeGreaterThan(0)
    // and the next run is clean
    expect(runJob(sampleJob(), d).programs.length).toBe(3)
  })

  it('E7-12 missing tools and a job that points at a deleted template: no crash, the export check blocks', () => {
    const d = defaultAppData()
    d.machine.tools = []
    const j = sampleJob()
    j.cabinets[0].templateId = 'tpl-deleted'
    const out = runJob(j, d)
    const codes = new Set(out.issues.filter((i) => i.severity === 'error').map((i) => i.code))
    expect(codes.has('TOOL_MISSING')).toBe(true)
    const d2 = defaultAppData()
    d2.library.templates = []
    expect(runJob(j, d2).instances.length).toBe(runJob(sampleJob(), defaultAppData()).instances.length)
  })

  it('E7-13 a material deleted while a job uses it: warned, not nested, export blocked (no "undefined" in the files)', () => {
    const d = defaultAppData()
    d.library.materials = d.library.materials.filter((m) => m.id !== 'mat-hdf6-white')
    const j = sampleJob()
    const out = runJob(j, d)
    expect(out.issues.some((i) => i.severity === 'error' && i.code === 'NOT_NESTED')).toBe(true)
    expect(out.warnings.some((w) => /not in the library|missing from library/.test(w))).toBe(true)
    const files = buildFiles(['cutlist-csv', 'bom-csv', 'areas-csv', 'labels-zpl'], j, d, out)
    for (const f of files) expect(String(f.data), f.name).not.toMatch(/undefined|NaN/)
  })

  it('E7-14 an edgeband deleted while a job uses it is reported: cut sizes must not change without a word', () => {
    const d = defaultAppData()
    const j = sampleJob()
    const before = runJob(j, d)
    const d2 = clone(d)
    d2.library.edgebands = d2.library.edgebands.filter((e) => e.id !== 'eb-white-1')
    const after = runJob(j, d2)
    const changed = after.instances.filter((i) => {
      const o = before.instances.find((x) => x.uid === i.uid)!
      return o.cutLength !== i.cutLength || o.cutWidth !== i.cutWidth
    }).length
    const said = [...after.warnings, ...after.issues.map((i) => i.message)].some((m) => /eb-white-1|edgeband|band/i.test(m))
    expect(changed === 0 || said, `${changed} parts changed cut size, warnings about the band: ${said}`).toBe(true)
  })

  it('E7-15 a hand layout that names parts and a board that no longer exist does not crash the job', () => {
    const d = defaultAppData()
    const j = sampleJob()
    j.nestEdit = { savedAt: '2026-01-01T00:00:00.000Z', sheets: [{ materialId: 'mat-gone', sheetLength: 2800, sheetWidth: 2070, placements: [{ uid: 'nope#1:side', x: 10, y: 10, rotated: false }, { uid: 'nope#1:side', x: -50, y: Number.NaN as number, rotated: true }] }] }
    const loaded = normalizeData({ ...clone(d), jobs: [JSON.parse(JSON.stringify(j))] })
    const out = runJob(loaded.jobs[0], loaded)
    expect(out.instances.length).toBe(43)
    const placed = out.nest.sheets.reduce((n, s) => n + s.placements.length, 0) + out.nest.unplaced.length
    expect(placed).toBe(43)
  })
})
