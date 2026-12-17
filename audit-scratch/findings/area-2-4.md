# Area 2 (dimension and unit handling) and Area 4 (cabinet construction rules) — worker findings

Audited commit: `b1b66355f809a05ab77d552d716b8a746fafec6f` (`main`). Read-only: no product file changed, nothing committed or pushed. Everything I wrote is under `audit-scratch/`.
All machine-output switches stayed off. One eval (E4-29) adds a 6.35 mm drill to an in-memory copy of the tool list only; nothing is saved.

How to re-run:
- `npx vitest run --config audit-scratch/vitest.config.ts audit-scratch/evals/area2`
- `npx vitest run --config audit-scratch/vitest.config.ts audit-scratch/evals/area4`
- `node audit-scratch/ui/area2/leninput-drift.cjs` (loads the already-built `dist/index.html` from disk, no server)

An eval that fails is a finding: each one asserts the correct behaviour.

## (a) Findings

| ID | Area | Severity | Title | Repro steps | Expected vs actual | File:line | Suggested fix | Effort |
|---|---|---|---|---|---|---|---|---|
| A4-01 | 4 (also 1, 3) | Critical | [bug] Custom part with a drawn outline: typing a shorter Length makes the nest overlap the cut-outs, and the export check passes | Part designer: draw a closed outline 700 x 400 (not a plain rectangle), set as outline, qty 4. In the side panel type Length (X) = 300. Add to a job and export. Eval E4-24, E4-25b. | Expected: the nest reserves the real outline (or the resize is refused / "Fit to outline" forced). Actual: cut list, labels and nest use 300 x 400, the MPR contours are 700 long and placed 314 mm apart, so neighbours are cut through each other; export check reports 0 errors and the file is written. Cut list says 300 for a part cut 700. A single such part off the sheet edge IS caught (OUT_OF_SHEET, E4-25). | src/cam/doc.ts:289-302 (resizePart keeps the outline, changes length/width); src/pages/part/SidePanels.tsx:121-122; src/core/cutlist.ts (custom parts use cp.length / cp.width) | Take the nest and cut-list size from the outline's bounding box, or refuse a typed size smaller than the outline; add an export-check error when two cut-out outlines on a sheet intersect. | M |
| A2-01 | 2 | High | [bug] Inch shop: tabbing through an untouched length field rewrites the stored value to its 1/16 rounding | Inches mode. Machine & tools, edit a tool holder, click into "Radius 1" (shows 11/16"), press Tab, change nothing. UI script E2-UI-01; model evals E2-20, E2-21. | Expected: value stays 17.5 mm. Actual: stored 17.5 becomes 17.4625. Same field type: hardware pattern hole x/y (37 becomes 36.5125, 20.5 becomes 20.6375), holder profiles, L-part corner radius (6 becomes 5.9944), part-draft sizes; 42 uses of this field. NumField and the table cells do guard against this (E2-19 passes). | src/components/LenInput.tsx:14-45 (commit on every blur/Enter, no "text unchanged" guard) | Skip the commit when the text equals what was shown, as fields.tsx:28-112 already does. | S |
| A4-02 | 4 | High | [design question] Tall cabinets ignore the toe kick, while the tall end panel beside them is notched for one | Add a tall cabinet with "Toe kick" on (US tall 24 in). Evals E4-26, E4-27. | Expected: sides notched, bottom raised, doors start above the kick, like a base. Actual: sides run to the floor un-notched, bottom sits on the floor, doors end 1.5 mm off the floor; the tall end-panel preset IS notched, so the run does not line up. The editor hides the toe-kick section for tall carcasses but shows it for tall panels. | src/core/construction/carcass.ts:62 (toe kick only when kind is base); same rule in elevation.ts:77, :202, pieCut.ts:109, panels.ts:25; panels.ts:86-87 notches any non-wall kind; src/pages/CabinetEditor.tsx:230, :254 | Decide the rule for tall cabinets (owner question). If they should have a kick, apply it for kind tall as well; if not, stop notching the tall end panel. | M |
| A4-03 | 4 | Medium | [bug] Hinge-plate screw holes and shelf-pin holes merge or collide when pin settings change | Cabinet editor, a door cabinet with shelf pins: (1) pin depth 8; (2) pin diameter 6.35 (with a matching drill); (3) pin pitch 25. All inside the editor's limits. Evals E4-28, E4-29, E4-30. | Expected: plate screw holes keep Ø5 x 11, or a warning. Actual: (1) plate holes become 8 deep (deduped onto the pin hole at the same x/y); (2) three Ø5 plate holes sit concentric inside Ø6.35 pin holes; (3) 8 pairs of holes 3.5 mm apart overlap. No warning or error in any case. | src/core/construction/builder.ts:40-44 (dedupe by x/y/diameter, keeps the first depth); src/core/construction/carcass.ts:352-354 | Dedupe keeping the deeper hole; skip a pin hole that overlaps a plate hole; add a validator check for overlapping holes of different diameters. | M |
| A4-12 | 4 (also 6) | Medium | [bug] "Jobs that use this" misses drawer-box boards and custom parts, so those jobs change silently and the board can be deleted | Library: edit the 16 mm drawer-box board, or MDF38 used by the Hartley table custom part. Evals E4-44, E4-45, E4-46. | Expected: the dialog lists the jobs and "Keep old values" pins them. Actual: no jobs listed (12 drawer parts are built from the board); after "keep" the drawer sides follow the edit anyway (12 mm instead of 18 in the eval); the delete guard also says "not in use", after which the job gets NOT_NESTED and export is refused (E4-23 shows that part is safe). | src/core/library/propagate.ts:32-36, :79-85; src/pages/LibraryPage.tsx:54-61 | Count drawers.boxMaterialId, the default drawer board, part overrides and job.camParts[].materialId as uses, in both functions. | S |
| A4-04 | 4 | Medium | [bug] Impossible sizes build without a word (only the editor's minimums stand in the way) | Build a cabinet 30 mm wide, or 50 mm wide with two doors, or a hinge whose cup centre is 10 mm (library field allows 1-40). Evals E4-31, E4-32, E4-33. | Expected: a CONSTRUCTION error. Actual: 30 mm wide gives a 10 mm bottom and 12 mm doors (negative extents are made positive); -600 wide gives full-size parts; a Ø35 cup breaks 7.5 mm out of the door edge; the 50 mm cabinet passes the export check. Reaching it needs a room-inspector width (min 100), an imported file, or the library hinge field. | src/core/construction/geometry.ts:54 (Math.abs of the extent); src/core/construction/builder.ts:31-35 (hole inside test ignores the radius); src/pages/LibraryEditDialog.tsx:116 | Raise a CONSTRUCTION error when an inside size is zero or negative; test the hole circle, not its centre; limit cup centre to 18-30 as the cabinet editor does. | M |
| A2-03 | 2 | Medium | [bug] Inch shop: small machining values are shown rounded to 1/16 in, so the field does not show what is stored | Inches mode. Library, a hinge: Hole diameter 5 mm shows 3/16". Also cup depth 13.5 shows 9/16", back clearance 0.5 shows 0", through depth 0.3 shows 0", tolerance 0.01 shows 0". Evals E2-23, E2-24. | Expected: exact value (as tool fields do: "5 mm" or 0.197"). Actual: 5 of 6 sampled values read back wrong; ArrowUp then ArrowDown turns 5 mm into 4.7625 mm. | src/pages/LibraryEditDialog.tsx:105-123; src/pages/CabinetEditor.tsx:291, :319-321, :334, :380, :382; src/pages/MachinePage.tsx:323; OpsPanel.tsx:673, :1317; RotaryFields.tsx:69; MultiAxisFields.tsx:97 | Give these fields the existing `tool` / `fine` flag (the mechanism already exists and is used in ToolDialog and JobPage:199). | S |
| A4-13 | 4 (also 6) | Medium | [design question] "Update existing jobs" from a cabinet template resets the size each job gave its copy | Library: edit a cabinet template that a job uses at width 750 (template 600), choose update. Eval E4-47. | Expected: construction changes, the job's own width/height/depth stay. Actual: width goes back to 600. The dialog says only "Updating replaces their construction... Their place in the room stays". | src/core/library/propagate.ts:199-208 (replaces params wholesale) | Keep width/height/depth (and quantity) of the job's copy, or say plainly in the dialog that sizes are reset. | S |
| A4-11 | 4 | Medium | [bug] An edgeband missing from the library is silently left out of the cut size | Job data whose door points at a band id that is not in the library (import, old data). Eval E4-43. | Expected: an issue naming the missing band. Actual: door is cut at finished size 767 x 297 with no deduction, still listed as banded, no issue. The delete guard stops this in normal use. | src/core/cutlist.ts:69-75 | Raise an export-check error for an edgeband id that is not found, as NOT_NESTED does for boards. | S |
| A4-09 | 4 | Medium | [design question] Joinery "screw / confirmat / dowel" adds no fixings to dado joints | Wall cabinet template (dado top and bottom) with joinery set to screw. Eval E4-41. | Expected: pilot or screw holes through the side into the panel, or a note that dado joints are glue-only. Actual: zero connectors and zero holes for the whole cabinet. Butt joints are drilled correctly (E4-04). | src/core/construction/carcass.ts:177 | Owner question: if dados are meant to be screwed, drill through the dado; otherwise show "glued dado, no fixings" next to the joinery choice. | M |
| A4-10 | 4 | Medium | [design question] Drawer boxes have no bottom groove and no corner joinery; the bottom is cut to the exact inside size | Any drawer base. Eval E4-42. | Expected: a groove for the bottom or an applied (larger) bottom, and corner fixings, or a clear note that the box is assembled by hand. Actual: four plain rectangles plus a 6 mm bottom of 522 x 425, the exact inside size, which can neither sit in a groove nor be screwed on from below. | src/core/construction/carcass.ts:290-330 | Owner question on the intended drawer-box method; then add the groove or size the bottom for it. | M |
| A2-07 | 2 | Medium | [bug] Millimetres left in inch-mode messages | Inches mode: (1) L part with corner radius under the tool radius, export check; (2) end panel placed wider than its board; (3) a 1-1/2 in placeholder board badge. Evals E2-26, E2-28, E2-29. | Expected: inches. Actual: "...radius 3 mm...", "...places it 620 mm wide", "placeholder 38 mm, 2438.4 x 1219.2 mm sheet". The SPACING messages are also written in mm (read in code only, not triggered). Other messages are fixed (E2-25, E2-27, E2-31 pass). | src/core/validator.ts:201, :235-236; src/core/construction/panels.ts:72; src/core/confirm.ts:283 | Pass the unit setting into these three builders and use the existing sizeText / fineText helpers. | S |
| A2-08 | 2 | Medium | [design question] The cut list CSV is always millimetres and its headings name no unit | Inches mode, export a job, open the cut list CSV. Eval E2-30. | Expected: inches, or headings such as "Cut L (mm)". Actual: headings "Cut L,Cut W,T,Finished L,Finished W" with raw mm numbers; an inch shop reading 767 as inches has no cue. | src/core/cutlist.ts:329; src/core/output.ts:57 | Add the unit to the headings at least; optionally write inches in an inch shop. | S |
| A2-02 | 2 | Medium | [bug] Hardware "Slide holes from the front": leaving the field untouched rewrites the hole positions (inch shop) | Inches mode. Library, edit a drawer runner, click into the slide-holes field, click away. Eval E2-22 (a model of the field code, not a screen test). | Expected: 165, 357 stay. Actual: 165.1, 357.1875. | src/pages/LibraryEditDialog.tsx:192-210 | Same guard as A2-01: skip when the text is unchanged. | S |
| A4-05 | 4 (also 7) | Medium | [bug] A size that is not a number throws out of the whole job | Job data with width NaN (damaged or hand-edited file). Eval E4-34. | Expected: one issue on that cabinet. Actual: runJob throws "notch on side-left is not at a corner"; the job cannot be opened for output. | src/core/construction/builder.ts (notch check); src/core/pipeline.ts | Validate sizes are finite at the start of buildCabinet and return a CONSTRUCTION error. | S |
| A4-06 | 4 | Low | [bug] Two doors on a very narrow cabinet get no warning; the editor and the room inspector disagree on limits | Two-door base at 150 mm wide (72 mm doors). Eval E4-35. | Expected: a warning, as a blind corner gives for a door under 150. Actual: none. Editor width min 150, room inspector min 100; height 2700 vs 2800. | src/core/construction/carcass.ts (blindSpans warns, ordinary doors do not); src/pages/CabinetEditor.tsx; src/pages/RoomTab (inspector) | One shared table of limits; warn for a door under about 150 mm. | S |
| A4-07 | 4 | Low | [bug] Shallow base: the front and back rails overlap | Base 150 mm deep with 100 mm rails. Eval E4-36. | Expected: a warning or narrower rails. Actual: 100 + 100 mm of rail in 131.5 mm of inside depth, no warning. | src/core/construction/carcass.ts (rails) | Clamp rail width to half the inside depth, or warn. | S |
| A4-08 | 4 | Low | [bug] Many drawers in a low cabinet: box side taller than Blum allows, no warning | 6 drawers in a 500 mm high base. Eval E4-37. | Expected: a warning when the box side exceeds front minus 20. Actual: front 63.7, side 50 (the floor value), warning only below 60. | src/core/construction/carcass.ts:290-330 | Warn whenever the 50 mm floor is what set the side height. | S |
| A2-04 | 2 | Low | [design question] "1,000" is read as 1 | Type 1,000 in a length field (mm shop). Eval E2-09. | Expected: refused, or 1000. Actual: 1 mm, because the first comma is taken as a decimal comma. | src/core/units.ts (parseNumberText) | Refuse a comma followed by exactly three digits, or refuse commas when a point is the shop's decimal mark. | S |
| A2-05 | 2 | Low | [bug] An inch mark in the middle of the text is dropped | Type 12"6 in a length field. Eval E2-10. | Expected: refused. Actual: 126 in (3200 mm) in an inch shop, 126 mm in a mm shop. | src/core/units.ts (parseLength strips every inch mark) | Only strip a trailing inch mark. | S |
| A2-06 | 2 | Low | [bug] A small negative length shows as -0" | formatInches(-0.5). Eval E2-12. | Expected: 0". Actual: -0". Cosmetic. | src/core/units.ts (formatInches) | Drop the sign when the rounded value is zero. | S |

## (b) Known-issue re-check

| Known issue | Status now | Evidence |
|---|---|---|
| Fractions and mixed numbers in every length field, explicit unit wins (Library-1) | Fixed. Two edge cases remain (A2-04, A2-05). | E2-01 to E2-04, E2-15 pass; tests/library-1.test.ts passes. |
| Room "Height off the floor", typing 1/2 | Fixed in the commit path (core). The screen itself was left to the UI worker. | E2-16 passes. |
| mm text showing in inch mode | Partly fixed. Construction warnings, export-check sizes and the label note are in inches. Left over: A2-07 (three messages plus SPACING), A2-08 (CSV), A2-03 (rounded fields). | Pass: E2-25, E2-27, E2-31. Fail: E2-26, E2-28, E2-29, E2-30. |
| L-part inside corner radius shown in mm in inch mode | Partly fixed. The job field, per-part field and label note are in inches. The export-check message is still mm, and the per-part field drifts on a tab-through (A2-01). | E2-27 passes; E2-26, E2-21 fail. src/pages/JobPage.tsx:199-209, src/pages/CabinetEditor.tsx:574. |
| Part resize (CAM custom parts) | Still broken for a drawn outline (A4-01). A plain rectangle resizes correctly. | E4-24, E4-25b fail; existing tests/polish-1.test.ts passes. |
| Cut-out order (cut free last) | Looks fixed. Not re-proven with an eval of my own. | Read cutFreeEarly / moveCutOutsLast in src/cam/doc.ts; existing tests/polish-1.test.ts and tests/polish-2.test.ts pass (re-run by me). |
| Pocket islands | Looks fixed. Not re-proven with an eval of my own. | Read enclosedShapes in src/cam/doc.ts; existing tests/polish-2.test.ts passes (re-run by me). |
| Library edits that propagate to existing jobs | Partly fixed. Boards, bands and hardware used by carcasses: keep and update both work. Missed: drawer-box boards and custom parts (A4-12); template update resets sizes (A4-13). | Pass: E4-20, E4-21, E4-22; tests/library-edit.test.ts passes. Fail: E4-44 to E4-47. |
| Split filler taking a neighbour's door board (intended?) | Changed: both fillers now take the job's front board by one rule. Whether that rule is what the owner wants is still a question for them. Not re-proven with an eval of my own. | tests/polish-4.test.ts passes (re-run by me); E4-15 passes (strip in the door board, return in the carcass board). |

## (c) Evals

| Eval ID | Area | File | What it checks | Result | Finding ID |
|---|---|---|---|---|---|
| E2-01 | 2 | audit-scratch/evals/area2/units-parse.eval.ts | Decimals, fractions, mixed numbers in an inch shop | Pass | |
| E2-02 | 2 | same | The same in a mm shop; a bare value is mm | Pass | |
| E2-03 | 2 | same | An explicit unit wins in either mode | Pass | |
| E2-04 | 2 | same | Files: bare fraction in a mm file refused, explicit unit read | Pass | |
| E2-05 | 2 | same | Garbage is refused, never read as a number | Pass | |
| E2-06 | 2 | same | A number too long to be finite is refused | Pass | |
| E2-07 | 2 | same | Negative values keep their sign | Pass | |
| E2-08 | 2 | same | Unicode fractions are refused, not misread (documents behaviour) | Pass | I2-01 |
| E2-09 | 2 | same | "1,000" must not become 1 | Fail | A2-04 |
| E2-10 | 2 | same | 12"6 must not become 126 | Fail | A2-05 |
| E2-11 | 2 | same | formatInches: nearest 1/16, reduced fractions | Pass | |
| E2-12 | 2 | same | A small negative does not read as minus zero | Fail | A2-06 |
| E2-13 | 2 | same | Round trip format, parse, format is stable, 0-3700 mm, both units | Pass | |
| E2-14 | 2 | same | A value typed on the 1/16 grid is stored exactly | Pass | |
| E2-15 | 2 | same | Commit rule: empty, garbage, out of range put the field back | Pass | |
| E2-16 | 2 | same | Room "Height off the floor": 1/2 commits as half an inch | Pass | |
| E2-17 | 2 | same | Tool and thin sizes stay exact (6 mm, 1/2", 0.039") | Pass | |
| E2-18 | 2 | same | 1/16 rounding hides differences up to 1.5 mm (documents behaviour) | Pass | I2-02 |
| E2-19 | 2 | audit-scratch/evals/area2/units-fields-and-text.eval.ts | NumField: tab-through keeps the stored value | Pass | |
| E2-20 | 2 | same | LenInput: tab-through keeps the stored value | Fail | A2-01 |
| E2-21 | 2 | same | LenInput fine (L corner radius): 6 mm stays 6 mm | Fail | A2-01 |
| E2-22 | 2 | same | Slide-holes field untouched keeps 165, 357 | Fail | A2-02 |
| E2-23 | 2 | same | Small machining values read back as themselves in inches | Fail | A2-03 |
| E2-24 | 2 | same | ArrowUp then ArrowDown returns to the value | Fail | A2-03 |
| E2-25 | 2 | same | Construction warnings give sizes in inches | Pass | |
| E2-26 | 2 | same | L corner radius export message not in mm | Fail | A2-07 |
| E2-27 | 2 | same | Label note for that radius is in inches | Pass | |
| E2-28 | 2 | same | End-panel width warning not in mm | Fail | A2-07 |
| E2-29 | 2 | same | Placeholder stock badge in the shop unit | Fail | A2-07 |
| E2-30 | 2 | same | Cut list CSV in inches or naming its unit | Fail | A2-08 |
| E2-31 | 2 | same | Export check gives part and sheet sizes in inches | Pass | |
| E2-UI-01 | 2 | audit-scratch/ui/area2/leninput-drift.cjs | Built app: tab through holder "Radius 1" leaves stored data unchanged | Fail (17.5 became 17.4625) | A2-01 |
| E4-01 | 4 | audit-scratch/evals/area4/construction-normal.eval.ts | Base 600 x 870 x 560: part sizes, dados, grooved back, rails, toe kick | Pass | |
| E4-02 | 4 | same | Wall 600 x 720 x 320: top and bottom in dados, door reveals | Pass | |
| E4-03 | 4 | same | Back variants: rabbet and applied | Pass | |
| E4-04 | 4 | same | Butt joints: dowels, confirmats, screws drilled in pairs and counted | Pass | |
| E4-05 | 4 | same | Shelf pins: rows, 32 mm pitch, mirrored, clear of grooves | Pass | |
| E4-06 | 4 | same | Hinge cups Ø35 x 13.5 at 20.5; count by door height | Pass | |
| E4-07 | 4 | same | Plate screws 37 back, ±16 about each cup | Pass | |
| E4-08 | 4 | same | Blum TANDEM length by inside depth; hole line; box sizes | Pass | |
| E4-09 | 4 | same | Too shallow for a runner and 18 mm box side are warned about | Pass | |
| E4-10 | 4 | same | 1 mm band all round: cut 2 mm smaller, cups move with it | Pass | |
| E4-11 | 4 | same | Pre-mill only on banded edges | Pass | |
| E4-12 | 4 | same | Quantity 3 gives 3x parts and hardware, numbered | Pass | |
| E4-13 | 4 | same | Blind corner, left/right, base/wall | Pass | |
| E4-14 | 4 | same | Pie-cut corner, left/right, base/wall | Pass | |
| E4-15 | 4 | same | Fillers: strip, return, scribe | Pass | |
| E4-16 | 4 | same | End panels: flush/proud, scribe, toe-kick notch | Pass | |
| E4-17 | 4 | same | Hartley library: 12 bookcases build with no warnings | Pass | |
| E4-18 | 4 | same | US kitchen run and metric vanity pass all checks | Pass | |
| E4-19 | 4 | same | Realistic size sweep: no hole off its part, in a groove, or through | Pass | |
| E4-20 | 4 | same | "Update these jobs": thicker board changes an existing job | Pass | |
| E4-21 | 4 | same | "Keep old values": job pinned to a kept copy | Pass | |
| E4-22 | 4 | same | Hardware edit pinned on keep, followed on update | Pass | |
| E4-23 | 4 | same | A deleted board: part not nested, export refused | Pass | |
| E4-24 | 4 | audit-scratch/evals/area4/construction-adversarial.eval.ts | Shorter Length on a drawn outline must not overlap the nest | Fail | A4-01 |
| E4-25 | 4 | same | The same mismatch off the sheet edge is caught (OUT_OF_SHEET) | Pass | |
| E4-25b | 4 | same | Cut list uses the size that is really cut | Fail | A4-01 |
| E4-26 | 4 | same | Tall cabinet with toe kick on is built on one | Fail | A4-02 |
| E4-27 | 4 | same | Tall end panel and tall cabinet agree on the toe kick | Fail | A4-02 |
| E4-28 | 4 | same | Pin depth 8 must not shorten plate screw holes | Fail | A4-03 |
| E4-29 | 4 | same | 1/4" pins: plate screw not drilled inside a pin hole (in-memory drill added) | Fail | A4-03 |
| E4-30 | 4 | same | Pitch 25: plate and pin holes must not overlap unnoticed | Fail | A4-03 |
| E4-31 | 4 | same | Cabinet narrower than its sides is refused or warned | Fail | A4-04 |
| E4-32 | 4 | same | A cup breaking out of the door edge is an error | Fail | A4-04 |
| E4-33 | 4 | same | 50 mm two-door cabinet does not pass the export check | Fail | A4-04 |
| E4-34 | 4 | same | A non-number size is reported, not thrown | Fail | A4-05 |
| E4-35 | 4 | same | Two doors on a 150 mm cabinet: a warning | Fail | A4-06 |
| E4-36 | 4 | same | 150 mm deep base: rails must not overlap | Fail | A4-07 |
| E4-37 | 4 | same | Low drawer fronts: box side within front minus 20, or a warning | Fail | A4-08 |
| E4-38 | 4 | same | Cup deeper than the door is an error | Pass | |
| E4-39 | 4 | same | Dado or groove as deep as the board is an error; oversize part not nested | Pass | |
| E4-40 | 4 | same | Override to a board of another thickness is refused | Pass | |
| E4-41 | 4 | same | Joinery "screw" on dado joints gives connectors | Fail | A4-09 |
| E4-42 | 4 | same | Drawer box has a way to hold its bottom and corners | Fail | A4-10 |
| E4-43 | 4 | same | A missing edgeband is reported | Fail | A4-11 |
| E4-44 | 4 | same | Editing the drawer-box board lists its jobs | Fail | A4-12 |
| E4-45 | 4 | same | Same with a box board chosen on the cabinet; keep really keeps | Fail | A4-12 |
| E4-46 | 4 | same | Jobs with custom parts cut from the board are listed | Fail | A4-12 |
| E4-47 | 4 | same | Template update keeps the job's own sizes | Fail | A4-13 |

Totals: Area 2: 31 vitest evals, 19 pass, 12 fail, plus 1 screen script (fail). Area 4: 48 evals, 27 pass, 21 fail. Together 80 evals: 46 pass, 34 fail. The 34 failures map to 21 findings.
Existing product tests I re-ran for the re-checks (unchanged): polish-1, polish-2, polish-4, library-1, library-edit, construction: 126 pass, 0 fail.

## (d) Ideas

| ID | Area | Idea | Why | Effort |
|---|---|---|---|---|
| I2-01 | 2 | Accept ½ ¼ ⅜ and feet-inches (2' 6") in length fields | Phones and pasted text produce these; today they are refused (safely) | S |
| I2-02 | 2 | Mark a rounded display with "≈" and show the exact value on hover | 599.3 and 600.8 mm both show 23-5/8"; the user cannot see a field holds an off-grid value | S |
| I4-01 | 4 | One shared table of size limits for the cabinet editor, room inspector and file import | Limits differ today (width 150 vs 100, height 2700 vs 2800) and core has none | S |
| I4-02 | 4 | Export-check rule: every hole circle and cup lies fully inside its part, and no two holes of different size overlap | Would have caught A4-03 and A4-04 in one rule | M |
| I4-03 | 4 | Warn on a shelf span over about 900 mm in 18 mm board, and on a single full-height drawer (747 mm tall box today) | Both build without comment | S |
| I4-04 | 4 | Show the drawer-box method (groove, applied bottom, joinery) as a setting, like carcass joinery | Makes A4-10 an explicit choice | M |

## (e) Scores, confidence, limits, numbers

**Area 2 — Dimension and unit handling: 6 / 10.** Reading what is typed is solid and the old fraction bugs are fixed, but an inch shop can change stored hardware numbers just by tabbing through a field, and several machining fields show a rounded value. Confidence 8 / 10.

**Area 4 — Cabinet construction rules: 6 / 10.** Realistic cabinets build correctly with sound holes across a wide size sweep, but a resized custom part can ruin a sheet with no warning, tall cabinets ignore the toe kick, and several settings inside the editor's own limits produce colliding or weakened holes. Confidence 7 / 10.

Could not test:
- React fields on screen, apart from the one holder-radius proof (E2-UI-01). A2-02 and A2-03 are models of the field code, checked against the source lines, not screen tests.
- The SPACING export messages (validator.ts:235-236): seen in code, not triggered.
- Hardware numbers against manufacturer sheets: I checked the code against the specs cited in the repo (Salice cup, Blum TANDEM), not against outside documents.
- Whether the drawer-box, dado-fixing, tall toe-kick, filler-board and template-update behaviours are intended: these are marked [design question] for the owner.
- Nothing was run on woodWOP or a machine.

Measured numbers:
- Round trip, 0 to 3700 mm in 0.37 mm steps, both units: format, parse, format is stable for every value; largest display error 1/32 in (0.79 mm).
- LenInput drift on one tab-through: 17.5 to 17.4625, 37 to 36.5125, 20.5 to 20.6375, 600 to 600.075, fine 6 to 5.9944 mm.
- A4-01: parts 700 long placed 314 mm apart; 1 overlapping pair, 0 errors, 1 MPR written.
- Realistic sweep (E4-19): widths 9-48 in, depths 12-30 in, heights 12-96 in, base/wall/tall: 0 geometric violations.
- Eval run time: area 2 about 1.3 s, area 4 about 4.6 s.

Files created (all under `audit-scratch/`): `evals/area2/units-parse.eval.ts`, `evals/area2/units-fields-and-text.eval.ts`, `evals/area4/lib.ts`, `evals/area4/construction-normal.eval.ts`, `evals/area4/construction-adversarial.eval.ts`, `ui/area2/leninput-drift.cjs`, `ui/area2/leninput-drift.png`, `findings/area-2-4.md`.
