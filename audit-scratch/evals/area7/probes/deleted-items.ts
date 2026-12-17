/** Probe (run with `npx tsx`): delete each library row in turn and run real jobs; report throws, warnings and export blocks. */
import { defaultAppData } from '../../../../src/core/defaults'
import { runJob } from '../../../../src/core/pipeline'
import { sampleJob } from '../../../../src/core/sample'
import { ortizKitchen } from '../../../../tests/polish-2-jobs'

const jobs = [
  { name: 'sample', make: () => ({ d: defaultAppData(), j: sampleJob() }) },
  { name: 'ortiz', make: () => { const d = defaultAppData(); d.settings.units = 'in'; return { d, j: ortizKitchen(d) } } },
]
for (const jb of jobs) {
  const base = jb.make()
  const b = runJob(base.j, base.d)
  const baseErr = b.issues.filter((i) => i.severity === 'error').length
  for (const kind of ['materials', 'edgebands', 'hardware'] as const) {
    for (const row of base.d.library[kind]) {
      const { d, j } = jb.make()
      ;(d.library[kind] as { id: string }[]) = (d.library[kind] as { id: string }[]).filter((x) => x.id !== row.id)
      try {
        const out = runJob(j, d)
        const errs = out.issues.filter((i) => i.severity === 'error')
        const newWarn = out.warnings.filter((w) => !b.warnings.includes(w))
        const sizeDiff = out.instances.filter((i) => { const o = b.instances.find((x) => x.uid === i.uid); return o && (o.cutLength !== i.cutLength || o.cutWidth !== i.cutWidth) }).length
        const hw = (o: typeof out) => o.hardware.map((h) => `${h.code}:${h.qty}`).join(',')
        console.log(`${jb.name} -${kind}:${(row as { code: string }).code} parts ${out.instances.length}/${b.instances.length} sheets ${out.nest.sheets.length}/${b.nest.sheets.length} unplaced ${out.nest.unplaced.length} errors ${errs.length}/${baseErr} [${[...new Set(errs.map((e) => e.code))].join(',')}] newWarnings ${newWarn.length} cutSizeChanged ${sizeDiff} hwChanged ${hw(out) !== hw(b)}${newWarn[0] ? ' | ' + newWarn[0].slice(0, 110) : ''}`)
      } catch (e) {
        console.log(`${jb.name} -${kind}:${(row as { code: string }).code} THROWS ${e instanceof Error ? e.message : e}`)
      }
    }
  }
}
