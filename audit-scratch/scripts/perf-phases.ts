/**
 * Audit Area 8: where runJob's time goes (the same calls runJob makes, timed one by one).
 * Usage: npx tsx audit-scratch/scripts/perf-phases.ts <kitchen|bookcase> <cabinets>
 */
import { defaultAppData } from '../../src/core/defaults'
import { expandJob } from '../../src/core/cutlist'
import { placeLabels } from '../../src/core/labels/placement'
import { buildAllPrograms, cutoutTool, nestJob, nestSettingsOf } from '../../src/core/machining'
import { mprFiles, runJob } from '../../src/core/pipeline'
import { validateJob } from '../../src/core/validator'
import { arrangeCabinets } from '../../src/core/room'
import type { Job } from '../../src/core/types'
import { bookcase } from '../../tests/library-1-jobs'
import { add, inch, newJob, usBase, usDrawerBase, usTall, usWall } from '../../tests/polish-2-jobs'

const [kind = 'kitchen', nArg = '50'] = process.argv.slice(2)
const n = Number(nArg)
const data = defaultAppData()
const job: Job = newJob(`P${n}`, `${kind} ${n}`, { width: inch(40 * n), depth: inch(144), height: inch(96) })
for (let i = 0; i < n; i++) {
  if (kind === 'bookcase') add(job, 'Bookcase', bookcase(i % 3 === 0 ? 24 : 36))
  else [() => add(job, 'Base 24"', usBase(24)), () => add(job, 'Base 36"', usBase(36)), () => add(job, 'Base 18" 3-drawer', usDrawerBase(18)), () => add(job, 'Wall 30"', usWall(30)), () => add(job, 'Tall 24"', usTall(24))][i % 5]()
}
const laid = arrangeCabinets(job.cabinets, job.room!, data.library)
for (const c of job.cabinets) if (laid[c.id]) c.placement = laid[c.id]
const t = <T>(name: string, fn: () => T): T => {
  const t0 = performance.now()
  const v = fn()
  res[name] = Math.round(performance.now() - t0)
  return v
}
const res: Record<string, number | string> = { kind, cabinets: n }
const { library: lib, machine, settings } = data
const cutter = cutoutTool(machine)
const expanded = t('expand', () => expandJob(job, lib, settings, { cutterRadius: cutter ? cutter.diameter / 2 : 0 }))
const nest = t('nest', () => nestJob(expanded.instances, lib, machine, settings))
const ns = nestSettingsOf(settings)
const programs = t('programs', () => buildAllPrograms(job, nest, expanded.instances, lib, machine, { camOutput: false, cam3dOutput: false, cam25dOutput: false, ...(ns.onionSkin > 0 ? { onionSkin: { thickness: ns.onionSkin, maxArea: ns.onionSkinMaxArea } } : {}) }))
t('validate', () => validateJob(programs, nest, expanded.instances, lib, machine, settings))
const byUid = new Map(expanded.instances.map((i) => [i.uid, i]))
t('labelSpots', () => programs.map((p) => placeLabels(p.sheet, p, byUid, settings.labels.size, settings.labels.edgeClearance)))
const out = t('runJob (all)', () => runJob(job, data))
t('mprFiles', () => mprFiles(job, data, out))
res.parts = expanded.instances.length
res.sheets = programs.length
console.log(JSON.stringify(res))
