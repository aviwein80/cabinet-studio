/**
 * Audit Area 8 (read-only): one measurement of the cabinet pipeline in a fresh process.
 * Usage: npx tsx audit-scratch/scripts/perf-job.ts <kitchen|bookcase> <cabinets> [exports]
 * Prints one JSON line: times in ms, peak RSS in MB.
 */
import { defaultAppData } from '../../src/core/defaults'
import { buildFiles, type ExportKind } from '../../src/core/output'
import { outputKey, runJob } from '../../src/core/pipeline'
import { expandJob } from '../../src/core/cutlist'
import { nestJob, cutoutTool } from '../../src/core/machining'
import { arrangeCabinets, placementOf, roomProblems, runGaps, snapPlacement, pushNeighbours } from '../../src/core/room'
import { roomSnapshot } from '../../src/core/roomUndo'
import type { CabinetInstance, Job } from '../../src/core/types'
import { bookcase } from '../../tests/library-1-jobs'
import { add, inch, newJob, usBase, usDrawerBase, usTall, usWall } from '../../tests/polish-2-jobs'

const [kind = 'kitchen', nArg = '10', exportsArg = ''] = process.argv.slice(2)
const N = Number(nArg)
const data = defaultAppData()

export function bigJob(kind: string, n: number): Job {
  const job = newJob(`P${n}`, `${kind} ${n}`, { width: inch(40 * n), depth: inch(144), height: inch(96) })
  for (let i = 0; i < n; i++) {
    if (kind === 'bookcase') add(job, 'Bookcase', bookcase(i % 3 === 0 ? 24 : 36))
    else {
      const k = i % 5
      if (k === 0) add(job, 'Base 24"', usBase(24))
      else if (k === 1) add(job, 'Base 36"', usBase(36))
      else if (k === 2) add(job, 'Base 18" 3-drawer', usDrawerBase(18))
      else if (k === 3) add(job, 'Wall 30"', usWall(30))
      else add(job, 'Tall 24"', usTall(24))
    }
  }
  const laid = arrangeCabinets(job.cabinets, job.room!, data.library)
  for (const c of job.cabinets) if (laid[c.id]) c.placement = laid[c.id]
  return job
}

const time = <T>(fn: () => T): [T, number] => {
  const t0 = performance.now()
  const v = fn()
  return [v, performance.now() - t0]
}

const job = bigJob(kind, N)
const [expanded, tExpand] = time(() => expandJob(job, data.library, data.settings, { cutterRadius: (cutoutTool(data.machine)?.diameter ?? 0) / 2 }))
const [, tNest] = time(() => nestJob(expanded.instances, data.library, data.machine, data.settings))
const [out, tRun] = time(() => runJob(job, data))
const res: Record<string, unknown> = {
  kind, cabinets: N, parts: out.instances.length, sheets: out.programs.length,
  issues: out.issues.length, errors: out.issues.filter((i) => i.severity === 'error').length,
  expandMs: +tExpand.toFixed(1), nestMs: +tNest.toFixed(1), runJobMs: +tRun.toFixed(1),
}
// store-level costs
const [key, tKey] = time(() => outputKey(job, data))
res.outputKeyMs = +tKey.toFixed(2)
res.outputKeyKB = Math.round(key.length / 1024)
const shop = { ...data, jobs: [job] }
const [json, tStr] = time(() => JSON.stringify(shop))
res.cloneMs = +time(() => JSON.parse(JSON.stringify(shop)))[1].toFixed(2)
res.stringifyMs = +tStr.toFixed(2)
res.appDataKB = Math.round(json.length / 1024)
res.jobKB = Math.round(JSON.stringify(job).length / 1024)
res.snapshotKB = Math.round(JSON.stringify(roomSnapshot(job, job.room!)).length / 1024)
// room functions
const laid = arrangeCabinets(job.cabinets, job.room!, data.library)
const place = (c: CabinetInstance) => placementOf(c, laid)
const rep = <T>(fn: () => T, n = 5) => {
  const ts: number[] = []
  for (let i = 0; i < n; i++) ts.push(time(fn)[1])
  return +ts.sort((a, b) => a - b)[Math.floor(n / 2)].toFixed(2)
}
res.arrangeMs = rep(() => arrangeCabinets(job.cabinets, job.room!, data.library))
res.roomProblemsMs = rep(() => roomProblems(job.cabinets, job.room!, place, data.library, 'in'))
res.runGapsMs = rep(() => runGaps(job.cabinets, job.room!, place, data.library))
{
  // one drag step: snap one cabinet against all the others
  const me = job.cabinets[Math.floor(N / 2)]
  const others = job.cabinets.filter((c) => c !== me).map((c) => {
    const pl = place(c)
    const t = pl.rotation === 90 || pl.rotation === 270
    return { x: pl.x, y: pl.y, w: t ? c.params.depth : c.params.width, d: t ? c.params.width : c.params.depth, z: pl.z, h: c.params.height }
  })
  const pl = place(me)
  res.snapStepMs = rep(() => (snapPlacement as unknown as (...a: unknown[]) => unknown)({ ...pl, x: pl.x + 13 }, me.params.width, me.params.depth, others, job.room!, 30), 21)
  res.pushNeighboursMs = rep(() => {
    const cs = JSON.parse(JSON.stringify(job.cabinets)) as CabinetInstance[]
    const c = cs[1]
    const old = c.params.width
    c.params.width += 25.4
    const t0 = performance.now()
    pushNeighbours(cs, c.id, { width: old, depth: c.params.depth }, job.room!, data.library)
    return performance.now() - t0
  }) // includes the clone; see pushOnlyMs
}
if (exportsArg) {
  const kinds: ExportKind[] = ['mpr', 'labels-pdf', 'sheetmap-pdf', 'labels-zpl', 'cutlist-csv', 'bom-csv', 'areas-csv', 'quote-pdf']
  const ex: Record<string, string> = {}
  for (const k of kinds) {
    const [files, t] = time(() => buildFiles([k], job, data, out))
    const bytes = files.reduce((n, f) => n + (typeof f.data === 'string' ? f.data.length : f.data.byteLength), 0)
    ex[k] = `${t.toFixed(0)} ms, ${files.length} file(s), ${Math.round(bytes / 1024)} KB`
  }
  res.exports = ex
}
res.peakRssMB = Math.round(process.resourceUsage().maxRSS / 1024)
res.heapUsedMB = Math.round(process.memoryUsage().heapUsed / 1024 / 1024)
console.log(JSON.stringify(res))
