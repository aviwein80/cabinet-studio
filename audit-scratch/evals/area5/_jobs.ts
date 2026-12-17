/** Shared real-job builders for the Area 5 / 7 evals (audit only; imports product code read-only). */
import { defaultAppData } from '../../../src/core/defaults'
import { runJob, type JobOutput } from '../../../src/core/pipeline'
import { sampleJob } from '../../../src/core/sample'
import type { AppData, Job } from '../../../src/core/types'
import { libraryData, libraryJob } from '../../../tests/library-1-jobs'
import { laundry, ortizKitchen, pantryWall, vanity } from '../../../tests/polish-2-jobs'

export interface Case {
  name: string
  job: Job
  data: AppData
  out: JobOutput
}

const inchData = () => {
  const d = defaultAppData()
  d.settings.units = 'in'
  return d
}

/** Every material, band and hardware row priced, a shop rate set. */
export function priced(d: AppData): AppData {
  for (const m of d.library.materials) m.cost = { by: 'area', price: 20 }
  for (const e of d.library.edgebands) e.price = 0.5
  for (const h of d.library.hardware) h.price = 1.25
  d.settings.pricing = { shopRate: 60 }
  return d
}

export function realJobs(): Case[] {
  const cases: Case[] = []
  const push = (name: string, job: Job, data: AppData) => cases.push({ name, job, data, out: runJob(job, data) })
  {
    const d = defaultAppData()
    push('sample J1042 (mm)', sampleJob(), d)
  }
  {
    const d = inchData()
    push('Ortiz kitchen (in)', ortizKitchen(d), d)
  }
  {
    const d = inchData()
    push('Reyes laundry (in)', laundry(d), d)
  }
  {
    const d = inchData()
    push('Brooks pantry (in)', pantryWall(d), d)
  }
  {
    const d = defaultAppData()
    push('Patel vanity (mm)', vanity(d), d)
  }
  {
    const d = libraryData()
    push('Hartley library (in)', libraryJob(), d)
  }
  return cases
}
