/** Probe: an edgeband deleted from the library while a job still uses it. */
import { defaultAppData } from '../../../../src/core/defaults'
import { runJob } from '../../../../src/core/pipeline'
import { sampleJob } from '../../../../src/core/sample'
import { ortizKitchen } from '../../../../tests/polish-2-jobs'

for (const which of ['sample', 'ortiz']) {
  const d = defaultAppData()
  if (which === 'ortiz') d.settings.units = 'in'
  const j = which === 'sample' ? sampleJob() : ortizKitchen(d)
  const b = runJob(j, d)
  const d2 = JSON.parse(JSON.stringify(d))
  d2.library.edgebands = d2.library.edgebands.filter((e: { id: string }) => e.id !== 'eb-white-1')
  const o = runJob(j, d2)
  const diff = o.instances.filter((i) => { const x = b.instances.find((y) => y.uid === i.uid)!; return x.cutLength !== i.cutLength || x.cutWidth !== i.cutWidth })
  console.log(which, 'premill', d.settings.nesting.premill, 'changed', diff.length, 'errors', o.issues.filter((i) => i.severity === 'error').length, 'warnings about band', o.issues.filter((i) => /band|eb-white/i.test(i.message)).length)
  const s = diff[0] ?? o.instances.find((i) => Object.values(i.part.edges).some((e) => e === 'eb-white-1'))!
  const x = b.instances.find((y) => y.uid === s.uid)!
  console.log('  ', s.cabinetNumber, s.part.name, 'finished', s.part.length, s.part.width, 'cut before', x.cutLength, x.cutWidth, 'cut after', s.cutLength, s.cutWidth, 'edges', JSON.stringify(s.part.edges))
  console.log('   cut list edge text:', o.cutList.find((r) => r.name === s.part.name)?.edges, ' BOM band rows:', JSON.stringify(o.edgebands.map((e) => [e.code, e.name, e.metres])))
  console.log('   label:', JSON.stringify(o.labels.find((l) => l.uid === s.uid)?.edges))
}
