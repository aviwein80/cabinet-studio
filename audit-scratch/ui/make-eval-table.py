#!/usr/bin/env python3
"""Audit Area 6: turns results.txt into the Evals table rows of findings/area-6.md (replaces the EVALS block)."""
import re, pathlib
here = pathlib.Path(__file__).parent
desc = {
 'e6-01-export': ('New job → cabinets → Arrange → Cut list → Nesting → Export all ZIP, inch and mm; ZIP contents, MPR header/CRLF/end mark, console errors (the 2 fails are hardware names such as "Shelf pin 5 mm": expected, no finding)', ''),
 'e6-02-room': ('Room typed fields: fractions and units in Width, Height off the floor, turned unit width, stale field, X/Y/Turn, Snap back, Undo/Redo, Copy, reload', 'A6-06, A6-11'),
 'e6-03-elevation': ('Elevation and plan: tall with no bases, open-cabinet shelf lines, Doors = None, openings drawn, label overlaps', 'A6-08'),
 'e6-04-openings-quote': ('Openings panel, room parts, Quote other lines, job hardware rows, reload', ''),
 'e6-05-notes-latency': ('Per-keystroke latency in job Notes at 8, 45, 135 cabinets and with 60 jobs in the file', ''),
 'e6-06-mm-sweep': ('mm text on 25 pages in inch mode, console errors (hits are classified by hand; most are tool and hardware names)', 'A6-12'),
 'e6-07-editor': ('Cabinet editor length fields in inch and mm shops, unit switch drift, L-part radius units', ''),
 'e6-08-materials-library': ('Change materials preview/apply/undo; library thickness edit with "update existing jobs" choice; dialog fit', 'A6-09'),
 'e6-09-blocked-export': ('Missing tool blocks Export all and MPR programs; wording of the count; no .mpr leaks', ''),
 'e6-10-part-designer': ('Custom part designer: sizes, shapes by typed points, undo/redo, operations, dialogs, reload', ''),
 'e6-11-batch': ('Batch runs: example list in mm and inch shops, hostile list, partial order status', 'A6-02, A6-04'),
 'e6-12-settings-keys': ('Settings pricing fields, unit switch, reload; Escape on dialogs; delete-job confirm', ''),
 'e6-13-labels': ('Label PDFs (348 pages, inch): page size, text on the page, word overlaps, filler footer', ''),
 'e6-13b-labels-long': ('Label PDFs with very long names, mm shop (183 pages)', 'A6-15'),
 'e6-14-doors': ('Door-style preview proportions, dialog fit, units', ''),
 'e6-15-fill-layout': ('Material thickness round trip; Fill gap fractions and Shrink to fit; hand layout flagged after a size change', 'A6-03'),
 'e6-16-tiny-filler': ('Fill gap on a 1/16" gap; "1 error" wording', 'A6-07'),
 'e6-17-reflow-names': ('Width reflow on a run; empty, awkward, non-ASCII and duplicate job numbers through export', 'A6-01, A6-05'),
 'e6-18-dialogs': ('Every dialog fits 1440×900 with its buttons in view', 'A6-09'),
}
txt = (here / 'results.txt').read_text()
rows, tp, tf, te = [], 0, 0, 0
for i, block in enumerate(re.split(r'^### ', txt, flags=re.M)[1:], 1):
    name = block.split('.mjs')[0]
    p = re.findall(r'^(E6\S*) PASS', block, re.M)
    f = re.findall(r'^(E6\S*) FAIL', block, re.M)
    err = 'ERROR exit' in block
    tp += len(p); tf += len(f); te += err
    res = f'{len(p)} pass, {len(f)} fail' + (' (' + ', '.join(sorted(set(f))) + ')' if f else '') + ('; script error' if err else '')
    d, fid = desc.get(name, ('', ''))
    eid = 'E6-' + name.split('-')[1]
    rows.append(f'| {eid} | 6 | `audit-scratch/ui/{name}.mjs` | {d} | {res} | {fid} |')
rows.append(f'| Total | 6 | `audit-scratch/ui/run-all.sh` | 19 scripts | {tp} pass, {tf} fail, {te} script errors | |')
md = here.parent / 'findings' / 'area-6.md'
s = md.read_text()
s = re.sub(r'<!--EVALS-->.*?<!--/EVALS-->|<!--EVALS-->', '<!--EVALS-->\n' + '\n'.join(rows) + '\n<!--/EVALS-->', s, count=1, flags=re.S)
md.write_text(s)
print(tp, tf, te)
