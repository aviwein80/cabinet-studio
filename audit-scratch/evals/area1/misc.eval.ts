/**
 * Area 1: known-issue re-checks for L parts and flip-side output, and file-name / text checks.
 * Switches are only ever turned on in in-memory copies made here.
 */
import { describe, expect, it } from 'vitest'
import { buildFiles } from '../../../src/core/output'
import { polygonArea } from '../../../src/core/geometry'
import { field, parseMpr } from '../../../src/core/mpr/parser'
import { mprText } from '../../../src/core/mpr/writer'
import { mprFiles, runJob } from '../../../src/core/pipeline'
import type { Job } from '../../../src/core/types'
import { pointInPoly } from './_check'
import { cabinet, clone, defaultAppData, job, pieKitchenJob, uKitchenJob } from './_jobs'
import { probe } from './_probe'

describe('Area 1: L parts, flip side, names', () => {
  it('E1-50 [known issue re-check] L parts: the cut-out is the true L (area, clockwise, closed), every hole of the part is inside it, at 3 corner radii', () => {
    let seen = 0
    for (const make of [pieKitchenJob, uKitchenJob])
      for (const radius of [undefined, 3, 25]) {
        const j: Job = { ...make(), ...(radius === undefined ? {} : { lCornerRadius: radius }) }
        const d = defaultAppData()
        const p = probe(j, d)
        expect(p.threw).toBeNull()
        // a radius under the tool's (3 < 6) is a warning (L_CORNER_RADIUS), never a wrong cut
        expect(p.codes, `${j.number} R${radius}: ${p.errors.slice(0, 3).join(' | ')}`).toEqual([])
        expect(p.lint, p.lint.slice(0, 3).join(' | ')).toEqual([])
        for (const prog of p.out!.programs)
          for (const op of prog.ops) {
            if (op.kind !== 'contour' || op.purpose !== 'cut-out') continue
            const inst = p.out!.instances.find((i) => i.uid === op.partUid)!
            if (!inst.lCut) continue
            seen++
            const r = Math.max(inst.lCut.radius, 6)
            const want = Math.abs(polygonArea(inst.lCut.sharp)) - (inst.lCut.radius > 6.05 ? (1 - Math.PI / 4) * r * r : 0)
            const pts = op.points
            expect(pts[0]).toEqual(pts[pts.length - 1])
            expect(polygonArea(pts), 'clockwise').toBeLessThan(0)
            expect(Math.abs(Math.abs(polygonArea(pts)) - want) / want, `#${inst.no} area`).toBeLessThan(0.003)
            // not the bounding rectangle
            expect(Math.abs(polygonArea(pts))).toBeLessThan(inst.cutLength * inst.cutWidth * 0.95)
            for (const h of prog.ops) if (h.kind === 'vdrill' && h.partUid === op.partUid) expect(pointInPoly(h, pts), `#${inst.no} hole ${h.x},${h.y}`).toBe(true)
          }
      }
    expect(seen).toBeGreaterThan(5)
  })

  it('E1-51 [known issue re-check] flip side: nothing is written by default; with flip sheets on but the output switches off, the side-1 program is planned and NOT written', () => {
    const j = job([cabinet('tpl-base-2door')], 'F001')
    const d = defaultAppData()
    const a = runJob(j, d)
    expect(a.programs.every((p) => !p.back)).toBe(true)
    const d2 = clone(d)
    d2.settings.nesting.flipSheets = true // in-memory only; both output switches stay off
    const b = runJob(j, d2)
    expect(b.programs.every((p) => !p.back?.written)).toBe(true)
    expect(mprFiles(j, d2, b).map((f) => f.name)).toEqual(mprFiles(j, d, a).map((f) => f.name))
    expect(mprFiles(j, d2, b).map((f) => f.text)).toEqual(mprFiles(j, d, a).map((f) => f.text))
  })

  it('E1-52 two different jobs never export under the same file name (job numbers without a Latin letter or digit all collapse to "")', () => {
    const d = defaultAppData()
    const names = ['קבינט-12', 'מטבח-7', '😀', ' '].map((num) => {
      const j = job([cabinet('tpl-base-2door')], num)
      return buildFiles(['mpr', 'cutlist-csv'], j, d, runJob(j, d)).map((f) => f.name)
    })
    // Expected: each job has its own names. Actual: every one is "_S01_PB18-WHT.mpr" and "-_cutlist.csv".
    expect(new Set(names.map((n) => n.join(','))).size).toBe(names.length)
  })

  it('E1-53 a 300-character job number does not make a file name Windows cannot write (over 255 characters)', () => {
    const d = defaultAppData()
    const j = job([cabinet('tpl-base-2door')], 'J'.repeat(300))
    const longest = Math.max(...buildFiles(['mpr'], j, d, runJob(j, d)).map((f) => f.name.length))
    expect(longest).toBeLessThanOrEqual(255)
  })

  it('E1-54 [design question] customer and job names keep their accents in the program comment (the file is CP1252, which has them)', () => {
    // Expected: "Café Ñandú" survives (CP1252 holds é, Ñ, ú) or is folded to "Cafe Nandu". Actual: "Caf? ?and?".
    expect(mprText('Café Ñandú')).not.toContain('?')
  })

  it('E1-55 text in job fields cannot break an MPR line: quotes, line breaks and macro text in the job name, number and customer stay inside their value', () => {
    const d = defaultAppData()
    const j = { ...job([cabinet('tpl-base-2door')], 'J1"\r\n<102 \\BohrVert\\'), name: 'A"\r\nINCH="1', customer: 'B"\r\n!\r\nXA="5' }
    const out = runJob(j, d)
    const clean = runJob(job([cabinet('tpl-base-2door')], 'J1'), d)
    const m = mprFiles(j, d, out)
    const ref = mprFiles(job([cabinet('tpl-base-2door')], 'J1'), d, clean)
    m.forEach((f, i) => {
      const a = parseMpr(f.text)
      const b = parseMpr(ref[i].text)
      expect(a.blocks.map((x) => x.type)).toEqual(b.blocks.map((x) => x.type))
      expect(a.blocks[0].fields.filter(([k]) => k === 'INCH')).toEqual([['INCH', '0']])
      expect(field(a.blocks[0], 'INCH')).toBe('0')
      expect(f.name).toMatch(/^[A-Za-z0-9_-]+\.mpr$/)
    })
  })
})
