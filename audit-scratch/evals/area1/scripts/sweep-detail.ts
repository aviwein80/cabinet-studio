import { runJob } from '../../../../src/core/pipeline'
import { cabinet, defaultAppData, job } from '../_jobs'
import { probe } from '../_probe'
const d = defaultAppData()
const j1 = job([cabinet('tpl-base-2door', (p) => { p.width = 774.6; p.height = 870; p.toeKick = { enabled: true, height: 148.7, setback: 97.5, board: false }; p.drawers = { ...p.drawers, count: 4 }; p.joinery = 'confirmat'; p.bottomJoint = 'butt' })], 'SW0')
const r1 = probe(j1, d)
console.log(r1.codes, r1.lint)
console.log(r1.out!.issues.filter((i) => i.code === 'CONSTRUCTION').map((i) => i.message))
console.log(r1.out!.instances.filter((i) => /door/i.test(i.part.name)).map((i) => `${i.part.name} ${i.cutLength}x${i.cutWidth} ops ${i.ops.map((o) => o.kind === 'drill' ? `${o.purpose}@${o.x},${o.y} D${o.diameter}` : o.kind).join(' ')}`))
const j2 = job([cabinet('tpl-wall-2door', (p) => { p.width = 429.9; p.height = 581.6; p.depth = 364.3; p.toeKick = { enabled: true, height: 150.2, setback: 59, board: false }; p.drawers = { ...p.drawers, count: 3 }; p.doors = { ...p.doors, count: 0 }; p.joinery = 'confirmat'; p.top = 'full' })], 'SW196')
const r2 = probe(j2, d)
console.log(r2.codes, r2.lint)
console.log(r2.out!.issues.filter((i) => i.code === 'CONSTRUCTION').map((i) => i.message))
