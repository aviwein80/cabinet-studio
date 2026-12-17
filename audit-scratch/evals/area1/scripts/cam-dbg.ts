import { runJob } from '../../../../src/core/pipeline'
import { referenceParts } from '../../../../tests/cam-reference'
import { defaultAppData } from '../_jobs'
const p = referenceParts()[0]
const d = defaultAppData()
const out = runJob({ id: 'j', number: 'C1', name: '', customer: '', notes: '', createdAt: '', updatedAt: '', cabinets: [], camParts: [p] }, d)
console.log(p.materialId, out.instances.length, out.programs.length, out.nest.unplaced, out.issues.map((i) => i.severity + ' ' + i.code + ' ' + i.message.slice(0, 90)))
console.log(JSON.stringify(out.programs[0]?.custom))
