/**
 * Independent safety lint of one MPR TEXT (audit only). It reads the text with the app's own parser
 * and re-derives every safety property from the text and the machine profile, NOT from the app's
 * in-memory program, so a writer or validator slip shows up here.
 */
import { field, parseMpr, type MprBlock } from '../../../src/core/mpr/parser'
import type { MachineProfile } from '../../../src/core/types'

export interface LintCtx {
  machine: MachineProfile
  sheetLength: number
  sheetWidth: number
  thickness: number
  edgeTrim?: number
}

export interface Lint {
  violations: string[]
  drills: { x: number; y: number; d: number; ti: number; through: boolean; mnm: string }[]
  pockets: { x1: number; y1: number; x2: number; y2: number; ti: number; tool: number; mnm: string }[]
  saws: { xa: number; ya: number; xe: number; ye: number; ti: number; nb: number; tool: number }[]
  cuts: { pts: { x: number; y: number }[]; za: number; tool: number; rk: string; area: number; mnm: string; partNo: number }[]
  order: string[]
}

const num = (b: MprBlock, k: string) => {
  const v = field(b, k)
  return v === undefined ? NaN : Number(v)
}

export function signedArea(pts: { x: number; y: number }[]) {
  let a = 0
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]
    const q = pts[(i + 1) % pts.length]
    a += p.x * q.y - q.x * p.y
  }
  return a / 2
}

export function pointInPoly(p: { x: number; y: number }, poly: { x: number; y: number }[]) {
  let c = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]
    const b = poly[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c
  }
  return c
}

export function distToPoly(p: { x: number; y: number }, poly: { x: number; y: number }[]) {
  let best = Infinity
  for (let i = 0; i < poly.length; i++) {
    const s = poly[i]
    const e = poly[(i + 1) % poly.length]
    const dx = e.x - s.x
    const dy = e.y - s.y
    const l2 = dx * dx + dy * dy
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - s.x) * dx + (p.y - s.y) * dy) / l2)) : 0
    best = Math.min(best, Math.hypot(p.x - s.x - t * dx, p.y - s.y - t * dy))
  }
  return best
}

function segDist(a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }, d: { x: number; y: number }) {
  const cross = (p: typeof a, q: typeof a, s: typeof a) => (q.x - p.x) * (s.y - p.y) - (q.y - p.y) * (s.x - p.x)
  const d1 = cross(a, b, c)
  const d2 = cross(a, b, d)
  const d3 = cross(c, d, a)
  const d4 = cross(c, d, b)
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0
  return Math.min(distToPoly(a, [c, d]), distToPoly(b, [c, d]), distToPoly(c, [a, b]), distToPoly(d, [a, b]))
}

export function polyGap(a: { x: number; y: number }[], b: { x: number; y: number }[]) {
  if (pointInPoly(a[0], b) || pointInPoly(b[0], a)) return -1
  let best = Infinity
  for (let i = 0; i < a.length; i++) for (let k = 0; k < b.length; k++) best = Math.min(best, segDist(a[i], a[(i + 1) % a.length], b[k], b[(k + 1) % b.length]))
  return best
}

export function lintMpr(text: string, ctx: LintCtx): Lint {
  const v: string[] = []
  const say = (s: string) => v.push(s)
  const { machine: m, sheetLength: L, sheetWidth: W, thickness: T } = ctx
  const p = parseMpr(text)
  if (!p.crlf || p.lfOnlyLines) say('line endings are not all CRLF')
  if (!p.endMarker) say('no "!" end marker')
  if (!/^[\x20-\x7e\r\n]*$/.test(text)) say('non-ASCII or control characters in the file')
  // every key="value" line must have balanced quotes (a stray quote breaks woodWOP's reader)
  for (const [i, ln] of text.split('\r\n').entries()) {
    const q = (ln.match(/"/g) ?? []).length
    if (q !== 0 && q !== 2) say(`line ${i + 1}: ${q} quote characters: ${ln.slice(0, 60)}`)
    if (/NaN|Infinity|undefined|null|\[object/.test(ln) && !/^(KM|MNM|CUSTOMER|ORDER|ARTICLE|INFO\d|MATERIAL|PARTID)=/.test(ln)) say(`line ${i + 1}: bad number text: ${ln.slice(0, 60)}`)
  }
  const types = p.blocks.map((b) => b.type)
  if (types[0] !== 'H') say('first block is not [H')
  if (types[1] !== '001') say('second block is not [001')
  const h = p.blocks[0]
  if (field(h, 'VERSION') !== '4.0 Alpha') say(`VERSION ${field(h, 'VERSION')}`)
  if (field(h, 'INCH') !== '0') say(`INCH=${field(h, 'INCH')} (must be 0: all numbers are mm)`)
  const hv = (k: string) => Number(field(h, k))
  if (Math.abs(hv('_BSX') - L) > 1e-6 || Math.abs(hv('_BSY') - W) > 1e-6 || Math.abs(hv('_BSZ') - T) > 1e-6) say(`_BSX/_BSY/_BSZ ${hv('_BSX')} x ${hv('_BSY')} x ${hv('_BSZ')} is not the board ${L} x ${W} x ${T}`)
  const vars = p.blocks[1]
  const vv = (k: string) => Number(field(vars, k))
  if (vv('L') !== L || vv('B') !== W || vv('D') !== T) say(`[001 L/B/D ${vv('L')}/${vv('B')}/${vv('D')} is not the board`)
  const wk = p.blocks.find((b) => b.type === '100')
  if (!wk) say('no <100 WerkStck')
  else if (field(wk, 'LA') !== 'L' || field(wk, 'BR') !== 'B' || field(wk, 'DI') !== 'D') say('<100 does not use L/B/D')

  const inSheet = (x: number, y: number) => Number.isFinite(x) && Number.isFinite(y) && x >= -1e-6 && y >= -1e-6 && x <= L + 1e-6 && y <= W + 1e-6
  const tools = m.tools
  const contours = new Map(p.blocks.filter((b) => b.type === 'contour').map((b) => [b.contour!, b]))
  const out: Lint = { violations: v, drills: [], pockets: [], saws: [], cuts: [], order: [] }
  const partNo = (b: MprBlock) => Number((field(b, 'MNM') ?? '').match(/^P(\d+)/)?.[1] ?? NaN)

  for (const b of p.blocks) {
    if (!/^\d+$/.test(b.type) || b.type === '001') continue
    out.order.push(b.type)
    const mnm = field(b, 'MNM') ?? ''
    if (b.type === '102') {
      const x = num(b, 'XA')
      const y = num(b, 'YA')
      const ti = num(b, 'TI')
      const bm = field(b, 'BM')
      const through = bm === 'LSL'
      if (bm !== 'LS' && bm !== 'LSL') say(`<102 BM=${bm}`)
      if (!inSheet(x, y)) say(`<102 ${mnm}: hole at ${x},${y} outside the sheet`)
      if (!(ti > 0) || !Number.isFinite(ti)) say(`<102 ${mnm}: depth TI=${field(b, 'TI')}`)
      if (!through && ti >= T - 1e-6) say(`<102 ${mnm}: blind hole ${ti} in ${T} mm board`)
      if (through && ti > T + m.spoilboardAllowance + 1e-6) say(`<102 ${mnm}: through hole ${ti} past the spoilboard allowance`)
      if (through && ti < T - 1e-6) say(`<102 ${mnm}: "through" hole ${ti} does not reach through ${T}`)
      let d = NaN
      if (field(b, 'TNO') !== undefined) {
        const t = tools.filter((tt) => tt.number === num(b, 'TNO'))
        if (t.length !== 1) say(`<102 ${mnm}: TNO ${field(b, 'TNO')} matches ${t.length} tools`)
        else {
          if (t[0].type !== 'drill-vertical') say(`<102 ${mnm}: TNO ${t[0].number} is a ${t[0].type}`)
          if (t[0].maxDepth + 1e-6 < ti) say(`<102 ${mnm}: TI ${ti} deeper than T${t[0].number} maxDepth ${t[0].maxDepth}`)
          d = t[0].diameter
        }
      } else {
        d = num(b, 'DU')
        if (!(d > 0)) say(`<102 ${mnm}: DU=${field(b, 'DU')}`)
        const t = tools.filter((tt) => tt.type === 'drill-vertical' && Math.abs(tt.diameter - d) < 1e-6 && tt.maxDepth + 1e-6 >= ti)
        if (!t.length) say(`<102 ${mnm}: no vertical drill D${d} reaching ${ti} in the tool table`)
      }
      if (field(b, 'AN') !== '1') say(`<102 AN=${field(b, 'AN')}`)
      out.drills.push({ x, y, d, ti, through, mnm })
    } else if (b.type === '103') {
      const z = num(b, 'ZA')
      if (!(z > 0 && z < T)) say(`<103 ${mnm}: ZA ${z} not inside the ${T} mm board`)
      if (!inSheet(num(b, 'XA'), num(b, 'YA'))) say(`<103 ${mnm}: outside the sheet`)
    } else if (b.type === '112') {
      const cx = num(b, 'XA')
      const cy = num(b, 'YA')
      const la = num(b, 'LA')
      const br = num(b, 'BR')
      const ti = num(b, 'TI')
      const tno = num(b, 'T_')
      if (!(la > 0) || !(br > 0)) say(`<112 ${mnm}: LA/BR ${la}/${br}`)
      if (!(ti > 0) || ti >= T - 1e-6) say(`<112 ${mnm}: depth ${ti} in ${T} mm board`)
      const t = tools.filter((tt) => tt.number === tno)
      if (t.length !== 1) say(`<112 ${mnm}: T_ ${tno} matches ${t.length} tools`)
      else {
        if (t[0].type !== 'router') say(`<112 ${mnm}: T${tno} is a ${t[0].type}`)
        if (t[0].diameter > Math.min(la, br) + 1e-6) say(`<112 ${mnm}: T${tno} D${t[0].diameter} wider than the ${Math.min(la, br)} pocket`)
        if (t[0].maxDepth + 1e-6 < ti) say(`<112 ${mnm}: deeper than T${tno} maxDepth`)
        if (Math.abs(num(b, 'RD') - t[0].diameter / 2) > 1e-6) say(`<112 ${mnm}: RD ${num(b, 'RD')} is not the tool radius`)
      }
      const r = { x1: cx - la / 2, y1: cy - br / 2, x2: cx + la / 2, y2: cy + br / 2 }
      if (!inSheet(r.x1, r.y1) || !inSheet(r.x2, r.y2)) say(`<112 ${mnm}: pocket outside the sheet`)
      out.pockets.push({ ...r, ti, tool: tno, mnm })
    } else if (b.type === '109') {
      const s = { xa: num(b, 'XA'), ya: num(b, 'YA'), xe: num(b, 'XE'), ye: num(b, 'YE'), ti: num(b, 'TI'), nb: num(b, 'NB'), tool: num(b, 'T_') }
      if (!inSheet(s.xa, s.ya) || !inSheet(s.xe, s.ye)) say(`<109 ${mnm}: outside the sheet`)
      if (!(s.ti > 0) || s.ti >= T - 1e-6) say(`<109 ${mnm}: depth ${s.ti}`)
      const t = tools.filter((tt) => tt.number === s.tool)
      if (t.length !== 1 || t[0].type !== 'saw') say(`<109 ${mnm}: T_ ${s.tool} is not one saw`)
      out.saws.push(s)
    } else if (b.type === '105') {
      const [n, e0] = (field(b, 'EA') ?? '').split(':').map(Number)
      const [n2, e1] = (field(b, 'EE') ?? '').split(':').map(Number)
      const c = contours.get(n)
      const tno = num(b, 'TNO')
      const za = num(b, 'ZA')
      if (!c || n !== n2) {
        say(`<105 ${mnm}: EA/EE ${field(b, 'EA')}/${field(b, 'EE')} has no contour`)
        continue
      }
      const els = c.elements!
      if (e0 !== 0 || e1 !== els.length - 1) say(`<105 ${mnm}: EA..EE ${e0}..${e1} does not span the ${els.length} elements`)
      els.forEach((el, i) => {
        if (el.index !== i) say(`contour ${n}: element index ${el.index} at position ${i}`)
        if (i === 0 ? el.kind !== 'KP' : el.kind !== 'KL' && el.kind !== 'KA') say(`contour ${n}: element ${i} kind ${el.kind}`)
      })
      const pts = els.map((el) => ({ x: Number(el.fields.find(([k]) => k === 'X')?.[1]), y: Number(el.fields.find(([k]) => k === 'Y')?.[1]) }))
      if (pts.some((q) => !inSheet(q.x, q.y))) say(`<105 ${mnm}: contour leaves the sheet`)
      const closed = Math.abs(pts[0].x - pts[pts.length - 1].x) < 1e-6 && Math.abs(pts[0].y - pts[pts.length - 1].y) < 1e-6
      if (!closed) say(`<105 ${mnm}: contour ${n} is not closed`)
      const ring = pts.slice(0, -1)
      const area = signedArea(ring)
      const t = tools.filter((tt) => tt.number === tno)
      if (t.length !== 1) say(`<105 ${mnm}: TNO ${tno} matches ${t.length} tools`)
      else {
        if (t[0].type !== 'router') say(`<105 ${mnm}: T${tno} is a ${t[0].type}`)
        if (tno !== m.cutoutToolNumber) say(`<105 ${mnm}: T${tno} is not the cut-out tool`)
        if (T - za > t[0].maxDepth + 1e-6) say(`<105 ${mnm}: cut ${T - za} deeper than T${tno} maxDepth ${t[0].maxDepth}`)
      }
      if (!Number.isFinite(za) || -za > m.spoilboardAllowance + 1e-6) say(`<105 ${mnm}: ZA ${za} past the spoilboard allowance ${m.spoilboardAllowance}`)
      const rk = field(b, 'RK') ?? ''
      // tool must be OUTSIDE the part: clockwise travel (area < 0) with the tool on the left, or CCW with it on the right
      if (!((area < 0 && rk === 'WRKL') || (area > 0 && rk === 'WRKR'))) say(`<105 ${mnm}: RK ${rk} with ${area < 0 ? 'clockwise' : 'counter-clockwise'} travel puts the tool INSIDE the part`)
      if (m.contour.direction === 'climb-cw' ? area > 0 : area < 0) say(`<105 ${mnm}: direction is not the machine's ${m.contour.direction}`)
      if (field(b, 'MDA') !== m.contour.approach) say(`<105 MDA ${field(b, 'MDA')}`)
      out.cuts.push({ pts: ring, za, tool: tno, rk, area: Math.abs(area), mnm, partNo: partNo(b) })
    } else if (b.type !== '100' && b.type !== '101') {
      say(`unexpected macro <${b.type}`)
    }
  }

  // every hole and pocket sits inside the cut-out of its own part (true outline, not a bounding box)
  const cutOf = new Map<number, { x: number; y: number }[]>()
  for (const c of out.cuts) if (/cut-out$/.test(c.mnm)) cutOf.set(c.partNo, c.pts)
  for (const d of out.drills) {
    const no = Number(d.mnm.match(/^P(\d+)/)?.[1])
    const poly = cutOf.get(no)
    if (!poly) say(`<102 ${d.mnm}: its part has no cut-out on this sheet`)
    else if (!pointInPoly(d, poly)) say(`<102 ${d.mnm}: hole centre ${d.x},${d.y} is outside its part's cut outline`)
    else if (distToPoly(d, poly) < d.d / 2 - 1e-6) say(`<102 ${d.mnm}: D${d.d} hole at ${d.x},${d.y} breaks out of its part's edge (centre ${distToPoly(d, poly).toFixed(3)} mm from it)`)
  }
  // cut-outs never overlap and leave the cut-out tool room
  const cutter = tools.find((t) => t.type === 'router' && t.number === m.cutoutToolNumber)
  const outs = out.cuts.filter((c) => /cut-out$/.test(c.mnm))
  for (let i = 0; i < outs.length; i++)
    for (let k = i + 1; k < outs.length; k++) {
      const ax = [Math.min(...outs[i].pts.map((q) => q.x)), Math.max(...outs[i].pts.map((q) => q.x)), Math.min(...outs[i].pts.map((q) => q.y)), Math.max(...outs[i].pts.map((q) => q.y))]
      const bx = [Math.min(...outs[k].pts.map((q) => q.x)), Math.max(...outs[k].pts.map((q) => q.x)), Math.min(...outs[k].pts.map((q) => q.y)), Math.max(...outs[k].pts.map((q) => q.y))]
      const need = cutter?.diameter ?? 0
      if (Math.max(bx[0] - ax[1], ax[0] - bx[1], bx[2] - ax[3], ax[2] - bx[3]) >= need) continue
      const g = polyGap(outs[i].pts, outs[k].pts)
      if (g < need - 1e-3) say(`cut-outs P${outs[i].partNo} and P${outs[k].partNo} are ${g.toFixed(3)} mm apart; the D${need} cut-out tool does not fit`)
    }
  // hold-down: every drill and pocket of a part comes before that part's cut-out
  const seq = p.blocks.filter((b) => ['102', '103', '109', '112', '105'].includes(b.type))
  const cutAt = new Map<number, number>()
  seq.forEach((b, i) => {
    if (b.type === '105' && /cut-out$/.test(field(b, 'MNM') ?? '') && !cutAt.has(partNo(b))) cutAt.set(partNo(b), i)
  })
  seq.forEach((b, i) => {
    if (b.type === '105') return
    const at = cutAt.get(partNo(b))
    if (at !== undefined && i > at) say(`<${b.type} ${field(b, 'MNM')}: machined AFTER its part is cut free`)
  })
  return out
}
