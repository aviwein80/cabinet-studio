import { cabinet, defaultAppData, job, inch } from '../_jobs'
import { probe } from '../_probe'
const d = defaultAppData()
for (const hIn of [6, 8, 9, 10, 11, 12, 13, 14, 15, 18]) {
  const j = job([cabinet('tpl-wall-2door', (p) => { p.height = inch(hIn); p.width = inch(30); p.shelves = { ...p.shelves, count: 0 } })], 'DS')
  const r = probe(j, d)
  const door = r.out!.instances.find((i) => /door/i.test(i.part.name))
  const side = r.out!.instances.find((i) => /side/i.test(i.part.name))
  console.log(`${hIn}" wall:`, 'door', door ? `${door.part.length}x${door.part.width} cups at ${door.ops.filter((o) => o.kind === 'drill').map((o) => o.kind === 'drill' ? `${o.x}` : '').join(' / ')}` : 'none', '| plate holes on side', side?.ops.filter((o) => o.kind === 'drill' && o.purpose === 'mounting-plate').map((o) => o.kind === 'drill' ? `${o.x},${o.y}` : '').join(' '), '| codes', r.codes, 'lint', r.lint.length, r.out!.issues.filter((i) => i.code === 'CONSTRUCTION').map((i) => i.message.slice(0, 90)))
}
