/**
 * Area 1 shared real-job builders (audit only). Built from the product's own test builders.
 */
import { defaultAppData, KITCHEN_PRESETS } from '../../../src/core/defaults'
import { sampleJob } from '../../../src/core/sample'
import type { AppData, CabinetInstance, CarcassParams, Job } from '../../../src/core/types'
import { cabinet, clone, job } from '../../../tests/helpers'
import { libraryData, libraryJob } from '../../../tests/library-1-jobs'
import { inch, laundry, ortizKitchen, pantryWall, vanity } from '../../../tests/polish-2-jobs'

export { inch, clone }

function us(templateId: string, id: string, number: string, width: number, patch: (p: CarcassParams) => void = () => {}) {
  return cabinet(
    templateId,
    (p) => {
      p.width = inch(width)
      if (p.kind === 'wall') {
        p.height = inch(30)
        p.depth = inch(12)
      } else {
        p.height = inch(34.5)
        p.depth = inch(24)
        p.toeKick = { enabled: true, height: inch(4), setback: inch(3), board: false }
      }
      patch(p)
    },
    id,
    number,
  )
}
function preset(id: string, cabId: string, number: string, patch: (p: CarcassParams) => void = () => {}): CabinetInstance {
  const t = KITCHEN_PRESETS.find((x) => x.id === id)!
  const params = clone(t.params)
  patch(params)
  return { id: cabId, number, name: t.name, templateId: t.id, qty: 1, params, overrides: {} }
}

/** L kitchen round a pie-cut corner (base + wall), end panels, fillers: as tests/kitchen-3.test.ts builds it. */
export function pieKitchenJob(): Job {
  return job(
    [
      preset('tpl-us-end-base', 'e1', 'E1', (p) => p.panel?.type === 'end-panel' && (p.panel.side = 'left')),
      us('tpl-base-1door', 'b1', 'B1', 18),
      us('tpl-base-drawers', 'b2', 'B2', 24),
      preset('tpl-us-pie-base-36', 'pc', 'B3'),
      us('tpl-base-2door', 'b4', 'B4', 30),
      us('tpl-sink-base', 'b5', 'B5', 36),
      us('tpl-base-drawers', 'b6', 'B6', 24),
      us('tpl-base-1door', 'b7', 'B7', 15),
      preset('tpl-us-filler-3', 'f1', 'F1'),
      preset('tpl-us-end-wall', 'e2', 'E2', (p) => p.panel?.type === 'end-panel' && (p.panel.side = 'left')),
      us('tpl-wall-2door', 'w1', 'W1', 30),
      us('tpl-wall-2door', 'w2', 'W2', 18),
      preset('tpl-us-pie-wall-24', 'pw', 'W3'),
      us('tpl-wall-2door', 'w4', 'W4', 30),
      us('tpl-wall-2door', 'w5', 'W5', 36),
      preset('tpl-us-filler-3-wall', 'f2', 'F2'),
    ],
    'K300',
  )
}

/** U kitchen: blind corner left, pie-cut right, plus blind wall. */
export function uKitchenJob(): Job {
  return job(
    [
      preset('tpl-us-end-base', 'e1', 'E1'),
      us('tpl-base-2door', 'b1', 'B1', 30),
      preset('tpl-us-blind-base-36', 'bb', 'B2'),
      us('tpl-base-drawers', 'b3', 'B3', 18),
      us('tpl-sink-base', 'b4', 'B4', 33),
      preset('tpl-us-pie-base-36', 'pc', 'B5'),
      us('tpl-base-1door', 'b6', 'B6', 12),
      preset('tpl-us-filler-3', 'f1', 'F1'),
      preset('tpl-us-blind-wall-24', 'bw', 'W1'),
      us('tpl-wall-2door', 'w2', 'W2', 33),
      preset('tpl-us-pie-wall-24', 'pw', 'W3'),
      preset('tpl-us-end-tall', 'e3', 'E3'),
    ],
    'K301',
  )
}

/** A wall of tall bookcases (metric shop). */
export function bookcaseWallJob(): Job {
  const j = libraryJob()
  return { ...j, id: 'job-bookwall', number: 'BW01', name: 'Bookcase wall', cabinets: j.cabinets.slice(0, 5), camParts: [], room: undefined }
}

export interface Case {
  name: string
  job: Job
  data: AppData
}

const inchData = () => {
  const d = defaultAppData()
  d.settings.units = 'in'
  return d
}

/** Every real-job case, in both shop units where the builder allows. */
export function realCases(): Case[] {
  const cases: Case[] = []
  const both = (name: string, make: (d: AppData) => Job) => {
    // one job, the same in both shops (the builders number cabinets from a module counter)
    const base = make(defaultAppData())
    for (const units of ['mm', 'in'] as const) {
      const d = defaultAppData()
      d.settings.units = units
      cases.push({ name: `${name} [${units}]`, job: clone(base), data: d })
    }
  }
  both('sample J1042', () => sampleJob())
  both('single base', () => job([cabinet('tpl-base-2door')], 'G001'))
  both('Ortiz blind-corner kitchen', (d) => ortizKitchen(d))
  both('Reyes laundry', (d) => laundry(d))
  both('Brooks pantry wall', (d) => pantryWall(d))
  both('Patel vanity', (d) => vanity(d))
  both('pie-cut L kitchen', () => pieKitchenJob())
  both('U kitchen blind+pie', () => uKitchenJob())
  both('bookcase wall', () => bookcaseWallJob())
  cases.push({ name: 'Hartley library [in]', job: libraryJob(), data: libraryData() })
  {
    const d = defaultAppData()
    cases.push({ name: 'Hartley library [mm]', job: libraryJob(), data: d })
  }
  // metric vanity: 800 + 450 drawer base, 820 high, 500 deep
  {
    const d = defaultAppData()
    const j = job(
      [
        cabinet('tpl-sink-base', (p) => ((p.width = 800), (p.height = 820), (p.depth = 500)), 'v1', 'B1'),
        cabinet('tpl-base-drawers', (p) => ((p.width = 450), (p.height = 820), (p.depth = 500)), 'v2', 'B2'),
      ],
      'MV01',
    )
    cases.push({ name: 'metric vanity [mm]', job: j, data: d })
  }
  // revision after a site re-measure: the Ortiz kitchen with one base 1-3/8" narrower and one 2" deeper wall
  {
    const d = inchData()
    const j = ortizKitchen(d)
    j.cabinets[1].params.width = inch(22.625)
    j.cabinets[4].params.width = inch(25.375)
    j.number = 'J2052-R1'
    cases.push({ name: 'Ortiz revision R1 [in]', job: j, data: d })
  }
  // saw grooves + tool-number drilling variant, horizontal unit variant
  {
    const d = defaultAppData()
    d.machine.grooveMethod = 'saw'
    d.machine.drillAddressing = 'tool-number'
    cases.push({ name: 'sample, saw grooves + tool numbers [mm]', job: sampleJob(), data: d })
  }
  {
    const d = defaultAppData()
    d.machine.hasHorizontalDrillUnit = true
    d.machine.tools.push({ id: 'th8', number: 301, type: 'drill-horizontal', name: 'Horizontal 8', diameter: 8, maxDepth: 35 })
    cases.push({ name: 'sink base, horizontal unit [mm]', job: job([cabinet('tpl-sink-base')], 'G002'), data: d })
  }
  return cases
}

export { defaultAppData, sampleJob, cabinet, job, libraryJob, libraryData, ortizKitchen, laundry, pantryWall, vanity }
