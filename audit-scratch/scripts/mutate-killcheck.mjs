// Audit Area 10: does each new eval in evals/area10/survivors.eval.ts kill the mutant it was written for?
// Works on the throwaway copy only. Run: node audit-scratch/scripts/mutate-killcheck.mjs <scratch-copy-dir>
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
const copy = path.resolve(process.argv[2] ?? '')
const real = path.resolve(import.meta.dirname, '..', '..')
if (!process.argv[2] || copy === real || !copy.includes('scratchpad')) throw new Error('give the scratch copy directory (not the real tree)')
fs.mkdirSync(path.join(copy, 'audit-scratch/evals/area10'), { recursive: true })
fs.copyFileSync(path.join(real, 'audit-scratch/vitest.config.ts'), path.join(copy, 'audit-scratch/vitest.config.ts'))
fs.copyFileSync(path.join(real, 'audit-scratch/evals/area10/survivors.eval.ts'), path.join(copy, 'audit-scratch/evals/area10/survivors.eval.ts'))
const src = fs.readFileSync(path.join(real, 'audit-scratch/scripts/mutate.mjs'), 'utf8')
const MUTANTS = eval(src.slice(src.indexOf('const MUTANTS = [') + 'const MUTANTS = '.length, src.indexOf('\n]\n', src.indexOf('const MUTANTS = [')) + 2))
const survivors = ['M02', 'M06', 'M07', 'M09', 'M19', 'M22', 'M25', 'M30', 'M31', 'M32', 'M34']
for (const [id, file, find, replace] of MUTANTS.filter((m) => survivors.includes(m[0]))) {
  const f = path.join(copy, file)
  const orig = fs.readFileSync(f, 'utf8')
  fs.writeFileSync(f, orig.replace(find, replace))
  try {
    const run = spawnSync('npx', ['vitest', 'run', '--config', 'audit-scratch/vitest.config.ts', 'audit-scratch/evals/area10/survivors.eval.ts', '-t', `(${id})`, '--testTimeout', '120000'], { cwd: copy, encoding: 'utf8', timeout: 300_000 })
    const text = (run.stdout ?? '') + (run.stderr ?? '')
    const r = { id, killedByNewEval: /\bfailed\b/.test((text.match(/Tests\s+([^\n]*)/) ?? [])[1] ?? ''), tests: ((text.match(/Tests\s+([^\n]*)/) ?? [])[1] ?? '').trim() }
    console.log(JSON.stringify(r))
    fs.appendFileSync(path.join(real, 'audit-scratch/findings/mutation-killcheck.jsonl'), JSON.stringify(r) + '\n')
  } finally {
    fs.writeFileSync(f, orig)
  }
}
