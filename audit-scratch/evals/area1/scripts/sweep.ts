// Seeded sweep: realistic-range cabinets; report cases where the export check has NO error but the text lint finds a fault.
import { BUILTIN_TEMPLATES } from '../../../../src/core/defaults'
import type { CabinetInstance } from '../../../../src/core/types'
import { clone, defaultAppData, job } from '../_jobs'
import { probe } from '../_probe'

let seed = Number(process.argv[2] ?? 12345)
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0), seed / 2 ** 32)
const pick = <T>(a: T[]) => a[Math.floor(rnd() * a.length)]
const between = (a: number, b: number) => Math.round((a + rnd() * (b - a)) * 10) / 10
const N = Number(process.argv[3] ?? 150)
const tpls = BUILTIN_TEMPLATES
const seen = new Map<string, { n: number; ex: string }>()
let silent = 0, threw = 0, blocked = 0, clean = 0
for (let i = 0; i < N; i++) {
  const t = pick(tpls)
  const p = clone(t.params)
  const mods: string[] = [t.id]
  const set = (k: string, f: () => void) => { if (rnd() < 0.6) { f(); mods.push(k) } }
  if (!p.panel) {
    set('w', () => (p.width = p.corner ? between(600, 1100) : between(150, 1300)))
    set('h', () => (p.height = p.kind === 'wall' ? between(250, 1100) : p.kind === 'tall' ? between(1500, 2500) : between(550, 1000)))
    set('d', () => (p.depth = p.corner ? p.depth : p.kind === 'wall' ? between(200, 450) : between(280, 700)))
    set('tk', () => (p.toeKick = { ...p.toeKick, enabled: rnd() < 0.7, height: between(50, 230), setback: between(20, 150) }))
    set('sh', () => (p.shelves = { ...p.shelves, count: Math.floor(rnd() * 7) }))
    if (!p.corner) set('dr', () => (p.drawers = { ...p.drawers, count: Math.floor(rnd() * 6) }))
    if (!p.corner) set('doors', () => (p.doors = { ...p.doors, count: pick([0, 1, 2]) as 0 | 1 | 2 }))
    set('joinery', () => (p.joinery = pick(['screws', 'dowels', 'confirmat']) as typeof p.joinery))
    set('top', () => (p.top = pick(['rails', 'full'])))
    set('back', () => (p.back = { ...p.back, type: pick(['grooved', 'rabbeted', 'applied']) as typeof p.back.type }))
    set('bj', () => (p.bottomJoint = pick(['dado', 'butt']) as typeof p.bottomJoint))
  } else {
    set('w', () => (p.width = between(20, 300)))
    set('h', () => (p.height = between(300, 2400)))
  }
  const c: CabinetInstance = { id: `c${i}`, number: `X${i}`, name: t.name, templateId: t.id, qty: 1, params: p, overrides: {} }
  const d = defaultAppData()
  const r = probe(job([c], 'SW' + i), d)
  if (r.threw) { threw++; const k = 'THREW ' + r.threw.slice(0, 60); seen.set(k, { n: (seen.get(k)?.n ?? 0) + 1, ex: JSON.stringify({ mods, w: p.width, h: p.height, d: p.depth, tk: p.toeKick, sh: p.shelves.count, dr: p.drawers.count, doors: p.doors.count, j: p.joinery, top: p.top, back: p.back.type, bj: p.bottomJoint }) }); continue }
  if (r.codes.length) { blocked++; continue }
  if (!r.lint.length) { clean++; continue }
  silent++
  for (const v of r.lint) {
    const k = v.replace(/^[^:]+: /, '').replace(/P\d+/g, 'P#').replace(/-?\d+(\.\d+)?/g, 'N').slice(0, 110)
    const cur = seen.get(k)
    seen.set(k, { n: (cur?.n ?? 0) + 1, ex: cur?.ex ?? JSON.stringify({ mods, w: p.width, h: p.height, d: p.depth, tk: p.toeKick, sh: p.shelves.count, dr: p.drawers.count, doors: p.doors.count, j: p.joinery, top: p.top, back: p.back.type, bj: p.bottomJoint, warn: r.warnings, v }) })
  }
}
console.log({ N, clean, blocked, threw, silent })
for (const [k, v] of seen) console.log(`${v.n}x ${k}\n     e.g. ${v.ex}`)
