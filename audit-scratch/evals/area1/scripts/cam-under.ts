import { makeEntity, newPart } from '../../../../src/cam/doc'
import { pt, rect } from '../../../../src/cam/geom'
import { defaultOp } from '../../../../src/cam/ops'
import type { CamOp, CamPart } from '../../../../src/cam/types'
import { mprFiles, runJob } from '../../../../src/core/pipeline'
import type { Job } from '../../../../src/core/types'
import { defaultAppData } from '../_jobs'

function panel(o: { top: boolean; under: boolean; cutout: boolean; edge?: boolean }): CamPart {
  const part = newPart({ id: 'cp1', name: 'Panel', length: 600, width: 400, thickness: 18, materialId: 'mat-pb18-white', entities: [] })
  const outline = makeEntity({ t: 'contour', c: rect(0, 0, 600, 400) }, 'outline')
  const top = o.top ? [pt(50, 200), pt(550, 200)].map((c) => makeEntity({ t: 'circle', c, r: 2.5 }, 'holes', 1)) : []
  const under = o.under ? [pt(80, 60), pt(520, 60)].map((c) => makeEntity({ t: 'circle', c, r: 4 }, 'holes', 6, { depth: 12 })) : []
  part.entities = [outline, ...top, ...under]
  part.outlineId = outline.id
  part.ops = [
    ...(top.length + under.length ? [{ ...defaultOp('drill', [...top, ...under].map((e) => e.id)), levels: { safeZ: 20, rapidZ: 3, depth: 12, through: false, stockZ: 0, passDepth: 0 } } as CamOp] : []),
    ...(o.cutout ? [{ ...defaultOp('profile', [outline.id]), side: 'outside', levels: { safeZ: 20, rapidZ: 3, depth: 18, through: true, stockZ: 0, passDepth: 0 } } as CamOp] : []),
  ]
  return part
}
for (const o of [{ top: false, under: true, cutout: true }, { top: false, under: true, cutout: false }, { top: true, under: false, cutout: true }, { top: false, under: false, cutout: true }, { top: false, under: false, cutout: false }]) {
  for (const flip of [false, true]) {
    const d = defaultAppData()
    d.settings.nesting.flipSheets = flip
    const job: Job = { id: 'j', number: 'U1', name: '', customer: '', notes: '', createdAt: '', updatedAt: '', cabinets: [], camParts: [panel(o)] }
    const out = runJob(job, d)
    const files = mprFiles(job, d, out)
    console.log(JSON.stringify(o), 'flipSheets', flip, '| errors', out.issues.filter((i) => i.severity === 'error').map((i) => i.code), '| warnings', out.issues.filter((i) => i.severity === 'warning').map((i) => i.code).filter((c) => !/PLACEHOLDER|UNCONFIRMED/.test(c)), '| custom', JSON.stringify(out.programs[0]?.custom?.map((c) => ({ w: c.written, m: c.machiningOps, b: c.backHoles }))), '| files', files.map((f) => f.name), '| BSX', files[0]?.text.match(/_BSX=([\d.]+)/)?.[1], '| macros', (files[0]?.text.match(/^<\d+/gm) ?? []).join(''))
  }
}
