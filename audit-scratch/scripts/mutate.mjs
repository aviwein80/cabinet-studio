// Audit Area 10 (mutation spot checks). Works ONLY on a throwaway copy of the repo given as argv[2]
// (never the real tree): applies one small change at a time, runs the cabinet-side test files with
// --bail, records killed/survived, and puts the file back.
// Run: node audit-scratch/scripts/mutate.mjs <scratch-copy-dir> [mutant ids...]
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const copy = path.resolve(process.argv[2] ?? '')
const real = path.resolve(import.meta.dirname, '..', '..')
if (!process.argv[2] || copy === real || !copy.includes('scratchpad')) throw new Error('give the scratch copy directory (not the real tree)')
const only = process.argv.slice(3)
// VERIFY=1: no --bail and a 120 s test timeout, so a kill is not a time-out on a busy machine; every failing test is listed
const VERIFY = process.env.VERIFY === '1'

const CORE = 'construction design kitchen-2 kitchen-3 kitchen-3c library-1 library-edit polish-1 polish-2 polish-3 polish-4 job-1 nesting nesting-shape nest-areas nest-bridges nest-flip nest-manual nest-shared validator mpr labels-import hardware-patterns shop-db confirm batch batch-assemblies batch-steps batch-wizards batch-machines program-manager stage2-exit spec-reader'
  .split(' ')
  .map((n) => `tests/${n}.test.ts`)

/** id, file, find (must occur exactly once), replace, what */
const MUTANTS = [
  ['M01', 'src/core/units.ts', 'let sixteenths = Math.round(abs * DENOM)', 'let sixteenths = Math.floor(abs * DENOM)', 'inch display rounds down instead of to the nearest 1/16'],
  ['M02', 'src/core/units.ts', "return mixed[1] === '-' ? -mag : mag", 'return mag', 'a negative mixed number loses its sign'],
  ['M03', 'src/core/units.ts', "const s = text.trim().replace(',', '.')", 'const s = text.trim()', 'comma decimals no longer parse'],
  ['M04', 'src/core/cutlist.ts', 'return premill - t', 'return premill + t', 'edgeband compensation adds the band instead of taking it off'],
  ['M05', 'src/core/cutlist.ts', 'const Wc = r3(part.width + dL1 + dL2)', 'const Wc = r3(part.width + dL1)', 'cut width ignores the band on edge L2'],
  ['M06', 'src/core/cutlist.ts', 'for (const h of g.hardware) hw.set(', 'if (copy === 0) for (const h of g.hardware) hw.set(', 'hardware not multiplied by the cabinet quantity'],
  ['M07', 'src/core/cutlist.ts', "k === 'L1' || k === 'L2' ? p.length : p.width) + overhangPerEdge", "k === 'L1' || k === 'L2' ? p.width : p.length) + overhangPerEdge", 'edgeband totals swap length and width'],
  ['M08', 'src/core/cutlist.ts', 'export const EDGEBAND_OVERHANG = 50', 'export const EDGEBAND_OVERHANG = 0', 'no trimming allowance in the edgeband total'],
  ['M09', 'src/core/cutlist.ts', "return /[\",;\\n]/.test(s) ? `\"${s.replace(/\"/g, '\"\"')}\"` : s", "return /[\",;\\n]/.test(s) ? `\"${s}\"` : s", 'cut-list CSV does not double a quote inside a quoted cell'],
  ['M10', 'src/core/cutlist.ts', "return { ...op, x: r3(op.x + dx), y: r3(op.y + dy) }", 'return { ...op, x: r3(op.x), y: r3(op.y + dy) }', 'vertical holes do not move with the cut-size compensation in X'],
  ['M11', 'src/core/quote.ts', 'const taxBase = round2(subtotal + markup + manual.taxable)', 'const taxBase = round2(subtotal + manual.taxable)', 'sales tax leaves the markup out'],
  ['M12', 'src/core/quote.ts', 'total: round2(subtotal + markup + manual.amount + tax)', 'total: round2(subtotal + markup + tax)', 'total leaves the hand-typed lines out'],
  ['M13', 'src/core/quote.ts', 'round2(sheets.length * price!)', 'round2(price!)', 'board charged for one sheet however many are used'],
  ['M14', 'src/core/quote.ts', 'round2(((counts[k] * minutes[k]) / 60) * rate)', 'round2(((counts[k] * minutes[k]) / 100) * rate)', 'labour hours = minutes / 100'],
  ['M15', 'src/core/quote.ts', 'const price = row?.price ?? null\n', 'const price = row?.price ?? 0\n', 'hardware with no price is $0 instead of "price not set"'],
  ['M16', 'src/core/nesting.ts', 'const usable = bin.length - 2 * opt.edgeTrim + s', 'const usable = bin.length - opt.edgeTrim + s', 'edge trim kept at one end of the sheet only'],
  ['M17', 'src/core/nesting.ts', 'const rotOk = (p: NestPart) => opt.allowRotation && p.canRotate', 'const rotOk = (_p: NestPart) => opt.allowRotation', 'grain-locked parts may be turned'],
  ['M18', 'src/core/nesting.ts', "        const f = mr.find(p.length + s, p.width + s, rotOk(p), heur)\n        if (!f) {", "        const f = mr.find(p.length, p.width + s, rotOk(p), heur)\n        if (!f) {", 'part spacing dropped along the sheet (non-global strategies)'],
  ['M19', 'src/core/room.ts', 'xs.push(o.x, o.x + o.w, o.x - fp.w, o.x + o.w - fp.w)', 'xs.push(o.x, o.x + o.w, o.x - fp.w)', 'no snap of right edge to right edge'],
  ['M20', 'src/core/room.ts', 'export const WALL_ELEVATION = 54 * 25.4', 'export const WALL_ELEVATION = 52 * 25.4', 'wall cabinets hang 2 in lower'],
  ['M21', 'src/core/construction/carcass.ts', 'const gridOrigin = tk + T / 2', 'const gridOrigin = tk + T', '32 mm grid starts half a board higher'],
  ['M22', 'src/core/construction/carcass.ts', 'addHw(HW.shelfPin, shelfCount * 4)', 'addHw(HW.shelfPin, shelfCount * 2)', 'two shelf pins a shelf in the BOM'],
  ['M23', 'src/core/construction/carcass.ts', 'const shelfDepth = r3(backFrontY - p.shelves.frontSetback - 2)', 'const shelfDepth = r3(backFrontY - p.shelves.frontSetback)', 'shelf has no 2 mm clearance to the back'],
  ['M24', 'src/core/construction/carcass.ts', "jp.b.hdrill([endX, y, jp.z], inward, 8, 30, 'dowel')", "jp.b.hdrill([endX, y, jp.z], inward, 8, 35, 'dowel')", 'dowel hole in the panel end 35 deep instead of 30'],
  ['M25', 'src/core/construction/carcass.ts', 'if (doorHeight <= 900) return 2', 'if (doorHeight <= 1000) return 2', 'two hinges up to a 1000 mm door'],
  ['M26', 'src/core/hardware/specs.ts', 'plateSetback: 37,', 'plateSetback: 35,', 'hinge plate 35 mm back instead of 37'],
  ['M27', 'src/core/hardware/specs.ts', "part: '563H4570B', minInside: 480, holesFromFront: [261, 453]", "part: '563H4570B', minInside: 480, holesFromFront: [261, 451]", '18 in TANDEM rear screw 2 mm forward'],
  ['M28', 'src/core/hardware/specs.ts', 'hookFromBottom: 11,', 'hookFromBottom: 12,', 'drawer-back hook bore 1 mm higher'],
  ['M29', 'src/core/hardware/specs.ts', 'const slide = fitting.length > 0 ? fitting[fitting.length - 1] : TANDEM[0]', 'const slide = fitting.length > 0 ? fitting[0] : TANDEM[0]', 'auto picks the shortest runner that fits, not the longest'],
  ['M30', 'src/core/labels/zpl.ts', 'N,N,N^FD${zText(l.partId)}^FS', 'N,N,N^FD${zText(l.partName)}^FS', 'barcode carries the part name, not the part id'],
  ['M31', 'src/core/normalize.ts', 'contour: { ...d.machine.contour, ...(m?.contour ?? {}) }', 'contour: { ...d.machine.contour }', 'saved contour (cut-out) settings are replaced by the defaults on every load'],
  ['M32', 'src/core/normalize.ts', 'cabinets: j.cabinets.map((c) => ({ ...c, params: withParams(c.params) })),', 'cabinets: j.cabinets,', 'old jobs keep cabinets without drawer settings'],
  ['M33', 'src/core/construction/carcass.ts', "side.drill([faceX, y, jp.z], 8, 12, 'dowel')", "side.drill([faceX, y, jp.z], 8, 21, 'dowel')", 'dowel hole 21 mm deep in an 18 mm side (through the board)'],
  ['M34', 'src/core/roomUndo.ts', "const CAB_FIELDS = ['placement', 'params', 'slidingDoor'] as const", "const CAB_FIELDS = ['placement', 'slidingDoor'] as const", 'room undo does not put back a width changed on the Room tab'],
]

const results = []
const outFile = path.join(real, 'audit-scratch', 'findings', process.env.VERIFY === '1' ? 'mutation-verify.jsonl' : 'mutation-raw.jsonl')
for (const [id, file, find, replace, what] of MUTANTS) {
  if (only.length && !only.includes(id)) continue
  const f = path.join(copy, file)
  const src = fs.readFileSync(f, 'utf8')
  const n = src.split(find).length - 1
  if (n !== 1) {
    const r = { id, file, what, result: `NOT APPLIED (pattern found ${n} times)` }
    results.push(r)
    fs.appendFileSync(outFile, JSON.stringify(r) + '\n')
    continue
  }
  const line = src.slice(0, src.indexOf(find)).split('\n').length
  fs.writeFileSync(f, src.replace(find, replace))
  const t0 = Date.now()
  let r
  try {
    const run = spawnSync('npx', ['vitest', 'run', ...(VERIFY ? ['--testTimeout', '120000'] : ['--bail', '1']), ...CORE], { cwd: copy, encoding: 'utf8', timeout: 600_000, env: { ...process.env, UPDATE_GOLDEN: '' } })
    const text = (run.stdout ?? '') + (run.stderr ?? '')
    const failed = /Tests\s+.*\bfailed\b|Test Files\s+.*\bfailed\b|FAIL /.test(text)
    const first = (text.match(/FAIL\s+(tests\/[\w.-]+)\s+>\s+([^\n]*)/) ?? [])
    const tests = (text.match(/Tests\s+([^\n]*)/) ?? [])[1] ?? ''
    const allFails = [...new Set([...text.matchAll(/FAIL\s+(tests\/[\w.-]+)\s+>\s+([^\n]*)/g)].map((m) => `${m[1].replace('tests/', '').replace('.test.ts', '')} > ${m[2].slice(0, 80)}`))]
    const timeouts = (text.match(/Test timed out/g) ?? []).length
    r = { id, file: `${file}:${line}`, what, ...(VERIFY ? { verify: true, failing: allFails.length, timeouts, fails: allFails.slice(0, 5) } : {}), result: run.error ? `ERROR ${run.error.message}` : failed ? 'killed' : 'SURVIVED', firstFailure: first[1] ? `${first[1]} > ${first[2].slice(0, 110)}` : '', tests: tests.trim(), seconds: Math.round((Date.now() - t0) / 1000) }
  } finally {
    fs.writeFileSync(f, src)
  }
  results.push(r)
  fs.appendFileSync(outFile, JSON.stringify(r) + '\n')
  console.log(JSON.stringify(r))
}
console.log(`\n${results.filter((r) => r.result === 'killed').length} killed, ${results.filter((r) => r.result === 'SURVIVED').length} survived, ${results.filter((r) => !['killed', 'SURVIVED'].includes(r.result)).length} other`)
