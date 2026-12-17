// Audit Area 10 (read-only): what the test files assert. Counts tests, tests with no expect(), and weak-only tests.
// Run: node audit-scratch/scripts/test-stats.mjs
import fs from 'node:fs'
import path from 'node:path'
const root = path.resolve(import.meta.dirname, '..', '..')
const dir = path.join(root, 'tests')
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.test.ts'))
const WEAK = /\.(toBeDefined|toBeTruthy|toBeFalsy|not\.toThrow|toBeGreaterThan\(0\)|not\.toBeNull|not\.toBeUndefined|toBeInstanceOf)\b|\.not\.toThrow\(/
let total = 0, noExpect = [], weakOnly = [], groups = { core: 0, cam: 0, other: 0 }, exp = { core: 0, cam: 0, other: 0 }
const coreNames = /^(construction|design|kitchen|library|polish|job-1|nesting|nest-|validator|mpr|labels-import|hardware-patterns|shop-db|confirm|batch|program-manager|stage2-exit|spec-reader|ai-providers|program-read)/
const weakKinds = {}
for (const f of files) {
  const src = fs.readFileSync(path.join(dir, f), 'utf8')
  // split into it(...) blocks by finding "it(" / "it.each" / "it.skipIf" at line starts
  const re = /^[ \t]*(?:it|test)(?:\.(?:each|skipIf|runIf|concurrent)\([^\n]*?\))?\(\s*(['"`])((?:\\.|(?!\1).)*)\1/gm
  const starts = [...src.matchAll(re)].map((m) => ({ i: m.index, name: m[2] }))
  const g = coreNames.test(f) ? 'core' : f.startsWith('cam-') || f === 'perf.test.ts' || f === 'plugins.test.ts' || f === 'script-posts.test.ts' ? 'cam' : 'other'
  starts.forEach((s, k) => {
    const body = src.slice(s.i, k + 1 < starts.length ? starts[k + 1].i : src.length)
    total++
    groups[g]++
    const expects = body.match(/expect\(/g) ?? []
    exp[g] += expects.length
    // helper calls that assert inside (golden(), check...(), assert...()) count as an assertion
    const helper = /\b(golden|assert\w*|check\w*|expect\w+|same\w*|verify\w*|compare\w*)\(/.test(body.replace(/expect\(/g, ''))
    if (!expects.length && !helper) noExpect.push(`${f}: ${s.name.slice(0, 90)}`)
    else if (expects.length) {
      const lines = body.split('\n').filter((l) => l.includes('expect('))
      if (lines.every((l) => WEAK.test(l))) weakOnly.push(`${f}: ${s.name.slice(0, 90)}`)
    }
    for (const m of body.matchAll(/\.(toBeDefined|toBeTruthy|toBeFalsy|toBeGreaterThan\(0\)|toMatchSnapshot|toMatchInlineSnapshot|toBeCloseTo|toBe|toEqual|toContain|toMatch|toHaveLength|toThrow|toBeLessThan|toBeGreaterThan|toBeLessThanOrEqual|toBeGreaterThanOrEqual|toStrictEqual|toBeNull|toBeUndefined)\b/g)) weakKinds[m[1]] = (weakKinds[m[1]] ?? 0) + 1
  })
}
console.log(`test files ${files.length}, tests found by the regex ${total} (vitest reports 1255)`)
console.log('by area (tests / expects):', Object.fromEntries(Object.keys(groups).map((k) => [k, `${groups[k]} / ${exp[k]}`])))
console.log('matcher use:', Object.entries(weakKinds).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', '))
console.log(`\ntests with no expect() and no asserting helper (${noExpect.length}):`); for (const t of noExpect) console.log('  ' + t)
console.log(`\ntests whose every expect is weak (defined / truthy / >0 / not.toThrow) (${weakOnly.length}):`); for (const t of weakOnly) console.log('  ' + t)
