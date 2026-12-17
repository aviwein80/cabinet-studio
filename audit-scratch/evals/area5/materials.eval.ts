/** Area 5 known-item re-checks: Change materials for a whole job (Job-1) and the 38 mm placeholder stock (Library-1). */
import { describe, expect, it } from 'vitest'
import { buildCabinet } from '../../../src/core/construction/carcass'
import { expandJob } from '../../../src/core/cutlist'
import { defaultAppData, THICK_STOCK_PLACEHOLDERS } from '../../../src/core/defaults'
import { applySwap, previewSwap, undoSwap, type MaterialSwap } from '../../../src/core/jobMaterials'
import { normalizeData } from '../../../src/core/normalize'
import { runJob } from '../../../src/core/pipeline'
import { jobQuote } from '../../../src/core/quote'
import type { Job } from '../../../src/core/types'
import { libraryData, libraryJob } from '../../../tests/library-1-jobs'
import { ortizKitchen } from '../../../tests/polish-2-jobs'

const inchData = () => {
  const d = defaultAppData()
  d.settings.units = 'in'
  return d
}

describe('Area 5: Change materials for a whole job (Job-1 re-check)', () => {
  const swap: MaterialSwap = { materials: { carcass: 'mat-pb18-oak', fronts: 'mat-mdf18', backs: 'mat-hdf6-white' }, edgebands: { carcassFront: 'eb-oak-1', door: null }, scope: 'all', replaceOverrides: false }

  it('E5-60 the preview lists exactly the parts that change when the swap is applied (board, edges, size)', () => {
    const d = inchData()
    const job = ortizKitchen(d)
    const pre = previewSwap(job, swap, d)
    const { cabinets } = applySwap(job, swap, d.library)
    const after: Job = { ...job, cabinets }
    const a = expandJob(job, d.library, d.settings).instances
    const b = expandJob(after, d.library, d.settings).instances
    let changed = 0
    for (const i of a) {
      const q = b.find((x) => x.uid === i.uid)!
      const same = i.materialId === q.materialId && JSON.stringify(i.part.edges) === JSON.stringify(q.part.edges) && Math.abs(i.part.length - q.part.length) < 1e-6 && Math.abs(i.part.width - q.part.width) < 1e-6 && Math.abs(i.thickness - q.thickness) < 1e-6
      if (!same) changed++
    }
    expect(pre.parts.reduce((n, p) => n + p.qty, 0)).toBe(changed)
    expect(changed).toBeGreaterThan(20)
    // sheets after = the real nest after
    const real = runJob(after, d)
    expect(pre.sheets.after).toBe(real.nest.sheets.length)
    for (const m of pre.sheets.byMaterial) expect(real.nest.sheets.filter((s) => s.materialId === m.materialId).length, m.materialId).toBe(m.after)
    // doors really lost their band; carcass parts really are oak
    expect(b.filter((i) => i.part.role === 'door').every((i) => Object.values(i.part.edges).every((e) => !e))).toBe(true)
    expect(b.filter((i) => i.part.role === 'door').every((i) => i.materialId === 'mat-mdf18')).toBe(true)
  })

  it('E5-61 one undo puts the job back byte for byte; a setting changed since is left and counted', () => {
    const d = inchData()
    const job = ortizKitchen(d)
    const before = JSON.stringify(job.cabinets)
    const { cabinets, undo } = applySwap(job, swap, d.library)
    expect(JSON.stringify(cabinets)).not.toBe(before)
    const back = undoSwap({ cabinets }, undo)
    expect(JSON.stringify(back.cabinets)).toBe(before)
    expect(back.skipped).toBe(0)
    // change one of the swapped settings again, then undo
    const again = JSON.parse(JSON.stringify(cabinets)) as typeof cabinets
    const touched = again.find((c) => undo.changes.some((x) => x.cabinetId === c.id && x.path.join('.') === 'params.carcassMaterialId'))!
    touched.params.carcassMaterialId = 'mat-mdf18'
    const partial = undoSwap({ cabinets: again }, undo)
    expect(partial.skipped).toBe(1)
    expect(partial.cabinets.find((c) => c.id === touched.id)!.params.carcassMaterialId).toBe('mat-mdf18')
  })

  it('E5-62 a board or band set by hand on one part is kept unless "also replace part overrides" is ticked; undo restores the override', () => {
    const d = inchData()
    const job = ortizKitchen(d)
    const cab = job.cabinets.find((c) => !c.params.panel && !c.params.corner)!
    const parts = buildCabinet(cab, d.library, 'in').parts
    const side = parts.find((p) => p.key === 'side-left' || /left side/i.test(p.name))!
    const door = parts.find((p) => p.role === 'door')!
    cab.overrides[side.key] = { materialId: 'mat-mdf18' }
    cab.overrides[door.key] = { edges: { L1: 'eb-white-04' } }
    const before = JSON.stringify(job.cabinets)
    const keep = applySwap(job, swap, d.library)
    const kc = keep.cabinets.find((c) => c.id === cab.id)!
    expect(buildCabinet(kc, d.library, 'in').parts.find((p) => p.key === side.key)!.materialId).toBe('mat-mdf18')
    expect(buildCabinet(kc, d.library, 'in').parts.find((p) => p.key === door.key)!.edges.L1).toBe('eb-white-04')
    expect(previewSwap(job, swap, d).keptOverrides.length).toBe(2)
    const repl = applySwap(job, { ...swap, replaceOverrides: true }, d.library)
    const rc = repl.cabinets.find((c) => c.id === cab.id)!
    expect(buildCabinet(rc, d.library, 'in').parts.find((p) => p.key === side.key)!.materialId).toBe('mat-pb18-oak')
    expect(buildCabinet(rc, d.library, 'in').parts.find((p) => p.key === door.key)!.edges.L1 ?? null).toBeNull()
    expect(JSON.stringify(undoSwap({ cabinets: repl.cabinets }, repl.undo).cabinets)).toBe(before)
  })

  it('E5-63 scope: only the chosen cabinets change; a swap to a board that is no longer in the library is refused or warned', () => {
    const d = inchData()
    const job = ortizKitchen(d)
    const ids = job.cabinets.slice(1, 3).map((c) => c.id)
    const { cabinets, undo } = applySwap(job, { ...swap, scope: ids }, d.library)
    expect(new Set(undo.changes.map((c) => c.cabinetId))).toEqual(new Set(ids))
    for (const c of cabinets) if (!ids.includes(c.id)) expect(JSON.stringify(c)).toBe(JSON.stringify(job.cabinets.find((x) => x.id === c.id)))
    const pre = previewSwap(job, { ...swap, materials: { carcass: 'mat-deleted' } }, d)
    expect(pre.newWarnings.some((w) => /missing from library/.test(w))).toBe(true)
  })

  it('E5-64 the quote follows the change: boards priced per material, sheets as nested after the swap', () => {
    const d = inchData()
    d.library.materials.find((m) => m.id === 'mat-pb18-white')!.cost = { by: 'area', price: 10 }
    d.library.materials.find((m) => m.id === 'mat-pb18-oak')!.cost = { by: 'area', price: 30 }
    const job = ortizKitchen(d)
    const q0 = jobQuote(job, runJob(job, d), d)
    const after: Job = { ...job, cabinets: applySwap(job, { materials: { carcass: 'mat-pb18-oak', fronts: 'mat-pb18-oak' }, edgebands: {}, scope: 'all', replaceOverrides: false }, d.library).cabinets }
    const out = runJob(after, d)
    const q1 = jobQuote(after, out, d)
    const oak = q1.lines[0].items.find((i) => i.code === 'PB18-OAK')!
    expect(oak.qty).toBe(out.nest.sheets.filter((s) => s.materialId === 'mat-pb18-oak').length)
    expect(oak.amount).toBeCloseTo(oak.qty * Math.round(3.658 * 1.524 * 30 * 100) / 100, 2)
    expect(q1.lines[0].items.some((i) => i.code === 'PB18-WHT')).toBe(false)
    expect(q1.lines[0].amount).toBeGreaterThan(q0.lines[0].amount)
  })
})

describe('Area 5: 38 mm placeholder stock (Library-1 re-check)', () => {
  it('E5-65 MDF38 and PLY38 are in a new library and reach an old shop file once; a deleted one stays deleted', () => {
    const d = defaultAppData()
    for (const m of THICK_STOCK_PLACEHOLDERS) expect(d.library.materials.find((x) => x.id === m.id)?.thickness).toBe(38)
    const old = JSON.parse(JSON.stringify(d)) as typeof d
    old.library.materials = old.library.materials.filter((m) => m.thickness !== 38)
    delete (old.library as { seededMaterials?: string[] }).seededMaterials
    const up = normalizeData(old)
    expect(up.library.materials.filter((m) => m.thickness === 38).map((m) => m.code).sort()).toEqual(['MDF38', 'PLY38'])
    up.library.materials = up.library.materials.filter((m) => m.id !== 'mat-ply38')
    const again = normalizeData(JSON.parse(JSON.stringify(up)))
    expect(again.library.materials.some((m) => m.id === 'mat-ply38')).toBe(false)
  })

  it('E5-66 the library table (1-1/2" parts on MDF38) nests on a 96 x 48 in sheet, with no thickness warning, and is in the BOM and quote', () => {
    const d = libraryData()
    const job = libraryJob()
    const out = runJob(job, d)
    const table = out.instances.filter((i) => i.materialId === 'mat-mdf38')
    expect(table.length).toBe(9)
    expect(out.warnings.filter((w) => /38 mm|MDF38/.test(w))).toEqual([])
    const sheets = out.nest.sheets.filter((s) => s.materialId === 'mat-mdf38')
    expect(sheets.length).toBe(1)
    expect([sheets[0].sheetLength, sheets[0].sheetWidth]).toEqual([2438.4, 1219.2])
    expect(jobQuote(job, out, d).lines[0].items.some((i) => i.code === 'MDF38' && i.qty === 1)).toBe(true)
  })
})
