import { runJob } from '../../../../src/core/pipeline'
import { realCases } from '../_jobs'
const cs = realCases()
for (const c of cs.filter((x) => x.name.endsWith('[mm]'))) {
  const twin = cs.find((x) => x.name === c.name.replace('[mm]', '[in]'))
  if (!twin) continue
  const a = runJob(c.job, c.data)
  const b = runJob(twin.job, twin.data)
  const sig = (o: typeof a) => o.instances.map((i) => `${i.cabinetNumber} ${i.part.name} ${i.cutLength}x${i.cutWidth} ${i.materialId}`)
  const sa = sig(a), sb = sig(b)
  const diff = sa.filter((s, i) => s !== sb[i])
  const jobSame = JSON.stringify(c.job) === JSON.stringify(twin.job)
  const pa = a.programs.map((p) => p.sheet.placements.map((q) => `${q.uid}@${q.x},${q.y},${q.rotated}`).join('|'))
  const pb = b.programs.map((p) => p.sheet.placements.map((q) => `${q.uid}@${q.x},${q.y},${q.rotated}`).join('|'))
  console.log(c.name, 'jobSame', jobSame, 'instDiff', diff.length, 'nestSame', JSON.stringify(pa) === JSON.stringify(pb), diff.slice(0, 4))
}
