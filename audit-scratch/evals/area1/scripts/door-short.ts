import { cabinet, defaultAppData, job } from '../_jobs'
import { probe } from '../_probe'
const d = defaultAppData()
for (const fh of [120, 150, 200, 250, 300, 350, 400, 450, 500, 520, 540, 560, 580, 600, 620]) {
  const j = job([cabinet('tpl-base-2door', (p) => { p.drawers = { ...p.drawers, count: 1, frontHeight: fh } })], 'DS')
  const r = probe(j, d)
  const door = r.out!.instances.find((i) => /door/i.test(i.part.name))
  console.log(fh, 'door', door ? `${door.part.length}x${door.part.width} cups ${door.ops.filter((o) => o.kind === 'drill').map((o) => o.kind === 'drill' ? `${o.x},${o.y}` : '').join(' / ')}` : 'none', 'codes', r.codes, 'lint', r.lint.length, r.out!.issues.filter((i) => i.code === 'CONSTRUCTION').map((i) => i.message.slice(0, 80)))
}
