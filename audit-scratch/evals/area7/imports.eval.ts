/**
 * Area 7: bad imports. Library CSV / XLSX / JSON (`src/core/library/import.ts`), DXF (`src/cam/dxf.ts`)
 * and mesh files (`src/cam/mesh/read.ts`) with empty, damaged and absurd input.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { defaultAppData } from '../../../src/core/defaults'
import { importHardware, importLibraryBundle, importMaterials, importTemplates, importTools, rowsFromFile } from '../../../src/core/library/import'
import { mprFiles, runJob } from '../../../src/core/pipeline'
import { cabinet, clone, job } from '../../../tests/helpers'
import { importDxf } from '../../../src/cam/dxf'
import { parseObj, parseStl, readMeshFile } from '../../../src/cam/mesh/read'

const OUT = '/tmp/claude-0/s/474220892681/scratchpad/import-timings.txt'
const ex = (f: string) => readFileSync(new URL(`../../../examples/import/${f}`, import.meta.url), 'utf8')
const lib = () => defaultAppData().library
const safe = <T>(f: () => T): T | string => {
  try {
    return f()
  } catch (e) {
    return `threw: ${(e as Error).message}`
  }
}

describe('Area 7: library imports', () => {
  it('E7-30 the three example files import with no row errors', () => {
    const d = defaultAppData()
    const m = importMaterials(rowsFromFile('materials.csv', ex('materials.csv')), d.library.materials)
    const t = importTemplates(rowsFromFile('templates.csv', ex('templates.csv')), d.library.templates, d.library)
    const tl = importTools(rowsFromFile('tools.csv', ex('tools.csv')), d.machine.tools)
    expect([m.errors, t.errors, tl.errors]).toEqual([[], [], []])
    expect(m.added + m.updated).toBeGreaterThan(0)
    expect(t.added + t.updated).toBeGreaterThan(0)
    expect(tl.added + tl.updated).toBeGreaterThan(0)
  })

  it('E7-31 empty, header-only, wrong-header and binary files give row errors or a clear message, never a crash or a half-made record', () => {
    const cases: [string, string | Uint8Array][] = [
      ['empty.csv', ''],
      ['header-only.csv', 'code,name,thickness,sheetLength,sheetWidth\n'],
      ['wrong-headers.csv', 'foo,bar\n1,2\n3,4\n'],
      ['binary.csv', new Uint8Array([0, 255, 254, 1, 2, 3, 0, 0, 200, 13, 10, 7])],
      ['quotes.csv', 'code,name\n"unterminated,row\nnext,line\n'],
    ]
    for (const [name, data] of cases) {
      const rows = rowsFromFile(name, data)
      const m = importMaterials(rows, lib().materials)
      expect(m.added, name).toBe(0)
      expect(m.items.length, name).toBe(lib().materials.length)
      const tl = importTools(rows, defaultAppData().machine.tools)
      expect(tl.added, name).toBe(0)
    }
    // JSON that is not a list, damaged JSON, a spreadsheet that is not a spreadsheet
    expect(String(safe(() => rowsFromFile('x.json', '{"a":1}')))).toMatch(/expects an array/)
    expect(String(safe(() => rowsFromFile('x.json', '{"a":')))).toMatch(/^threw/)
    const garbageXlsx = safe(() => rowsFromFile('x.xlsx', new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])))
    expect(typeof garbageXlsx === 'string' || Array.isArray(garbageXlsx)).toBe(true)
  })

  it('E7-32 a JSON list holding things that are not rows (null, numbers, text) is turned away with row errors', () => {
    const rows = safe(() => rowsFromFile('x.json', '[null, 5, "text", {"code":"OK18","thickness":18,"sheetLength":2440,"sheetWidth":1220}]'))
    expect(Array.isArray(rows)).toBe(true)
    const r = safe(() => importMaterials(rows as never, lib().materials))
    expect(typeof r, String(r)).toBe('object')
  })

  it('E7-33 materials: a sheet with a negative or absurd size is refused', () => {
    const rows = rowsFromFile(
      'm.csv',
      ['code,name,thickness,sheetLength,sheetWidth', 'NEG,negative,18,-2440,-1220', 'HUGE,huge,18,1e9,1e9', 'THK,thick,5000,2440,1220', 'TINY,tiny,18,1,1'].join('\n'),
    )
    const r = importMaterials(rows, lib().materials)
    const got = r.items.filter((m) => ['NEG', 'HUGE', 'THK', 'TINY'].includes(m.code)).map((m) => `${m.code} ${m.thickness} x ${m.sheetLength} x ${m.sheetWidth}`)
    expect(got, `row errors: ${JSON.stringify(r.errors)}`).toEqual([])
  })

  it('E7-34 tools: a tool number that is negative or not whole, and a negative cutting depth, are refused', () => {
    const rows = rowsFromFile('t.csv', ['number,type,name,diameter,maxDepth', '-5,router,neg,12,40', '101.5,router,half,12,40', '300,router,negdepth,12,-40', '301,router,huge,5000,40'].join('\n'))
    const r = importTools(rows, [])
    expect(r.items.map((t) => `T${t.number} d${t.diameter} depth ${t.maxDepth}`), `row errors: ${JSON.stringify(r.errors)}`).toEqual([])
  })

  it('E7-35 templates: sizes outside what the cabinet editor allows (150-1500 wide, 200-2700 high, 0-8 shelves) are refused', () => {
    const d = defaultAppData()
    const rows = rowsFromFile(
      't.csv',
      ['name,kind,width,height,depth,shelves,doors', 'Neg,base,-600,870,560,1,1', 'Tiny,base,10,870,560,1,1', 'Sky,tall,600,10000000,560,1,1', 'Shelves,base,600,870,560,100000,1'].join('\n'),
    )
    const r = importTemplates(rows, d.library.templates, d.library)
    const got = r.items.filter((t) => ['Neg', 'Tiny', 'Sky', 'Shelves'].includes(t.name)).map((t) => `${t.name}: ${t.params.width} x ${t.params.height}, ${t.params.shelves.count} shelves`)
    expect(got, `row errors: ${JSON.stringify(r.errors)}`).toEqual([])
  })

  it('E7-39 the whole chain: a templates CSV with a typing slip (width -600, or 10) never ends as machine programs with 0 errors', () => {
    const d = defaultAppData()
    const rows = rowsFromFile('t.csv', ['name,kind,width,height,depth,shelves,doors', 'Slip minus,base,-600,870,560,1,2', 'Slip ten,base,10,870,560,1,2', 'Inches read as mm,base,36,34.5,24,1,2'].join('\n'))
    const r = importTemplates(rows, d.library.templates, d.library)
    d.library.templates = r.items
    const silent: string[] = []
    for (const name of ['Slip minus', 'Slip ten', 'Inches read as mm']) {
      const tpl = d.library.templates.find((t) => t.name === name)
      if (!tpl) continue // refused at import: fine
      const c = cabinet('tpl-base-2door')
      c.templateId = tpl.id
      c.params = clone(tpl.params)
      const j = job([c])
      try {
        const out = runJob(j, d)
        const errors = out.issues.filter((i) => i.severity === 'error').length
        const door = out.instances.find((i) => i.part.role === 'door')
        if (errors === 0) silent.push(`${name}: ${mprFiles(j, d, out).length} programs, 0 errors, ${out.warnings.length} warnings, door cut ${door?.cutLength} x ${door?.cutWidth}, parts ${out.instances.map((i) => `${i.part.name} ${i.cutLength}x${i.cutWidth}`).slice(0, 4).join('; ')}`)
      } catch {
        /* refusing to build is fine */
      }
    }
    expect(silent).toEqual([])
  })

  it('E7-36 a big price list: 20,000 hardware rows import in under 5 s (timings written to the scratchpad)', () => {
    const lines: string[] = []
    for (const n of [2000, 5000, 10000, 20000]) {
      const csv = 'code,name,category\n' + Array.from({ length: n }, (_, i) => `HW-${i},Item ${i},screw`).join('\n')
      const t0 = performance.now()
      const rows = rowsFromFile('h.csv', csv)
      const r = importHardware(rows, lib().hardware)
      const ms = performance.now() - t0
      lines.push(`${n} rows: ${ms.toFixed(0)} ms, ${r.added} added`)
      expect(r.added).toBe(n)
      if (n === 20000) expect(ms, lines.join(' | ')).toBeLessThan(5000)
    }
    writeFileSync(OUT, lines.join('\n') + '\n')
  })

  it('E7-37 library bundle: export and import again changes nothing; a damaged bundle is refused rather than merged', () => {
    const l = lib()
    const again = importLibraryBundle(JSON.stringify(l), l)
    // the bundle carries four lists (materials, edge bands, hardware, cabinet templates); the page keeps the rest as it was
    expect(again).toEqual({ materials: l.materials, edgebands: l.edgebands, hardware: l.hardware, templates: l.templates })
    expect(String(safe(() => importLibraryBundle('not json', l)))).toMatch(/^threw/)
    // entries that are not library rows
    const bad = safe(() => importLibraryBundle(JSON.stringify({ materials: [null, { name: 'no code or size' }, 7] }), l))
    const merged = typeof bad === 'string' ? null : bad
    const junk = merged ? merged.materials.filter((m) => !m || typeof m !== 'object' || !m.code || !(m.thickness > 0)) : []
    expect(junk.length, `junk rows now in the materials list: ${JSON.stringify(junk)}`).toBe(0)
  })

  it('E7-38 library bundle from another shop: a template keeps pointing at a board that exists after the merge', () => {
    const mine = lib()
    const theirs = JSON.parse(JSON.stringify(lib())) as typeof mine
    // same board code, but the other shop's file gave it a different internal id
    const board = theirs.materials.find((m) => m.code === 'PB18-WHT')!
    const oldId = board.id
    board.id = 'mat-their-white'
    for (const t of theirs.templates) if (t.params.carcassMaterialId === oldId) t.params.carcassMaterialId = 'mat-their-white'
    theirs.templates[0].name = 'Their base cabinet'
    const merged = importLibraryBundle(JSON.stringify(theirs), mine)
    const tpl = merged.templates.find((t) => t.name === 'Their base cabinet')!
    expect(merged.materials.some((m) => m.id === tpl.params.carcassMaterialId), `template board id "${tpl.params.carcassMaterialId}" is not in the merged library`).toBe(true)
  })
})

describe('Area 7: drawing and mesh imports', () => {
  it('E7-40 DXF: empty, garbage, cut-short and not-a-number files give an empty drawing or a clear message', () => {
    const good = ['0', 'SECTION', '2', 'ENTITIES', '0', 'LINE', '8', '0', '10', '0', '20', '0', '11', '100', '21', '0', '0', 'CIRCLE', '8', '0', '10', '50', '20', '50', '40', '10', '0', 'ENDSEC', '0', 'EOF'].join('\n')
    const ok = importDxf(good)
    expect(ok.entities.length).toBe(2)
    const cases: Record<string, string> = {
      empty: '',
      garbage: '\u0000\u0001binary\u00ff\n\n\n%PDF-1.4',
      'cut short': good.slice(0, 60),
      'no EOF': good.replace('0\nEOF', ''),
      'NaN coords': good.replace('100', 'abc').replace('50', 'NaN'),
      'huge coords': good.replace('100', '1e308'),
      'zero radius': good.replace('40\n10', '40\n0'),
      'negative radius': good.replace('40\n10', '40\n-10'),
    }
    for (const [name, text] of Object.entries(cases)) {
      const r = safe(() => importDxf(text))
      if (typeof r === 'string') continue // a clear refusal is fine
      for (const e of r.entities) expect(JSON.stringify(e), `${name}: entity with a not-a-number in it`).not.toMatch(/null|NaN/)
    }
  })

  it('E7-41 DXF: import time grows in step with the drawing: 5,000 separate lines take under 12 times as long as 1,000 (in step = 5 times)', () => {
    const lines: string[] = []
    let last = 0
    let at1000 = 0
    for (const [what, n] of [['lines', 500], ['lines', 1000], ['lines', 2000], ['circles', 5000], ['lines', 5000]] as const) {
      const body: string[] = ['0', 'SECTION', '2', 'ENTITIES']
      for (let i = 0; i < n; i++) {
        if (what === 'lines') body.push('0', 'LINE', '8', '0', '10', String(i * 3), '20', '0', '11', String(i * 3), '21', '50')
        else body.push('0', 'CIRCLE', '8', '0', '10', String(i * 20), '20', '0', '40', '5')
      }
      body.push('0', 'ENDSEC', '0', 'EOF')
      const t0 = performance.now()
      const r = importDxf(body.join('\n'))
      last = performance.now() - t0
      if (what === 'lines' && n === 1000) at1000 = last
      lines.push(`dxf ${n} ${what}: ${last.toFixed(0)} ms, ${r.entities.length} entities`)
      expect(r.entities.length).toBe(n)
    }
    writeFileSync(OUT, lines.join('\n') + '\n', { flag: 'a' })
    expect(last / at1000, lines.join(' | ')).toBeLessThan(12)
  })

  it('E7-42 mesh files: empty, cut-short, unknown-type and not-a-number files are refused with a message', async () => {
    const res: string[] = []
    const tryIt = async (name: string, f: () => unknown) => {
      try {
        const r = (await f()) as { corners: ArrayLike<number>; bad: number; triangles: number; warnings: string[] }
        const nan = Array.from(r.corners).some((v) => !Number.isFinite(v))
        res.push(`${name}: ${nan ? 'ACCEPTED with not-a-number corners' : r.bad > 0 ? `refused the bad facets (${r.bad} of ${r.triangles} skipped, ${r.corners.length / 9} kept; ${r.warnings.join(' / ').slice(0, 80)})` : 'ok'}`)
      } catch (e) {
        res.push(`${name}: refused (${(e as Error).message.slice(0, 60)})`)
      }
    }
    const header = new Uint8Array(84)
    new DataView(header.buffer).setUint32(80, 1000, true) // says 1000 triangles, has none
    await tryIt('empty stl', () => parseStl(new Uint8Array(0)))
    await tryIt('cut-short stl', () => parseStl(header))
    await tryIt('ascii stl, no facets', () => parseStl(new TextEncoder().encode('solid x\nendsolid x\n')))
    await tryIt('obj NaN', () => parseObj('v 0 0 0\nv NaN 1 0\nv 1 abc 0\nf 1 2 3\n'))
    await tryIt('obj face past the end', () => parseObj('v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 9\n'))
    await tryIt('unknown type', () => readMeshFile(new Uint8Array([1, 2, 3]), 'thing.xyz'))
    await tryIt('3mf garbage', () => readMeshFile(new Uint8Array([80, 75, 3, 4, 9, 9, 9, 9]), 'thing.3mf'))
    writeFileSync(OUT, res.join('\n') + '\n', { flag: 'a' })
    expect(res.filter((r) => /ACCEPTED/.test(r))).toEqual([])
    expect(res.filter((r) => /: ok$/.test(r)).map((r) => r.split(':')[0])).toEqual([])
  })
})
