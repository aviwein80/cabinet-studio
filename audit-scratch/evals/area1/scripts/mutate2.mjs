// Mutation spot checks for audit area 1. Runs ONLY inside the throwaway copy.
import { readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

const ROOT = '/tmp/claude-0/s/474220892681/scratchpad/mut-area1'
if (!ROOT.includes('scratchpad/mut-area1')) throw new Error('refusing to run outside the copy')
const OUT = process.env.MUT_OUT
const TESTS = [
  'mpr', 'validator', 'cam-golden', 'nest-manual', 'polish-1', 'polish-2', 'polish-3', 'polish-4', 'construction', 'kitchen-2', 'kitchen-3', 'kitchen-3c',
  'job-1', 'library-1', 'hardware-patterns', 'nesting', 'nest-flip', 'nest-shared', 'nest-bridges', 'program-manager', 'program-read', 'cam-native', 'stage2-exit',
].map((t) => `tests/${t}.test.ts`)
if (process.env.MUT_TESTS) TESTS.splice(0, TESTS.length, ...process.env.MUT_TESTS.split(',').map((t) => `tests/${t}.test.ts`))

const W = 'src/core/mpr/writer.ts'
const M = 'src/core/machining.ts'
const V = 'src/core/validator.ts'
const P = 'src/core/pipeline.ts'
const voidAdd = (pre) => [pre + 'add(', pre + 'void ('] // turn one add(...) into a no-op

const MUTANTS = [
  // ---- writer
  ['W1', W, 'vertical drill: XA and YA swapped', "w.kv('XA', op.x)\n  w.kv('YA', op.y)\n  w.kv('BM', op.through", "w.kv('XA', op.y)\n  w.kv('YA', op.x)\n  w.kv('BM', op.through"],
  ['W2', W, 'vertical drill: through/blind mode swapped (LSL<->LS)', "op.through ? 'LSL' : 'LS'", "op.through ? 'LS' : 'LSL'"],
  ['W3', W, 'vertical drill: depth TI + 1 mm', "w.kv('TI', op.depth)\n  if (machine.drillAddressing === 'tool-number' && op.tool) w.kv('TNO', op.tool.number)\n  else w.kv('DU', drilledDiameter(op))\n  w.kv('AN', 1)", "w.kv('TI', op.depth + 1)\n  if (machine.drillAddressing === 'tool-number' && op.tool) w.kv('TNO', op.tool.number)\n  else w.kv('DU', drilledDiameter(op))\n  w.kv('AN', 1)"],
  ['W4', W, 'DU writes the hole diameter, not the matched drill (Polish-1 fix undone)', '>= 0.0005 ? op.tool.diameter : op.diameter', '>= 0.0005 ? op.diameter : op.diameter'],
  ['W5', W, 'cut-out radius compensation side swapped (WRKL<->WRKR)', "(cw ? 'WRKL' : 'WRKR')", "(cw ? 'WRKR' : 'WRKL')"],
  ['W6', W, 'cut-out ZA sign flipped (stops above the underside)', "w.kv('ZA', c.za)", "w.kv('ZA', -c.za)"],
  ['W7', W, 'header INCH="1"', "w.kv('INCH', 0)", "w.kv('INCH', 1)"],
  ['W8', W, '_BSX written from the sheet width', '_BSX=${f6(s.sheetLength)}', '_BSX=${f6(s.sheetWidth)}'],
  ['W9', W, 'cut-out tool number + 1', "w.kv('RI', 1)\n  w.kv('TNO', c.tool ? c.tool.number : 0)", "w.kv('RI', 1)\n  w.kv('TNO', c.tool ? c.tool.number + 1 : 0)"],
  ['W10', W, 'cut-out stops one element early (outline not closed)', 'c.points.length - 1}`)', 'c.points.length - 2}`)'],
  ['W11', W, 'pocket LA/BR swapped', "w.kv('LA', op.x2 - op.x1)\n  w.kv('BR', op.y2 - op.y1)", "w.kv('LA', op.y2 - op.y1)\n  w.kv('BR', op.x2 - op.x1)"],
  ['W12', W, 'line ends LF instead of CRLF', "w.out.join('\\r\\n') + '\\r\\n'", "w.out.join('\\n') + '\\n'"],
  ['W13', W, 'pocket depth TI + 1 mm', "w.kv('WI', 0)\n  w.kv('TI', op.depth)\n  w.kv('ZT', 0)", "w.kv('WI', 0)\n  w.kv('TI', op.depth + 1)\n  w.kv('ZT', 0)"],
  // ---- machining
  ['M1', M, 'through hole depth = thickness MINUS through depth', 'r3(T + machine.throughDepth) : op.depth', 'r3(T - machine.throughDepth) : op.depth'],
  ['M2', M, 'cut-out za = +throughDepth (not through)', 'za: -machine.throughDepth,', 'za: machine.throughDepth,'],
  ['M3', M, 'rotated placement mirrored', '{ x: r3(pl.x + (inst.cutWidth - y)), y: r3(pl.y + x) }', '{ x: r3(pl.x + y), y: r3(pl.y + x) }'],
  ['M4', M, 'half-turn placement: X not turned', 'const x = pl.flip ? inst.cutLength - x0 : x0', 'const x = pl.flip ? x0 : x0'],
  ['M5', M, 'findDrill ignores the tolerance (nearest drill of any diameter)', 'if (drillFits(machine, t.diameter, diameter) && (!best', 'if ((!best'],
  ['M6', M, 'findDrill ignores the drill reach (max depth)', "const reach = machine.tools.filter((t) => t.type === type && t.maxDepth + 1e-9 >= depth)", 'const reach = machine.tools.filter((t) => t.type === type)'],
  ['M7', M, 'cut-out direction reversed', 'if ((cw && area > 0) || (!cw && area < 0)) poly = [...poly].reverse()', 'if ((cw && area < 0) || (!cw && area > 0)) poly = [...poly].reverse()'],
  ['M8', M, 'open groove gets no run-out past the edge', 'const ext = tool ? tool.diameter / 2 + 1 : 0', 'const ext = 0'],
  ['M9', M, 'horizontal drill Z not measured from the top face', 'z: r3(T - op.z),', 'z: r3(op.z),'],
  ['M10', M, 'horizontal drilling written without a horizontal unit', 'if (machine.hasHorizontalDrillUnit) ops.push(...hdrills)', 'ops.push(...hdrills)'],
  ['M11', M, 'default drill tolerance 0.1 -> 0.5 mm', 'export const DRILL_TOLERANCE = 0.1', 'export const DRILL_TOLERANCE = 0.5'],
  ['M12', M, 'exact drill match loosened 0.01 -> 0.6 mm', 'const exact = reach.find((t) => Math.abs(t.diameter - diameter) < 0.01)', 'const exact = reach.find((t) => Math.abs(t.diameter - diameter) < 0.6)'],
  ['M13', M, 'custom-part machining reported as written with the switch off', 'written: !!opts.camOutput', 'written: true'],
  // ---- validator
  ['V1', V, 'OUT_OF_SHEET (part placement) removed', ...voidAdd("sh.sheetWidth - trim + EPS)\n        ")],
  ['V2', V, 'THICKNESS removed', ...voidAdd('if (Math.abs(inst.thickness - T) > EPS)\n        ')],
  ['V3', V, 'GRAIN removed', ...voidAdd('if (mat?.grain && !inst.canRotate && pl.rotated)\n        ')],
  ['V4', V, 'OVERLAP removed', ...voidAdd("if (close === 'overlap') ")],
  ['V5', V, 'SPACING removed', ...voidAdd("else if (close === 'close')\n          ")],
  ['V6', V, 'OP_OUTSIDE (hole) removed', ...voidAdd('if (!inSheet(op.x, op.y) || !inFootprint(op.partUid, op.x, op.y))\n            ')],
  ['V7', V, 'DEPTH (through hole past spoilboard) removed', ...voidAdd('if (op.through && op.depth > maxZ + EPS)\n            ')],
  ['V8', V, 'DEPTH (blind hole breaks through) removed', 'if (!op.through && op.depth >= T - EPS)', 'if (!op.through && op.depth >= T + 100)'],
  ['V9', V, 'THIN_FLOOR removed', 'else if (!op.through && T - op.depth < MIN_REMAINING_FLOOR)', 'else if (!op.through && T - op.depth < -100)'],
  ['V10', V, 'TOOL_MISSING (vertical drill) removed', "if (!op.tool)\n            add({ ...ref, severity: 'error', code: 'TOOL_MISSING', message: `${label}: no vertical drill", "if (!op.tool)\n            void ({ ...ref, severity: 'error', code: 'TOOL_MISSING', message: `${label}: no vertical drill"],
  ['V11', V, 'DRILL_TOLERANCE removed', 'if (!drillFits(machine, op.tool.diameter, op.diameter)) {', 'if (false) {'],
  ['V12', V, 'DEPTH_SPOILBOARD (cut-out) removed', 'if (below > machine.spoilboardAllowance + EPS)', 'if (false)'],
  ['V13', V, 'DEPTH (cut-out deeper than the tool reach) removed', 'if (op.tool && T + below > op.tool.maxDepth + EPS)', 'if (false)'],
  ['V14', V, 'DEPTH_SPOILBOARD (machine through depth) removed', 'if (machine.throughDepth > machine.spoilboardAllowance + EPS)', 'if (false)'],
  ['V15', V, 'OFF_TABLE removed', 'if (sh.sheetLength > model.table.length + EPS || sh.sheetWidth > model.table.width + EPS)', 'if (false)'],
  ['V16', V, 'DEPTH (groove cuts through) removed', "if (op.depth >= T - EPS)\n            add({ ...ref, severity: 'error', code: 'DEPTH', message: `${label}: groove depth", "if (false)\n            add({ ...ref, severity: 'error', code: 'DEPTH', message: `${label}: groove depth"],
  ['V17', V, 'OUT_OF_SHEET (cut-out outline leaves the sheet) removed', 'if (op.points.some((p) => !inSheet(p.x, p.y)))', 'if (false)'],
  ['V18', V, 'NOT_NESTED downgraded to a warning', "add({ severity: 'error', code: 'NOT_NESTED'", "add({ severity: 'warning', code: 'NOT_NESTED'"],
  ['V19', V, 'CAM_OUTPUT_OFF removed', 'if (!c.written && c.machiningOps > 0)', 'if (false)'],
  ['V20', V, 'NEST_SIZE removed', 'if (m.resized?.length) {', 'if (false) {'],
  ['V21', V, 'OP_HITS_NEIGHBOUR (groove run-out) removed', 'if (op.x1 < other.x + other.dx - EPS && op.x2 > other.x + EPS && op.y1 < other.y + other.dy - EPS && op.y2 > other.y + EPS)', 'if (false)'],
  ['V22', V, 'TOOL_MISSING (cut-out router not in table) removed', "if (!cutter)\n    add({ severity: 'error', code: 'TOOL_MISSING'", "if (false)\n    add({ severity: 'error', code: 'TOOL_MISSING'"],
  ['V23', V, 'OUT_OF_SHEET (groove outside the sheet) removed', 'if (!inSheet(op.x1, op.y1) || !inSheet(op.x2, op.y2))', 'if (false)'],
  // ---- pipeline
  ['P1', P, 'saved hand layout ignored', 'job.nestEdit && featuresOf(settings).nestAdditions', 'false'],
  ['P2', P, 'custom-part MPR output on regardless of the switch', 'camOutput: featuresOf(settings).camMprOutput,', 'camOutput: true,'],
  ['P3', P, '3D MPR output on regardless of the switch', 'cam3dOutput: featuresOf(settings).cam3dMprOutput,', 'cam3dOutput: true,'],
  ['P4', P, 'shared-line output on regardless of the switch', 'write: featuresOf(settings).nestSharedOutput }', 'write: true }'],
  ['P5', P, 'bridge output on regardless of the switch', 'write: featuresOf(settings).nestBridgeOutput }', 'write: true }'],
  ['P6', P, 'flip-side output on regardless of the switches', 'const write = featuresOf(settings).nestFlipOutput && featuresOf(settings).camMprOutput', 'const write = true'],
  ['P7', P, 'validator result thrown away', 'const issues = validateJob(programs, nest, expanded.instances, lib, machine, settings)', 'const issues = validateJob(programs, nest, expanded.instances, lib, machine, settings).filter(() => false)'],
]

const only = process.argv.slice(2)
const results = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {}
for (const [id, file, what, find, repl] of MUTANTS) {
  if (only.length && !only.includes(id)) continue
  if (!only.length && results[id]) continue
  const path = join(ROOT, file)
  const src = readFileSync(path, 'utf8')
  const n = src.split(find).length - 1
  if (n !== 1) {
    results[id] = { id, file, what, status: `not applied (${n} matches)` }
    writeFileSync(OUT, JSON.stringify(results, null, 1))
    console.log(id, 'NOT APPLIED', n)
    continue
  }
  const at = src.slice(0, src.indexOf(find)).split('\n').length
  writeFileSync(path, src.replace(find, () => repl))
  const rep = `/tmp/claude-0/s/474220892681/scratchpad/mut2-${id}.json`
  try {
    rmSync(rep, { force: true })
    spawnSync('npx', ['vitest', 'run', ...TESTS, '--bail=1', '--reporter=json', `--outputFile=${rep}`], { cwd: ROOT, encoding: 'utf8', timeout: 600000, env: { ...process.env, UPDATE_GOLDEN: '' } })
    let failed = []
    let total = 0
    let suiteErr = 0
    if (existsSync(rep)) {
      const j = JSON.parse(readFileSync(rep, 'utf8'))
      total = j.numTotalTests
      for (const f of j.testResults) {
        if (f.status === 'failed' && !f.assertionResults.some((a) => a.status === 'failed')) suiteErr++
        for (const a of f.assertionResults) if (a.status === 'failed') failed.push(`${f.name.split('/tests/')[1]} > ${a.title}`)
      }
    }
    const files = [...new Set(failed.map((f) => f.split(' > ')[0]))]
    results[id] = { id, file, line: at, what, status: failed.length || suiteErr ? 'killed' : 'survived', failedTests: failed.length, suiteErr, files, first: failed.slice(0, 2), total }
  } finally {
    writeFileSync(path, src)
  }
  writeFileSync(OUT, JSON.stringify(results, null, 1))
  console.log(id, results[id].status, results[id].failedTests, (results[id].files ?? []).join(','))
}
