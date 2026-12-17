/**
 * Area 1: adversarial inputs. First what the export check must block (and does); then inputs where a
 * WRONG program gets through with no error: those evals assert the correct behaviour and fail.
 */
import { describe, expect, it } from 'vitest'
import { makeEntity, newPart } from '../../../src/cam/doc'
import { pt, rect } from '../../../src/cam/geom'
import { defaultOp } from '../../../src/cam/ops'
import type { CamOp, CamPart } from '../../../src/cam/types'
import { layoutOf } from '../../../src/core/manualNest'
import { field, parseMpr } from '../../../src/core/mpr/parser'
import { mprFiles, runJob } from '../../../src/core/pipeline'
import type { AppData, DrillOp, Job, SavedNest } from '../../../src/core/types'
import { pointInPoly } from './_check'
import { cabinet, clone, defaultAppData, inch, job, sampleJob } from './_jobs'
import { probe, silentlyWrong } from './_probe'

const base = (n = 'A001') => job([cabinet('tpl-base-2door')], n)
const hole = (d: number, x: number, y: number, depth = 10): DrillOp => ({ kind: 'drill', id: `x-${d}-${x}-${y}`, x, y, diameter: d, depth, through: false, purpose: 'custom' })
const saved = (j: Job, d: AppData): SavedNest => ({ savedAt: '2026-11-01T10:00:00.000Z', sheets: layoutOf(runJob(j, d).nest) })
const withEdit = (j: Job, d: AppData, f: (s: SavedNest) => void = () => {}): Job => {
  const s = saved(j, d)
  f(s)
  return { ...clone(j), nestEdit: s }
}

describe('Area 1: the export check blocks what it should', () => {
  it('E1-30 depths on thin stock: holes and grooves that would break through are refused', () => {
    const d = defaultAppData()
    d.library.materials.find((m) => m.id === 'mat-pb18-white')!.thickness = 9
    expect(probe(base(), d).codes).toContain('DEPTH')
    // a 35 mm cup 13 deep in a 12 mm door
    const d2 = defaultAppData()
    d2.library.materials.push({ id: 'mat-thin', code: 'THIN12', name: 'Thin 12', thickness: 12, sheetLength: 3658, sheetWidth: 1524, grain: false, color: '#eee' })
    const j = base()
    j.cabinets[0].params.doorMaterialId = 'mat-thin'
    const p = probe(j, d2)
    expect(p.errors.some((e) => /hinge-cup.*break through/.test(e)), p.errors.join('|')).toBe(true)
  })

  it('E1-31 a part larger than the board is refused; a board larger than the table is refused', () => {
    const j = job([cabinet('tpl-base-2door', (p) => (p.width = 4000))], 'A002')
    expect(probe(j, defaultAppData()).codes).toContain('NOT_NESTED')
    const d = defaultAppData()
    for (const m of d.library.materials) m.sheetLength = 6000
    expect(probe(base(), d, 'sheet').codes).toContain('OFF_TABLE')
  })

  it('E1-32 a custom hole off its part, or on the sheet but on another part, is refused', () => {
    for (const [x, y] of [[-20, 50], [50, -20], [5000, 50], [50, 5000]]) {
      const j = base()
      j.cabinets[0].overrides = { 'side-left': { extraOps: [hole(5, x, y)] } }
      expect(probe(j, defaultAppData()).codes, `${x},${y}`).toContain('OP_OUTSIDE')
    }
  })

  it('E1-33 a hand layout with a part off the sheet, on another part, too close, or turned against the grain is refused', () => {
    const d = defaultAppData()
    const j0 = sampleJob()
    expect(probe(withEdit(j0, d), d).codes).toEqual([])
    expect(probe(withEdit(j0, d, (s) => (s.sheets[1].placements[0].x = -30)), d).codes).toContain('OUT_OF_SHEET')
    expect(probe(withEdit(j0, d, (s) => (s.sheets[1].placements[0].y = 1500)), d).codes).toContain('OUT_OF_SHEET')
    const onTop = probe(withEdit(j0, d, (s) => {
      const p = s.sheets[1].placements
      p[1].x = p[0].x + 5
      p[1].y = p[0].y + 5
    }), d)
    expect(onTop.codes).toContain('OVERLAP')
    // grain: an oak job with every part turned a quarter
    const oak = job([cabinet('tpl-base-2door', (p) => (p.doorMaterialId = 'mat-pb18-oak'))], 'A003')
    const turned = probe(withEdit(oak, d, (s) => {
      for (const sh of s.sheets) if (sh.materialId === 'mat-pb18-oak') for (const p of sh.placements) p.rotated = !p.rotated
    }), d)
    expect(turned.codes).toContain('GRAIN')
  })

  it('E1-34 machine depth and tool faults are refused: past the spoilboard, no cut-out tool, a tool too short', () => {
    const a = defaultAppData()
    a.machine.throughDepth = 0.6
    expect(probe(base(), a).codes).toContain('DEPTH_SPOILBOARD')
    const b = defaultAppData()
    b.machine.cutoutToolNumber = 999
    expect(probe(base(), b).codes).toContain('TOOL_MISSING')
    const c = defaultAppData()
    c.machine.tools.find((t) => t.number === 101)!.maxDepth = 10
    expect(probe(base(), c).codes).toContain('DEPTH')
    const e = defaultAppData()
    e.machine.tools = e.machine.tools.filter((t) => t.type !== 'drill-vertical')
    expect(probe(base(), e).codes).toContain('TOOL_MISSING')
  })

  it('E1-35 spacing under the cut-out tool is refused whatever the nesting settings say', () => {
    const d = defaultAppData()
    d.settings.nesting.extraSpacing = -8
    const p = probe(sampleJob(), d)
    expect(p.codes).toContain('SPACING')
    expect(p.lint.some((v) => /cut-out tool does not fit/.test(v))).toBe(true)
  })

  it('E1-36 [known issue re-check] a saved hand layout is flagged when its parts change size, and refused when they then clash', () => {
    const d = defaultAppData()
    const grown = withEdit(sampleJob(), d)
    grown.cabinets[0].params.depth += 80
    const p = probe(grown, d)
    expect(p.out!.issues.some((i) => i.code === 'NEST_SIZE' && i.severity === 'warning' && /4 part\(s\) changed size/.test(i.message))).toBe(true)
    expect(p.codes.length).toBeGreaterThan(0)
    const shrunk = withEdit(sampleJob(), d)
    shrunk.cabinets[0].params.depth -= 80
    const q = probe(shrunk, d)
    expect(q.out!.issues.some((i) => i.code === 'NEST_SIZE')).toBe(true)
    expect(q.lint).toEqual([])
    // the program really is at the new size
    const cutOf = (pr: typeof q, no: number) => pr.out!.programs.flatMap((x) => x.sheet.placements).find((pl) => pr.out!.instances.find((i) => i.uid === pl.uid)!.no === no)!
    const before = probe(withEdit(sampleJob(), d), d)
    expect(Math.abs(Math.max(cutOf(q, 1).dx, cutOf(q, 1).dy) - Math.max(cutOf(before, 1).dx, cutOf(before, 1).dy)) + Math.abs(Math.min(cutOf(q, 1).dx, cutOf(q, 1).dy) - Math.min(cutOf(before, 1).dx, cutOf(before, 1).dy))).toBeCloseTo(80, 3)
  })

  it('E1-37 a board made thinner after a hand layout was saved does not write the old depths: the job is refused or re-checked at the new thickness', () => {
    const d0 = defaultAppData()
    const j = withEdit(sampleJob(), d0)
    const d = defaultAppData()
    d.library.materials.find((m) => m.id === 'mat-pb18-white')!.thickness = 16
    const p = probe(j, d)
    for (const f of p.files) if (f.name.includes('PB18')) expect(f.text).toContain('_BSZ=16.000000')
    expect(p.codes.length > 0 || p.lint.length === 0).toBe(true)
  })
})

describe('Area 1: wrong programs that pass the export check', () => {
  it('E1-40 a board made smaller in the library after a hand layout was saved: the job must not export programs for the old board size', () => {
    const d0 = defaultAppData()
    const j = withEdit(sampleJob(), d0)
    const d = defaultAppData()
    for (const m of d.library.materials) {
      m.sheetLength = 2440
      m.sheetWidth = 1220
    }
    const p = probe(j, d)
    // what is written
    const bsx = p.files.map((f) => Number(f.text.match(/_BSX=([\d.]+)/)![1]))
    const flagged = p.out!.issues.some((i) => i.severity !== 'info' && /sheet|board|layout/i.test(i.message) && !/PLACEHOLDER|placeholder/.test(i.message) && i.code !== 'SMALL_PART' && i.code !== 'HORIZONTAL_SKIPPED')
    expect({ boardWritten: bsx, errors: p.codes, flagged, partsOffTheRealBoard: p.lint.filter((v) => /leaves the sheet|outside the sheet/.test(v)).length }).toEqual({ boardWritten: bsx.map(() => 2440), errors: [], flagged: false, partsOffTheRealBoard: 0 })
  })

  it('E1-41 a custom part whose only machining is underside holes: the holes are dropped from the output, so the job must say so', () => {
    const part = newPart({ id: 'cp-under', name: 'Panel with underside holes', length: 600, width: 400, thickness: 18, materialId: 'mat-pb18-white', entities: [] }) as CamPart
    const outline = makeEntity({ t: 'contour', c: rect(0, 0, 600, 400) }, 'outline')
    const under = [pt(80, 60), pt(520, 60)].map((c) => makeEntity({ t: 'circle', c, r: 4 }, 'holes', 6, { depth: 12 }))
    part.entities = [outline, ...under]
    part.outlineId = outline.id
    part.ops = [
      { ...defaultOp('drill', under.map((e) => e.id)), levels: { safeZ: 20, rapidZ: 3, depth: 12, through: false, stockZ: 0, passDepth: 0 } } as CamOp,
      { ...defaultOp('profile', [outline.id]), side: 'outside', levels: { safeZ: 20, rapidZ: 3, depth: 18, through: true, stockZ: 0, passDepth: 0 } } as CamOp,
    ]
    const d = defaultAppData()
    const j: Job = { id: 'j', number: 'U1', name: '', customer: '', notes: '', createdAt: '', updatedAt: '', cabinets: [], camParts: [part] }
    const out = runJob(j, d)
    const files = mprFiles(j, d, out)
    const holesWritten = files.reduce((n, f) => n + parseMpr(f.text).blocks.filter((b) => b.type === '102').length, 0)
    expect(out.programs[0].custom![0].backHoles).toBe(2)
    expect(holesWritten).toBe(0)
    const told = out.issues.filter((i) => i.severity !== 'info' && /underside|turned-over|not written/i.test(i.message))
    expect(told.map((i) => i.code), 'no error or warning says the 2 underside holes are not drilled').not.toEqual([])
  })

  it('E1-42 a 9 in high wall cabinet (US over-the-fridge size): the two 35 mm hinge cups must not overlap each other', () => {
    const d = defaultAppData()
    const j = job([cabinet('tpl-wall-2door', (p) => ((p.height = inch(9)), (p.width = inch(30)), (p.shelves = { ...p.shelves, count: 0 })))], 'W009')
    const p = probe(j, d)
    const door = p.out!.instances.find((i) => i.part.name === 'Left door')!
    const cups = door.ops.filter((o): o is DrillOp => o.kind === 'drill' && o.purpose === 'hinge-cup')
    const gap = cups.length === 2 ? Math.hypot(cups[0].x - cups[1].x, cups[0].y - cups[1].y) : Infinity
    const said = p.out!.issues.some((i) => i.severity !== 'info' && /hinge|cup|door/i.test(i.message))
    // Expected: cups a full diameter (plus wall) apart, or an error/warning. Actual: 32 mm apart (35 mm cups), no message.
    expect({ cups: cups.length, overlap: gap < 35, errors: p.codes, said }).toEqual({ cups: 2, overlap: false, errors: [], said: false })
  })

  it('E1-43 a hole whose edge breaks out of its part is refused (centre inside, radius past the edge)', () => {
    const j = base()
    j.cabinets[0].overrides = { 'door-left': { extraOps: [hole(35, 300, 10, 13)] } }
    const p = probe(j, defaultAppData())
    expect(p.lint.some((v) => /breaks out of its part's edge/.test(v))).toBe(true)
    expect(p.codes, 'a 35 mm hole centred 9 mm from the long edge of the door passes the export check').not.toEqual([])
  })

  it('E1-44 a hole in the cut-away toe-kick notch of a side (inside the bounding box, outside the outline) is refused', () => {
    const d = defaultAppData()
    const j0 = base()
    const side = runJob(j0, d).instances.find((i) => i.part.key === 'side-left')!
    expect(side.outline.length).toBeGreaterThan(4)
    // the notch corner: the outline vertex that is not on the bounding box
    const inner = side.outline.find((q) => q.x > 1 && q.x < side.cutLength - 1 && q.y > 1 && q.y < side.cutWidth - 1)!
    const corners = [{ x: 0, y: 0 }, { x: side.cutLength, y: 0 }, { x: side.cutLength, y: side.cutWidth }, { x: 0, y: side.cutWidth }]
    const cut = corners.find((c) => !side.outline.some((q) => Math.abs(q.x - c.x) < 0.01 && Math.abs(q.y - c.y) < 0.01))!
    const at = { x: (inner.x + cut.x) / 2, y: (inner.y + cut.y) / 2 }
    expect(pointInPoly(at, side.outline)).toBe(false)
    // (the override is in finished-part coordinates; the cut frame differs by the banding only: check where it lands)
    const j = base()
    j.cabinets[0].overrides = { 'side-left': { extraOps: [hole(5, at.x, at.y)] } }
    const p = probe(j, d)
    const landed = p.out!.instances.find((i) => i.part.key === 'side-left')!
    const op = landed.ops.find((o) => o.kind === 'drill' && o.purpose === 'custom') as DrillOp
    expect(pointInPoly(op, landed.outline)).toBe(false)
    expect(p.lint.some((v) => /outside its part's cut outline/.test(v))).toBe(true)
    expect(p.codes, 'a hole in the cut-away notch (waste) passes the export check').toContain('OP_OUTSIDE')
  })

  it('E1-45 two tools with the same number in the tool table are refused (the Tool dialog lets a number be typed twice)', () => {
    const d = defaultAppData()
    // the 5 mm drill renumbered 101: the cut-out router's number
    d.machine.tools.find((t) => t.id === 't201')!.number = 101
    const p = probe(base(), d)
    expect(p.lint.some((v) => /TNO 101 matches 2 tools/.test(v))).toBe(true)
    expect(p.codes.length + p.warnings.filter((w) => /TOOL|DUPLICATE/.test(w)).length, 'duplicate tool number 101 is not reported').toBeGreaterThan(0)
    expect(silentlyWrong(p)).toBe(false)
  })

  it('E1-46 [design question] a ball-nose, bull-nose or barrel cutter chosen as the cut-out tool (the selector lists every router) is at least warned about', () => {
    for (const n of [105, 107, 110]) {
      const d = defaultAppData()
      d.machine.cutoutToolNumber = n
      const p = probe(base(), d)
      const said = p.out!.issues.some((i) => i.severity !== 'info' && /cut-out/i.test(i.message) && /ball|bull|barrel|flat|shape/i.test(i.message))
      expect(said || p.codes.length > 0, `T${n} as the cut-out tool`).toBe(true)
    }
  })

  it('E1-47 a negative through depth (a shop file edited by hand, or a database import) leaves parts uncut with no message', () => {
    const d = defaultAppData()
    d.machine.throughDepth = -1
    const p = probe(base(), d)
    const za = p.files.flatMap((f) => parseMpr(f.text).blocks.filter((b) => b.type === '105').map((b) => Number(field(b, 'ZA'))))
    expect(za.every((z) => z === 1)).toBe(true) // 1 mm of board left under every cut-out
    expect(p.codes, 'cut-outs that stop 1 mm above the underside pass the export check').not.toEqual([])
  })

  it('E1-48 raw machine text (MAT, header OP) cannot break out of its MPR line', () => {
    const d = defaultAppData()
    ;(d.machine as { mat: string }).mat = 'HOMAG"\r\nINCH="1'
    const j = base()
    const out = runJob(j, d)
    const text = mprFiles(j, d, out)[0].text
    const head = text.slice(0, text.indexOf('[001')).split('\r\n')
    expect(head.filter((l) => l.startsWith('INCH=')), 'a second INCH line was injected into the header').toEqual(['INCH="0"'])
  })
})
