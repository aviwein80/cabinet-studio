/** Probe: what a corrupt width turns into, and how long big-but-finite values take. Usage: npx tsx corrupt-sizes.ts <mode> [value] */
import { defaultAppData } from '../../../../src/core/defaults'
import { runJob } from '../../../../src/core/pipeline'
import { cabinet, job } from '../../../../tests/helpers'

const [mode, v] = process.argv.slice(2)
const d = defaultAppData()
const c = cabinet('tpl-base-2door')
if (mode === 'width') (c.params as unknown as { width: unknown }).width = v === 'NaN' ? Number.NaN : v === 'null' ? null : v === 'text' ? '600' : Number(v)
if (mode === 'height') c.params.height = Number(v)
if (mode === 'shelves') c.params.shelves.count = Number(v)
if (mode === 'qty') c.qty = Number(v)
const j = JSON.parse(JSON.stringify(job([c])))
const t0 = Date.now()
const out = runJob(j, d)
const errs = out.issues.filter((i) => i.severity === 'error')
console.log(`${mode}=${v}: ${Date.now() - t0} ms, parts ${out.instances.length}, sheets ${out.nest.sheets.length}, errors ${errs.length} [${[...new Set(errs.map((e) => e.code))].join(',')}], warnings ${out.warnings.length}`)
if (mode === 'width') for (const i of out.instances) console.log('   ', i.part.name, i.part.length, 'x', i.part.width, 'cut', i.cutLength, i.cutWidth, 'ops', i.ops.length)
