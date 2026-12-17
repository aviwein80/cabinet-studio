// Audit Area 9 (read-only): licenses of every installed package; flags copyleft/unknown; marks what ships in the app
// (packages imported from src/ or electron/ plus their dependency closure) and compares with THIRD_PARTY_NOTICES.md.
// Run: node audit-scratch/scripts/licenses.mjs
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
const root = path.resolve(import.meta.dirname, '..', '..')
const nm = path.join(root, 'node_modules')
const pkgs = new Map() // name -> {version, license, deps, dir}
const readPkg = (dir) => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')) } catch { return null } }
const scan = (dir) => {
  if (!fs.existsSync(dir)) return
  for (const e of fs.readdirSync(dir)) {
    if (e.startsWith('.')) continue
    const p = path.join(dir, e)
    if (e.startsWith('@')) { for (const s of fs.readdirSync(p)) add(path.join(p, s)) } else add(p)
  }
}
const lic = (j) => {
  let l = j.license ?? j.licenses
  if (Array.isArray(l)) l = l.map((x) => x.type ?? x).join(' OR ')
  if (l && typeof l === 'object') l = l.type
  return l ? String(l) : 'UNKNOWN'
}
function add(dir) {
  const j = readPkg(dir)
  if (!j?.name) return
  const key = `${j.name}@${j.version}`
  if (!pkgs.has(key)) pkgs.set(key, { name: j.name, version: j.version, license: lic(j), deps: Object.keys({ ...(j.dependencies ?? {}), ...(j.optionalDependencies ?? {}) }), dir: path.relative(root, dir) })
  scan(path.join(dir, 'node_modules'))
}
scan(nm)
const byName = new Map()
for (const p of pkgs.values()) if (!byName.has(p.name) || !p.dir.includes('node_modules/', 13)) byName.set(p.name, p)
// shipped: imported from src/ or electron/
const graph = JSON.parse(execFileSync('node', [path.join(import.meta.dirname, 'import-graph.mjs'), '--json'], { maxBuffer: 1 << 26 }).toString())
const roots = Object.entries(graph.external).filter(([, where]) => where.some((w) => w.startsWith('src/') || w.startsWith('electron/'))).map(([k]) => k).filter((k) => !k.startsWith('node:') && k !== 'electron')
const shipped = new Set()
const q = [...roots]
while (q.length) {
  const n = q.pop()
  if (shipped.has(n)) continue
  const p = byName.get(n)
  if (!p) continue
  shipped.add(n)
  q.push(...p.deps)
}
const notices = fs.readFileSync(path.join(root, 'THIRD_PARTY_NOTICES.md'), 'utf8')
const tally = {}
for (const p of pkgs.values()) tally[p.license] = (tally[p.license] ?? 0) + 1
console.log('installed packages:', pkgs.size, '| licenses:', Object.entries(tally).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}: ${v}`).join(', '))
const flag = (l) => /GPL|AGPL|LGPL|MPL|EPL|CDDL|CC-BY|SSPL|BUSL|UNKNOWN|UNLICENSED|SEE LICENSE|Commons|proprietary/i.test(l)
console.log('\nflagged (copyleft, unknown, non-standard):')
for (const p of [...pkgs.values()].filter((p) => flag(p.license)).sort((a, b) => a.name.localeCompare(b.name)))
  console.log(`  ${p.name}@${p.version} | ${p.license} | ${shipped.has(p.name) ? 'SHIPS in app' : 'dev/build only'} | in notices: ${notices.includes(p.name) ? 'yes' : 'NO'} | ${p.dir}`)
console.log(`\nshipped packages (${shipped.size}) and whether THIRD_PARTY_NOTICES.md names them:`)
const missing = []
for (const n of [...shipped].sort()) {
  const p = byName.get(n)
  const named = new RegExp(`(^|[^\\w@/-])${n.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}([^\\w/-]|$)`, 'm').test(notices)
  if (!named) missing.push(`${n}@${p.version} (${p.license})`)
  console.log(`  ${named ? 'ok ' : 'MISSING'} ${n}@${p.version} ${p.license}`)
}
console.log(`\nshipped but not named in THIRD_PARTY_NOTICES.md (${missing.length}): ${missing.join(', ')}`)
console.log('\nroots imported from src/ or electron/:', roots.sort().join(', '))
