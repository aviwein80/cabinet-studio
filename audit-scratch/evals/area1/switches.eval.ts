/**
 * Area 1: the 12 machine-output switches, and what the N-200 can never get.
 * Switches are turned on ONLY in an in-memory copy of the default data inside E1-13/E1-14.
 */
import { describe, expect, it } from 'vitest'
import { DEFAULT_FEATURES, featuresOf } from '../../../src/core/features'
import { normalizeData } from '../../../src/core/normalize'
import { parseMpr, field } from '../../../src/core/mpr/parser'
import { mprFiles, runJob } from '../../../src/core/pipeline'
import type { AppData, FeatureFlags, Job } from '../../../src/core/types'
import { checkTextPost, isN200 } from '../../../src/core/validator'
import { machineSetups } from '../../../src/core/machines'
import type { CamPart } from '../../../src/cam/types'
import { chamferParts, curveParts, edgeParts, editParts, faceParts, manualParts, sawParts } from '../../../tests/cam-reference-25d'
import { referenceParts } from '../../../tests/cam-reference'
import { finishSetup } from '../../../tests/finish3d-setup'
import { hemiPart } from '../../../tests/multiaxis-fixtures'
import { blockPart } from '../../../tests/positional-fixtures'
import { legPart, rotaryOp } from '../../../tests/rotary-fixtures'
import { defaultAppData } from './_jobs'

const OUTPUT_SWITCHES = ['camMprOutput', 'cam3dMprOutput', 'cam25dMprOutput', 'nestSharedOutput', 'nestBridgeOutput', 'nestFlipOutput', 'batchMachinesOutput', 'scriptPostOutput', 'editedProgramOutput', 'rotaryPostOutput', 'positionalPostOutput', 'multiAxisPostOutput'] as const

const jobOf = (p: CamPart, number = 'C900'): Job => ({ id: 'j-cam', number, name: 'Custom', customer: '', notes: '', createdAt: '', updatedAt: '', cabinets: [], camParts: [{ ...p, materialId: 'mat-audit' }] })
/** A board of the part's own thickness in the in-memory library, so the part nests. */
const withBoard = (d: AppData, p: CamPart) => {
  d.library.materials.push({ id: 'mat-audit', code: 'AUDIT', name: 'Audit board', thickness: p.thickness, sheetLength: 3658, sheetWidth: 1524, grain: false, color: '#ccc' })
  return d
}
const allOn = (): AppData => {
  const d = defaultAppData()
  // in-memory only: never saved, never written to the product code
  d.settings.features = { ...DEFAULT_FEATURES, ...Object.fromEntries(OUTPUT_SWITCHES.map((k) => [k, true])) } as FeatureFlags
  return d
}
const macrosOf = (text: string) => parseMpr(text).blocks.filter((b) => /^\d+$/.test(b.type) && !['001', '100', '101'].includes(b.type))
const hasMachining = (p: CamPart) => p.ops.some((o) => o.enabled && !(o.kind === 'profile' && (o as { cutout?: boolean }).cutout !== false && false))

describe('Area 1: output switches', () => {
  it('E1-10 all 12 machine-output switches are off by default, in fresh data and after normalising empty or old data', () => {
    for (const k of OUTPUT_SWITCHES) {
      expect(DEFAULT_FEATURES[k], k).toBe(false)
      expect(featuresOf(defaultAppData().settings)[k], k).toBe(false)
      expect(featuresOf(normalizeData(null).settings)[k], k).toBe(false)
      expect(featuresOf(normalizeData({ settings: {} as never }).settings)[k], k).toBe(false)
      expect(featuresOf(undefined)[k], k).toBe(false)
    }
    expect(Object.keys(DEFAULT_FEATURES).filter((k) => /Output$/.test(k)).sort()).toEqual([...OUTPUT_SWITCHES].sort())
  })

  it('E1-11 defaults: a custom part with any machining writes ONLY its cut-out and the job is blocked (2D reference parts and 2.5D parts)', () => {
    const parts = [...referenceParts(), ...sawParts(), ...faceParts(), ...chamferParts(), ...curveParts(), ...manualParts(), ...editParts(), ...edgeParts()]
    expect(parts.length).toBeGreaterThan(30)
    let withWork = 0
    for (const p of parts) {
      const d = withBoard(defaultAppData(), p)
      const j = jobOf(p)
      const out = runJob(j, d)
      expect(out.programs.length, `${p.id} nested`).toBeGreaterThan(0)
      const errs = out.issues.filter((i) => i.severity === 'error')
      const custom = out.programs.flatMap((pr) => pr.custom ?? [])
      const work = custom.some((c) => c.machiningOps > 0 || c.ops3d || c.adaptiveOps || c.flat3d || c.blocked?.length || c.more25d || c.backHoles)
      for (const f of mprFiles(j, d, out)) {
        const ms = macrosOf(f.text)
        // nothing but contour milling, and every contour is a cut-out
        expect(ms.filter((m) => m.type !== '105').map((m) => `${p.id} <${m.type}`), p.id).toEqual([])
        expect(ms.every((m) => /cut-out$/.test(field(m, 'MNM') ?? '')), `${p.id}: ${ms.map((m) => field(m, 'MNM')).join(',')}`).toBe(true)
      }
      if (work) {
        withWork++
        expect(errs.length, `${p.id} ${p.name}: machining dropped from the program but no error`).toBeGreaterThan(0)
      }
    }
    expect(withWork).toBeGreaterThan(20)
    void hasMachining
  })

  it('E1-12 defaults: rotary, 3+2 and 5-axis parts are never nested, never in a program, and block the export', () => {
    const leg = legPart().part
    const rot: CamPart = { ...leg, ops: [rotaryOp('wrap' as never)] }
    const tilted = blockPart().part
    const five = hemiPart([], {}).part
    for (const [p, code] of [[rot, 'CAM_ROTARY'], [tilted, 'CAM_POSITIONAL'], [five, 'CAM_MULTIAXIS']] as const) {
      for (const d of [withBoard(defaultAppData(), p), withBoard(allOn(), p)]) {
        const j = jobOf(p)
        const out = runJob(j, d)
        expect(out.issues.some((i) => i.code === code && i.severity === 'error'), `${code}`).toBe(true)
        expect(out.instances.some((i) => i.cam?.id === p.id), `${p.name} nested`).toBe(false)
        expect(mprFiles(j, d, out), `${p.name} programs`).toEqual([])
      }
    }
  })

  it('E1-13 with every switch on (in-memory copy): 3D finishing still cannot reach a program and still blocks', () => {
    const { part } = finishSetup('hemisphere', 'parallel')
    const d = withBoard(allOn(), part)
    const j = jobOf(part)
    const out = runJob(j, d)
    expect(out.programs.length).toBeGreaterThan(0)
    expect(out.issues.filter((i) => i.severity === 'error').map((i) => i.code)).toContain('CAM_3D_NO_OUTPUT')
    for (const f of mprFiles(j, d, out)) expect(macrosOf(f.text).every((m) => m.type === '105' && /cut-out$/.test(field(m, 'MNM') ?? ''))).toBe(true)
  })

  it('E1-14 a template or script post can never write for the N-200, whatever the switches', () => {
    const d = allOn()
    const main = machineSetups(d)[0]
    expect(main.id).toBe('main')
    expect(isN200(main)).toBe(true)
    for (const post of [{ kind: 'template', name: 'x', template: '' }, { kind: 'script', plugin: 'p', post: 'q' }] as never[]) {
      const issues = checkTextPost({ ...main, post }, { switchOn: true, toolpaths: [], rotaryOn: true, positionalOn: true, multiAxisOn: true, plugin: null })
      expect(issues.some((i) => i.code === 'POST_N200' && i.severity === 'error')).toBe(true)
    }
    // a second machine still described as an N-200 is refused too
    expect(isN200({ id: 'm2', profile: { ...d.machine, model: 'Centateq N200', name: 'Second' } })).toBe(true)
  })

  it('E1-15 [design question] a shop file that arrives with output switches ON keeps them on with no notice (database import / replaced data)', () => {
    const incoming = JSON.parse(JSON.stringify(defaultAppData())) as AppData
    incoming.settings.features = { ...DEFAULT_FEATURES, camMprOutput: true, cam3dMprOutput: true, cam25dMprOutput: true, nestSharedOutput: true, nestBridgeOutput: true, nestFlipOutput: true, scriptPostOutput: true, editedProgramOutput: true }
    const loaded = normalizeData(incoming)
    // Expected for an N-200-only shop: switches off (or at least flagged) after loading foreign data.
    const on = OUTPUT_SWITCHES.filter((k) => featuresOf(loaded.settings)[k])
    expect(on, 'output switches left on by a loaded file').toEqual([])
  })
})
