import { buildFiles } from '../../../../src/core/output'
import { mprFiles, runJob } from '../../../../src/core/pipeline'
import { mprText } from '../../../../src/core/mpr/writer'
import { parseMpr, field } from '../../../../src/core/mpr/parser'
import { cabinet, defaultAppData, job } from '../_jobs'

for (const num of ['', ' ', '../../etc/passwd', 'C:\\Windows\\x', 'CON', 'NUL', 'J 1042/A', 'Küche-12', 'קבינט', '😀', 'J'.repeat(300), 'a.b.c', '-', '___', 'J1042\r\nINJECT', 'J"1"']) {
  const d = defaultAppData()
  const j = { ...job([cabinet('tpl-base-2door')], num), name: 'Küche "Cohen" ½ — 96″ × 2\r\n<102 \\BohrVert\\', customer: 'עברית 😀 Ångström naïve café' }
  const out = runJob(j, d)
  const files = buildFiles(['mpr', 'cutlist-csv', 'bom-csv', 'labels-zpl'], j, d, out)
  const m = mprFiles(j, d, out)[0]
  const h = parseMpr(m.text).blocks[0]
  console.log(JSON.stringify(num.slice(0, 20)), '->', files.map((f) => (f.name.length > 60 ? f.name.slice(0, 30) + `…(${f.name.length})` : f.name)).join(' , '), '| ORDER', JSON.stringify(field(h, 'ORDER')), 'PARTID', JSON.stringify(field(h, 'PARTID')?.slice(0, 40)))
}
{
  const d = defaultAppData()
  const j = { ...job([cabinet('tpl-base-2door')], 'N1'), name: 'Küche "Cohen" ½ — 96″ × 2\r\n<102 \\BohrVert\\', customer: 'עברית 😀 Ångström naïve café' }
  const m = mprFiles(j, d, runJob(j, d))[0]
  const h = parseMpr(m.text).blocks[0]
  console.log('INFO4', JSON.stringify(field(h, 'INFO4')), 'CUSTOMER', JSON.stringify(field(h, 'CUSTOMER')))
  console.log('mprText', JSON.stringify(mprText('é è ñ ç å ø Å ½ ¼ ″ ′ “x” ‘y’ … • € £ © ® ™ \u00a0 \u200f \\ = % $ [ ] < > !')))
}
// raw machine fields
{
  const d = defaultAppData()
  ;(d.machine as { mat: string }).mat = 'HOMAG"\r\nINCH="1'
  ;(d.machine.header as { OP: unknown }).OP = '1"\r\n<102 \\BohrVert\\\r\nXA="1'
  ;(d.machine.contour as { approach: string }).approach = 'SEN"\r\nX="'
  const j = job([cabinet('tpl-base-2door')], 'N2')
  const out = runJob(j, d)
  const m = mprFiles(j, d, out)[0]
  console.log('errors', out.issues.filter((i) => i.severity === 'error').map((i) => i.code))
  console.log(m.text.split('\r\n').slice(0, 9).join(' ⏎ '))
  const p = parseMpr(m.text)
  console.log('INCH fields in header:', p.blocks[0].fields.filter(([k]) => k === 'INCH'), 'macros 102 count', p.blocks.filter((b) => b.type === '102').length)
}
// material code / part name
{
  const d = defaultAppData()
  for (const m of d.library.materials) { m.code = 'PLY 18 "ä"/\\' ; }
  const j = job([cabinet('tpl-base-2door')], 'N3')
  const out = runJob(j, d)
  console.log(mprFiles(j, d, out).map((f) => f.name), out.issues.filter((i) => i.severity === 'error').map((i) => i.code))
}
