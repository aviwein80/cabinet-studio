# Area 6: UI flows end to end (Playwright) and on-screen known-issue re-checks

Build under test: `main` at b1b6635, browser build served by `npm run preview` (http://127.0.0.1:41732), Chromium at 1440×900, inch shop and mm shop. Nothing in the product was changed. All output switches stayed off; no API-key field was touched.

How to re-run: `npm run build`, `npm run preview`, `npx tsx audit-scratch/ui/make-fixtures.ts`, then `audit-scratch/ui/run-all.sh`. Results land in `audit-scratch/ui/results.txt`. Evidence screenshots are in `audit-scratch/ui/shots/`.

## (a) Findings

| ID | Area | Severity | Title | Repro steps | Expected vs actual | File:line | Suggested fix | Effort |
|---|---|---|---|---|---|---|---|---|
| A6-01 | 6 | medium | [bug] A job number with a non-ASCII letter makes "Export all" and "Labels PDF" fail | New job, number `Küche-12`; add any cabinet; Output tab; tick "I will simulate"; click "Export all" (or "Labels PDF"). | Expected: the export works, or the number is refused when typed, with a plain reason. Actual: toast `Export failed "Küche-12-006" is not a valid input for t…` (cut off), nothing is downloaded, and no export check warned beforehand. "MPR programs" alone still works and writes `K-che-12_S01_…mpr`. Eval E6-17g, shot `e6-17-export-failed-umlaut.png`. | `src/core/labels/pdf.ts:13` (CODE128 barcode throws); `src/core/pipeline.ts:203` (only the MPR name is made safe) | Build the barcode text from the same safe form used for file names, and add an export check (or a check at entry) that names the bad character. | S |
| A6-02 | 6 | medium | [bug] Batch "Example list" is written in mm and read as inches in an inch shop | Switch to Inches; Batch runs; click "Example list"; pick the downloaded CSV; Run. | Expected: the app's own example runs clean in either unit. Actual: 762 and 304.8 are read as inches: "Part K2041-001 could not be nested: 762" x 304-13/16" does not fit the usable sheet area", order blocked by 8 errors. The page says lengths are in "Shop units". In a mm shop the same file nests. Eval E6-11b, shot `e6-11-batch-example-in.png`. | `src/core/batchExample.ts:4`; `src/pages/BatchPage.tsx:75` | Write the example with explicit units (`762 mm`), or build it from the shop unit at download time. Not tried: whether the list reader accepts a unit suffix in every length column. | S |
| A6-03 | 6 | medium | [bug] Board thickness is shown rounded to 1/16" and retyping the shown value changes the geometry | Inches; Library; Materials; Edit an 18 mm board. Thickness shows `11/16"`. Type `11/16` again (same as shown); Save. | Expected: showing a value and typing it back changes nothing. Actual: the "Jobs already use this" prompt appears and the stored thickness becomes 17.4625 mm (18 mm is really 0.709"). The field's own hint says "Drives geometry". The same rounding prints on labels, sheet maps and nesting headers (18 mm → 11/16", 16 mm → 5/8", 6 mm → 1/4"), although the README says thicknesses stay exact mm. Eval E6-15a. | `src/pages/LibraryEditDialog.tsx:141` (thickness field without `fine`); `src/components/fields.tsx:59`; `src/core/labels/pdf.ts:246` | Show material thickness exactly (the `fine` form already used for edgeband, or `18 mm` as for tool sizes), and do not treat an unchanged displayed value as an edit. | S |
| A6-04 | 6 | medium | [design question] A batch order with unreadable rows still gets the green "Programs written" status | Batch runs, mm shop; run a list where one order has good rows plus rows with a typo length (`72O`), `-600` or an unknown material. | Expected: an order that is short of parts is marked so on the page. Actual: the order shows "Programs written" with programs for the readable rows only; the skipped rows appear as row messages and in `report.txt`, and an operator who looks at the status badge cuts a short order. Eval E6-11g, shot `e6-11-batch-partial.png`. | `src/core/batch.ts:442` (status starts `done` and row errors do not change it); `src/pages/BatchPage.tsx:43` | Add a third status ("Written, N rows skipped", amber) or hold the order until the list is fixed. | S |
| A6-05 | 6 | medium | [design question] Two jobs can have the same job number, with no warning | Jobs; New job; type a number that another job already has; Create. | Expected: a warning, since the job number is the MPR file name prefix and the label barcode. Actual: accepted silently; both jobs export `J2052_S01_….mpr`. Numbers that differ only in a non-ASCII letter (`Küche`, `Kache`) also collapse to the same file prefix `K-che`. Eval E6-17e. | `src/app/store.ts:229`; `src/pages/JobsPage.tsx:25`; `src/core/pipeline.ts:203` | Warn (not block) on create and on rename when the safe form of the number matches another job. | S |
| A6-06 | 6 | low | [bug] A copy made with no free space can land outside the room | Room tab on a job whose back-wall run starts at the left wall and is full; select the first cabinet; Copy. | Expected: the copy sits in front of the original, inside the room. Actual: notice "No free space beside T9… set in front of it, overlapping" and the copy is placed at x = −4", so it "runs past a wall". Eval E6-02r2, shot `e6-02-copy-no-space.png`. | `src/core/room.ts:1178` to `:1183` | Clamp the fallback place to the room, or offset toward the open side. | S |
| A6-07 | 6 | low | [design question] "Fill gap" offers a 1/16" filler that then blocks the whole job | Room with a run that ends 1/16" short of the wall and already has filler F1; click Fill gap. | Expected: widen the filler that is there, or say the gap is too small for a filler. Actual: a 1.6 mm filler F2 is created; the export check then stops the job with "1 error: CONSTRUCTION F2 Filler: The filler is narrower (1/16") than its return board (18 mm)". Eval E6-16, shot `e6-16-tiny-filler-output.png`. | `src/core/room.ts:1100` (offered for any gap over 1 mm); `src/core/construction/panels.ts:55` | Offer Fill gap only for gaps at least as wide as the return board; under that, offer "Widen F1". | S |
| A6-08 | 6 | low | [bug] Plan labels still run together in two cases | (1) Pie-cut kitchen job; Room; Plan. (2) Brooks pantry or Ortiz kitchen; Plan and back elevation. | Expected: every number and size readable. Actual: (1) where a wall cabinet sits over the pie-cut base, "B2", "36" × 36"" and W1's "30"" are drawn on top of each other; (2) narrow end panel and filler labels touch ("E2"/"F1", "F1"/"E1", "E2"/"F2", 3 to 6 px of overlap). Eval E6-03e, shots `e6-03-pie-plan.png`, `e6-03-pantry-plan.png`. | `src/pages/RoomDrawings.tsx:163`, `:166`, `:202`, `:231` | Move the wall cabinet's width label when a base label is under it; drop or stagger the number when two neighbours are both narrower than their text. | M |
| A6-09 | 6 | low | [bug] Dialog buttons scroll out of sight at 1440×900 | (1) Library; Materials; Edit any board. (2) Job; Change materials; pick a board; Preview. | Expected: Save and Cancel always in view. Actual: (1) Cancel/Save sit 145 px below the fold of a dialog that scrolls as a whole; (2) after Preview, Cancel/Preview/Apply are pushed below the fold. Evals E6-18c, E6-08h, E6-08c, shots `e6-18-E6-18c.png`, `e6-08-dialog-E6-08c.png`. | `src/pages/LibraryEditDialog.tsx:90`; `src/pages/job/ChangeMaterialsDialog.tsx:106` | Scroll the body only and keep the footer fixed (sticky footer). | S |
| A6-10 | 6 | low | [bug] Cabinet thumbnails draw no drawer fronts and no shelves | Job; Cabinets tab, or Add cabinet: look at a 3-drawer base or an open cabinet card. | Expected: the picture tells a drawer base from a door base. Actual: drawer bases and open cabinets show an empty box. The room elevation does draw the shelf lines of an open cabinet. Shot `e6-06-cabinets-pie.png`. | `src/components/CabinetThumb.tsx` (no drawer or shelf drawing in the file) | Draw the front splits and shelf lines from the same data the elevation uses. | S |
| A6-11 | 6 | low | [design question] Feet-and-inches and "½" are not accepted, and a refused entry gives no reason | Room; select a cabinet; Width: type `2' 6"` or `30½`; Enter. Also `abc`, `-5`, `0`, `99999`. | Expected: either accepted, or a short message saying why not. Actual: the field goes back to the old value with no message. (Refusing nonsense is right; the silence is the question.) Evals E6-02c, E6-02d. | `src/core/units.ts:80`; `src/components/fields.tsx:79` | Accept `2' 6"` and the Unicode fractions; show "not a length" or "must be between …" under the field for a moment. | S |
| A6-12 | 6 | low | [bug] A few mm texts remain in inch mode | Inches; (1) Add cabinet dialog or Library/Templates; (2) Machine page label size; (3) the tiny-filler message of A6-07; (4) Output; "Cut list CSV". | Actual: (1) "Narrow base (up to ~500 mm)…"; (2) "100 × 70 mm"; (3) "narrower (1/16") than its return board (18 mm)"; (4) `cutlist.csv` lengths are mm with no unit in the header, while `areas-costs.csv` and the BOM are in ft²/ft/in. Tool sizes, rule names, hardware names and small clearances in mm are expected and not counted. Eval E6-06. | `src/core/defaults.ts:141`; `src/pages/MachinePage.tsx:468`; `src/core/construction/panels.ts:55` | Reword (1) without a size; format (3) with the same function as the first number; put the unit in the CSV header names. | S |
| A6-13 | 6 | low | [bug] "(s)" wording and always-plural counts remain | Output tab with errors; any export; batch log; delete a one-cabinet job. | Actual: "Fix the 1 error(s) below", "1 file(s) written", "1 part(s) could not be nested", batch "blocked by 1 error(s)", check messages "1 part(s) changed size". Read in code, not seen on screen: "its 1 cabinets", "(1 parts)", "1 rows skipped". The headline count itself is fixed ("1 error"). | `src/pages/JobPage.tsx:537`, `:791`; `src/core/batch.ts:496`; `src/core/validator.ts:118` to `:125`; `src/pages/JobsPage.tsx:147`; `src/pages/room/RoomPartsPanel.tsx:109`; `src/components/ImportDialog.tsx:184`, `:230` | Use the existing `countOf` helper (`src/components/kindLabel.ts:26`) everywhere. | S |
| A6-14 | 6 | low | [bug] Field labels are not tied to their inputs | Any form: click the word "Width" or read the page with a screen reader. | Expected: clicking the label focuses the field and the field has a name. Actual: neither; the input gets an `id` but the label never points at it. Also makes UI tests depend on page order. | `src/components/fields.tsx:15` (Label without `htmlFor`), `:91` | Pass the id down to `Field` and set `htmlFor`. | S |
| A6-15 | 6 | low | [bug] Label text: ZPL turns non-ASCII letters into "?", and long names are cut with no mark | Job with customer "Muñoz" or a 40-letter job name; export "Labels ZPL" and "Labels PDF". | Actual: the ZPL declares UTF-8 (`^CI28`) yet writes `?` for each non-ASCII letter; PDF labels cut names at a fixed length ("Vandersteen-Montgomery Fami") with no "…". Nothing overflows the label. Evals E6-01, E6-13L. | `src/core/labels/zpl.ts:15`; `src/core/labels/pdf.ts:242`, `:244` | Keep UTF-8 in ZPL (it is already declared) or drop `^CI28`; end a cut name with "…". | S |

## (b) Known-issue re-checks

| Known issue | Status | Evidence |
|---|---|---|
| Fractions and mixed numbers in real length fields, explicit unit wins | fixed | E6-02b, E6-07: `30 1/2`, `30-1/2`, `31.25`, `762 mm`, `762mm`, `30 1/2"`, `30,5` in an inch shop; `36"`, `35 1/2 in`, `914,4` in a mm shop. Not accepted: `2' 6"`, `30½` (A6-11). |
| Room "Height off the floor": typing `1/2` | fixed | E6-02: stored 12.7 mm; room parts z `28 1/2` also taken (E6-04). |
| Stale focused field when a turned unit's width changes | fixed | E6-02: turned T4 (270°) 36 → 30 keeps its back on the wall; uncommitted "20" in T4 then picking T5 leaves T5 alone and commits T4. |
| Copy lands beside the original | partly | Beside the original when there is space; with no space the fallback copy lands at x = −4", outside the room (A6-06). |
| Typed X / Y / Turn, "Snap back to the wall", Room Undo / Redo | fixed | E6-02: all apply on Enter and Tab; Snap back offered and restores; Ctrl+Z, Ctrl+Shift+Z and the buttons work; Ctrl+Z inside a focused field does not undo the room. |
| Doors, windows and openings | fixed | E6-04, E6-03f/g: add window, sizes in fractions, wider-than-wall refused, cabinets in the opening flagged, drawn in plan and elevation, sliding-door unit over a door is a note. |
| Quote "Other lines" and job hardware rows | fixed | E6-04: line 2 × 450.50 = $901.00, total says "incomplete: 7 prices not set", `abc` and `-5` refused, hardware row qty 3; all kept after reload. |
| Custom parts placed in the room | fixed | E6-04: listed in inches, Place draws it in the plan, part itself unchanged. |
| mm text in inch mode on every page | partly | E6-06, 25 pages: only the leftovers in A6-12; onion skin, tool and drill sizes in mm are as expected. |
| L-part inside corner radius in mm in inch mode | fixed | E6-07: `1/2` → 12.7 mm shown `1/2"`; `6 mm` → shown `0.236"`; titles say inches. |
| Areas/costs CSV in m² in an inch shop | fixed | E6-01: `areas-costs.csv` is in ft² (a "Weight kg" column remains). |
| Elevation missing a tall cabinet with no bases | fixed | E6-03: Reyes laundry elevation shows T1, W1, W2. |
| Elevation not updating when Doors = None | fixed | E6-03: shelf lines appear at once (4 → 8 rects) and go when doors come back. |
| Open cabinets with no shelf lines | partly | Fixed in the elevation (E6-03); the card thumbnails still draw an empty box (A6-10). |
| Width change reflow along the run | fixed | E6-17: back-wall run, three width changes, no overlaps, notices name what moved. |
| Filler fraction rounding | fixed | E6-15: room `121 3/16` → filler 3/16"; "Shrink F1 to 2-9/16" to fit" leaves nothing past the wall; exact width stored. |
| Slow typing in job Notes on a large job | fixed | E6-05: 45 cabinets 8 to 9 ms handler, 36 to 48 ms key to paint; numbers below. Cost grows with the whole shop file. |
| Label layout overlap and filler label footer overflow | fixed | E6-13, E6-13L: 531 label pages, all 100 × 70 mm, no text off the page, no word overlaps; filler footer fits in inch and mm. |
| Plan labels running together on narrow cabinets | still happens (smaller) | A6-08. |
| Door-style preview proportions | fixed | E6-14: 12×42 → 0.286, 30×15 → 2.000, 15½×30¼ → 0.512. |
| Hand-edited layout not flagged after a size change | fixed | E6-15: banner "6 parts changed size since this layout was saved…" plus NEST_SIZE and NEST_MANUAL lines in the export check. |
| "1 errors" plural | fixed | E6-16: "1 error"; E6-09: "18 errors". "(s)" forms remain (A6-13). |
| Enter applies every field | fixed | E6-02, E6-07, E6-10, E6-12: Enter and Tab both apply; Escape closes dialogs with no change. |
| Change materials and its undo | fixed | E6-08: preview "8 cabinets · 29 parts change", Apply changes 8 of 8, "Undo material change" restores exactly (gone after reload, as documented). |
| Split filler taking a neighbour's door board | not checked | Not exercised on screen. |

## (c) Evals

One row per script; each script prints one `E6-xx PASS/FAIL` line per check (all lines in `audit-scratch/ui/results.txt`). Of the 16 failing checks, 14 map to findings and 2 are expected text (hardware names with mm in them). The recorded run was made in two parts: `run-all.sh` was stopped by the session's time limit during script 17, so scripts 17 and 18 were run again on their own and appended.

| Eval ID | Area | File | What it checks | Result | Finding ID |
|---|---|---|---|---|---|
<!--EVALS-->
| E6-01 | 6 | `audit-scratch/ui/e6-01-export.mjs` | New job → cabinets → Arrange → Cut list → Nesting → Export all ZIP, inch and mm; ZIP contents, MPR header/CRLF/end mark, console errors (the 2 fails are hardware names such as "Shelf pin 5 mm": expected, no finding) | 34 pass, 2 fail (E6-01-ind2, E6-01-inq2) |  |
| E6-02 | 6 | `audit-scratch/ui/e6-02-room.mjs` | Room typed fields: fractions and units in Width, Height off the floor, turned unit width, stale field, X/Y/Turn, Snap back, Undo/Redo, Copy, reload | 30 pass, 2 fail (E6-02c[30½], E6-02r2) | A6-06, A6-11 |
| E6-03 | 6 | `audit-scratch/ui/e6-03-elevation.mjs` | Elevation and plan: tall with no bases, open-cabinet shelf lines, Doors = None, openings drawn, label overlaps | 17 pass, 4 fail (E6-03e-ortiz-plan, E6-03e-pantry-elev-back, E6-03e-pantry-plan, E6-03e-pie-plan) | A6-08 |
| E6-04 | 6 | `audit-scratch/ui/e6-04-openings-quote.mjs` | Openings panel, room parts, Quote other lines, job hardware rows, reload | 20 pass, 0 fail |  |
| E6-05 | 6 | `audit-scratch/ui/e6-05-notes-latency.mjs` | Per-keystroke latency in job Notes at 8, 45, 135 cabinets and with 60 jobs in the file | 4 pass, 0 fail |  |
| E6-06 | 6 | `audit-scratch/ui/e6-06-mm-sweep.mjs` | mm text on 25 pages in inch mode, console errors (hits are classified by hand; most are tool and hardware names) | 1 pass, 1 fail (E6-06a) | A6-12 |
| E6-07 | 6 | `audit-scratch/ui/e6-07-editor.mjs` | Cabinet editor length fields in inch and mm shops, unit switch drift, L-part radius units | 9 pass, 0 fail |  |
| E6-08 | 6 | `audit-scratch/ui/e6-08-materials-library.mjs` | Change materials preview/apply/undo; library thickness edit with "update existing jobs" choice; dialog fit | 11 pass, 2 fail (E6-08c, E6-08h) | A6-09 |
| E6-09 | 6 | `audit-scratch/ui/e6-09-blocked-export.mjs` | Missing tool blocks Export all and MPR programs; wording of the count; no .mpr leaks | 6 pass, 0 fail |  |
| E6-10 | 6 | `audit-scratch/ui/e6-10-part-designer.mjs` | Custom part designer: sizes, shapes by typed points, undo/redo, operations, dialogs, reload | 14 pass, 0 fail |  |
| E6-11 | 6 | `audit-scratch/ui/e6-11-batch.mjs` | Batch runs: example list in mm and inch shops, hostile list, partial order status | 6 pass, 1 fail (E6-11b) | A6-02, A6-04 |
| E6-12 | 6 | `audit-scratch/ui/e6-12-settings-keys.mjs` | Settings pricing fields, unit switch, reload; Escape on dialogs; delete-job confirm | 12 pass, 0 fail |  |
| E6-13 | 6 | `audit-scratch/ui/e6-13-labels.mjs` | Label PDFs (348 pages, inch): page size, text on the page, word overlaps, filler footer | 5 pass, 0 fail |  |
| E6-13b | 6 | `audit-scratch/ui/e6-13b-labels-long.mjs` | Label PDFs with very long names, mm shop (183 pages) | 3 pass, 0 fail | A6-15 |
| E6-14 | 6 | `audit-scratch/ui/e6-14-doors.mjs` | Door-style preview proportions, dialog fit, units | 4 pass, 0 fail |  |
| E6-15 | 6 | `audit-scratch/ui/e6-15-fill-layout.mjs` | Material thickness round trip; Fill gap fractions and Shrink to fit; hand layout flagged after a size change | 6 pass, 1 fail (E6-15a) | A6-03 |
| E6-16 | 6 | `audit-scratch/ui/e6-16-tiny-filler.mjs` | Fill gap on a 1/16" gap; "1 error" wording | 1 pass, 0 fail | A6-07 |
| E6-17 | 6 | `audit-scratch/ui/e6-17-reflow-names.mjs` | Width reflow on a run; empty, awkward, non-ASCII and duplicate job numbers through export | 8 pass, 2 fail (E6-17e, E6-17g) | A6-01, A6-05 |
| E6-18 | 6 | `audit-scratch/ui/e6-18-dialogs.mjs` | Every dialog fits 1440×900 with its buttons in view | 9 pass, 1 fail (E6-18c) | A6-09 |
| Total | 6 | `audit-scratch/ui/run-all.sh` | 19 scripts | 200 pass, 16 fail, 0 script errors | |
<!--/EVALS-->

## (d) Ideas

| Idea | Why | Effort |
|---|---|---|
| Keep the route (job and tab) across a reload | A reload now always lands on Jobs; on a shop PC that is a few clicks every time. | S |
| One sticky-footer dialog shell for all dialogs | Removes the class of bug in A6-09 for good. | S |
| A short reason under a refused field | Typing `abc` or an out-of-range number now just snaps back (A6-11). | S |
| Show which rows a batch order skipped, on the page, as a count next to the status | Pairs with A6-04. | S |
| Debounce the whole-file copy on text typing | Notes typing cost grows with the size of the shop file (up to 29 ms per key with 60 jobs); cheap to cap before shops get large. | M |
| Decide whether labels and sheet maps should export while the job has errors | Today only "Export all" and "MPR programs" are held; paper for a job that cannot be cut can still be printed. | S |
| Say in the UI that thickness is nominal in inch mode, or show both ("11/16" (18 mm)") | Shops buying metric board read 11/16" as a different board (A6-03). | S |
| `data-testid` on the main fields, or labels tied to inputs | Makes a small UI smoke suite stable; none exists in the repo today. | S |

## (e) Score, confidence, limits, numbers

**Score: 8 / 10.** The main flow (new job → room → cut list → nesting → export, in both units) works with no console errors, every length field takes fractions, and the blocking export check holds; what is left are edge cases around unusual job numbers, the batch example, rounded thickness and layout polish.

**Confidence: 7 / 10.** Every finding above was reproduced in the browser build; the desktop shell was not run.

**Could not test:** the Electron shell (preload bridge, native folder pickers, export to a folder with the overwrite check, SQLite storage, batch folder watcher); mouse drag in the room and plan (typed fields and clicks only; Alt-drag not tried); 3D view interaction (rendered only); real printers; XLSX, DXF, PDF and solid import beyond opening the dialogs; plugin install; admin password; split filler taking a neighbour's door board.

**Measured (shared 4-core box, five other workers running, so read as upper bounds):**

| What | Number |
|---|---|
| Notes typing, 8 cabinets | handler 4 to 7 ms, key to paint 34 to 37 ms (medians over several runs) |
| Notes typing, 45 cabinets | handler 8 to 9 ms, key to paint 36 to 48 ms |
| Notes typing, 135 cabinets | handler 15 to 21 ms, key to paint 50 to 66 ms, worst single handler 34 to 80 ms |
| Notes typing, 45 cabinets with 60 jobs in the shop file | handler 16 to 29 ms, key to paint 50 to 67 ms, up to 4 long tasks of at most 65 ms |
| "Export all" to ZIP, 7 cabinets, 5 sheets | 220 to 350 ms click to download |
| Page reload to usable, 7 jobs / 45-cabinet job in storage | 120 to 220 ms |
| Dropped keystrokes in any run | 0 |
| Console errors across all flows | 0 |
