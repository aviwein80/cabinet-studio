// Audit script (read-only): import graph of src/, electron/, tests/.
// Reports: layer violations, import cycles, src modules with no direct test import, and those not reachable from any test.
// Run: node audit-scratch/scripts/import-graph.mjs [--json]
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..', '..')
const exts = ['.ts', '.tsx']
const walk = (dir, out = []) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, out)
    else if (exts.includes(path.extname(e.name)) && !e.name.endsWith('.d.ts')) out.push(p)
  }
  return out
}
const files = ['src', 'electron', 'tests', 'scripts'].flatMap((d) => walk(path.join(root, d)))
const set = new Set(files)
const resolve = (from, spec) => {
  let base
  if (spec.startsWith('@/')) base = path.join(root, 'src', spec.slice(2))
  else if (spec.startsWith('.')) base = path.resolve(path.dirname(from), spec)
  else return null
  base = base.replace(/\?.*$/, '')
  for (const c of [base, ...exts.map((e) => base + e), ...exts.map((e) => path.join(base, 'index' + e))]) if (set.has(c)) return c
  return null
}
const RE = /(?:import|export)\s+(type\s+)?(?:[^'"`;]*?\sfrom\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|new URL\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url\)/g
const graph = new Map() // file -> [{to, typeOnly, spec}]
const external = new Map()
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8')
  const edges = []
  for (const m of src.matchAll(RE)) {
    const spec = m[2] ?? m[3] ?? m[4]
    const to = resolve(f, spec)
    if (to) edges.push({ to, typeOnly: !!m[1], spec })
    else if (!spec.startsWith('.') && !spec.startsWith('@/')) {
      const pkg = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0]
      if (!external.has(pkg)) external.set(pkg, new Set())
      external.get(pkg).add(path.relative(root, f).split(path.sep).slice(0, 2).join('/'))
    }
  }
  graph.set(f, edges)
}
const rel = (f) => path.relative(root, f)
const layer = (f) => {
  const r = rel(f)
  if (r.startsWith('src/core/')) return 'core'
  if (r.startsWith('src/cam/')) return 'cam'
  if (r.startsWith('src/app/')) return 'app'
  if (r.startsWith('src/pages/')) return 'pages'
  if (r.startsWith('src/components/')) return 'components'
  if (r.startsWith('src/')) return 'src-other'
  return r.split('/')[0]
}
// 1. layer violations: core/cam must not import app/pages/components or react
const violations = []
for (const [f, edges] of graph) {
  const l = layer(f)
  if (l !== 'core' && l !== 'cam') continue
  for (const e of edges) {
    const tl = layer(e.to)
    if (['app', 'pages', 'components', 'src-other'].includes(tl)) violations.push(`${rel(f)} -> ${rel(e.to)}${e.typeOnly ? ' (type only)' : ''}`)
  }
  const src = fs.readFileSync(f, 'utf8')
  if (/from ['"](react|react-dom|zustand|sonner|radix-ui|lucide-react|three|@react-three\/[a-z]+)['"]/.test(src)) violations.push(`${rel(f)} imports a UI package: ${src.match(/from ['"](react|react-dom|zustand|sonner|radix-ui|lucide-react|three|@react-three\/[a-z]+)['"]/)[1]}`)
}
// layer matrix
const matrix = {}
for (const [f, edges] of graph) for (const e of edges) {
  const a = layer(f), b = layer(e.to)
  if (a === b) continue
  const k = `${a} -> ${b}`
  matrix[k] = (matrix[k] ?? 0) + 1
}
// 2. cycles (Tarjan SCC) over value imports only, src only
const srcFiles = files.filter((f) => rel(f).startsWith('src/'))
let idx = 0
const index = new Map(), low = new Map(), on = new Set(), stack = [], sccs = []
const strong = (v) => {
  // iterative Tarjan
  const work = [[v, 0]]
  index.set(v, idx); low.set(v, idx); idx++; stack.push(v); on.add(v)
  while (work.length) {
    const top = work[work.length - 1]
    const [node, i] = top
    const edges = (graph.get(node) ?? []).filter((e) => !e.typeOnly && rel(e.to).startsWith('src/'))
    if (i < edges.length) {
      top[1]++
      const w = edges[i].to
      if (!index.has(w)) { index.set(w, idx); low.set(w, idx); idx++; stack.push(w); on.add(w); work.push([w, 0]) }
      else if (on.has(w)) low.set(node, Math.min(low.get(node), index.get(w)))
    } else {
      work.pop()
      if (work.length) { const p = work[work.length - 1][0]; low.set(p, Math.min(low.get(p), low.get(node))) }
      if (low.get(node) === index.get(node)) {
        const comp = []
        let w
        do { w = stack.pop(); on.delete(w); comp.push(w) } while (w !== node)
        if (comp.length > 1) sccs.push(comp)
      }
    }
  }
}
for (const f of srcFiles) if (!index.has(f)) strong(f)
// 3. test coverage by import
const tests = files.filter((f) => rel(f).startsWith('tests/'))
const testFiles = tests.filter((f) => f.endsWith('.test.ts'))
const direct = new Set()
for (const t of tests) for (const e of graph.get(t) ?? []) if (rel(e.to).startsWith('src/') || rel(e.to).startsWith('electron/')) direct.add(e.to)
const reach = new Set()
const q = [...tests]
while (q.length) {
  const f = q.pop()
  for (const e of graph.get(f) ?? []) if (!reach.has(e.to)) { reach.add(e.to); q.push(e.to) }
}
// value-only reachability (type-only imports don't execute anything)
const reachV = new Set()
const q2 = [...tests]
while (q2.length) {
  const f = q2.pop()
  for (const e of graph.get(f) ?? []) if (!e.typeOnly && !reachV.has(e.to)) { reachV.add(e.to); q2.push(e.to) }
}
const prod = files.filter((f) => rel(f).startsWith('src/') || rel(f).startsWith('electron/'))
const loc = (f) => fs.readFileSync(f, 'utf8').split('\n').length
const byDir = {}
for (const f of prod) {
  const d = rel(f).split('/').slice(0, 2).join('/')
  byDir[d] ??= { files: 0, loc: 0, direct: 0, directLoc: 0, reach: 0, reachLoc: 0 }
  const n = loc(f)
  byDir[d].files++; byDir[d].loc += n
  if (direct.has(f)) { byDir[d].direct++; byDir[d].directLoc += n }
  if (reachV.has(f)) { byDir[d].reach++; byDir[d].reachLoc += n }
}
const out = {
  counts: { files: files.length, src: srcFiles.length, tests: tests.length, testFiles: testFiles.length },
  layerMatrix: matrix,
  violations,
  cycles: sccs.map((c) => c.map(rel).sort()).sort((a, b) => b.length - a.length),
  coverageByDir: byDir,
  coreNotDirect: prod.filter((f) => rel(f).startsWith('src/core/') && !direct.has(f)).map((f) => `${rel(f)} (${loc(f)}${reachV.has(f) ? ', reachable' : ', NOT reachable'})`),
  camNotReachable: prod.filter((f) => rel(f).startsWith('src/cam/') && !reachV.has(f)).map((f) => `${rel(f)} (${loc(f)})`),
  appElectronNotReachable: prod.filter((f) => (rel(f).startsWith('src/app/') || rel(f).startsWith('electron/')) && !reachV.has(f)).map((f) => `${rel(f)} (${loc(f)})`),
  uiReachable: prod.filter((f) => /^src\/(pages|components)\//.test(rel(f)) && reachV.has(f)).map((f) => `${rel(f)} (${loc(f)})`),
  external: Object.fromEntries([...external].map(([k, v]) => [k, [...v].sort()])),
}
if (process.argv.includes('--json')) console.log(JSON.stringify(out, null, 1))
else {
  console.log('counts', out.counts)
  console.log('layer matrix', out.layerMatrix)
  console.log(`\nlayer violations (${violations.length}):`); for (const v of violations) console.log('  ' + v)
  console.log(`\nimport cycles, value imports, src only (${out.cycles.length} strongly connected groups):`)
  for (const c of out.cycles) console.log(`  [${c.length}] ${c.slice(0, 12).join(', ')}${c.length > 12 ? ', ...' : ''}`)
  console.log('\ncoverage by directory (files / loc; direct = imported by a test file; reach = executed-import reachable from a test):')
  for (const [d, v] of Object.entries(byDir)) console.log(`  ${d.padEnd(18)} files ${String(v.files).padStart(4)} loc ${String(v.loc).padStart(6)} | direct ${String(v.direct).padStart(4)} (${Math.round((100 * v.directLoc) / v.loc)}% loc) | reach ${String(v.reach).padStart(4)} (${Math.round((100 * v.reachLoc) / v.loc)}% loc)`)
  console.log(`\nsrc/core modules with no direct test import (${out.coreNotDirect.length}):`); for (const v of out.coreNotDirect) console.log('  ' + v)
  console.log(`\nsrc/cam modules not reachable from any test (${out.camNotReachable.length}):`); for (const v of out.camNotReachable) console.log('  ' + v)
  console.log(`\nsrc/app + electron not reachable (${out.appElectronNotReachable.length}):`); for (const v of out.appElectronNotReachable) console.log('  ' + v)
  console.log(`\nUI files (pages/components) reachable from a test (${out.uiReachable.length}):`); for (const v of out.uiReachable) console.log('  ' + v)
}
