// Audit Area 9 (read-only): typing escapes, large files, catch blocks, suppressions, rough dead exports.
// Run: node audit-scratch/scripts/code-stats.mjs
import fs from 'node:fs'
import path from 'node:path'
const root = path.resolve(import.meta.dirname, '..', '..')
const walk = (dir, out = []) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, out)
    else if (/\.(ts|tsx)$/.test(e.name) && !e.name.endsWith('.d.ts')) out.push(p)
  }
  return out
}
const dirs = ['src/core', 'src/cam', 'src/app', 'src/pages', 'src/components', 'electron', 'tests', 'scripts']
const pats = {
  ': any / <any> / any[]': /(:\s*any\b|<any>|\bany\[\]|Array<any>)/g,
  'as any': /\bas any\b/g,
  'as unknown as': /\bas unknown as\b/g,
  '@ts-ignore': /@ts-ignore/g,
  '@ts-expect-error': /@ts-expect-error/g,
  'non-null !': /[\w\)\]]!(?=[\.\[\),;\s])(?!=)/g,
  'eslint-disable': /eslint-disable/g,
  'oxlint-disable': /oxlint-disable/g,
  'catch {} (empty or comment only)': /catch\s*(\([^)]*\))?\s*\{\s*(\/\/[^\n]*\s*)*\}/g,
  'catch (any)': /\bcatch\b/g,
  'console.*': /\bconsole\.(log|warn|error|info|debug)\(/g,
  'TODO/FIXME/HACK/XXX': /\b(TODO|FIXME|HACK|XXX)\b/g,
}
const rows = []
const big = []
let all = []
for (const d of dirs) {
  const files = walk(path.join(root, d))
  all = all.concat(files)
  const row = { dir: d, files: files.length, loc: 0 }
  for (const k of Object.keys(pats)) row[k] = 0
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8')
    const n = src.split('\n').length
    row.loc += n
    if (n > 700 && !d.startsWith('tests')) big.push([n, path.relative(root, f)])
    // strip strings/comments roughly for the type escapes
    for (const [k, re] of Object.entries(pats)) row[k] += (src.match(re) ?? []).length
  }
  rows.push(row)
}
console.table(rows)
console.log('\nfiles over 700 lines (product code):')
for (const [n, f] of big.sort((a, b) => b[0] - a[0])) console.log(`  ${String(n).padStart(5)}  ${f}`)
// longest lines (readability)
const long = []
for (const f of all) {
  if (path.relative(root, f).startsWith('tests')) continue
  const lines = fs.readFileSync(f, 'utf8').split('\n')
  let over200 = 0, max = 0
  for (const l of lines) { if (l.length > 200) over200++; if (l.length > max) max = l.length }
  if (over200) long.push([over200, max, path.relative(root, f)])
}
long.sort((a, b) => b[0] - a[0])
console.log(`\nproduct files with lines over 200 chars: ${long.length}; total such lines: ${long.reduce((n, x) => n + x[0], 0)}; top:`)
for (const [n, m, f] of long.slice(0, 10)) console.log(`  ${String(n).padStart(4)} lines >200 (longest ${m})  ${f}`)
// rough dead exports: exported names in src/ never referenced in any other file (src, electron, scripts, tests)
const srcFiles = all.filter((f) => path.relative(root, f).startsWith('src'))
const texts = new Map(all.map((f) => [f, fs.readFileSync(f, 'utf8')]))
const dead = [], testOnly = []
for (const f of srcFiles) {
  const src = texts.get(f)
  for (const m of src.matchAll(/^export\s+(?:async\s+)?(?:function\*?|const|let|class|interface|type|enum)\s+([A-Za-z_$][\w$]*)/gm)) {
    const name = m[1]
    const re = new RegExp(`\\b${name.replace(/\$/g, '\\$')}\\b`)
    let prod = false, test = false
    for (const [g, t] of texts) {
      if (g === f) continue
      if (!re.test(t)) continue
      if (path.relative(root, g).startsWith('tests')) test = true
      else { prod = true; break }
    }
    const selfUses = (src.match(new RegExp(`\\b${name.replace(/\$/g, '\\$')}\\b`, 'g')) ?? []).length
    if (!prod && !test && selfUses <= 1) dead.push(`${path.relative(root, f)}: ${name}`)
    else if (!prod && test && selfUses <= 1) testOnly.push(`${path.relative(root, f)}: ${name}`)
  }
}
console.log(`\nexports never referenced anywhere else and unused in their own file (${dead.length}):`)
for (const d of dead) console.log('  ' + d)
console.log(`\nexports referenced only by tests and unused in their own file (${testOnly.length}):`)
for (const d of testOnly.slice(0, 60)) console.log('  ' + d)
