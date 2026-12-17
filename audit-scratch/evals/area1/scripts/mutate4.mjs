// Pair mutants: both of two redundant checks removed (throwaway copy only).
import { readFileSync, writeFileSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
const S = '/tmp/claude-0/s/474220892681/scratchpad'
const ROOT = `${S}/mut-area1`
const src = readFileSync(`${S}/mutate.mjs`, 'utf8')
const MUTANTS = new Function(src.slice(src.indexOf('const W = '), src.indexOf('const only = ')) + '\nreturn MUTANTS')()
const TESTS = ['mpr', 'validator', 'cam-golden', 'nest-manual', 'polish-1', 'polish-2', 'polish-3', 'polish-4', 'construction', 'kitchen-2', 'kitchen-3', 'kitchen-3c', 'job-1', 'library-1', 'hardware-patterns', 'nesting', 'nest-flip', 'nest-shared', 'nest-bridges', 'program-manager', 'program-read', 'cam-native', 'stage2-exit', 'nesting-shape', 'confirm', 'batch'].map((t) => `tests/${t}.test.ts`)
const extra = { X334: ['src/core/validator.ts', "if (!op.tool) add({ ...ref, severity: 'error', code: 'TOOL_MISSING', message: `#${op.partNo}: cut-out router missing.` })", 'if (false) void 0'] }
const pairs = { 'V1+V17': ['V1', 'V17'], 'V7+V12+V14': ['V7', 'V12', 'V14'], 'V22+X334': ['V22', 'X334'] }
const path = `${ROOT}/src/core/validator.ts`
const orig = readFileSync(path, 'utf8')
for (const [name, ids] of Object.entries(pairs)) {
  let text = orig
  for (const id of ids) {
    const [find, repl] = extra[id] ? extra[id].slice(1) : MUTANTS.find((m) => m[0] === id).slice(3)
    if (text.split(find).length !== 2) throw new Error(`${id} not applied`)
    text = text.replace(find, () => repl)
  }
  writeFileSync(path, text)
  try {
    const rep = `${S}/mut4.json`
    rmSync(rep, { force: true })
    spawnSync('npx', ['vitest', 'run', ...TESTS, '--bail=1', '--reporter=json', `--outputFile=${rep}`], { cwd: ROOT, encoding: 'utf8', timeout: 600000, env: { ...process.env, UPDATE_GOLDEN: '' } })
    const j = JSON.parse(readFileSync(rep, 'utf8'))
    const failed = j.testResults.flatMap((f) => f.assertionResults.filter((a) => a.status === 'failed').map((a) => `${f.name.split('/tests/')[1]} > ${a.title}`))
    console.log(name, failed.length ? 'killed' : 'survived', j.numTotalTests, failed.slice(0, 2).join(' ;; '))
  } finally { writeFileSync(path, orig) }
}
