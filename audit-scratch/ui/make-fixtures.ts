/**
 * Audit Area 6: builds localStorage seed data (AppData JSON) for the Playwright evals, using the
 * repo's own job builders (read-only imports). Run: npx tsx audit-scratch/ui/make-fixtures.ts
 */
import fs from 'node:fs'
import path from 'node:path'
import { defaultAppData, KITCHEN_PRESETS } from '../../src/core/defaults'
import { normalizeData } from '../../src/core/normalize'
import type { AppData, Job } from '../../src/core/types'
import { libraryJob } from '../../tests/library-1-jobs'
import { add, arrange, inch, laundry, newJob, ortizKitchen, pantryWall, usBase, usDrawerBase, usTall, usWall, vanity } from '../../tests/polish-2-jobs'

const out = path.resolve(import.meta.dirname, 'fixtures')
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T
const preset = (id: string) => clone(KITCHEN_PRESETS.find((t) => t.id === id)!.params)
const write = (name: string, d: AppData) => fs.writeFileSync(path.join(out, name), JSON.stringify(normalizeData(d)))

function pieKitchen(d: AppData): Job {
  const job = newJob('J3001', 'Pie-cut kitchen', { width: inch(144), depth: inch(120), height: inch(96) })
  add(job, 'Base 24"', usBase(24))
  add(job, 'Pie-cut base 36"', preset('tpl-us-pie-base-36'))
  add(job, 'Base 30"', usBase(30))
  add(job, 'Base 18" 3-drawer', usDrawerBase(18))
  add(job, 'Base 9"', usBase(9))
  add(job, 'Wall 30"', usWall(30))
  add(job, 'Wall 9"', usWall(9))
  arrange(job, d)
  return job
}

/** A tall-only job (no bases) and an open tall with Doors = none, for the elevation re-checks. */
function tallOnly(d: AppData): Job {
  const job = newJob('J3002', 'Tall only', { width: inch(96), depth: inch(96), height: inch(96) })
  add(job, 'Tall 24" x 84"', usTall(24))
  const open = usTall(30)
  open.doors = { ...open.doors, count: 0 }
  add(job, 'Open tall 30"', open)
  arrange(job, d)
  return job
}

function big(d: AppData, n = 45): Job {
  const job = newJob('J9000', 'Big job', { width: inch(600), depth: inch(400), height: inch(96) })
  for (let i = 0; i < n; i++) {
    if (i % 5 === 0) add(job, 'Base 18" 3-drawer', usDrawerBase(18))
    else if (i % 5 === 1) add(job, 'Wall 30"', usWall(30))
    else if (i % 5 === 2) add(job, 'Tall 24" x 84"', usTall(24))
    else add(job, `Base ${24 + (i % 3) * 6}"`, usBase(24 + (i % 3) * 6))
  }
  arrange(job, d)
  return job
}

{
  const d = defaultAppData()
  d.settings.units = 'in'
  d.jobs = [libraryJob(), ortizKitchen(d), laundry(d), pantryWall(d), vanity(d), pieKitchen(d), tallOnly(d)]
  write('real-in.json', d)
  const m = clone(d)
  m.settings.units = 'mm'
  write('real-mm.json', m)
}
{
  const d = defaultAppData()
  d.settings.units = 'in'
  d.jobs = [big(d, 45)]
  write('big-in.json', d)
}
{
  const d = defaultAppData()
  d.settings.units = 'in'
  write('empty-in.json', d)
  const m = defaultAppData()
  write('empty-mm.json', m)
}
console.log(fs.readdirSync(out).map((f) => `${f} ${fs.statSync(path.join(out, f)).size}`).join('\n'))
