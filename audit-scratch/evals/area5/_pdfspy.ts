/**
 * Audit helper: records every text and filled rectangle jsPDF draws (page, position, measured width,
 * font size) so an eval can check a label's layout numerically. Used through `vi.mock('jspdf', spyModule)`
 * in the eval file: the product code is not changed, it just receives a recording subclass of jsPDF.
 */
export interface TextBox {
  page: number
  text: string
  x1: number
  x2: number
  /** top and bottom of the glyph box, mm (y grows downwards on the page). */
  y1: number
  y2: number
  size: number
}
export interface RectBox {
  page: number
  x1: number
  y1: number
  x2: number
  y2: number
  style: string
}

const PT = 25.4 / 72
export const spy: { texts: TextBox[]; rects: RectBox[] } = { texts: [], rects: [] }

export function resetSpy() {
  spy.texts = []
  spy.rects = []
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function spyModule(original: () => Promise<any>) {
  const mod = await original()
  const Base = mod.jsPDF
  function Spy(this: any, ...args: any[]) {
    const doc = new Base(...args)
    const text0 = doc.text.bind(doc)
    doc.text = (text: string | string[], x: number, y: number, options?: { align?: string }, ...rest: unknown[]) => {
      const size = doc.getFontSize()
      const lines = Array.isArray(text) ? text : [text]
      lines.forEach((t: string, k: number) => {
        const w = doc.getTextWidth(t)
        const yy = y + k * size * PT * 1.15
        const x1 = options?.align === 'right' ? x - w : options?.align === 'center' ? x - w / 2 : x
        // Helvetica: cap height about 0.72 em above the baseline, descender about 0.21 em below
        spy.texts.push({ page: doc.getCurrentPageInfo().pageNumber, text: t, x1, x2: x1 + w, y1: yy - size * PT * 0.72, y2: yy + size * PT * 0.21, size })
      })
      return text0(text, x, y, options, ...rest)
    }
    const rect0 = doc.rect.bind(doc)
    doc.rect = (x: number, y: number, w: number, h: number, style?: string) => {
      spy.rects.push({ page: doc.getCurrentPageInfo().pageNumber, x1: x, y1: y, x2: x + w, y2: y + h, style: style ?? 'S' })
      return rect0(x, y, w, h, style)
    }
    return doc
  }
  return { ...mod, jsPDF: Spy, default: Spy }
}
