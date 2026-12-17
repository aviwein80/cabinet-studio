/** Audit helper: geometric sanity checks on generated cabinet parts (read-only on product code). */
import { generateCarcass } from '../../../src/core/construction/carcass'
import { onPart } from '../../../src/core/lpart'
import type { CarcassParams, Library, Part } from '../../../src/core/types'

export interface Violation { part: string; rule: string; detail: string }

const inRectOrL = (part: Part, x: number, y: number) =>
  part.shape === 'L' ? onPart(part, { x, y }) : x >= -1e-6 && y >= -1e-6 && x <= part.length + 1e-6 && y <= part.width + 1e-6

/** Point-in-polygon for notched outlines. */
function inOutline(part: Part, x: number, y: number) {
  const poly = part.outline
  if (!poly) return inRectOrL(part, x, y)
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j]
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

export function checkParts(parts: Part[]): Violation[] {
  const v: Violation[] = []
  for (const p of parts) {
    for (const k of ['length', 'width', 'thickness'] as const) {
      if (!Number.isFinite(p[k]) || p[k] <= 0) v.push({ part: p.key, rule: 'SIZE', detail: `${k}=${p[k]}` })
    }
    const drills = p.ops.filter((o) => o.kind === 'drill')
    for (const o of p.ops) {
      if (o.kind === 'drill') {
        if (![o.x, o.y, o.diameter, o.depth].every(Number.isFinite)) v.push({ part: p.key, rule: 'NAN', detail: o.id })
        const r = o.diameter / 2
        // the whole hole on the part (4 compass points)
        for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r]]) {
          if (!inOutline(p, o.x + dx * 0.999, o.y + dy * 0.999)) {
            v.push({ part: p.key, rule: 'HOLE_OFF_PART', detail: `${o.purpose} ø${o.diameter} at ${o.x},${o.y} on ${p.length}x${p.width}` })
            break
          }
        }
        if (!o.through && o.depth >= p.thickness - 1e-6) v.push({ part: p.key, rule: 'BLIND_THROUGH', detail: `${o.purpose} depth ${o.depth} in ${p.thickness}` })
        if (!o.through && p.thickness - o.depth < 1.5) v.push({ part: p.key, rule: 'THIN_FLOOR', detail: `${o.purpose} depth ${o.depth} leaves ${(p.thickness - o.depth).toFixed(2)}` })
      } else if (o.kind === 'groove') {
        if (o.depth >= p.thickness - 1e-6) v.push({ part: p.key, rule: 'GROOVE_THROUGH', detail: `${o.purpose} depth ${o.depth} in ${p.thickness}` })
        if (o.x2 - o.x1 <= 0 || o.y2 - o.y1 <= 0) v.push({ part: p.key, rule: 'GROOVE_EMPTY', detail: o.id })
        if (o.x1 < -1e-6 || o.y1 < -1e-6 || o.x2 > p.length + 1e-6 || o.y2 > p.width + 1e-6) v.push({ part: p.key, rule: 'GROOVE_OFF_PART', detail: `${o.purpose} ${o.x1},${o.y1}-${o.x2},${o.y2}` })
        for (const d of drills) {
          if (d.kind !== 'drill') continue
          const r = d.diameter / 2
          if (d.x + r > o.x1 && d.x - r < o.x2 && d.y + r > o.y1 && d.y - r < o.y2) v.push({ part: p.key, rule: 'HOLE_IN_GROOVE', detail: `${d.purpose} ø${d.diameter} at ${d.x},${d.y} in ${o.purpose} ${o.x1},${o.y1}-${o.x2},${o.y2}` })
        }
      } else if (o.kind === 'hdrill') {
        if (o.z - o.diameter / 2 < 0.5 || o.z + o.diameter / 2 > p.thickness - 0.5) v.push({ part: p.key, rule: 'HDRILL_BREAKOUT', detail: `${o.purpose} ø${o.diameter} z${o.z} in ${p.thickness}` })
      }
    }
    for (let i = 0; i < drills.length; i++)
      for (let j = i + 1; j < drills.length; j++) {
        const a = drills[i], b = drills[j]
        if (a.kind !== 'drill' || b.kind !== 'drill') continue
        const d = Math.hypot(a.x - b.x, a.y - b.y)
        if (d < (a.diameter + b.diameter) / 2 - 1e-6) v.push({ part: p.key, rule: 'HOLES_OVERLAP', detail: `${a.purpose} ø${a.diameter}@${a.x},${a.y} vs ${b.purpose} ø${b.diameter}@${b.x},${b.y}` })
      }
  }
  return v
}

export function gen(p: CarcassParams, lib: Library, units: 'mm' | 'in' = 'mm') {
  const g = generateCarcass(p, lib, undefined, units)
  return { ...g, violations: checkParts(g.parts) }
}

export const byKey = (parts: Part[], key: string) => parts.find((p) => p.key === key)
export const summarize = (vs: Violation[]) => {
  const m = new Map<string, number>()
  for (const x of vs) m.set(`${x.part}:${x.rule}`, (m.get(`${x.part}:${x.rule}`) ?? 0) + 1)
  return [...m.entries()].map(([k, n]) => `${k}×${n}`).join(', ')
}
