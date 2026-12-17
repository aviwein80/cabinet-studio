// Third pass: which of the audit's own area-1 evals would catch the surviving mutants (run in the throwaway copy only).
import { readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
const S = '/tmp/claude-0/s/474220892681/scratchpad'
const ROOT = `${S}/mut-area1`
const src = readFileSync(`${S}/mutate.mjs`, 'utf8')
const start = src.indexOf('const W = ')
const end = src.indexOf('const only = ')
const MUTANTS = new Function(src.slice(start, end) + '\nreturn MUTANTS')()
const run = (tag) => {
  const rep = `${S}/mut3-${tag}.json`
  rmSync(rep, { force: true })
  spawnSync('npx', ['vitest', 'run', '--config', 'audit-scratch/vitest.config.ts', 'audit-scratch/evals/area1', '--reporter=json', `--outputFile=${rep}`], { cwd: ROOT, encoding: 'utf8', timeout: 600000, env: { ...process.env, UPDATE_GOLDEN: '' } })
  const j = JSON.parse(readFileSync(rep, 'utf8'))
  return { total: j.numTotalTests, failed: j.testResults.flatMap((f) => f.assertionResults.filter((a) => a.status === 'failed').map((a) => a.title.slice(0, 5))) }
}
const out = {}
const base = run('base')
out.base = base
console.log('base', base.total, base.failed.join(','))
for (const id of process.argv.slice(2)) {
  const [, file, what, find, repl] = MUTANTS.find((m) => m[0] === id)
  const path = join(ROOT, file)
  const orig = readFileSync(path, 'utf8')
  if (orig.split(find).length !== 2) { console.log(id, 'NOT APPLIED'); continue }
  writeFileSync(path, orig.replace(find, () => repl))
  try {
    const r = run(id)
    const extra = r.failed.filter((t) => !base.failed.includes(t))
    out[id] = { what, total: r.total, newlyFailing: extra }
    console.log(id, extra.length ? 'caught by ' + extra.join(',') : 'not caught', r.total)
  } finally { writeFileSync(path, orig) }
  writeFileSync(`${S}/mut-results3.json`, JSON.stringify(out, null, 1))
}
