/**
 * Audit Area 10: what the existing suite cannot notice, shown from the repository itself.
 * Uses audit-scratch/scripts/import-graph.mjs (read-only) for which source files any test reaches.
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { BUILTIN_TEMPLATES, KITCHEN_PRESETS } from '../../../src/core/defaults'
import { sampleJob } from '../../../src/core/sample'

const root = path.resolve(import.meta.dirname, '..', '..', '..')
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8')
const log = (m: string) => process.stdout.write(`  [area10] ${m}\n`)
const graph = JSON.parse(execFileSync('node', [path.join(root, 'audit-scratch/scripts/import-graph.mjs'), '--json'], { maxBuffer: 1 << 26 }).toString()) as {
  coverageByDir: Record<string, { files: number; loc: number; direct: number; reach: number; reachLoc: number }>
  uiReachable: string[]
  appElectronNotReachable: string[]
  coreNotDirect: string[]
  camNotReachable: string[]
}

describe('Area 10: test-suite gaps', () => {
  it('E10-12 a missing kitchen golden file fails the test (tests/mpr.test.ts writes it and passes instead)', () => {
    const src = read('tests/mpr.test.ts')
    const helper = src.slice(src.indexOf('function golden('), src.indexOf('function generate('))
    // the CAM goldens do it right: expect(fs.existsSync(file), 'missing golden ...').toBe(true)
    expect(/UPDATE \|\| !fs\.existsSync\(file\)/.test(helper), 'golden() creates a missing file and then compares the text with itself').toBe(false)
  })

  it('E10-13 the kitchen golden MPR files cover every kind of cabinet the app builds (drawers, tall, blind and pie-cut corners, fillers, end panels, US presets)', () => {
    // the jobs behind tests/golden/{single-base,single-base-saw,sink-hdrill,sample-kitchen}: see tests/mpr.test.ts
    const inGolden = new Set(['tpl-base-2door', 'tpl-sink-base', ...sampleJob().cabinets.map((c) => c.templateId!)])
    const all = [...new Map([...BUILTIN_TEMPLATES, ...KITCHEN_PRESETS].map((t) => [t.id, t])).values()]
    const missing = all.filter((t) => !inGolden.has(t.id))
    const feature = (p: (typeof all)[number]['params']) => [p.kind, p.corner?.type, p.panel?.type, (p.drawers?.count ?? 0) > 0 ? 'drawers' : ''].filter(Boolean).join('+')
    log(`golden kitchen jobs use ${inGolden.size} of ${all.length} templates: ${[...inGolden].join(', ')}`)
    log(`not in any golden MPR: ${missing.map((t) => `${t.id} (${feature(t.params)})`).join('; ')}`)
    const goldenFiles = ['single-base', 'single-base-saw', 'sink-hdrill', 'sample-kitchen'].flatMap((d) => fs.readdirSync(path.join(root, 'tests/golden', d)))
    log(`kitchen golden files: ${goldenFiles.length}, all metric PB18/HDF6; no L-part outline, no flip-side, no inch-shop job, no 38 mm stock`)
    expect(missing.map((t) => t.id)).toEqual([])
  })

  it('E10-14 the screens, the store and the desktop bridge are reached by at least one test', () => {
    const c = graph.coverageByDir
    const row = (d: string) => `${d}: ${c[d]?.reach ?? 0}/${c[d]?.files ?? 0} files, ${c[d] ? Math.round((100 * c[d].reachLoc) / c[d].loc) : 0}% of ${c[d]?.loc ?? 0} lines`
    log(['src/core', 'src/cam', 'src/app', 'src/pages', 'src/components', 'electron/main.ts', 'electron/pluginIo.ts', 'electron/aiKeys.ts'].map(row).join(' | '))
    log(`UI files any test imports: ${graph.uiReachable.join(', ')}`)
    const pkg = JSON.parse(read('package.json')) as { devDependencies: Record<string, string> }
    const uiTestLibs = Object.keys(pkg.devDependencies).filter((d) => /testing-library|jsdom|happy-dom|playwright|cypress|puppeteer/.test(d))
    log(`UI test libraries in package.json: ${uiTestLibs.length ? uiTestLibs.join(', ') : 'none'}; vitest environment: ${/environment: '(\w+)'/.exec(read('vitest.config.ts'))?.[1]}`)
    expect(c['src/pages'].reach, 'no file under src/pages is imported by any test').toBeGreaterThan(0)
    expect(c['src/app'].reach, 'no file under src/app (the store, the backend, the plugin host) is imported by any test').toBeGreaterThan(0)
  })

  it('E10-15 the performance guards include the cabinet pipeline (runJob, nesting, label placement, room)', () => {
    const perf = read('tests/perf.test.ts')
    const imports = [...perf.matchAll(/from '(@\/[^']+)'/g)].map((m) => m[1])
    log(`tests/perf.test.ts imports: ${imports.join(', ')}`)
    expect(imports.some((i) => /core\/(pipeline|nesting|machining|room|labels)/.test(i)), 'all 7 performance guards are custom-part CAM; none times runJob').toBe(true)
  })

  it('E10-16 the only skipped test: real woodWOP sample files are not in the repository, so the parser is never checked against a file the app did not write', () => {
    const dir = path.join(root, 'reference', 'samples')
    const n = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.mpr$/i.test(f)).length : 0
    const usedByTests = fs.readdirSync(path.join(root, 'tests')).some((f) => f.endsWith('.ts') && read(`tests/${f}`).includes('example-side-panel'))
    log(`reference/samples: ${n} .mpr files (the test is skipped); docs/research/example-side-panel.mpr (hand-written for the brief) is read by a test: ${usedByTests}`)
    expect(n).toBeGreaterThan(0)
  })
})
