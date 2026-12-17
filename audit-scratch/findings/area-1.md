# Area 1 — MPR output correctness and machine safety (N-200 only)

Commit b1b66355f809a05ab77d552d716b8a746fafec6f. Read-only: nothing outside `audit-scratch/` was changed. No commits, no pushes.
Evals: `audit-scratch/evals/area1/*.eval.ts` (run: `npx vitest run --config audit-scratch/vitest.config.ts audit-scratch/evals/area1`).
Where an eval needed an output switch on, it was turned on only in an in-memory copy inside the eval (E1-12, E1-13, E1-51); no saved data or code was touched.

## (a) Findings

| ID | Area | Severity | Title | Repro steps | Expected vs actual | File:line | Suggested fix | Effort |
|---|---|---|---|---|---|---|---|---|
| A1-01 | 1 | critical | [bug] A hand-edited layout keeps the old board size after the board is changed in the Library; programs for the old board export with no message | 1. Open the sample job J1042 and save a hand layout (Nesting > edit > save; in the eval `job.nestEdit = layoutOf(runJob(job).nest)`). 2. Library > Materials: change the boards from 3658 x 1524 to 2440 x 1220. 3. Re-open the job and export. Eval E1-40 | Expected: an error or at least a warning, or the layout re-nested on the new board (an automatic nest needs 5 sheets). Actual: 3 programs still written with `_BSX=3658`, zero errors, no warning about the board; 117 parts/operations lie off the real 2440 x 1220 board | src/core/manualNest.ts:117-121 (saved `sheetLength`/`sheetWidth` used as-is; thickness IS re-read from the material); src/core/validator.ts:113-125 (no board check) | In `applySavedNest`, compare each saved sheet (without `offcutId`) with the material's current board size; report it in `ManualInfo` and raise an error (for example NEST_BOARD) until the layout is re-nested or saved again | S |
| A1-02 | 1 | high | [bug] A custom part whose only machining is underside holes exports with the holes silently missing | 1. Job with one custom part (600 x 400 x 18) carrying two D8 holes on the underside (face 6) and its outline. 2. Default switches (all output off). 3. Export. Eval E1-41 | Expected: blocked like every other custom part with machining (CAM_OUTPUT_OFF), or a clear warning. Actual: `custom:[{written:false, machiningOps:0, backHoles:2}]`, the MPR holds only the cut-out, 0 errors, 0 warnings. With `nesting.flipSheets` on the info line even says the holes "stay in each part's own turned-over program", which is not written either | src/core/validator.ts:483 (`machiningOps > 0` ignores `backHoles`); src/core/validator.ts:550 (CAM_BACKSIDE only when `written`); src/core/machining.ts:455-520 | Raise CAM_OUTPUT_OFF when `!c.written && (c.machiningOps > 0 or c.backHoles > 0)` | S |
| A1-03 | 1 | high | [bug] Short doors get hinge cups that overlap each other, a single hinge, or a cup breaking out of the door end, and the export check passes | 1. Wall cabinet 30 in wide, height 9 in (228.6 mm; the editor allows from 200 mm). 2. Export with defaults. Eval E1-42; more cases in `scripts/door-short.ts`, `door-short2.ts`, `sweep.ts` | Expected: cups at least one diameter apart, or an error/warning asking for a taller door. Actual: door 225.6 mm tall with two D35 cups 32 mm apart centre to centre (they overlap by 3 mm), no message. Also seen: 8 in cabinet = one hinge only; 870 mm base with one tall drawer front = doors 144-224 mm with cups 32-64 mm apart; 4 drawers + doors = 94.7 mm door with a cup 10.4 mm from its end (breaks out) | src/core/construction/carcass.ts:342 (door made when `doorH > 80`), :352 (`hingeHeights`), :26 (`hingeCount`); src/core/construction/pieCut.ts:303; no check in src/core/validator.ts | Refuse or warn when a door is too short for its hinges (two cups need about `2 x hingeFromEnd + 35 + wall`); add a general hole-to-hole and hole-to-edge clearance check to the validator (see A1-05) | M |
| A1-04 | 1 | medium | [bug] The "hole outside its part" check uses the bounding rectangle: a hole in a cut-away area (toe-kick notch, the open corner of an L part) passes | 1. Base cabinet, add a custom D5 hole to the left side at the middle of the toe-kick notch (inside the 870 x 560 rectangle, outside the notched outline). 2. Export. Eval E1-44 | Expected: OP_OUTSIDE. Actual: no error; the hole is drilled in waste (and into whatever part is nested inside an L part's open corner) | src/core/validator.ts:245-248 (`inFootprint`), :255 | Test the hole centre against the placed true outline (`inst.outline` / `lCut.sharp` through `placementTransform`), not the placement box | S |
| A1-05 | 1 | medium | [bug] No check that a hole's edge stays inside the part or clear of other holes | 1. Base cabinet, add a custom D35 hole 13 deep on the left door centred 9 mm from the long edge. 2. Export. Eval E1-43. Also 3 of 200 random cabinets in `scripts/sweep.ts` (seed 12345) | Expected: an error (the D35 cup breaks 8.5 mm out of the door edge). Actual: no validator message at all; only the centre is tested | src/core/validator.ts:251-263 (vdrill case: centre only) | Add: centre-to-outline distance >= radius (+ a small wall) as an error for blind holes, and centre distance between two holes >= sum of radii | S |
| A1-06 | 1 | medium | [bug] Two tools with the same number are accepted and never reported | 1. Machine > tool dialog: set the D5 drill's "Tool no." to 101 (the cut-out router's number). 2. Export any job. Eval E1-45 | Expected: an error (the program's `TNO=101` is ambiguous; with tool-number drilling the 5 mm holes would call the 12 mm router). Actual: no error or warning. The tool grid rejects duplicates, the tool dialog does not | src/pages/machine/ToolDialog.tsx:118 (no duplicate test; ToolGrid.tsx:54 has one); src/core/machining.ts:26-28 (`cutoutTool` takes the first match); no check in src/core/validator.ts | Validator error TOOL_DUPLICATE for any number used twice; same test in the tool dialog | S |
| A1-07 | 1 | medium | [design question] A ball-nose, bull-nose or barrel cutter can be chosen as the cut-out tool with no warning | 1. Machine > Routing > Cut-out tool: pick T105 (ball), T107 (bull) or T110 (barrel). 2. Export. Eval E1-46 | Expected: at least a warning; a round-ended tool does not cut a square edge through the board at through depth 0.3. Actual: accepted silently, part spacing and compensation use its nominal diameter | src/pages/MachinePage.tsx:285-290 (lists every router); src/core/machining.ts:26-28 | Offer only flat-ended routers for cut-out (the `squareEnd` rule already used for pockets), or raise a validator warning | S |
| A1-08 | 1 | medium | [design question] Shop data that arrives with machine-output switches ON keeps them on with no notice | 1. Settings > Storage > Import from a database file, choosing a file saved with output switches on (or load such a data file). Eval E1-15 | Expected: switches reset to off, or the "Replace the shop data?" dialog lists which output switches the file turns on. Actual: 8 output switches stay on after `normalizeData`; the dialog shows only counts | src/core/normalize.ts:81; src/pages/settings/StorageSection.tsx:112-127; src/app/store.ts:194 | On import/replace, list the output switches that are on in the incoming file and ask, or force them off | S |
| A1-09 | 1 | low | [design question] A drill up to 1 mm off the hole is reported only as an info line | 1. Machine page: drill tolerance 1 (the largest the field accepts). 2. Remove the 5 mm drill. 3. Export a cabinet. Eval E1-25 | Expected: a warning once the difference is past a fit-critical size (5 mm system holes drilled 6 mm will not hold shelf pins or Euro screws). Actual: DRILL_MATCHED, severity info, export allowed | src/core/validator.ts:166-173; src/pages/MachinePage.tsx:268-272 (tolerance field, max 1) | Make DRILL_MATCHED a warning above about 0.25 mm, or lower the field's maximum | S |
| A1-10 | 1 | low | [bug] Bad machine numbers from a hand-edited or imported file are not caught: negative through depth, non-number tool number | 1. In a data file set `machine.throughDepth` to -1 (the page itself allows 0 to 3 only). 2. Export. Eval E1-47; `scripts/adv1.ts` | Expected: an error. Actual: every cut-out written `ZA="1"` (1 mm of board left), through holes `TI=17` in 18 mm, no error. Also: a drill number that is not a number writes `TNO="NaN"` with no error; `spoilboardAllowance` not a number switches all depth checks off | src/core/machining.ts:612 and :525; src/core/validator.ts:96 (only the upper side is tested) | A validator backstop: every machine/settings number must be finite and in range (through depth >= 0), else error MACHINE_VALUE | S |
| A1-11 | 1 | low | [bug] Machine text fields are written into the MPR header without cleaning | 1. In a data file set `machine.mat` to `HOMAG"` + line break + `INCH="1`. 2. Export. Eval E1-48 | Expected: the value stays inside its own line (job name, number and customer are cleaned: E1-55 passes). Actual: a second header line `INCH="1"` is injected. Only reachable through a corrupt or crafted data file (the page uses fixed lists) | src/core/mpr/writer.ts:311-313 (`OP`, `FM`, `MAT` via `w.kv` without `mprText`) | Pass every header string through `mprText` | S |
| A1-12 | 1 | low | [bug] Export file names collide or get too long for unusual job numbers | 1. Job numbers "😀" and " " (or any with no Latin letter or digit). 2. Export both. Evals E1-52, E1-53 | Expected: each job has its own file names; no name over 255 characters. Actual: both export `_S01_PB18-WHT.mpr` and `-_cutlist.csv` (one overwrites the other in a shared folder); a 300-character job number gives 317-character names | src/core/machining.ts:355-359 (`safeName`, `sheetProgramName`); src/core/output.ts (file base) | Fall back to the job id when the cleaned number is empty; cap the length | S |
| A1-13 | 1 | low | [design question] Accented letters other than German ones become "?" in program comments | 1. Customer "Café Ñandú". 2. Export. Eval E1-54 | Expected: kept (the file is written as CP1252, which has them) or folded to "Cafe Nandu". Actual: `Caf? ?and?` in the header comment | src/core/mpr/writer.ts:28 (`mprText`) | Fold accents to the base letter before the "?" fallback | S |
| A1-14 | 1 | low | [design question] Six machine-safety rules have no existing test that fails when the rule is removed | In a throwaway copy remove one rule at a time and run 39 existing test files (table f): OP_OUTSIDE for holes (V6), DEPTH for a cut-out deeper than the tool reach (V13), OP_HITS_NEIGHBOUR for groove run-out (V21), OUT_OF_SHEET for grooves (V23), THIN_FLOOR (V9), horizontal-drill Z from the top face (M9) | Expected: at least one test fails per rule. Actual: all pass; no test file even names OP_OUTSIDE or THIN_FLOOR. Six more rules survive alone only because a twin rule covers them | src/core/validator.ts:255, :261, :278, :274, :338; src/core/machining.ts:547 | Add one small validator test per rule (the audit evals E1-32 and E1-34 already catch V6 and V13 and can be copied) | S |

Notes that are not findings: PLACEHOLDER_TOOLS, MACHINE_PLACEHOLDER, UNCONFIRMED, SIMULATE, HORIZONTAL_SKIPPED and MACHINE_CANNOT (saw grooves without a saw unit) all appeared as designed. A1-03 meets the letter of "critical" (wrong drilling that passes the check); it is rated high because the result is a scrapped door at unusual sizes, not a machine hazard.

## (b) Known-issue re-checks

| Known item | Status now: fixed / still happens / partly / not checked | Evidence |
|---|---|---|
| Drill tolerance and matched drill diameter (Polish rounds) | fixed | E1-20 (7.938 mm hole writes `DU="8"`, comment "D7.938 drilled D8", DRILL_MATCHED names T203), E1-21 (outside tolerance = TOOL_MISSING, never a silent drill), E1-22 (nearest wins, exact first, reach respected, `TNO` in tool-number mode), E1-24 (no substitution in any real kitchen). Mutants W4, M5, M11, V11 in table (f). Open design question A1-09 |
| The 6 mm drill (Polish rounds) | fixed | E1-23: TANDEM runner holes drilled D6 by T205; an old placeholder tool table gets the drill on load; a real table without a 6 mm drill is refused (TOOL_MISSING) |
| A saved hand layout not flagged after its parts change size | partly | Fixed for size changes: E1-36 (NEST_SIZE "4 part(s) changed size … (#1, #2, #7, #3)", clashes refused, program at the new size). Not flagged: a layout saved before the fix (no stored sizes; clashes are still refused) and, new, a changed BOARD size (A1-01, E1-40). A thinner board after saving is handled (E1-37) |
| Flip-side output | fixed | E1-51: nothing planned or written by default; with flip sheets on and output switches off the side-1 program is planned but not written and the files are byte-identical. Gap for underside-only custom parts: A1-02 |
| L-part output | fixed | E1-50: 2 corner kitchens x 3 inside-corner radii: cut-out is the true L (area within 0.3 %), clockwise, closed, every hole inside the outline, not the bounding rectangle; E1-02 lint clean. Gap in the validator for holes in the open corner: A1-04 |
| Golden MPR files byte-identical | fixed | `npx vitest run tests/mpr.test.ts tests/cam-golden.test.ts tests/validator.test.ts`: 3 files, 52 passed, 1 skipped, 9.8 s, no golden difference. UPDATE_GOLDEN never set |

## (c) Evals

| Eval ID | Area | File | What it checks | Result | Finding ID |
|---|---|---|---|---|---|
| E1-01 | 1 | audit-scratch/evals/area1/real-jobs.eval.ts | Every real job exports with no export-check error (library job: only custom parts blocked) | pass | |
| E1-02 | 1 | audit-scratch/evals/area1/real-jobs.eval.ts | Every MPR passes an independent text lint: units, header, in-sheet, depths, tools, direction, compensation side, hold-down order, holes inside the true outline | pass | |
| E1-03 | 1 | audit-scratch/evals/area1/real-jobs.eval.ts | The text holds exactly the job: one cut-out per part, every drill and groove, nothing extra | pass | |
| E1-04 | 1 | audit-scratch/evals/area1/real-jobs.eval.ts | Every MPR round-trips through both app readers and is deterministic | pass | |
| E1-05 | 1 | audit-scratch/evals/area1/real-jobs.eval.ts | Bytes are ASCII/CP1252-safe, file names safe and unique, identical output in inch and mm shops | pass | |
| E1-06 | 1 | audit-scratch/evals/area1/real-jobs.eval.ts | Every real job says SIMULATE and PLACEHOLDER_TOOLS and has zero blocking errors | pass | |
| E1-10 | 1 | audit-scratch/evals/area1/switches.eval.ts | All 12 machine-output switches off by default and after normalising empty or old data | pass | |
| E1-11 | 1 | audit-scratch/evals/area1/switches.eval.ts | Defaults: a custom part with machining writes only its cut-out and the job is blocked | pass | |
| E1-12 | 1 | audit-scratch/evals/area1/switches.eval.ts | Rotary, 3+2 and 5-axis parts are never nested, never in a program, and block the export (also with every switch on in memory) | pass | |
| E1-13 | 1 | audit-scratch/evals/area1/switches.eval.ts | With every switch on (in memory) 3D finishing still cannot reach a program | pass | |
| E1-14 | 1 | audit-scratch/evals/area1/switches.eval.ts | A template or script post can never write for the N-200 | pass | |
| E1-15 | 1 | audit-scratch/evals/area1/switches.eval.ts | Loaded shop data with output switches on does not keep them on silently | fail | A1-08 |
| E1-20 | 1 | audit-scratch/evals/area1/drills.eval.ts | 7.938 mm hole takes the 8 mm drill, `DU="8"` written, the match is reported | pass | |
| E1-21 | 1 | audit-scratch/evals/area1/drills.eval.ts | A hole outside the tolerance is refused | pass | |
| E1-22 | 1 | audit-scratch/evals/area1/drills.eval.ts | Nearest drill wins, exact first, never one that cannot reach | pass | |
| E1-23 | 1 | audit-scratch/evals/area1/drills.eval.ts | The 6 mm drill: runner holes drilled D6 by T205, old tables upgraded on load | pass | |
| E1-24 | 1 | audit-scratch/evals/area1/drills.eval.ts | Every hole of the real kitchens is drilled at its own diameter | pass | |
| E1-25 | 1 | audit-scratch/evals/area1/drills.eval.ts | A drill 1 mm off is more than an info line | fail | A1-09 |
| E1-30 | 1 | audit-scratch/evals/area1/adversarial.eval.ts | Holes and grooves that would break through thin stock are refused | pass | |
| E1-31 | 1 | audit-scratch/evals/area1/adversarial.eval.ts | A part larger than the board and a board larger than the table are refused | pass | |
| E1-32 | 1 | audit-scratch/evals/area1/adversarial.eval.ts | A custom hole off its part, or on another part, is refused | pass | |
| E1-33 | 1 | audit-scratch/evals/area1/adversarial.eval.ts | A hand layout with a part off the sheet, overlapping, too close or turned against the grain is refused | pass | |
| E1-34 | 1 | audit-scratch/evals/area1/adversarial.eval.ts | Past the spoilboard, no cut-out tool, a tool too short: all refused | pass | |
| E1-35 | 1 | audit-scratch/evals/area1/adversarial.eval.ts | Spacing under the cut-out tool is refused whatever the nesting settings say | pass | |
| E1-36 | 1 | audit-scratch/evals/area1/adversarial.eval.ts | A saved hand layout is flagged when parts change size, refused when they clash | pass | |
| E1-37 | 1 | audit-scratch/evals/area1/adversarial.eval.ts | A board made thinner after a hand layout was saved is written at the new thickness or refused | pass | |
| E1-40 | 1 | audit-scratch/evals/area1/adversarial.eval.ts | A board made smaller after a hand layout was saved must not export for the old board | fail | A1-01 |
| E1-41 | 1 | audit-scratch/evals/area1/adversarial.eval.ts | Underside-only holes on a custom part must not be dropped silently | fail | A1-02 |
| E1-42 | 1 | audit-scratch/evals/area1/adversarial.eval.ts | Hinge cups on a 9 in high wall cabinet must not overlap | fail | A1-03 |
| E1-43 | 1 | audit-scratch/evals/area1/adversarial.eval.ts | A hole whose edge breaks out of its part is refused | fail | A1-05 |
| E1-44 | 1 | audit-scratch/evals/area1/adversarial.eval.ts | A hole in the cut-away toe-kick notch is refused | fail | A1-04 |
| E1-45 | 1 | audit-scratch/evals/area1/adversarial.eval.ts | Two tools with the same number are refused | fail | A1-06 |
| E1-46 | 1 | audit-scratch/evals/area1/adversarial.eval.ts | A ball, bull or barrel cutter as the cut-out tool is at least warned about | fail | A1-07 |
| E1-47 | 1 | audit-scratch/evals/area1/adversarial.eval.ts | A negative through depth is refused | fail | A1-10 |
| E1-48 | 1 | audit-scratch/evals/area1/adversarial.eval.ts | Machine text cannot break out of its MPR header line | fail | A1-11 |
| E1-50 | 1 | audit-scratch/evals/area1/misc.eval.ts | L parts: cut-out is the true L, clockwise, closed, holes inside, at 3 corner radii | pass | |
| E1-51 | 1 | audit-scratch/evals/area1/misc.eval.ts | Flip side: nothing written by default or with output switches off | pass | |
| E1-52 | 1 | audit-scratch/evals/area1/misc.eval.ts | Two different jobs never export under the same file name | fail | A1-12 |
| E1-53 | 1 | audit-scratch/evals/area1/misc.eval.ts | A 300-character job number does not give a file name over 255 characters | fail | A1-12 |
| E1-54 | 1 | audit-scratch/evals/area1/misc.eval.ts | Accents survive (or are folded) in program comments | fail | A1-13 |
| E1-55 | 1 | audit-scratch/evals/area1/misc.eval.ts | Quotes, line breaks and macro text in job name, number and customer stay inside their value | pass | |

Totals: 41 evals, 27 pass, 14 fail (every fail is tied to a finding above).

## (d) Ideas

| Idea ID | Area | Idea | Why it helps | Effort |
|---|---|---|---|---|
| I1-01 | 1 | Re-read the written MPR text at export and check it against the real board, tool table and true part outlines (the approach of `audit-scratch/evals/area1/_check.ts`) | Checks what is actually on disk, independent of the in-memory model; it caught A1-01, A1-03, A1-04, A1-05, A1-06 without knowing the code paths | M |
| I1-02 | 1 | Put the export gate inside `buildFiles` (refuse, or stamp the files, when the job has errors) instead of only in the Output tab, Program manager and batch | One place to keep safe; today any new caller of `buildFiles` writes a blocked job | S |
| I1-03 | 1 | One validator backstop for numbers: every machine, settings and operation number finite and in range | Stops `NaN`, negative depths and similar from hand-edited or imported files ever reaching a program (A1-10) | S |
| I1-04 | 1 | Tool-table integrity check on the Machine page and in the validator: unique numbers, diameter > 0, flat end for cut-out | Covers A1-06 and A1-07 in one rule | S |
| I1-05 | 1 | Stamp a saved hand layout with what it was made for (board size, thickness, spacing, cut-out tool) and compare on load | Generalises the NEST_SIZE fix so the next stale-layout case (A1-01) is caught by design | S |
| I1-06 | 1 | Hole clearance rule: hole to part edge and hole to hole, used by both the cabinet rules and custom holes | Covers A1-03 and A1-05 and gives the user a reason ("door too short for two hinges") | M |
| I1-07 | 1 | Add tests for the mutants that survived in table (f) | Locks in the checks the suite does not currently defend | S |
| I1-08 | 1 | When shop data is imported, show which output switches the file turns on | Keeps "all machine output off" true across imports (A1-08) | S |

## (e) Score

Score: **7 / 10**. Verdict: ordinary cabinet jobs produce correct, repeatable N-200 text and every "off" switch holds, but the export check has gaps at the edges: a stale board size in hand layouts, a bounding-box hole test, no hole clearance test, and underside-only custom parts.

Confidence: **7 / 10**. The MPR text was checked by an independent lint and by both app readers, not by woodWOP or a machine.

Measured:
- Real jobs: 24 cases (9 jobs each in a mm shop and an inch shop: sample J1042, single base, three US kitchens/rooms, vanity, pie-corner kitchen, U kitchen, bookcase wall; the library job in both; metric vanity, a revision, a saw-groove variant and a horizontal-unit variant), 1,428 nested parts, 153 MPR files, 3.95 MB of text: 15,992 vertical drillings, 14 horizontal, 1,428 cut-outs, 820 pockets, 29 saw grooves. Lint violations: 0. Reader errors: 0. Output identical in mm and inch shops.
- Random sweep (`audit-scratch/evals/area1/scripts/sweep.ts`, seed 12345): 200 cabinets inside the editor limits: 197 clean, 0 crashed, 3 silently wrong (all hinge cups or runner holes too close to a door/part edge: A1-03, A1-05).
- Area 1 evals: 41 run, 27 pass, 14 fail; about 35 s for the folder.
- Existing tests re-run on their own: `tests/mpr.test.ts`, `tests/cam-golden.test.ts`, `tests/validator.test.ts`: 52 pass, 1 skipped, no golden difference.
- Mutation spot checks: 56 single changes in writer / machining / validator / pipeline: 44 killed, 6 survive only because a twin rule covers them (each twin group is killed when removed together), 6 survive outright (A1-14). Every writer mutant (13 of 13) and every output-switch mutant (6 of 6) was killed.

Could not test:
- Loading the files in woodWOP or running them on an N-200 (no woodWOP here; no vendor software was decompiled or examined). Macro field names and meanings are taken from the app own golden files.
- The real tool table and machine data (the app ships placeholders; PLACEHOLDER_TOOLS and UNCONFIRMED appear as designed).
- Lead-in / lead-out geometry of the cut-out (`MDA="SEN"`): woodWOP computes it, so whether an approach move touches a neighbour at the minimum spacing cannot be shown from the text.
- Vacuum hold-down and small-part movement.
- The Output tab gate in the running app: read in code only (src/pages/JobPage.tsx, `blocked = counts.error > 0`); this fork did not start the app (UI worker only).
- Mutation checks ran against 39 of the 100 test files (the full suite was not run per mutant on the shared machine), stopping at the first failing test, so "killed by" names one test, not all.

## (f) Mutation spot checks

56 single-line changes, each made in a throwaway copy (`/tmp/claude-0/s/474220892681/scratchpad/mut-area1/`), never in the repository; the copy was checked identical to the repository `src/` after the runs. First pass: 23 existing test files (mpr, validator, cam-golden, nest-manual, polish-1..4, construction, kitchen-2/3/3c, job-1, library-1, hardware-patterns, nesting, nest-flip, nest-shared, nest-bridges, program-manager, program-read, cam-native, stage2-exit). Survivors were run again against 16 more files (nesting-shape, nest-areas, confirm, cam-saw-face, cam-solid-recognition, script-posts, batch, batch-machines, cam-doors, library-edit, design; for P3 the cam-3d files), then against the area-1 audit evals. Scripts and raw results: `audit-scratch/evals/area1/scripts/mutate.mjs`, `mutate2.mjs`, `mutate3.mjs`, `mutate4.mjs` and `mut-results.json`, `mut-results2.json`, `mut-results3.json`.

Totals: 44 killed, 6 survived as redundant checks, 6 survived outright.

| Mutant | File:line | Change made (in the throwaway copy only) | Result | Killed by (first failing test) / note |
|---|---|---|---|---|
| W1 | src/core/mpr/writer.ts:72 | vertical drill: XA and YA swapped | killed | cam-golden.test.ts > ref01 Rectangle with four holes |
| W2 | src/core/mpr/writer.ts:74 | vertical drill: through/blind mode swapped (LSL<->LS) | killed | cam-golden.test.ts > ref01 Rectangle with four holes |
| W3 | src/core/mpr/writer.ts:75 | vertical drill: depth TI + 1 mm | killed | cam-golden.test.ts > ref01 Rectangle with four holes |
| W4 | src/core/mpr/writer.ts:61 | DU writes the hole diameter, not the matched drill (Polish-1 fix undone) | killed | polish-1.test.ts > 8-9: the cabinet MPR asks for the matched drill (DU=8) and the checker says which drill was matched |
| W5 | src/core/mpr/writer.ts:202 | cut-out radius compensation side swapped (WRKL<->WRKR) | killed | nest-shared.test.ts > sample kitchen: measured cut length at least 15 % shorter, part sizes and places unchanged, checks clean |
| W6 | src/core/mpr/writer.ts:213 | cut-out ZA sign flipped (stops above the underside) | killed | mpr.test.ts > single base cabinet, router-pocket grooves, drills by diameter |
| W7 | src/core/mpr/writer.ts:314 | header INCH="1" | killed | mpr.test.ts > single base cabinet, router-pocket grooves, drills by diameter |
| W8 | src/core/mpr/writer.ts:330 | _BSX written from the sheet width | killed | mpr.test.ts > single base cabinet, router-pocket grooves, drills by diameter |
| W9 | src/core/mpr/writer.ts:206 | cut-out tool number + 1 | killed | mpr.test.ts > single base cabinet, router-pocket grooves, drills by diameter |
| W10 | src/core/mpr/writer.ts:203 | cut-out stops one element early (outline not closed) | killed | mpr.test.ts > single base cabinet, router-pocket grooves, drills by diameter |
| W11 | src/core/mpr/writer.ts:112 | pocket LA/BR swapped | killed | mpr.test.ts > single base cabinet, router-pocket grooves, drills by diameter |
| W12 | src/core/mpr/writer.ts:419 | line ends LF instead of CRLF | killed | mpr.test.ts > single base cabinet, router-pocket grooves, drills by diameter |
| W13 | src/core/mpr/writer.ts:115 | pocket depth TI + 1 mm | killed | mpr.test.ts > single base cabinet, router-pocket grooves, drills by diameter |
| M1 | src/core/machining.ts:525 | through hole depth = thickness MINUS through depth | killed | mpr.test.ts > single base cabinet, router-pocket grooves, drills by diameter |
| M2 | src/core/machining.ts:612 | cut-out za = +throughDepth (not through) | killed | mpr.test.ts > single base cabinet, router-pocket grooves, drills by diameter |
| M3 | src/core/machining.ts:400 | rotated placement mirrored | killed | mpr.test.ts > single base cabinet, router-pocket grooves, drills by diameter |
| M4 | src/core/machining.ts:398 | half-turn placement: X not turned | killed | nesting-shape.test.ts > interlocks triangles that the rectangular engine has to box (second pass) |
| M5 | src/core/machining.ts:385 | findDrill ignores the tolerance (nearest drill of any diameter) | killed | polish-1.test.ts > 8: a hole takes the nearest drill within the tolerance (0.1 mm by default), never outside it |
| M6 | src/core/machining.ts:381 | findDrill ignores the drill reach (max depth) | killed | polish-1.test.ts > 8: a hole takes the nearest drill within the tolerance (0.1 mm by default), never outside it |
| M7 | src/core/machining.ts:605 | cut-out direction reversed | killed | mpr.test.ts > single base cabinet, router-pocket grooves, drills by diameter |
| M8 | src/core/machining.ts:576 | open groove gets no run-out past the edge | killed | mpr.test.ts > single base cabinet, router-pocket grooves, drills by diameter |
| M9 | src/core/machining.ts:547 | horizontal drill Z not measured from the top face | survived | no existing test in 39 files; no audit eval either |
| M10 | src/core/machining.ts:622 | horizontal drilling written without a horizontal unit | killed | kitchen-2.test.ts > the cut list, nesting and labels carry every new part with its size, edges and grain |
| M11 | src/core/machining.ts:362 | default drill tolerance 0.1 -> 0.5 mm | killed | polish-1.test.ts > 8: a hole takes the nearest drill within the tolerance (0.1 mm by default), never outside it |
| M12 | src/core/machining.ts:382 | exact drill match loosened 0.01 -> 0.6 mm | killed | polish-1.test.ts > 8: a hole takes the nearest drill within the tolerance (0.1 mm by default), never outside it |
| M13 | src/core/machining.ts:484 | custom-part machining reported as written with the switch off | killed | cam-native.test.ts > off by default: only the cut-out is written and CAM_OUTPUT_OFF blocks MPR export |
| V1 | src/core/validator.ts:188 | OUT_OF_SHEET (part placement) removed | survived (redundant check) | survives alone; killed when its twin V17 is removed too (validator.test.ts > flags parts outside the sheet) |
| V2 | src/core/validator.ts:190 | THICKNESS removed | killed | kitchen-3.test.ts > the L parts nest once each with their inside-edge banding, cut and labelled; the MPR cuts the L |
| V3 | src/core/validator.ts:193 | GRAIN removed | killed | nest-manual.test.ts > edits are re-validated: overlap, too close for the tool, closer than the spacing, off the sheet, against the grain |
| V4 | src/core/validator.ts:227 | OVERLAP removed | killed | nest-manual.test.ts > edits are re-validated: overlap, too close for the tool, closer than the spacing, off the sheet, against the grain |
| V5 | src/core/validator.ts:228 | SPACING removed | killed | nest-manual.test.ts > edits are re-validated: overlap, too close for the tool, closer than the spacing, off the sheet, against the grain |
| V6 | src/core/validator.ts:255 | OP_OUTSIDE (hole) removed | survived | no existing test; audit eval E1-32 catches it |
| V7 | src/core/validator.ts:257 | DEPTH (through hole past spoilboard) removed | survived (redundant check) | survives alone; killed together with V12 and V14 (validator.test.ts > flags through cuts deeper than the spoilboard allowance) |
| V8 | src/core/validator.ts:259 | DEPTH (blind hole breaks through) removed | killed | validator.test.ts > flags blind holes that would break through |
| V9 | src/core/validator.ts:261 | THIN_FLOOR removed | survived | no existing test in 39 files; no audit eval either |
| V10 | src/core/validator.ts:253 | TOOL_MISSING (vertical drill) removed | killed | polish-1.test.ts > 8: outside the tolerance the hole is refused, never matched silently |
| V11 | src/core/validator.ts:151 | DRILL_TOLERANCE removed | killed | polish-1.test.ts > 9: a custom part with T203 picked for a 5/16 in hole writes DU=8; a drill outside the tolerance blocks the export |
| V12 | src/core/validator.ts:336 | DEPTH_SPOILBOARD (cut-out) removed | survived (redundant check) | survives alone; killed together with V7 and V14 |
| V13 | src/core/validator.ts:338 | DEPTH (cut-out deeper than the tool reach) removed | survived | no existing test; audit eval E1-34 catches it |
| V14 | src/core/validator.ts:97 | DEPTH_SPOILBOARD (machine through depth) removed | survived (redundant check) | survives alone; killed together with V7 and V12 |
| V15 | src/core/validator.ts:175 | OFF_TABLE removed | killed | kitchen-2.test.ts > 8: export-check sizes follow the inch switch (SMALL_PART, off-table sheets, construction sizes); mm stays as it was |
| V16 | src/core/validator.ts:272 | DEPTH (groove cuts through) removed | killed | validator.test.ts > flags grooves deeper than the material |
| V17 | src/core/validator.ts:340 | OUT_OF_SHEET (cut-out outline leaves the sheet) removed | survived (redundant check) | survives alone; killed together with V1 |
| V18 | src/core/validator.ts:109 | NOT_NESTED downgraded to a warning | killed | validator.test.ts > reports parts that cannot be nested |
| V19 | src/core/validator.ts:483 | CAM_OUTPUT_OFF removed | killed | stage2-exit.test.ts > parallel finishing: simulated without gouges or collisions; the panel round the relief is untouched; the export checker and the program read back agree |
| V20 | src/core/validator.ts:121 | NEST_SIZE removed | killed | polish-3.test.ts > 8: a hand-saved layout flags parts that changed size since (as it flags a material change) and offers the automatic nest |
| V21 | src/core/validator.ts:278 | OP_HITS_NEIGHBOUR (groove run-out) removed | survived | no existing test in 39 files; no audit eval either |
| V22 | src/core/validator.ts:91 | TOOL_MISSING (cut-out router not in table) removed | survived (redundant check) | survives alone; killed together with the per-cut-out TOOL_MISSING at validator.ts:334 (validator.test.ts > flags a missing cut-out router) |
| V23 | src/core/validator.ts:274 | OUT_OF_SHEET (groove outside the sheet) removed | survived | no existing test in 39 files; no audit eval either |
| P1 | src/core/pipeline.ts:81 | saved hand layout ignored | killed | job-1.test.ts > a hand-saved layout: parts whose board changes are counted in the preview and flagged by the nest as today |
| P2 | src/core/pipeline.ts:86 | custom-part MPR output on regardless of the switch | killed | stage2-exit.test.ts > parallel finishing: simulated without gouges or collisions; the panel round the relief is untouched; the export checker and the program read back agree |
| P3 | src/core/pipeline.ts:87 | 3D MPR output on regardless of the switch | killed | cam-3d-flat-helical.test.ts > raised panel: every level pass is one contour at its floor depth; written only with both switches on (off by default) (second pass) |
| P4 | src/core/pipeline.ts:92 | shared-line output on regardless of the switch | killed | nest-shared.test.ts > sample kitchen: measured cut length at least 15 % shorter, part sizes and places unchanged, checks clean |
| P5 | src/core/pipeline.ts:91 | bridge output on regardless of the switch | killed | nest-bridges.test.ts > switch off (default): groups shown, programs unchanged |
| P6 | src/core/pipeline.ts:98 | flip-side output on regardless of the switches | killed | nest-flip.test.ts > output off: the side-1 program is only shown; underside holes stay in the per-part program |
| P7 | src/core/pipeline.ts:106 | validator result thrown away | killed | nest-flip.test.ts > output off: the side-1 program is only shown; underside holes stay in the per-part program |

