/** Area 5: labels PDF (100 x 70 / 100 x 80), ZPL and sheet maps: generation, counts, layout measured. */
import fs from 'node:fs'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { defaultAppData } from '../../../src/core/defaults'
import { labelsPdf, sheetMapPdf } from '../../../src/core/labels/pdf'
import { labelsZpl } from '../../../src/core/labels/zpl'
import { buildFiles } from '../../../src/core/output'
import { runJob } from '../../../src/core/pipeline'
import { cabinet, job } from '../../../tests/helpers'
import { realJobs, type Case } from './_jobs'
import { resetSpy as installSpy, spy, type TextBox } from './_pdfspy'

vi.mock('jspdf', async (original) => (await import('./_pdfspy')).spyModule(original as never))

const pageCount = (pdf: Uint8Array) => (new TextDecoder('latin1').decode(pdf).match(/\/Type \/Page\b/g) ?? []).length
const OUT = '/tmp/claude-0/s/474220892681/scratchpad'

let cases: Case[] = []
beforeAll(() => {
  cases = realJobs()
})

/** Layout faults on the part-label pages of a labels PDF drawn while the spy was on. */
function labelFaults(W: number, H: number) {
  const faults: string[] = []
  const pages = new Map<number, TextBox[]>()
  for (const t of spy.texts) pages.set(t.page, [...(pages.get(t.page) ?? []), t])
  for (const [page, texts] of pages) {
    const header = texts.some((t) => t.text.startsWith('SHEET '))
    const id = texts.find((t) => t.text.startsWith('#'))?.text ?? `page ${page}`
    for (const t of texts) {
      if (t.x1 < -0.05 || t.x2 > W + 0.05 || t.y1 < -0.5 || t.y2 > H + 0.05) faults.push(`${id}: "${t.text}" runs off the label (x ${t.x1.toFixed(1)}..${t.x2.toFixed(1)}, y ${t.y1.toFixed(1)}..${t.y2.toFixed(1)})`)
    }
    for (let a = 0; a < texts.length; a++)
      for (let b = a + 1; b < texts.length; b++) {
        const p = texts[a]
        const q = texts[b]
        const ox = Math.min(p.x2, q.x2) - Math.max(p.x1, q.x1)
        const oy = Math.min(p.y2, q.y2) - Math.max(p.y1, q.y1)
        // the part's length is printed inside its own drawing and "GRAIN" under it on purpose
        const inDrawing = (t: TextBox) => t.x1 >= 62 && t.y1 >= 12 && t.y2 <= 36
        if (inDrawing(p) && inDrawing(q)) continue
        if (ox > 0.3 && oy > 0.3) faults.push(`${id}: "${p.text}" overlaps "${q.text}" by ${ox.toFixed(1)} x ${oy.toFixed(1)} mm`)
      }
    if (header) continue
    // the barcode: black bars drawn at y = H - 20, 11 mm high; no text may sit on it
    const bars = spy.rects.filter((r) => r.page === page && Math.abs(r.y1 - (H - 20)) < 1e-6 && Math.abs(r.y2 - r.y1 - 11) < 1e-6)
    if (bars.length) {
      const bx1 = Math.min(...bars.map((r) => r.x1))
      const bx2 = Math.max(...bars.map((r) => r.x2))
      for (const t of texts) if (Math.min(t.x2, bx2) - Math.max(t.x1, bx1) > 0.3 && Math.min(t.y2, H - 9) - Math.max(t.y1, H - 20) > 0.3) faults.push(`${id}: "${t.text}" is printed over the barcode`)
      if (bx2 > W) faults.push(`${id}: barcode runs off the label`)
    }
    // the left column must stay clear of the part drawing and mini sheet (x >= 62, y 13..49)
    for (const t of texts) if (t.x1 < 60 && t.x2 > 62 + 0.3 && t.y2 > 13 && t.y1 < 49) faults.push(`${id}: "${t.text}" runs into the part drawing / sheet (to x ${t.x2.toFixed(1)})`)
  }
  return faults
}

describe('Area 5: labels PDF', () => {
  it('E5-40 one page per part plus one header page per sheet; deterministic bytes; both label sizes (real jobs)', () => {
    for (const c of cases)
      for (const size of ['100x70', '100x80'] as const) {
        const d = { ...c.data, settings: { ...c.data.settings, labels: { ...c.data.settings.labels, size } } }
        const out = runJob(c.job, d)
        const a = labelsPdf(out, size, d.settings.units, c.job.updatedAt)
        const b = labelsPdf(out, size, d.settings.units, c.job.updatedAt)
        expect(pageCount(a), `${c.name} ${size}`).toBe(out.labels.length + out.programs.length)
        expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true)
        expect(out.labels.length).toBe(out.instances.length)
        expect(new Set(out.labels.map((l) => l.partId)).size).toBe(out.labels.length)
        const box = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(new TextDecoder('latin1').decode(a))!
        expect(Number(box[1]) * (25.4 / 72)).toBeCloseTo(100, 1)
        expect(Number(box[2]) * (25.4 / 72)).toBeCloseTo(size === '100x80' ? 80 : 70, 1)
      }
  })

  it('E5-41 real jobs: no label text overlaps other text, the barcode or the part drawing, and nothing runs off a 100 x 70 label', () => {
    const all: string[] = []
    for (const c of cases) {
      installSpy()
      labelsPdf(c.out, '100x70', c.data.settings.units, c.job.updatedAt)
      const f = labelFaults(100, 70)
      all.push(...f.map((x) => `${c.name}: ${x}`))
    }
    fs.writeFileSync(`${OUT}/label-faults-real.txt`, all.join('\n'))
    expect(all.slice(0, 12)).toEqual([])
  })

  it('E5-42 long but ordinary names (job, customer, cabinet, part, material, band codes) still fit a 100 x 70 label', () => {
    const d = defaultAppData()
    d.settings.units = 'in'
    d.library.materials[0].code = 'MEL-WHT-3/4-PREMIUM'
    d.library.materials[0].name = 'Melamine particleboard white, premium grade'
    d.library.edgebands[0].code = 'EB-WHITE-ABS-1.0x22'
    const c = cabinet('tpl-base-2door')
    c.name = 'WWWWWWWW Base cabinet two doors WWWWWWWW'
    c.number = 'B12'
    const j = { ...job([c], 'J2026-KITCHEN-0042'), name: 'WWWW MMMM Weinreb residence kitchen WWWW', customer: 'MMMMMMMM Weinreb & Sons Ltd MMMM' }
    const out = runJob(j, d)
    installSpy()
    labelsPdf(out, '100x70', 'in', j.updatedAt)
    const f = labelFaults(100, 70)
    fs.writeFileSync(`${OUT}/label-faults-long.txt`, f.join('\n'))
    expect([...new Set(f.map((x) => x.replace(/^#\d+: /, '')))].slice(0, 10)).toEqual([])
  })

  it('E5-43 filler label footer (known item): scribe + "does not fit" notes stay on the label, clear of the part id and barcode', () => {
    const c = cases.find((x) => x.name.startsWith('Brooks'))!
    installSpy()
    labelsPdf(c.out, '100x70', 'in', c.job.updatedAt)
    const fillers = c.out.labels.filter((l) => l.partName.startsWith('Filler') && l.notes.length >= 2)
    expect(fillers.length).toBeGreaterThan(0)
    const faults = labelFaults(100, 70).filter((x) => /Scribe|does not fit|trim to the wall/.test(x))
    expect(faults).toEqual([])
    // the whole note text is printed (not cut short)
    for (const l of fillers) {
      const printed = spy.texts.filter((t) => /Scribe|Label does not fit|trim to the wall|apply to back face/.test(t.text)).map((t) => t.text).join(' ')
      expect(printed).toContain('apply to back face')
      expect(printed).toContain('trim to the wall')
      expect(l.notes.join(' | ').length).toBeGreaterThan(60)
    }
  })

  it('E5-44 a job number with a character outside ASCII (accent, Hebrew, non-breaking space) does not stop the labels PDF', () => {
    const d = defaultAppData()
    const failed: string[] = []
    for (const number of ['J 10/42', 'Küche-7', 'מטבח-12', 'J1042\u00a0A', 'J1042–A', 'Nº 12']) {
      const j = { ...job([cabinet('tpl-base-2door')], number), customer: 'Weinreb', name: 'Kitchen' }
      const out = runJob(j, d)
      try {
        // the Output tab builds every file in one go: one failure stops the MPR files too
        buildFiles(['mpr', 'labels-pdf', 'sheetmap-pdf', 'labels-zpl', 'cutlist-csv', 'bom-csv'], j, d, out)
      } catch (e) {
        failed.push(`${JSON.stringify(number)}: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
    expect(failed).toEqual([])
  })

  it('E5-45 customer and job names print readable on the label: accents do, Hebrew must too (text read back from the PDF)', async () => {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
    const read = async (customer: string, name: string) => {
      const d = defaultAppData()
      const j = { ...job([cabinet('tpl-base-2door')], 'J1'), customer, name }
      const out = runJob(j, d)
      const bytes = labelsPdf(out, '100x70', 'mm', j.updatedAt)
      const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: false, disableFontFace: true }).promise
      const page = await doc.getPage(2)
      const tc = await page.getTextContent()
      return tc.items.map((i) => ('str' in i ? i.str : '')).join(' ')
    }
    expect(await read('Müller & Söhne', 'Cuisine été')).toContain('Müller & Söhne')
    const he = await read('וינרב', 'מטבח')
    expect(he.includes('וינרב') || he.includes('ברניו'), `label text read back: ${JSON.stringify(he.slice(0, 80))}`).toBe(true)
  })

  it('E5-46 sheet map PDF: one page per sheet; the legend lists every part on the sheet (real jobs)', () => {
    for (const c of cases) {
      installSpy()
      const pdf = sheetMapPdf(c.job, c.out, c.data.library, c.data.settings.units)
      expect(pageCount(pdf), c.name).toBe(c.out.programs.length)
      for (const prog of c.out.programs) {
        const page = c.out.programs.indexOf(prog) + 1
        const legendRows = spy.texts.filter((t) => t.page === page && t.x1 >= 219.9 && t.x1 < 220.1 && /^\d+$/.test(t.text)).length
        expect(legendRows, `${c.name} sheet ${prog.sheet.index}: ${prog.sheet.placements.length} parts, ${legendRows} in the legend`).toBe(prog.sheet.placements.length)
      }
    }
  })

  it('E5-48 plural (known item "1 errors"): a sheet with one part does not print "1 parts" on its header label or sheet map', () => {
    const c = cases.find((x) => x.name.startsWith('Hartley'))!
    expect(c.out.programs.some((p) => p.sheet.placements.length === 1)).toBe(true)
    installSpy()
    labelsPdf(c.out, '100x70', 'in', c.job.updatedAt)
    sheetMapPdf(c.job, c.out, c.data.library, 'in')
    const bad = [...new Set(spy.texts.filter((t) => /(^|\s)1 parts\b/.test(t.text)).map((t) => t.text.replace(/.*?(\b1 parts\b).*/, '$1')))]
    expect(bad).toEqual([])
  })

  it('E5-47 empty job: every output builder runs and says so (no crash, no bogus file)', () => {
    const d = defaultAppData()
    const j = job([])
    const out = runJob(j, d)
    const files = buildFiles(['mpr', 'labels-pdf', 'sheetmap-pdf', 'labels-zpl', 'cutlist-csv', 'bom-csv', 'areas-csv', 'quote-pdf'], j, d, out)
    expect(files.filter((f) => f.name.endsWith('.mpr')).length).toBe(0)
    for (const f of files) expect(f.data.length, f.name).toBeGreaterThan(0)
    expect(pageCount(files.find((f) => f.name.endsWith('sheet-maps.pdf'))!.data as Uint8Array)).toBe(1)
  })
})

describe('Area 5: ZPL', () => {
  it('E5-50 one ^XA..^XZ per part, ASCII only, no stray ^ or ~ in field data, barcode = part id (real jobs)', () => {
    for (const c of cases) {
      const z = labelsZpl(c.out, '100x70', c.data.settings.units)
      const blocks = z.split('^XZ').filter((b) => b.trim())
      expect(blocks.length, c.name).toBe(c.out.labels.length)
      expect(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(z)).toBe(true)
      blocks.forEach((b, k) => {
        expect(b.trim().startsWith('^XA')).toBe(true)
        const l = c.out.labels[k]
        expect(b).toContain(`^BCN,88,N,N,N^FD${l.partId}^FS`)
        expect(b).toContain(`^PW800`)
        expect(b).toContain(`^LL560`)
        // every field closes
        expect((b.match(/\^FD/g) ?? []).length).toBe((b.match(/\^FS/g) ?? []).length - (b.match(/\^GB[^\r\n]*\^FS/g) ?? []).length)
        for (const m of b.matchAll(/\^FD([^\r\n]*?)\^FS/g)) expect(/[\^~]/.test(m[1]), m[1]).toBe(false)
      })
    }
  })

  it('E5-51 hostile text (^XA, ~JR, newlines, non-ASCII) cannot inject ZPL commands', () => {
    const d = defaultAppData()
    const c = cabinet('tpl-base-2door')
    c.name = '^XA^FO0,0^FDpwn^FS^XZ ~JR'
    const j = { ...job([c], 'J1'), customer: 'A^B~C\r\n^XZ', name: 'é\u05d0\n^PQ9999' }
    const out = runJob(j, d)
    const z = labelsZpl(out, '100x70', 'mm')
    expect((z.match(/\^XA/g) ?? []).length).toBe(out.labels.length)
    expect((z.match(/\^XZ/g) ?? []).length).toBe(out.labels.length)
    expect(z).not.toContain('~JR')
    expect(z).not.toContain('^PQ')
  })

  it('E5-52 ZPL prints the notes in full like the PDF (a filler\'s scribe + "does not fit" note is 75 characters)', () => {
    const c = cases.find((x) => x.name.startsWith('Brooks'))!
    const z = labelsZpl(c.out, '100x70', 'in')
    const l = c.out.labels.find((x) => x.partName.startsWith('Filler') && x.notes.length >= 2)!
    const full = l.notes.join(' | ')
    expect(full.length).toBeGreaterThan(60)
    expect(z).toContain(full)
  })

  it('E5-53 ZPL with a non-ASCII job number: the barcode still encodes the same id the PDF label and the cut list carry', () => {
    const d = defaultAppData()
    const j = job([cabinet('tpl-base-2door')], 'Küche-7')
    const out = runJob(j, d)
    const z = labelsZpl(out, '100x70', 'mm')
    expect(z).toContain(`^FD${out.labels[0].partId}^FS`)
  })

  it('E5-54 ZPL edges line of a part banded on all four edges stays on the 100 mm label (800 dots)', () => {
    const c = cases[0]
    const z = labelsZpl(c.out, '100x70', 'mm')
    const lines = [...z.matchAll(/\^FO(\d+),(\d+)\^A0N,(\d+),(\d+)\^FD(Edges: [^\r\n]*?)\^FS/g)]
    expect(lines.length).toBeGreaterThan(0)
    // CG Triumvirate Bold Condensed (font 0): average advance about 0.5 x the width given (a conservative figure)
    const worst = Math.max(...lines.map((m) => Number(m[1]) + m[5].length * Number(m[4]) * 0.5))
    expect(worst).toBeLessThanOrEqual(800)
  })
})
