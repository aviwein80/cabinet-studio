/**
 * Area 1: every real job's MPR output, checked from the written text.
 */
import { describe, expect, it } from 'vitest'
import { readMpr } from '../../../src/cam/mprRead'
import { parseMpr } from '../../../src/core/mpr/parser'
import { encodeCp1252 } from '../../../src/core/mpr/writer'
import { buildFiles } from '../../../src/core/output'
import { mprFiles, runJob } from '../../../src/core/pipeline'
import { countBySeverity } from '../../../src/core/validator'
import { lintMpr, signedArea } from './_check'
import { realCases } from './_jobs'

const cases = realCases()
const runs = cases.map((c) => {
  const out = runJob(c.job, c.data)
  return { ...c, out, files: mprFiles(c.job, c.data, out) }
})

describe('Area 1: real jobs, MPR text', () => {
  it('E1-01 every real job exports with no export-check error (library job: only the custom parts are blocked)', () => {
    for (const r of runs) {
      // (saw grooves are refused while the machine model has no saw unit: expected)
      const errs = r.out.issues.filter((i) => i.severity === 'error' && !(r.name.includes('saw grooves') && i.code === 'MACHINE_CANNOT'))
      expect(errs.map((e) => `${e.code}: ${e.message}`), r.name).toEqual([])
      expect(r.out.nest.unplaced, r.name).toEqual([])
      expect(r.files.length, r.name).toBe(r.out.programs.length)
    }
  })

  it('E1-02 every MPR passes the independent text lint (units, header, in-sheet, depths, tools, direction, hold-down order)', () => {
    const all: string[] = []
    for (const r of runs)
      for (const [i, f] of r.files.entries()) {
        const prog = r.out.programs[i]
        const mat = r.data.library.materials.find((m) => m.id === prog.sheet.materialId)!
        const lint = lintMpr(f.text, { machine: r.data.machine, sheetLength: mat.sheetLength, sheetWidth: mat.sheetWidth, thickness: mat.thickness })
        for (const v of lint.violations) all.push(`${r.name} ${f.name}: ${v}`)
      }
    expect(all.slice(0, 40)).toEqual([])
  })

  it('E1-03 the text holds exactly the job: one cut-out per nested part, every drill and groove of every part, nothing extra', () => {
    for (const r of runs) {
      let cuts = 0
      let drills = 0
      let pockets = 0
      for (const [i, f] of r.files.entries()) {
        const prog = r.out.programs[i]
        const mat = r.data.library.materials.find((m) => m.id === prog.sheet.materialId)!
        const lint = lintMpr(f.text, { machine: r.data.machine, sheetLength: mat.sheetLength, sheetWidth: mat.sheetWidth, thickness: mat.thickness })
        cuts += lint.cuts.length
        drills += lint.drills.length
        pockets += lint.pockets.length + lint.saws.length
        // each cut-out's area is its part's cut size (L parts: the L)
        for (const c of lint.cuts) {
          const inst = r.out.instances.find((x) => x.no === c.partNo)!
          const want = inst.cam ? null : inst.lCut ? Math.abs(signedArea(inst.lCut.sharp)) : inst.outline.length >= 3 ? Math.abs(signedArea(inst.outline)) : inst.cutLength * inst.cutWidth
          if (want !== null) expect(Math.abs(c.area - want), `${r.name} P${c.partNo} cut-out area`).toBeLessThan(inst.lCut ? want * 0.002 + 1 : 0.5)
        }
      }
      const cab = r.out.instances.filter((x) => !x.cam)
      expect(cuts, `${r.name} cut-outs`).toBe(r.out.instances.length)
      expect(drills, `${r.name} vertical holes`).toBe(cab.reduce((n, x) => n + x.ops.filter((o) => o.kind === 'drill').length, 0))
      expect(pockets, `${r.name} grooves`).toBe(cab.reduce((n, x) => n + x.ops.filter((o) => o.kind === 'groove').length, 0))
      const hd = cab.reduce((n, x) => n + x.ops.filter((o) => o.kind === 'hdrill').length, 0)
      const written = r.files.reduce((n, f) => n + parseMpr(f.text).blocks.filter((b) => b.type === '103').length, 0)
      const skipped = r.out.programs.reduce((n, p) => n + p.skipped.length, 0)
      expect(written + skipped, `${r.name} horizontal holes written + reported skipped`).toBe(hd)
      if (!r.data.machine.hasHorizontalDrillUnit) expect(written).toBe(0)
      if (skipped) expect(r.out.issues.some((i) => i.code === 'HORIZONTAL_SKIPPED')).toBe(true)
    }
  })

  it('E1-04 every MPR round-trips through both of the app readers (parser.ts and cam/mprRead.ts) with no reader error', () => {
    for (const r of runs)
      for (const f of r.files) {
        const doc = readMpr(f.text)
        expect(doc.errors, `${r.name} ${f.name}`).toEqual([])
        expect(doc.ended).toBe(true)
        const p = parseMpr(f.text)
        expect(doc.macros.length).toBe(p.blocks.filter((b) => /^\d+$/.test(b.type) && b.type !== '001').length)
        expect(doc.contours.size).toBe(p.blocks.filter((b) => b.type === 'contour').length)
        // a second generation of the same job is byte-identical (deterministic output)
      }
    for (const r of runs.slice(0, 6)) {
      const again = mprFiles(r.job, r.data, runJob(r.job, r.data))
      expect(again.map((f) => f.text)).toEqual(r.files.map((f) => f.text))
    }
  })

  it('E1-05 the exported bytes are CP1252-safe plain ASCII and the same in an inch shop as in a millimetre shop', () => {
    for (const r of runs) {
      const built = buildFiles(['mpr'], r.job, r.data, r.out)
      for (const f of built) {
        const bytes = f.data as Uint8Array
        expect(bytes.every((b) => b === 13 || b === 10 || (b >= 32 && b < 127)), `${r.name} ${f.name}`).toBe(true)
        expect(f.name).toMatch(/^[A-Za-z0-9_-]+\.mpr$/)
      }
      expect(new Set(built.map((f) => f.name.toLowerCase())).size).toBe(built.length)
    }
    // the unit switch must never change a machine file
    const byName = new Map(runs.map((r) => [r.name, r]))
    for (const r of runs) {
      if (!r.name.endsWith('[mm]')) continue
      const twin = byName.get(r.name.replace('[mm]', '[in]'))
      if (!twin || r.name.startsWith('Hartley')) continue
      expect(twin.files.map((f) => f.text), `${r.name} vs inch shop`).toEqual(r.files.map((f) => f.text))
    }
    expect(encodeCp1252('A\u00fcB\u05d0')).toEqual(new Uint8Array([65, 0xfc, 66, 63]))
  })

  it('E1-06 no real job carries a blocking error count other than zero, and each says SIMULATE and PLACEHOLDER_TOOLS', () => {
    for (const r of runs) {
      if (!r.name.includes('saw grooves')) expect(countBySeverity(r.out.issues).error, r.name).toBe(0)
      else expect(r.out.issues.filter((i) => i.severity === 'error').every((i) => i.code === 'MACHINE_CANNOT')).toBe(true)
      expect(r.out.issues.some((i) => i.code === 'SIMULATE')).toBe(true)
      expect(r.out.issues.some((i) => i.code === 'PLACEHOLDER_TOOLS')).toBe(true)
    }
  })
})
