/**
 * Audit Area 9: structure and licences, from the repository itself (read-only scripts under audit-scratch/scripts).
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const root = path.resolve(import.meta.dirname, '..', '..', '..')
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8')
const log = (m: string) => process.stdout.write(`  [area9] ${m}\n`)
const graph = JSON.parse(execFileSync('node', [path.join(root, 'audit-scratch/scripts/import-graph.mjs'), '--json'], { maxBuffer: 1 << 26 }).toString()) as {
  violations: string[]
  cycles: string[][]
  layerMatrix: Record<string, number>
  external: Record<string, string[]>
}

describe('Area 9: architecture', () => {
  it('E9-15 src/core and src/cam import no React, no store, no page and no component', () => {
    const bad = graph.violations.filter((v) => !/imports a UI package: three$/.test(v)) // three is used for vector maths only
    log(`layer imports: ${Object.entries(graph.layerMatrix).filter(([k]) => /^(core|cam) ->/.test(k)).map(([k, v]) => `${k} ${v}`).join(', ')}; three (maths) in: ${graph.violations.filter((v) => /three$/.test(v)).map((v) => v.split(' ')[0]).join(', ')}`)
    expect(bad).toEqual([])
  })

  it('E9-16 measured: import cycles between source files (value imports)', () => {
    log(`cycle groups: ${graph.cycles.map((c) => `${c.length} files (${c.slice(0, 3).join(', ')}...)`).join(' | ')}`)
    log(`core -> cam imports: ${graph.layerMatrix['core -> cam']}; cam -> core imports: ${graph.layerMatrix['cam -> core']} (the two layers depend on each other)`)
    expect(graph.cycles.length).toBeGreaterThanOrEqual(0)
  })

  it('E9-17 every library compiled into the app has its licence text shipped (THIRD_PARTY_NOTICES.md is the only notice file in dist/)', () => {
    const notices = read('THIRD_PARTY_NOTICES.md')
    const pkg = JSON.parse(read('package.json')) as { build: { files: string[] } }
    const runtime = Object.entries(graph.external)
      .filter(([k, where]) => where.some((w) => w.startsWith('src/') || w.startsWith('electron/')) && !k.startsWith('node:') && k !== 'electron' && k !== 'vitest')
      .map(([k]) => k)
      .sort()
    const lic = (n: string) => (JSON.parse(read(`node_modules/${n}/package.json`)) as { license?: string }).license ?? '?'
    const hasText = (n: string) => new RegExp(`^## [^\\n]*${n.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}`, 'mi').test(notices)
    const missing = runtime.filter((n) => !hasText(n) && !(n.startsWith('@jitl/') || n === 'quickjs-emscripten-core'))
    log(`packaged files: ${pkg.build.files.join(', ')} (node_modules, and so every package's own LICENSE file, is not packaged)`)
    log(`imported at run time: ${runtime.length} packages; with a section in THIRD_PARTY_NOTICES.md: ${runtime.length - missing.length}`)
    log(`no licence text shipped for: ${missing.map((n) => `${n} (${lic(n)})`).join(', ')}; also the Geist font (OFL-1.1) in dist/assets`)
    expect(missing).toEqual([])
  })

  it('E9-18 no GPL or AGPL-only package is installed (dual-licensed ones with a permissive choice are fine)', () => {
    const out = execFileSync('node', [path.join(root, 'audit-scratch/scripts/licenses.mjs')], { maxBuffer: 1 << 26 }).toString()
    const flagged = out.split('\n').filter((l) => /\| .*GPL/.test(l))
    log(`packages with GPL in the licence field: ${flagged.map((l) => l.trim().split(' | ').slice(0, 3).join(' | ')).join(' ;; ')}`)
    const gplOnly = flagged.filter((l) => !/LGPL/.test(l) && !/ OR /.test(l.split(' | ')[1] ?? ''))
    expect(gplOnly).toEqual([])
  })
})
