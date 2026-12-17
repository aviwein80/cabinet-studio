/**
 * Area 2 — length fields and inch-mode text. The React fields cannot be mounted here (no DOM in the
 * suite), so E2-20..E2-23 model the exact commit code of the component named in each test (file:line in
 * the findings); E2-UI-01 (audit-scratch/ui/area2/leninput-drift.cjs) proves E2-20 in the built app.
 */
import { describe, expect, it } from 'vitest'
import { generateCarcass } from '../../../src/core/construction/carcass'
import { placeholderStock } from '../../../src/core/confirm'
import { cutListCsv } from '../../../src/core/cutlist'
import { BUILTIN_TEMPLATES, KITCHEN_PRESETS, defaultAppData } from '../../../src/core/defaults'
import { runJob } from '../../../src/core/pipeline'
import { fineLength, formatLength, parseLength } from '../../../src/core/units'
import type { CabinetInstance } from '../../../src/core/types'
import { job } from '../../../tests/helpers'
import { usBase } from '../../../tests/polish-2-jobs'

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T
const cab = (params: CabinetInstance['params'], id = 'c1', number = 'B1'): CabinetInstance => ({ id, number, name: 'Cab', templateId: null, qty: 1, params, overrides: {} })

/** src/components/LenInput.tsx:14-28: on blur/Enter it calls onChange(parse(text)) even when the text is the value it showed. */
function lenInputBlur(value: number, units: 'mm' | 'in', fine = false) {
  const shown = fine ? fineLength(value, units) : formatLength(value, units)
  return parseLength(shown, units) // what onChange receives when the user only tabs through
}
/** src/components/fields.tsx:80-85 (NumField): unchanged text is not committed. */
function numFieldBlur(value: number, units: 'mm' | 'in') {
  const shown = formatLength(value, units)
  const text = shown
  return text.trim() === shown ? value : parseLength(text, units)
}

describe('Area 2: showing a value again must not change the stored millimetres', () => {
  it('E2-19 NumField: tabbing through an untouched field keeps the stored value (inch shop)', () => {
    for (const v of [600, 37, 20.5, 13.5, 876.3, 17.5]) expect(numFieldBlur(v, 'in')).toBe(v)
  })
  it('E2-20 [A2-01] LenInput: tabbing through an untouched field keeps the stored value (inch shop)', () => {
    // hardware pattern hole at 37 mm, holder radius 17.5 mm, part 600 mm: each is rewritten to the nearest 1/16 in
    for (const v of [37, 17.5, 600, 20.5]) expect(lenInputBlur(v, 'in'), `${v} mm`).toBe(v)
  })
  it('E2-21 [A2-01] LenInput `fine` (L part corner radius): 6 mm stays 6 mm after a tab-through', () => {
    expect(lenInputBlur(6, 'in', true)).toBe(6) // actual 5.9944 (shown 0.236")
  })
  it('E2-22 [A2-02] hardware "Slide holes from the front" (LibraryEditDialog HolesField): leaving the field untouched keeps 165, 357', () => {
    // src/pages/LibraryEditDialog.tsx:192-206: onBlur parses the shown text and calls onChange with it, changed or not
    const value = [165, 357]
    const shown = value.map((v) => formatLength(v, 'in')).join(', ')
    const committed = shown.split(',').map((s) => parseLength(s.trim(), 'in'))
    expect(committed).toEqual(value) // actual [165.1, 357.1875]
  })
  it('E2-23 [A2-03] small machining values in a plain NumField read back as themselves in an inch shop', () => {
    // fields without `tool`/`metric`/`fine` show formatLength(): 1/16 in rounding of values that are fractions of a millimetre apart
    const cases: [string, number][] = [
      ['Library hardware "Hole diameter" 5 mm (LibraryEditDialog.tsx:108)', 5],
      ['Library hinge "Cup depth" 13.5 mm (LibraryEditDialog.tsx:115)', 13.5],
      ['Cabinet "Dado depth" 8 mm (CabinetEditor.tsx:291)', 8],
      ['Cabinet back "Clearance" 0.5 mm (CabinetEditor.tsx:321)', 0.5],
      ['Machine "Through depth" 0.3 mm (MachinePage.tsx:323)', 0.3],
      ['3D op "Tolerance" 0.01 mm (OpsPanel.tsx:673)', 0.01],
    ]
    const wrong = cases.filter(([, mm]) => Math.abs(parseLength(formatLength(mm, 'in'), 'in')! - mm) > 0.05).map(([n, mm]) => `${n} shows ${formatLength(mm, 'in')}`)
    expect(wrong).toEqual([])
  })
  it('E2-24 [A2-03] ArrowUp then ArrowDown on such a field returns to the value (fields.tsx:92-98)', () => {
    // n = parsed(text) ± 1/16 in: the step starts from the rounded text, not the stored value
    const value = 5
    const up = parseLength(formatLength(value, 'in'), 'in')! + 25.4 / 16
    const down = parseLength(formatLength(up, 'in'), 'in')! - 25.4 / 16
    expect(down).toBeCloseTo(value, 6) // actual 4.7625: a 5 mm hole becomes 3/16"
  })
})

describe('Area 2: no millimetre text for sizes and positions in an inch shop', () => {
  const inchData = () => {
    const d = defaultAppData()
    d.settings.units = 'in'
    return d
  }
  it('E2-25 construction warnings give sizes in inches (drawer base too shallow)', () => {
    const p = clone(BUILTIN_TEMPLATES.find((t) => t.id === 'tpl-base-drawers')!.params)
    p.depth = 300
    const w = generateCarcass(p, inchData().library, undefined, 'in').warnings.join(' | ')
    expect(w).toMatch(/Inside depth 11-1\/16"/)
    expect(w).not.toMatch(/\d mm/)
  })
  it('E2-26 [A2-07] export check, L part corner radius under the tool: the radius typed in inches is not reported in mm', () => {
    const d = inchData()
    const j = { ...job([cab(clone(KITCHEN_PRESETS.find((t) => t.id === 'tpl-us-pie-base-36')!.params))]), lCornerRadius: 3.175 }
    const issue = runJob(j, d).issues.find((i) => i.code === 'L_CORNER_RADIUS')
    expect(issue, 'L_CORNER_RADIUS raised').toBeTruthy()
    expect(issue!.message).not.toMatch(/radius [\d.]+ mm/) // actual: "the inside corner radius 3.175 mm is under ..."
  })
  it('E2-27 the label note for the same radius is in inches (Polish-2 fix holds)', () => {
    const d = inchData()
    const j = { ...job([cab(clone(KITCHEN_PRESETS.find((t) => t.id === 'tpl-us-pie-base-36')!.params))]), lCornerRadius: 12.7 }
    const notes = runJob(j, d).labels.flatMap((l) => l.notes).filter((n) => /Inside corner/.test(n))
    expect(notes.length).toBeGreaterThan(0)
    for (const n of notes) expect(n).toBe('Inside corner R1/2"')
  })
  it('E2-28 [A2-07] end panel placed wider than its board: the width is not reported in mm', () => {
    const p = clone(KITCHEN_PRESETS.find((t) => t.id === 'tpl-us-end-base')!.params)
    p.width = 25.4
    const w = generateCarcass(p, inchData().library, undefined, 'in').warnings.join(' | ')
    expect(w).toMatch(/end panel/i)
    expect(w).not.toMatch(/places it [\d.]+ mm wide/) // actual: "...but the room places it 25.4 mm wide."
  })
  it('E2-29 [A2-07] the 1-1/2" placeholder stock badge gives its sheet size in the shop unit (Library-1 item)', () => {
    const d = inchData()
    const m = d.library.materials.find((x) => x.id === 'mat-mdf38')!
    const text = placeholderStock(m, d.machine)!.value
    expect(text).not.toMatch(/2438\.4 x 1219\.2 mm/) // actual: "placeholder 38 mm, 2438.4 x 1219.2 mm sheet"
  })
  it('E2-30 [A2-08] the cut list CSV of an inch shop is in inches, or says its unit', () => {
    const d = inchData()
    const out = runJob(job([cab(usBase(36))]), d)
    const csv = cutListCsv(out.cutList)
    const head = csv.split('\r\n')[0]
    const side = csv.split('\r\n').find((l) => /Left side/.test(l))!
    // 34-1/2" x 24" side. Actual: "...,876.3,608.6,18,876.3,609.6,..." under headings "Cut L,Cut W,T" with no unit
    expect(/\b(mm|in|inch|inches)\b/i.test(head) || /34-1\/2|34\.5/.test(side), `${head} / ${side}`).toBe(true)
  })
  it('E2-31 the export check gives part and sheet sizes in inches (Polish-3 fix holds)', () => {
    const d = inchData()
    const p = usBase(36)
    p.height = 3700
    const msg = runJob(job([cab(p)]), d).issues.filter((i) => i.code === 'NOT_NESTED').map((i) => i.message).join(' ')
    expect(msg).toMatch(/"/)
    expect(msg).not.toMatch(/\d mm/)
  })
})
