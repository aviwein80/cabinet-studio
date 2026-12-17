import { runJob } from '../../../../src/core/pipeline'
import { cabinet, defaultAppData, job } from '../_jobs'
import { probe } from '../_probe'
const j = job([cabinet('tpl-base-2door')], 'A')
console.log(runJob(j, defaultAppData()).instances.map((i) => `${i.part.key} ${i.cutLength}x${i.cutWidth}`).join(' | '))
for (const [x, y] of [[10, 300], [10, 150], [300, 10], [300, 5]]) {
  const jj = job([cabinet('tpl-base-2door')], 'A')
  jj.cabinets[0].overrides = { 'door-left': { extraOps: [{ kind: 'drill', id: 'x', x, y, diameter: 35, depth: 13, through: false, purpose: 'custom' }] } }
  const p = probe(jj, defaultAppData())
  console.log(x, y, p.codes, p.lint, p.out!.instances.find((i) => i.part.key === 'door-left')!.ops.map((o) => JSON.stringify(o)).join(' ').slice(0, 300))
}
