import { mprFiles, runJob } from '../../../../src/core/pipeline'
import { realCases } from '../_jobs'
let files = 0, bytes = 0, m102 = 0, m103 = 0, m105 = 0, m112 = 0, m109 = 0, parts = 0, cases = 0
for (const c of realCases()) {
  cases++
  const out = runJob(c.job, c.data)
  parts += out.instances.length
  for (const f of mprFiles(c.job, c.data, out)) {
    files++
    bytes += f.text.length
    m102 += (f.text.match(/^<102 /gm) ?? []).length
    m103 += (f.text.match(/^<103 /gm) ?? []).length
    m105 += (f.text.match(/^<105 /gm) ?? []).length
    m109 += (f.text.match(/^<109 /gm) ?? []).length
    m112 += (f.text.match(/^<112 /gm) ?? []).length
  }
}
console.log({ cases, parts, files, bytes, m102, m103, m105, m109, m112 })
