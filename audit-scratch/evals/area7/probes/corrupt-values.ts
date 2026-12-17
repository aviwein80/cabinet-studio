/**
 * Probe (one case per process, so a hang is caught by `timeout`): a saved job with a corrupt number.
 * Usage: npx tsx corrupt-values.ts <case index>   (no index = list the cases)
 */
import { defaultAppData } from '../../../../src/core/defaults'
import { mprFiles, runJob } from '../../../../src/core/pipeline'
import { buildFiles } from '../../../../src/core/output'
import { cabinet, job } from '../../../../tests/helpers'
import type { CabinetInstance } from '../../../../src/core/types'

type Patch = (c: CabinetInstance) => void
export const CASES: [string, Patch][] = [
  ['width NaN', (c) => (c.params.width = Number.NaN)],
  ['width null (JSON of NaN)', (c) => ((c.params as unknown as { width: null }).width = null)],
  ['width "600" (text)', (c) => ((c.params as unknown as { width: string }).width = '600')],
  ['width 0', (c) => (c.params.width = 0)],
  ['width -600', (c) => (c.params.width = -600)],
  ['width 10 (narrower than two sides)', (c) => (c.params.width = 10)],
  ['width 1e7', (c) => (c.params.width = 1e7)],
  ['height 1e7', (c) => (c.params.height = 1e7)],
  ['height Infinity', (c) => (c.params.height = Number.POSITIVE_INFINITY)],
  ['depth 5', (c) => (c.params.depth = 5)],
  ['qty 0', (c) => (c.qty = 0)],
  ['qty -3', (c) => (c.qty = -3)],
  ['qty 2.5', (c) => (c.qty = 2.5)],
  ['qty 5000', (c) => (c.qty = 5000)],
  ['shelves.count -2', (c) => (c.params.shelves.count = -2)],
  ['shelves.count 2.5', (c) => (c.params.shelves.count = 2.5)],
  ['shelves.count 100000', (c) => (c.params.shelves.count = 100000)],
  ['doors.count 7', (c) => ((c.params.doors as unknown as { count: number }).count = 7)],
  ['overrides missing', (c) => delete (c as Partial<CabinetInstance>).overrides],
  ['params.shelves missing', (c) => delete (c.params as Partial<CabinetInstance['params']>).shelves],
  ['carcassMaterialId undefined', (c) => delete (c.params as Partial<CabinetInstance['params']>).carcassMaterialId],
]

const idx = process.argv[2]
if (idx === undefined) {
  console.log(CASES.length)
} else {
  const [name, patch] = CASES[Number(idx)]
  const d = defaultAppData()
  const c = cabinet('tpl-base-2door')
  patch(c)
  // through a save and a load, as the shop file would carry it
  const j = JSON.parse(JSON.stringify(job([c])))
  const t0 = Date.now()
  try {
    const out = runJob(j, d)
    const errs = out.issues.filter((i) => i.severity === 'error')
    const files = mprFiles(j, d, out)
    const bad = files.filter((f) => /NaN|Infinity|undefined|null/.test(f.text)).length
    let build = 'ok'
    try {
      buildFiles(['labels-pdf', 'sheetmap-pdf', 'labels-zpl', 'cutlist-csv', 'bom-csv', 'areas-csv', 'quote-pdf'], j, d, out)
    } catch (e) {
      build = `THROWS ${e instanceof Error ? e.message : e}`
    }
    const csvNaN = /NaN|Infinity|undefined/.test(String(buildFilesSafe(j, d, out)))
    console.log(`${name}: ${Date.now() - t0} ms; parts ${out.instances.length}; sheets ${out.nest.sheets.length}; errors ${errs.length} [${[...new Set(errs.map((e) => e.code))].join(',')}]; warnings ${out.warnings.length}; mpr files ${files.length}, with NaN/undefined ${bad}; other files ${build}; NaN in cut list csv ${csvNaN}; first warning: ${(out.warnings[0] ?? '').slice(0, 90)}`)
  } catch (e) {
    console.log(`${name}: THROWS after ${Date.now() - t0} ms: ${e instanceof Error ? e.message : e}`)
  }
}

function buildFilesSafe(j: Parameters<typeof buildFiles>[1], d: Parameters<typeof buildFiles>[2], out: Parameters<typeof buildFiles>[3]) {
  try {
    return buildFiles(['cutlist-csv'], j, d, out)[0].data
  } catch {
    return ''
  }
}
