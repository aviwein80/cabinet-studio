import { layoutOf } from '../../../../src/core/manualNest'
import { runJob } from '../../../../src/core/pipeline'
import type { AppData, Job, SavedNest } from '../../../../src/core/types'
import { cabinet, clone, defaultAppData, job, sampleJob, pieKitchenJob } from '../_jobs'
import { probe } from '../_probe'

const show = (name: string, j: Job, d: AppData, board: 'material' | 'sheet' = 'material') => {
  const p = probe(j, d, board)
  console.log(`\n== ${name}\n   threw=${p.threw} codes=${p.codes.join(',')} warn=${p.warnings.join(',')}\n   lint(${p.lint.length}): ${p.lint.slice(0, 3).join(' | ')}`)
  return p
}
const saved = (j: Job, d: AppData): SavedNest => ({ savedAt: '2026-11-01T10:00:00.000Z', sheets: layoutOf(runJob(j, d).nest) })
const withEdit = (j: Job, d: AppData, f: (s: SavedNest) => void) => { const s = saved(j, d); f(s); return { ...clone(j), nestEdit: s } }

const d0 = defaultAppData()
const j0 = sampleJob()
show('saved layout untouched', withEdit(j0, d0, () => {}), d0)
show('part moved off the sheet (x=-30)', withEdit(j0, d0, (s) => (s.sheets[1].placements[0].x = -30)), d0)
show('part moved past far edge', withEdit(j0, d0, (s) => (s.sheets[1].placements[0].x = 3600)), d0)
show('part moved onto another', withEdit(j0, d0, (s) => { const p = s.sheets[1].placements; p[1].x = p[0].x + 5; p[1].y = p[0].y + 5 }), d0)
show('part moved 3 mm from another', withEdit(j0, d0, (s) => { const p = s.sheets[1].placements; const a = p[0]; const sz = a.size!; p[1].x = a.x + (a.rotated ? sz[1] : sz[0]) + 3; p[1].y = a.y }), d0)
show('x = NaN', withEdit(j0, d0, (s) => (s.sheets[1].placements[0].x = NaN)), d0)
show('x = null (NaN after JSON)', withEdit(j0, d0, (s) => (s.sheets[1].placements[0].x = null as unknown as number)), d0)
show('same uid on two sheets', withEdit(j0, d0, (s) => s.sheets[2].placements.push({ ...s.sheets[1].placements[0] })), d0)
show('grain-locked part turned', withEdit(j0, d0, (s) => { for (const sh of s.sheets) for (const p of sh.placements) p.rotated = !p.rotated }), d0)
show('all parts flipped half turn', withEdit(j0, d0, (s) => { for (const sh of s.sheets) for (const p of sh.placements) p.flip = true }), d0)
show('inside flag forged', withEdit(j0, d0, (s) => { const p = s.sheets[1].placements; p[0].inside = p[1].uid }), d0)
show('saved sheet made longer than the board (5000)', withEdit(j0, d0, (s) => { s.sheets[1].sheetLength = 5000; s.sheets[1].placements[0].x = 4200 }), d0)
show('saved sheet 4200 long (table 3700?), part beyond board', withEdit(j0, d0, (s) => { s.sheets[1].sheetLength = 3700; s.sheets[1].placements[0].x = 3000 }), d0)
// board made smaller in the library after the layout was saved
{
  const j = withEdit(j0, d0, () => {})
  const d = defaultAppData()
  for (const m of d.library.materials) { m.sheetLength = 2440; m.sheetWidth = 1220 }
  show('library boards changed to 2440x1220 after the hand layout was saved', j, d)
  const auto = probe(j0, d)
  console.log('   (auto nest on the new board: codes', auto.codes, 'sheets', auto.out?.programs.length, ')')
}
// board thickness changed after the layout was saved
{
  const j = withEdit(j0, d0, () => {})
  const d = defaultAppData()
  d.library.materials.find((m) => m.code.startsWith('PB18'))!.thickness = 16
  show('carcass board 18 -> 16 after the hand layout was saved', j, d)
}
// part grew after the layout was saved
{
  const j = withEdit(j0, d0, () => {})
  j.cabinets[0].params.depth += 80
  const p = show('cabinet 80 mm deeper after the layout was saved', j, d0)
  console.log('   NEST_SIZE:', p.out?.issues.filter((i) => i.code === 'NEST_SIZE').map((i) => i.message))
  // layout saved before Polish-3 (no size)
  const j2 = withEdit(j0, d0, (s) => { for (const sh of s.sheets) for (const q of sh.placements) delete q.size })
  j2.cabinets[0].params.depth += 80
  const p2 = show('same, layout saved before Polish-3 (no size)', j2, d0)
  console.log('   NEST_SIZE:', p2.out?.issues.filter((i) => i.code === 'NEST_SIZE').length)
  const j3 = withEdit(j0, d0, () => {})
  j3.cabinets[0].params.depth -= 80
  const p3 = show('cabinet 80 mm shallower after the layout was saved', j3, d0)
  console.log('   NEST_SIZE:', p3.out?.issues.filter((i) => i.code === 'NEST_SIZE').map((i) => i.message.slice(0, 80)))
}
// nestAdditions feature off: is a saved layout ignored silently?
{
  const j = withEdit(j0, d0, (s) => (s.sheets[1].placements[0].x = -30))
  const d = defaultAppData(); d.settings.features = { ...(d.settings.features ?? {}), nestAdditions: false } as never
  show('nestAdditions off with a (bad) saved layout', j, d)
}
// L parts in manual layout turned/flipped
{
  const j = pieKitchenJob()
  show('pie kitchen all flipped', withEdit(j, d0, (s) => { for (const sh of s.sheets) for (const p of sh.placements) p.flip = true }), d0)
}
