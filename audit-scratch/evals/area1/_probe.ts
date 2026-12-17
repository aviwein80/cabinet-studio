/** Run a job and report: validator error codes, and what the independent text lint finds. */
import { mprFiles, runJob, type JobOutput } from '../../../src/core/pipeline'
import type { AppData, Job } from '../../../src/core/types'
import { lintMpr } from './_check'

export interface Probe {
  out: JobOutput | null
  threw: string | null
  errors: string[]
  codes: string[]
  warnings: string[]
  lint: string[]
  files: { name: string; text: string }[]
}

/** `board`: 'material' lints against the library board (what is on the table), 'sheet' against the program's own sheet. */
export function probe(job: Job, data: AppData, board: 'material' | 'sheet' = 'material'): Probe {
  try {
    const out = runJob(job, data)
    const files = mprFiles(job, data, out)
    const lint: string[] = []
    out.programs.forEach((prog, i) => {
      const mat = data.library.materials.find((m) => m.id === prog.sheet.materialId)
      const ctx =
        board === 'material' && mat && !prog.sheet.offcutId
          ? { machine: data.machine, sheetLength: mat.sheetLength, sheetWidth: mat.sheetWidth, thickness: mat.thickness }
          : { machine: data.machine, sheetLength: prog.sheet.sheetLength, sheetWidth: prog.sheet.sheetWidth, thickness: prog.sheet.thickness }
      for (const v of lintMpr(files[i].text, ctx).violations) lint.push(`${files[i].name}: ${v}`)
    })
    const errs = out.issues.filter((i) => i.severity === 'error')
    return { out, threw: null, errors: errs.map((e) => `${e.code}: ${e.message}`), codes: [...new Set(errs.map((e) => e.code))], warnings: [...new Set(out.issues.filter((i) => i.severity === 'warning').map((e) => e.code))], lint, files }
  } catch (e) {
    return { out: null, threw: e instanceof Error ? e.message : String(e), errors: [], codes: [], warnings: [], lint: [], files: [] }
  }
}

/** A wrong program that the export check lets through: no error, the app did not throw, yet the text is unsafe. */
export const silentlyWrong = (p: Probe) => !p.threw && p.codes.length === 0 && p.lint.length > 0
