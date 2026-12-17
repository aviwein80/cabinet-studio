// Audit Area 9 (read-only): rough copy-paste detector. Hashes every window of WIN normalised code lines in src/
// and reports windows that occur in more than one place (merged into runs).
// Run: node audit-scratch/scripts/duplication.mjs [WIN=8]
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
const root = path.resolve(import.meta.dirname, '..', '..')
const WIN = Number(process.argv[2] ?? 8)
const walk = (dir, out = []) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, out)
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(p)
  }
  return out
}
const files = [...walk(path.join(root, 'src')), ...walk(path.join(root, 'electron'))].filter((f) => !f.includes('/components/ui/'))
const seen = new Map()
let totalLines = 0
const fileLines = new Map()
for (const f of files) {
  const lines = fs.readFileSync(f, 'utf8').split('\n').map((l, i) => ({ n: i + 1, t: l.trim() })).filter((l) => l.t.length > 12 && !l.t.startsWith('//') && !l.t.startsWith('*') && !l.t.startsWith('/*') && !l.t.startsWith('import ') && !/^[\]\)\}\{,;]+$/.test(l.t))
  totalLines += lines.length
  fileLines.set(f, lines)
  for (let i = 0; i + WIN <= lines.length; i++) {
    const h = crypto.createHash('md5').update(lines.slice(i, i + WIN).map((l) => l.t).join('\n')).digest('hex')
    if (!seen.has(h)) seen.set(h, [])
    seen.get(h).push({ f, i })
  }
}
const dupLines = new Map() // file -> Set(line idx)
const pairs = new Map()
for (const occ of seen.values()) {
  if (occ.length < 2) continue
  for (const o of occ) {
    if (!dupLines.has(o.f)) dupLines.set(o.f, new Set())
    for (let k = 0; k < WIN; k++) dupLines.get(o.f).add(o.i + k)
  }
  const fs2 = [...new Set(occ.map((o) => path.relative(root, o.f)))].sort()
  const key = fs2.join(' <-> ')
  pairs.set(key, (pairs.get(key) ?? 0) + 1)
}
let dup = 0
for (const s of dupLines.values()) dup += s.size
console.log(`code lines considered: ${totalLines}; lines inside a repeated ${WIN}-line window: ${dup} (${((100 * dup) / totalLines).toFixed(1)}%)`)
console.log('\ntop duplicate groups (number of repeated windows):')
for (const [k, v] of [...pairs.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(`  ${String(v).padStart(4)}  ${k}`)
