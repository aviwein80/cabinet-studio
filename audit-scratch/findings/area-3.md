# Area 3 — Room layout and placement (worker findings)

Audited at `main` b1b6635. Read-only: nothing outside `audit-scratch/` was changed. All evals are in `audit-scratch/evals/area3/` (7 files + helper `_h.ts`), run with `npx vitest run --config audit-scratch/vitest.config.ts audit-scratch/evals/area3`.

**Eval totals: 70 evals, 51 pass, 19 fail** (6.8 s). Every failing eval asserts the correct behaviour and fails on purpose; each maps to a finding below. No machine-output switch was touched. No package was added.

**Score: 6.5 / 10** — The core of the room (arrange with corners, push at all four turns, copies, typed position, snap back, openings, undo/redo, save/reload) is solid and exact; the gaps are at the edges: corner cabinets in the wrong elevation, wall cabinets that overflow the back wall, a filler rounding trap in inch shops, a plan drag that changes height, and no help when the room is re-measured.

**Confidence: 7 / 10** — core logic was exercised directly with real demo jobs and adversarial input; nothing was checked on screen (no browser in this worker).

No finding in this area sends a wrong part to the machine: the room is display and layout only (E3-85 confirms placed room parts change no cut size, nest or program). Severities reflect wasted shop time and wrong drawings, not scrapped parts.

## Findings

| ID | Area | Severity | Title | Repro steps | Expected vs actual | File:line | Suggested fix | Effort |
|---|---|---|---|---|---|---|---|---|
| A3-01 | 3 | medium | [bug] Inch shop: setting a filler to the width the room shows throws it onto the left wall | Inch units. Room 92.47" wide (also 94.2813", 98.53125", 99.97"), bases 36+30+24, Arrange, Fill gap (one filler): filler is 2.47", shown as 2-1/2". Select the filler, type 2.5 (or 2 1/2) in Width. Or add a 2-1/2" filler by hand and Arrange. Split case: walls 92.47, 93.7, 99.97. Eval E3-12, E3-13. | Expected: the filler stays at the end of the back run; an overhang under 1/32" is tolerated (that is what the warning bar tolerates). Actual: the run is 0.5 to 0.79 mm too long for Arrange's 0.5 mm fit test, so the room re-arranges and the filler lands turned 270 on the left-wall return (e.g. x 0, y 1765.3 mm); the notice reads "F1 is 0" wider; its right end stayed where it was along the left wall."; Fill gap is offered again (62.7 mm). | src/core/room.ts:190 (fit test 0.5 mm) vs src/core/room.ts:942-944 (tolerance 1/32" in inch shops) | Use the same `pastWallTolerance(units)` in Arrange's fit test (lines 190 and 379) that `roomProblems` uses; make the "0" wider" notice say what really moved. | S |
| A3-02 | 3 | medium | [bug] A turned cabinet standing in a room corner is drawn in the wrong wall's elevation and is missing from its own | (a) Room 96"x72", six 24" tall cabinets (or six bases), Arrange: four on the back wall, the rest on the left-wall return; the last one (T6/B6) reaches the front-left corner. Open the Left wall elevation. (b) By hand: any cabinet turned 270 or 90 pushed into a corner. Eval E3-60, E3-61, E3-62. | Expected: a cabinet shows, facing you with doors/shelves, in the elevation of the wall its back is on. Actual: when the cabinet is within 40 mm of two walls, the tie goes to back, then front, then left, regardless of which way it faces; T6 is missing from the left wall and drawn end-on (no doors, no shelves) on the front wall. This is the known "elevation missing a tall cabinet when there are no bases" item; it is not specific to talls or to having no bases. | src/core/elevation.ts:23-34 (`cabinetOnWall`, tie order at line 32) | When the wall behind the cabinet (from its rotation) is among the hits, choose it; fall back to nearest wall only otherwise. | S |
| A3-03 | 3 | medium | [bug] Wall cabinets that do not fit on the back wall get no place: they stack in the front-left corner and Arrange cannot fix it | Room 96" wide. Add wall cabinets 36+36+36+30 (no bases needed). Arrange. Eval E3-06. | Expected: overflow goes somewhere sensible (as bases do, onto the left-wall return), or a clear message says they do not fit. Actual: W3 and W4 get no placement and fall back to x 0, y 0, turn 0, 54" up: on top of each other, in the front-left corner, backs to the room. An overlap is flagged, but pressing Arrange again changes nothing. | src/core/room.ts:379 (`continue` with no placement), src/core/room.ts:386-388 (fallback 0,0) | Wrap overflow wall cabinets onto the left-wall return like the floor run, or keep them in line past the wall end so "runs past a wall" explains it. | M |
| A3-04 | 3 | medium | [bug] Dragging a cabinet in the plan silently changes its typed height off the floor | Select a base, type Height off the floor 1/2" (or 34" for a wall cabinet in a room with 34-1/2" bases). With Snap on, drag the cabinet any distance in the plan. Eval E3-46. | Expected: a plan drag moves x and y only. Actual: the drag passes the cabinet height to the snap, which also snaps z to the floor, 54", the ceiling or any other cabinet's top or bottom within 1/2": 1/2" becomes 0, 34" becomes 34-1/2". No notice. The existing test (tests/library-1.test.ts:187-199) only checks the field's source text, so it does not catch this. | src/pages/RoomTab.tsx:306-307 and :349 (plan drag passes `height`), src/core/room.ts:71-78 (z snap) | Pass `height` to `snapPlacement` only from the elevation drag (RoomTab.tsx:386-392), not from the plan drag. | S |
| A3-05 | 3 | medium | [design question] Re-measuring the room moves nothing and offers no help | Hartley library (12 units on four walls, hand-laid). (a) Make the room 2" wider and 2" deeper. (b) Make it 1/2" narrower (167-1/2"). (c) Then narrow the offending unit T8 by 1/2". Eval E3-66, E3-93 (and E3-91 for the manual fix). | Expected: cabinets on the walls that moved follow them (or one button does it); narrowing a unit that runs past a wall brings it back inside. Actual: (a) the back and right elevations go empty with no warning and no gap offered, because the units are now more than 40 mm off their walls; (b) T11, T6, T7, T8 "run past a wall" and the only fix offered is "Re-arrange along the back wall", which throws away the hand layout; (c) narrowing T8 keeps it past the wall, because the end treated as "held by the wall" is the overhanging end (x moves 132" to 132.5"); X must be typed. The whole fix took 6 manual steps. | src/pages/RoomTab.tsx:470-472 (room size fields only change the size), src/core/room.ts:514-538 (`heldEnds`, line 535) | On a room size change, keep cabinets on the right and back walls on their wall (one undo step); in `heldEnds`, treat an end beyond the wall as not held so a narrower cabinet pulls back inside. | M |
| A3-06 | 3 | medium | [bug] Size changes that do not reflow neighbours: three cases left | Hand-laid rooms. (a) Base B1, tall T1 beside it, wall cabinet W1 beyond the tall; widen B1 by 6". (b) Back-wall base beside the left-wall return; make it 3" deeper. (c) Library tab: change a template's width or depth, "Update existing jobs". Eval E3-25, E3-28, E3-26. | Expected: neighbours move along, or at least a notice. Actual: (a) the tall is pushed into the wall cabinet (the pushed run only includes cabinets that overlap the changed one in height), T1+W1 overlap; (b) the deeper base overlaps the return, no notice; (c) params are replaced wholesale with no push and no back-on-wall: B2+B3 overlap and B2 goes through the back wall. All three are shown in the room's warning bar afterwards, so nothing is silent, but the user has to repair by hand. | src/core/room.ts:741-745 (run filter), src/core/room.ts:731-735 (depth change), src/core/library/propagate.ts:199-208 (`applyTemplateToJobs`, line 205) | (a) chain the push through whatever the moved cabinet would hit, by its own height range; (b) on a depth change push cabinets in front; (c) run `pushNeighbours` per changed cabinet in `applyTemplateToJobs`. | M |
| A3-07 | 3 | low | [bug] A cabinet through the ceiling or below the floor is never reported | Room height 96". Tall 84" with Height off the floor 20"; or drag a wall cabinet below the floor in an elevation. Eval E3-45. | Expected: listed like "runs past a wall". Actual: no warning; the outside check looks at x and y only. | src/core/room.ts:961 | Add z < -tol and z + height > room.height + tol to the outside check; clamp elevation drags at 0. | S |
| A3-08 | 3 | low | [design question] Fill gap is only offered on the back wall (side walls only with a corner cabinet, front wall never) | Hartley library: runs on four walls, each short of its wall. Or any run on the right wall without a corner cabinet. Eval E3-17. | Expected: a run short of its wall is offered a filler on any wall. Actual: offered for the back wall only; in the Hartley library three of four walls get nothing. Arrange likewise only knows the back wall and a left return. May be intended scope; listed because the demo job itself hits it. | src/core/room.ts:1035, :1060 (`if (!C) continue`), `Segment` has no 'front' (room.ts:86) | Compute gaps per wall from the cabinets whose backs are on it, independent of a corner cabinet. | M |
| A3-09 | 3 | low | [design question] A filler in a job of open cabinets is cut from a door board nothing else uses | Job of open bookcases (Doors: None) whose templates carry an oak door board. Fill gap. Eval E3-18 (E3-19 passes: both split fillers take the same board, as Polish-4 intends). | Expected: the filler takes a board the job already cuts (the carcass board). Actual: `jobFronts` falls back to the boxes' `doorMaterialId` when no cabinet has a front, so the filler is `mat-pb18-oak`: one more sheet type for one strip. | src/core/room.ts:1242-1250 (line 1246) | When no cabinet has a front, use the most-used carcass board. | S |
| A3-10 | 3 | low | [bug] A copy "set in front" can land partly outside the room | Hartley library: copy T9 (copy lands at x -4") or T11 (copy at x 148" to 172" in a 168" room). Eval E3-32. | Expected: the offset copy stays inside the room. Actual: the fixed 4" offset is not clamped; the overlap and the notice are shown. | src/core/room.ts:1177-1183 | Clamp the offset copy to the room. | S |
| A3-11 | 3 | low | [bug] A damaged placement in a saved file breaks the room drawings | Edit a saved job file: set a placement's rotation to 45, or x to null, or remove z. Load. Eval E3-82. | Expected: repaired on load or reported. Actual: rotation 45 makes `planNumberLabels` throw "Cannot read properties of undefined (reading '0')" (no error boundary was found, so likely a blank tab; not confirmed on screen); a null/NaN x is flagged nowhere; a missing z makes overlaps undetectable. Needs a hand-edited or damaged file, so unlikely in normal use. | src/core/normalize.ts (86 lines, placements not checked), src/core/elevation.ts:275 on | In `normalizeData`, coerce rotation to 0/90/180/270 and non-finite x/y/z to 0. | S |
| A3-12 | 3 | low | [bug] A filler is offered for a gap too small to make | Inch shop, room 90.3" or 97.3" with split fillers typed to the shown width (leaves 1.27 mm); or any 1.1 to 2.9 mm gap. Eval E3-14. | Expected: no offer below the 3 mm the filler Width field accepts. Actual: "Fill gap" offers a 1/16" filler; threshold is 1 mm. | src/core/room.ts:1100 | Use the Width field minimum (3 mm) as the lower limit. | S |
| A3-13 | 3 | low | [bug] Room undo keeps a different number of steps than documented, and is lost on reload | Make more than 50 room edits in one job, or edit two jobs alternately. Eval E3-74. | Expected (roomUndo.ts:121 comment and README wording): 50 steps per job. Actual: the last 200 steps of all jobs together; a busy second job can push out the first job's history. Stacks are in memory only. Doc mismatch more than a defect. | src/app/store.ts:314, :323; src/core/roomUndo.ts:121 | Trim per job, or change the wording. | S |

## Known-issue re-checks

| Known item | Status now | Evidence |
|---|---|---|
| Turned units keep their back on the wall when the width changes | fixed | E3-20 (turn 0/90/180/270, 6" wider and narrower), E3-21 (depth), E3-22 (every Hartley bookcase) pass |
| Stale focused-field bug (a field showing the previous cabinet's value) | fixed in the code path; not checked on screen | NumField syncs its text at render (src/components/fields.tsx); RoomTab `applyField`/`pick` commit the focused field before the selection changes (RoomTab.tsx:170-183); inspector keyed by cabinet id. UI worker to confirm. |
| Copies landing beside the original | fixed | E3-30, E3-31, E3-33, E3-34 pass. Residual: offset copies can land outside the room (A3-10) |
| Typed X / Y / Turn | fixed | E3-41, E3-42 pass (fractions, negatives, garbage refused, never NaN). Residual: a later plan drag changes typed height (A3-04) |
| "Snap back to the wall" | fixed | E3-40 passes at all four turns; position along the wall and height kept |
| Room Undo / Redo | fixed | E3-70 (18 mixed actions back and forward, exact states), E3-71 (200-move random walk), E3-72, E3-73 pass. Residual: A3-13 |
| Doors / windows / openings | fixed | E3-07, E3-50, E3-51, E3-52, E3-53 pass (all four walls, height-aware, sliding-door unit a note not a warning) |
| Custom parts in the room are display only | fixed (confirmed) | E3-85: same parts, same MPR text, same program count with and without the placed table; E3-86 group moves |
| Elevation missing a tall cabinet when there are no bases | still happens | A3-02; E3-61, E3-62, E3-60 fail. Cause is the corner tie-break, not talls or bases. The Reyes laundry case itself is fine (E3-63) |
| Elevation not updating when Doors is None | fixed at core level; not checked on screen | E3-64 passes; the elevation is recomputed on every render (RoomTab.tsx:243) |
| Open cabinets with no shelf lines | fixed | E3-64 (shelf lines at the built shelf heights), E3-90 (five per bookcase). Cabinets hit by A3-02 are drawn end-on, so show none |
| Width changes not reflowing neighbours in some cases | partly | Runs at every turn reflow (E3-20, E3-22, E3-24); three cases remain (A3-06: E3-25, E3-26, E3-28) |
| Filler fraction rounding leaving "runs past a wall" | partly | An overhang up to 1/32" is no longer flagged (E3-44), fillers land exact (E3-10, E3-11, E3-16); but typing the shown width re-arranges the room (A3-01) and leaves a 1/16" gap offer (A3-12) |
| Plan labels running together on narrow cabinets | fixed at logic level; not checked on screen | E3-68, E3-69: no label boxes overlap for 3" to 12" cabinets with 2- and 3-digit numbers. Label width is an estimate (0.58 x size per character), so real fonts need the UI worker's eye |
| Split filler taking a neighbour's door board (intended?) | by design, one odd case | Both fillers take the job's most-used front board (E3-19 passes, Polish-4). In a job with no fronts it picks an unused door board (A3-09) |

## Evals

| Eval ID | Area | File | What it checks | Result | Finding ID |
|---|---|---|---|---|---|
| E3-01 | 3 | arrange.eval.ts | L kitchen, blind-left corners: nothing overlaps or runs past a wall; left run butts the blind panel | pass | |
| E3-02 | 3 | arrange.eval.ts | L kitchen, blind-right: mirror image on the right wall | pass | |
| E3-03 | 3 | arrange.eval.ts | U kitchen, pie-cut in each back corner, bases and wall cabinets | pass | |
| E3-04 | 3 | arrange.eval.ts | Blind corner standing on the side wall, both hands | pass | |
| E3-05 | 3 | arrange.eval.ts | Real job (Ortiz kitchen) arranges clean | pass | |
| E3-06 | 3 | arrange.eval.ts | Wall cabinets that do not fit the back wall still get a place on a wall | fail | A3-03 |
| E3-07 | 3 | arrange.eval.ts | Arrange keeps out of doors and overlapping openings; survives an opening wider than its wall | pass | |
| E3-08 | 3 | arrange.eval.ts | Metric vanity in a 1200 mm alcove: Fill gap leaves the run exactly wall to wall | pass | |
| E3-09 | 3 | arrange.eval.ts | Real jobs (Patel vanity, Reyes laundry) arrange clean | pass | |
| E3-10 | 3 | fillgap.eval.ts | One filler on a gap that is no multiple of 1/16": exact, nothing flagged | pass | |
| E3-11 | 3 | fillgap.eval.ts | Split: half the gap at each end, nothing flagged | pass | |
| E3-12 | 3 | fillgap.eval.ts | One filler typed back to the shown 1/16" width stays on its wall | fail | A3-01 |
| E3-13 | 3 | fillgap.eval.ts | Split fillers typed back to the shown widths: no wrap, no new gap offer | fail | A3-01, A3-12 |
| E3-14 | 3 | fillgap.eval.ts | A gap is only offered a filler that can be made (3 mm minimum) | fail | A3-12 |
| E3-15 | 3 | fillgap.eval.ts | Gap limits: over 12" not offered (exactly 12" is not offered either, by float) | pass | |
| E3-16 | 3 | fillgap.eval.ts | Metric shop: 1 mm and 0.5 mm gaps, tolerance 0.5 mm | pass | |
| E3-17 | 3 | fillgap.eval.ts | A short run on a side or front wall is offered Fill gap too | fail | A3-08 |
| E3-18 | 3 | fillgap.eval.ts | Filler in a job of open cabinets uses a board the job already cuts | fail | A3-09 |
| E3-19 | 3 | fillgap.eval.ts | Split in a job with two door boards: both fillers take the same board | pass | |
| E3-20 | 3 | push.eval.ts | Run on each wall (four turns): middle cabinet wider/narrower, backs stay on the wall, neighbours follow | pass | |
| E3-21 | 3 | push.eval.ts | Depth changes keep the back on the wall at every turn | pass | |
| E3-22 | 3 | push.eval.ts | Hartley library: each bookcase 6" wider, back on its wall, no new overlap | pass | |
| E3-23 | 3 | push.eval.ts | A bookcase widened into the window is flagged | pass | |
| E3-24 | 3 | push.eval.ts | A room still as Arrange left it re-arranges after a width change | pass | |
| E3-25 | 3 | push.eval.ts | Hand-laid: base widened beside a tall with a wall cabinet beyond leaves no overlap | fail | A3-06 |
| E3-26 | 3 | push.eval.ts | Template pushed to existing jobs leaves no overlap and backs on the wall | fail | A3-06 |
| E3-27 | 3 | push.eval.ts | Adversarial widths (zero, negative, huge): no NaN, no throw | pass | |
| E3-28 | 3 | push.eval.ts | Hand-laid: back-wall base beside the left return made deeper leaves no overlap | fail | A3-06 |
| E3-30 | 3 | copy-position.eval.ts | A copy lands beside the original at every turn, same turn, no overlap | pass | |
| E3-31 | 3 | copy-position.eval.ts | Hartley library: each copy is beside its original or reported as set in front | pass | |
| E3-32 | 3 | copy-position.eval.ts | A copy with no free space stays inside the room | fail | A3-10 |
| E3-33 | 3 | copy-position.eval.ts | A copy keeps out of a door; an arranged room is left to Arrange | pass | |
| E3-34 | 3 | copy-position.eval.ts | Adversarial: unknown id does nothing; repeated copies fill the wall without overlap | pass | |
| E3-40 | 3 | copy-position.eval.ts | Snap back to the wall at each turn | pass | |
| E3-41 | 3 | copy-position.eval.ts | Turn keeps the footprint middle; four turns return to the start | pass | |
| E3-42 | 3 | copy-position.eval.ts | Typed X and Y: fractions and negatives apply, garbage refused, never NaN | pass | |
| E3-43 | 3 | copy-position.eval.ts | Overlap detection limits (0.5 mm), wall cabinet over a base clear | pass | |
| E3-44 | 3 | copy-position.eval.ts | Past-wall tolerance: 1/32" in inch shops, 0.5 mm metric | pass | |
| E3-45 | 3 | copy-position.eval.ts | A cabinet through the ceiling or below the floor is reported | fail | A3-07 |
| E3-46 | 3 | copy-position.eval.ts | A plan drag never changes the height off the floor | fail | A3-04 |
| E3-47 | 3 | copy-position.eval.ts | Snapping off leaves the placement; on pulls to wall, neighbour, opening edge within 1/2" | pass | |
| E3-50 | 3 | elevation-openings.eval.ts | An opening on each wall: flagged by exactly the overlap | pass | |
| E3-51 | 3 | elevation-openings.eval.ts | Height matters: base under a window clear, tall in front of it not | pass | |
| E3-52 | 3 | elevation-openings.eval.ts | Adversarial openings (past the wall, above ceiling, negative, too wide) are listed | pass | |
| E3-53 | 3 | elevation-openings.eval.ts | Sliding-door unit over the entry is a note; unmarked it is a warning | pass | |
| E3-60 | 3 | elevation-openings.eval.ts | A cabinet with its back on a wall shows facing you in that wall's elevation, corners included | fail | A3-02 |
| E3-61 | 3 | elevation-openings.eval.ts | Talls only, arranged, 96"x72" room: every tall is in its wall's elevation | fail | A3-02 |
| E3-62 | 3 | elevation-openings.eval.ts | The same with bases only | fail | A3-02 |
| E3-63 | 3 | elevation-openings.eval.ts | Reyes laundry (tall + wall cabinets, no bases): the tall is in the back elevation | pass | |
| E3-64 | 3 | elevation-openings.eval.ts | Doors None: doors drop from the elevation, shelves show at built heights | pass | |
| E3-65 | 3 | elevation-openings.eval.ts | Side walls read as seen from the room | pass | |
| E3-66 | 3 | elevation-openings.eval.ts | Room 2" bigger each way: cabinets stay on their walls or a warning says so | fail | A3-05 |
| E3-67 | 3 | elevation-openings.eval.ts | Elevation drag round trip on every wall | pass | |
| E3-68 | 3 | elevation-openings.eval.ts | Plan numbers on runs of narrow cabinets do not overlap | pass | |
| E3-69 | 3 | elevation-openings.eval.ts | Elevation numbers above narrow items take different rows | pass | |
| E3-70 | 3 | undo-persist.eval.ts | 18 mixed actions: undo to the start, redo to the end, exact states | pass | |
| E3-71 | 3 | undo-persist.eval.ts | 200-move random walk of undo/redo always lands on a recorded state | pass | |
| E3-72 | 3 | undo-persist.eval.ts | Arrange, Fill gap, width change, split are each one step | pass | |
| E3-73 | 3 | undo-persist.eval.ts | A setting changed elsewhere since the step is left alone and counted | pass | |
| E3-74 | 3 | undo-persist.eval.ts | History keeps the documented 50 steps per job | fail | A3-13 |
| E3-80 | 3 | undo-persist.eval.ts | Hartley library save and reload keeps every placement, opening, part exactly | pass | |
| E3-81 | 3 | undo-persist.eval.ts | An old job with no room loads with the default room and arranges clean | pass | |
| E3-82 | 3 | undo-persist.eval.ts | A damaged placement is repaired or reported on load and never breaks the drawings | fail | A3-11 |
| E3-85 | 3 | undo-persist.eval.ts | A placed room part changes no cut size, nest or program | pass | |
| E3-86 | 3 | undo-persist.eval.ts | Room part groups: four turns return, moves keep shape | pass | |
| E3-90 | 3 | library-perf.eval.ts | Hartley library as built: clean, all twelve units facing on four walls | pass | |
| E3-91 | 3 | library-perf.eval.ts | Re-measure 1/2" narrower: fixable by hand (6 steps) | pass | |
| E3-92 | 3 | library-perf.eval.ts | The warning bar names the right units | pass | |
| E3-93 | 3 | library-perf.eval.ts | Re-measure: narrowing the unit that is past the wall brings it inside | fail | A3-05 |
| E3-95 | 3 | library-perf.eval.ts | 100 cabinets: timings of the room functions (numbers below) | pass | |

## Ideas

| Idea ID | Area | Idea | Why it helps | Effort |
|---|---|---|---|---|
| I3-01 | 3 | "Keep on walls" when the room size changes: cabinets on the right and back walls follow their wall, as one undo step | Site re-measures are routine; today it is 6 manual steps for a 1/2" change on a 12-unit room (E3-91) | M |
| I3-02 | 3 | Store fillers at the shop's working precision (nearest 1/32" down) so the shown width and the stored width agree | Removes the hidden 2.47" vs shown 2-1/2" trap behind A3-01 at the source | S |
| I3-03 | 3 | Fill gap and Arrange for any wall, not only the back wall | The demo library has runs on four walls; three get no help | M |
| I3-04 | 3 | Include placed room parts (tables, islands) in the overlap check | A table standing through a cabinet is not flagged today | S |
| I3-05 | 3 | Do not rebuild every cabinet on every drag move (cache built cabinets by id + params; skip the full data clone during a drag) | About 40 ms of script per move at 100 cabinets (measured below), before drawing | M |
| I3-06 | 3 | Persist the room undo history per job (or say plainly that undo ends when the app closes) | A wrong Arrange found after a restart cannot be undone | M |
| I3-07 | 3 | An error boundary around the Room tab drawings | One bad placement should show a message, not a blank tab (A3-11) | S |

## Measured numbers

100 cabinets, per call, on the shared 4-core box under load (other workers running), so treat as upper bounds:

| What | ms |
|---|---|
| arrangeCabinets | 0.61 (0.10 to 0.13 unloaded) |
| roomProblems | 1.88 |
| runGaps | 0.81 |
| elevationOf (back wall) | 0.21 |
| snapPlacement | 0.24 |
| pushNeighbours | 1.18 |
| roomSnapshot (98 KB JSON each, two per undo step, up to 200 steps) | 0.74 |
| buildCabinet x 100 (RoomTab `parts` memo, redone on every job change in any view) | 23.1 |
| JSON clone of shop data, 20 jobs x 100 cabinets, 1.99 MB (store clones on every change, including each drag move) | 19.0 |

Estimate, not measured in a browser: about 40 ms of script per drag move at this size before React and three.js draw. At the demo jobs' size (12 to 20 cabinets) none of this is noticeable.

## Could not test

- Anything on screen: real drag behaviour, Alt-drag, the stale-field fix as seen by a user, label rendering with real font metrics, the 3D view, frame rate. This worker used no browser; the UI worker covers these.
- The Electron shell (save dialog, file paths).
- Whether a thrown error in the room drawings blanks the tab (A3-11) — inferred from finding no error boundary by search, not seen.
- Whether any finding is a regression: no earlier build was compared, so all are typed [bug] or [design question].

## Notes for other areas (not counted here)

- Area 2: NumField ignores a commit when the typed text equals the shown text, so a hidden 2.47" cannot be normalised by retyping 2-1/2" (src/components/fields.tsx).
- Area 4: talls get no toe kick in construction (src/core/carcass.ts:62 applies it to bases only) while the tall/bookcase builders describe sitting "on the toe kick" — worth a look.
- Area 5/6: "select by wall" in src/core/jobMaterials.ts:250-255 uses `segmentOf`, which has no front wall, so front-wall cabinets fall under "none".
- Area 10: tests/library-1.test.ts:187-199 asserts on RoomTab source text rather than behaviour; it passes while A3-04 exists.
- Area 7: no React error boundary was found by search.
