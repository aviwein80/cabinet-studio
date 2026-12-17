/**
 * Area 2 — dimension and unit handling: parsing, formatting, round trips.
 * Read-only on the product. An eval that shows a bug asserts the CORRECT behaviour, so it fails.
 */
import { describe, expect, it } from 'vitest'
import { commitFieldText, commitLengthText, exactInches, fineLength, formatInches, formatLength, parseLength, parseNumberText, sizeText, toolSize } from '../../../src/core/units'

const IN = 25.4

describe('Area 2: parseLength, normal input', () => {
  it('E2-01 decimals, fractions and mixed numbers in an inch shop', () => {
    expect(parseLength('23.25', 'in')).toBeCloseTo(23.25 * IN, 9)
    expect(parseLength('.5', 'in')).toBeCloseTo(12.7, 9)
    expect(parseLength('1/2', 'in')).toBeCloseTo(12.7, 9)
    expect(parseLength('23-1/4', 'in')).toBeCloseTo(23.25 * IN, 9)
    expect(parseLength('23 1/4', 'in')).toBeCloseTo(23.25 * IN, 9)
    expect(parseLength('23-1/4"', 'in')).toBeCloseTo(23.25 * IN, 9)
    expect(parseLength('  23  -  1 / 4  "  ', 'in')).toBeCloseTo(23.25 * IN, 9)
    expect(parseLength('5/4', 'in')).toBeCloseTo(1.25 * IN, 9)
    expect(parseLength('0', 'in')).toBe(0)
  })
  it('E2-02 the same in a millimetre shop: a bare value is millimetres', () => {
    expect(parseLength('600', 'mm')).toBe(600)
    expect(parseLength('12.5', 'mm')).toBe(12.5)
    expect(parseLength('12,5', 'mm')).toBe(12.5)
    expect(parseLength('1/2', 'mm')).toBe(0.5)
    expect(parseLength('1-1/2', 'mm')).toBe(1.5)
    expect(parseLength('1 1/2', 'mm')).toBe(1.5)
  })
  it('E2-03 an explicit unit wins in either mode', () => {
    expect(parseLength('38 mm', 'in')).toBe(38)
    expect(parseLength('38mm', 'in')).toBe(38)
    expect(parseLength('38 MM', 'in')).toBe(38)
    expect(parseLength('1-1/2"', 'mm')).toBeCloseTo(38.1, 9)
    expect(parseLength('1-1/2 in', 'mm')).toBeCloseTo(38.1, 9)
    expect(parseLength('1 1/2 inch', 'mm')).toBeCloseTo(38.1, 9)
    expect(parseLength('2 inches', 'mm')).toBeCloseTo(50.8, 9)
    expect(parseLength('1/2″', 'mm')).toBeCloseTo(12.7, 9)
    expect(parseLength('1/2 mm', 'in')).toBe(0.5)
  })
  it('E2-04 files: a bare fraction in a millimetre file is refused, an explicit unit is read', () => {
    expect(parseLength('3/4', 'mm', { file: true })).toBeNull()
    expect(parseLength('3/4"', 'mm', { file: true })).toBeCloseTo(19.05, 9)
    expect(parseLength('3/4', 'in', { file: true })).toBeCloseTo(19.05, 9)
    expect(parseLength('18', 'mm', { file: true })).toBe(18)
  })
})

describe('Area 2: parseLength, adversarial input', () => {
  it('E2-05 garbage is refused, never read as a number', () => {
    for (const t of ['', '   ', 'abc', '1/0', '1-1/0', '1//2', '1-1-1/2', '1e3', '1E3', 'Infinity', '-Infinity', 'NaN', '0x10', '--5', '+-5', '5 cm', '5 m', "5'", '5\' 3"', '1/2/3', '1.2.3', '12..5', '1/2.5', '1.5-1/2', 'mm', '"', 'in', '5 mm mm', '=1+1', '１２', '٣', '5\u00a0000'])
      expect(parseLength(t, 'in'), `inch shop: ${JSON.stringify(t)}`).toBeNull()
    for (const t of ['', 'abc', '1/0', '1e3', 'Infinity', 'NaN', '0x10', '5 cm', '1.2.3']) expect(parseLength(t, 'mm'), `mm shop: ${JSON.stringify(t)}`).toBeNull()
  })
  it('E2-06 a number too long to be finite is refused', () => {
    expect(parseLength('9'.repeat(400), 'mm')).toBeNull()
    expect(parseNumberText('9'.repeat(400))).toBeNull()
  })
  it('E2-07 negative values parse with their sign (fields then apply their own minimum)', () => {
    expect(parseLength('-5', 'mm')).toBe(-5)
    expect(parseLength('-1/2', 'in')).toBeCloseTo(-12.7, 9)
    expect(parseLength('-1-1/2', 'in')).toBeCloseTo(-38.1, 9)
    expect(commitLengthText('-5', 'mm', 100, { min: 0 }).value).toBeNull()
  })
  it('E2-08 unicode fractions (½ ¼ ⅜) are refused, not misread [documents behaviour; see idea I2-01]', () => {
    for (const t of ['½', '1½', '23¼"', '⅜ in']) expect(parseLength(t, 'in')).toBeNull()
  })
  it('E2-09 [A2-04] a thousands separator is not read as a decimal comma: "1,000" must not become 1', () => {
    // 1,000 mm typed for a metre-long part must be 1000 (or refused), never 1 mm
    expect(parseLength('1,000', 'mm')).not.toBe(1)
    expect(parseLength('2,440', 'mm')).not.toBeCloseTo(2.44, 6)
  })
  it('E2-10 [A2-05] an inch mark in the middle of the text is not silently dropped: 12"6 must not be 126', () => {
    // `s.replace(/["″]/g, '')` strips every inch mark wherever it stands
    expect(parseLength('12"6', 'in')).toBeNull()
    expect(parseLength('1"1/2', 'in')).not.toBeCloseTo(5.5 * IN, 6) // read as 11/2
    expect(parseLength('12"6', 'mm')).not.toBe(126) // in a mm shop it even loses the inch unit
  })
})

describe('Area 2: formatting and round trips', () => {
  it('E2-11 formatInches: nearest 1/16, reduced fractions', () => {
    expect(formatInches(23.25 * IN)).toBe('23-1/4"')
    expect(formatInches(12.7)).toBe('1/2"')
    expect(formatInches(600)).toBe('23-5/8"')
    expect(formatInches(0)).toBe('0"')
    expect(formatInches(25.4 * 0.999)).toBe('1"')
    expect(formatInches(-38.1)).toBe('-1-1/2"')
  })
  it('E2-12 [A2-06] a small negative length does not read as minus zero', () => {
    expect(formatInches(-0.5)).toBe('0"') // actual: -0"
  })
  it('E2-13 round trip: format → parse → format is stable for every value, both units', () => {
    let worst = 0
    for (let mm = 0; mm <= 3700; mm += 0.37) {
      const a = formatInches(mm)
      const back = parseLength(a, 'in')
      expect(back).not.toBeNull()
      expect(formatInches(back!)).toBe(a)
      worst = Math.max(worst, Math.abs(back! - mm))
      const m = formatLength(mm, 'mm')
      expect(formatLength(parseLength(m, 'mm')!, 'mm')).toBe(m)
    }
    // the display rounds by at most 1/32 in
    expect(worst).toBeLessThanOrEqual(IN / 32 + 1e-9)
  })
  it('E2-14 an inch value typed on the 1/16 grid is stored exactly and re-displays without drift', () => {
    for (let k = 0; k <= 16 * 150; k++) {
      const text = formatInches((k / 16) * IN)
      const mm = parseLength(text, 'in')!
      expect(Math.abs(mm - (k / 16) * IN)).toBeLessThan(1e-9)
      expect(commitLengthText(formatInches(mm), 'in', mm).same).toBe(true)
    }
  })
  it('E2-15 commit rule: empty, garbage and out-of-range put the field back; the same value is "same"', () => {
    expect(commitLengthText('', 'in', 100)).toEqual({ value: null, same: false })
    expect(commitLengthText('abc', 'in', 100)).toEqual({ value: null, same: false })
    expect(commitLengthText('5000', 'mm', 100, { max: 2700 }).value).toBeNull()
    expect(commitLengthText('100', 'mm', 100)).toEqual({ value: 100, same: true })
    expect(commitFieldText('7', 3, parseNumberText, { min: 0, max: 8 })).toEqual({ value: 7, same: false })
  })
  it('E2-16 Room "Height off the floor": 1/2 commits as half an inch (inch shop) within 0..room height', () => {
    const r = commitLengthText('1/2', 'in', 0, { min: 0, max: 2438.4 })
    expect(r.value).toBeCloseTo(12.7, 9)
    expect(commitLengthText('54-1/2', 'in', 0, { min: 0, max: 2438.4 }).value).toBeCloseTo(54.5 * IN, 9)
    expect(commitLengthText('1/2', 'mm', 0, { min: 0, max: 2438.4 }).value).toBe(0.5)
    expect(commitLengthText('100"', 'in', 0, { min: 0, max: 2438.4 }).value).toBeNull() // above the room
  })
  it('E2-17 tool and thin sizes stay exact: 6 mm reads "6 mm", 12.7 reads 1/2", a 1 mm band 0.039"', () => {
    expect(toolSize(6, 'in')).toBe('6 mm')
    expect(toolSize(12.7, 'in')).toBe('1/2"')
    expect(parseLength(toolSize(6, 'in'), 'in')).toBe(6)
    expect(fineLength(1, 'in')).toBe('0.039"')
    expect(exactInches(6.35)).toBe('1/4"')
    expect(sizeText(600, 'in')).toBe('23-5/8"')
  })
  it('E2-18 1/16 rounding hides differences up to 1.5 mm [documents behaviour; see idea I2-02]', () => {
    // two parts 1.5 mm apart read the same; three displayed sizes need not add up to the displayed total
    expect(formatInches(599.3)).toBe(formatInches(600.8))
    const parts = [200.7, 200.7, 200.7]
    const shownSum = parts.map((p) => parseLength(formatInches(p), 'in')!).reduce((a, b) => a + b, 0)
    const shownTotal = parseLength(formatInches(602.1), 'in')!
    expect(Math.abs(shownSum - shownTotal)).toBeGreaterThan(1) // 3 × 7-7/8" = 23-5/8" vs total 23-11/16"
  })
})
