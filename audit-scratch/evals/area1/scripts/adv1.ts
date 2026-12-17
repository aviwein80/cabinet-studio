import { layoutOf } from '../../../../src/core/manualNest'
import { runJob } from '../../../../src/core/pipeline'
import type { AppData, Job } from '../../../../src/core/types'
import { cabinet, clone, defaultAppData, job, sampleJob } from '../_jobs'
import { probe } from '../_probe'

const show = (name: string, j: Job, d: AppData, board: 'material' | 'sheet' = 'material') => {
  const p = probe(j, d, board)
  console.log(`\n== ${name}\n   threw=${p.threw} codes=${p.codes.join(',')} warn=${p.warnings.join(',')}\n   lint(${p.lint.length}): ${p.lint.slice(0, 3).join(' | ')}`)
  return p
}
const base = () => job([cabinet('tpl-base-2door')], 'A001')

// --- sizes
for (const w of [0, -100, NaN, 1, 50, 100, 5000, 1e9, Infinity]) show(`width=${w}`, job([cabinet('tpl-base-2door', (p) => (p.width = w))], 'A001'), defaultAppData())
for (const h of [0, -5, NaN, 30, 4000]) show(`height=${h}`, job([cabinet('tpl-base-2door', (p) => (p.height = h))], 'A001'), defaultAppData())
for (const dp of [0, NaN, 40, 100, 2000]) show(`depth=${dp}`, job([cabinet('tpl-base-2door', (p) => (p.depth = dp))], 'A001'), defaultAppData())
for (const q of [0, -1, 1.5, NaN]) { const j = base(); j.cabinets[0].qty = q; show(`qty=${q}`, j, defaultAppData()) }

// --- tools
for (const dia of [0, -12, NaN, 0.001, 300]) { const d = defaultAppData(); d.machine.tools.find((t) => t.number === 101)!.diameter = dia; show(`cutout dia=${dia}`, base(), d) }
{ const d = defaultAppData(); d.machine.tools.push({ ...d.machine.tools.find((t) => t.number === 201)!, id: 'dup', number: 101 }); show('drill numbered 101 too (dup number)', base(), d) }
{ const d = defaultAppData(); d.machine.tools.unshift({ id: 'dup2', number: 101, type: 'router', name: 'other 101', diameter: 3, maxDepth: 5 }); show('two routers numbered 101', base(), d) }
{ const d = defaultAppData(); d.machine.cutoutToolNumber = 104; show('V-bit as cut-out tool', base(), d) }
{ const d = defaultAppData(); d.machine.cutoutToolNumber = 105; show('ball-nose as cut-out tool', base(), d) }
{ const d = defaultAppData(); for (const t of d.machine.tools) if (t.type === 'drill-vertical') t.maxDepth = NaN; show('drill maxDepth NaN', base(), d) }
{ const d = defaultAppData(); d.machine.drillTolerance = 50; d.machine.tools = d.machine.tools.filter((t) => t.number !== 201); show('tolerance 50, no 5mm drill', base(), d) }
{ const d = defaultAppData(); d.machine.drillAddressing = 'tool-number'; d.machine.tools.find((t) => t.number === 201)!.number = NaN; show('drill number NaN, tool-number addressing', base(), d) }
// --- machine depths
for (const td of [-1, 0, 0.5, 0.6, 5, NaN]) { const d = defaultAppData(); d.machine.throughDepth = td; show(`throughDepth=${td}`, base(), d) }
for (const sa of [-1, 0, NaN, 100]) { const d = defaultAppData(); d.machine.spoilboardAllowance = sa; if (sa === 100) d.machine.throughDepth = 20; show(`spoilboard=${sa}`, base(), d) }
// --- nesting settings
for (const es of [-12, -20, NaN]) { const d = defaultAppData(); d.settings.nesting.extraSpacing = es; show(`extraSpacing=${es}`, sampleJob(), d) }
for (const tr of [-50, 0, NaN, 5000]) { const d = defaultAppData(); d.settings.nesting.edgeTrim = tr; show(`edgeTrim=${tr}`, sampleJob(), d) }
// --- materials
for (const t of [0, -18, NaN, 3, 6, 100]) { const d = defaultAppData(); d.library.materials.find((m) => m.code.startsWith('PB18'))!.thickness = t; show(`carcass board thickness=${t}`, base(), d) }
for (const L of [0, -1, NaN, 100, 99999]) { const d = defaultAppData(); for (const m of d.library.materials) m.sheetLength = L; show(`sheetLength=${L}`, base(), d) }
