/**
 * Audit Area 10: one test for each mutant the existing suite did not notice (findings/area-8-9-10.md,
 * mutation table). Every expectation here is worked out by hand, not with the product's own helpers.
 * They PASS on the real code: they show what is correct today but not guarded by any test.
 */
import { describe, expect, it } from 'vitest'
import { hingeCount } from '../../../src/core/construction/carcass'
import { cutListCsv, edgebandUsage, expandJob, type CutListRow, type PartInstance } from '../../../src/core/cutlist'
import { defaultAppData } from '../../../src/core/defaults'
import { labelsZpl } from '../../../src/core/labels/zpl'
import { normalizeData } from '../../../src/core/normalize'
import { runJob } from '../../../src/core/pipeline'
import { snapPlacement } from '../../../src/core/room'
import { roomSnapshot, undoRoomStep } from '../../../src/core/roomUndo'
import type { AppData, Job } from '../../../src/core/types'
import { parseNumberText } from '../../../src/core/units'
import { cabinet, clone, job } from '../../../tests/helpers'

describe('Area 10: tests that would catch the surviving mutants', () => {
  it('E10-01 (M02) a negative mixed number keeps its sign: -1-1/2 and -1 1/2 are -1.5', () => {
    expect(parseNumberText('-1-1/2')).toBe(-1.5)
    expect(parseNumberText('-1 1/2')).toBe(-1.5)
    expect(parseNumberText('-3/4')).toBe(-0.75)
  })

  it('E10-02 (M06) hardware in the BOM is multiplied by the cabinet quantity', () => {
    const d = defaultAppData()
    const one = expandJob(job([cabinet('tpl-base-2door')]), d.library, d.settings)
    const c3 = cabinet('tpl-base-2door')
    c3.qty = 3
    const three = expandJob(job([c3]), d.library, d.settings)
    expect(one.hardware.length).toBeGreaterThan(0)
    expect(three.instances.length).toBe(3 * one.instances.length)
    for (const h of one.hardware) expect(three.hardware.find((x) => x.code === h.code)?.qty, h.code).toBe(3 * h.qty)
    // a 600 base with two doors under 900 mm: 2 hinges a door = 4 hinges and 4 plates for one cabinet, 12 for three
    expect(three.hardware.find((h) => h.code === 'SALICE-110-SC')?.qty).toBe(12)
    expect(three.hardware.find((h) => h.code === 'SALICE-B2VGV-H3')?.qty).toBe(12)
  })

  it('E10-03 (M07) edgeband length: an L edge is as long as the part, a W edge as wide, plus 50 mm each', () => {
    const d = defaultAppData()
    const band = d.library.edgebands[0]
    const inst = { part: { length: 1000, width: 300, edges: { L1: band.id, W1: band.id } } } as unknown as PartInstance
    const [u] = edgebandUsage([inst], d.library)
    expect(u.length).toBe(1000 + 50 + 300 + 50)
    const onlyL = edgebandUsage([{ part: { length: 1000, width: 300, edges: { L1: band.id, L2: band.id } } } as unknown as PartInstance], d.library)[0]
    expect(onlyL.length).toBe(2 * (1000 + 50))
    expect(onlyL.metres).toBe(2.1)
  })

  it('E10-04 (M09) the cut-list CSV doubles a quote inside a quoted cell (a part named Shelf 12" deep, cabinets "B1, B2")', () => {
    const row: CutListRow = { materialId: 'm', materialCode: 'PB18', name: 'Shelf 12" deep', cabinets: 'B1, B2', finishedLength: 500, finishedWidth: 300, cutLength: 500, cutWidth: 300, thickness: 18, qty: 2, edges: { L1: '', L2: '', W1: '', W2: '' }, grain: '' } as unknown as CutListRow
    const line = cutListCsv([row]).split('\r\n')[1]
    expect(line.startsWith('PB18,"Shelf 12"" deep","B1, B2",2,500,300,18,500,300,')).toBe(true)
  })

  it('E10-05 (M19) a cabinet snaps with its right edge flush to the right edge of another (a wall cabinet over a wider base)', () => {
    // dragged cabinet 600 wide near x = 303: its right edge (903) is 3 mm from the right edge (900) of a 900-wide cabinet at x = 0
    const room = { width: 4000, depth: 3000, height: 2400 }
    const pl = snapPlacement({ x: 303, y: 1500, rotation: 0, z: 0 }, 600, 300, [{ x: 0, y: 2000, w: 900, d: 600 }], room, 12.7)
    expect(pl.x).toBe(300)
  })

  it('E10-06 (M22) four shelf pins for every adjustable shelf in the BOM', () => {
    const d = defaultAppData()
    const c = cabinet('tpl-base-2door', (p) => (p.shelves = { ...p.shelves, count: 3 }))
    const { hardware } = expandJob(job([c]), d.library, d.settings)
    const pins = hardware.find((h) => /shelf.?pin|shelf support/i.test(`${h.code} ${h.name}`))
    expect(pins?.qty).toBe(12)
  })

  it('E10-07 (M25) hinge count by door height: 2 up to 900 mm, 3 up to 1600, 4 up to 2000, then 5', () => {
    expect([900, 901, 1000, 1600, 1601, 2000, 2001].map(hingeCount)).toEqual([2, 3, 3, 3, 4, 4, 5])
  })

  it('E10-08 (M30) the ZPL barcode carries the part id printed under it (job number-part number)', () => {
    const d = defaultAppData()
    const out = runJob(job([cabinet('tpl-base-2door')], 'T001'), d)
    const first = labelsZpl(out, '100x70', 'mm').split('^XZ')[0]
    const barcode = /\^BCN,[^\^]*\^FD([^\^]*)\^FS/.exec(first)?.[1]
    expect(barcode).toMatch(/^T001-\d{3}$/)
    expect(barcode).toBe(out.labels[0].partId)
  })

  it('E10-09 (M31) loading a shop file keeps its own contour (cut-out) settings', () => {
    const saved = clone(defaultAppData())
    // the shop turned the ramp off (the default is on); the file says so and must be believed
    expect(saved.machine.contour.ramp).toBe(true)
    saved.machine.contour.ramp = false
    expect(normalizeData(clone(saved)).machine.contour.ramp).toBe(false)
  })

  it('E10-10 (M32) a job saved before drawers existed loads with the drawer defaults on every cabinet', () => {
    const saved = clone(defaultAppData()) as AppData
    const c = cabinet('tpl-base-2door')
    delete (c.params as unknown as Record<string, unknown>).drawers
    saved.jobs = [job([c])]
    const loaded = normalizeData(clone(saved))
    expect(loaded.jobs[0].cabinets[0].params.drawers).toEqual({ count: 0, frontHeight: 152.4, slide: 'auto' })
    expect(() => runJob(loaded.jobs[0], loaded)).not.toThrow()
  })

  it('E10-11 (M34) undo on the Room tab puts a changed width back', () => {
    const j: Job = { ...job([cabinet('tpl-base-2door')]), room: { width: 4000, depth: 3000, height: 2400 } }
    j.cabinets[0].placement = { x: 0, y: 2440, rotation: 0, z: 0 }
    const before = roomSnapshot(j, j.room!)
    j.cabinets[0].params.width = 750
    const after = roomSnapshot(j, j.room!)
    expect(undoRoomStep(j, { before, after }, j.room!)).toEqual({ reverted: 1, skipped: 0 })
    expect(j.cabinets[0].params.width).toBe(600)
  })
})
