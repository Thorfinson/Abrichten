# 10 — Bracing, joints and loads in the structural check

Source: `esany/Abrichten#10` · Depends on: nothing

## User story

As someone who builds a free-standing frame from battens, I want the app's structural check to show whether the frame is braced, whether each joint holds, and whether the piece can tip, so that I can rely on the app instead of separate hand calculations.

The [intent page](../intent.md#how-far-the-structural-check-goes) sets the frame for it: the app is the one place where structure is computed; it covers what the builder has to decide (bending, supports and load paths, joints and fasteners, bracing, tipping); loads are inputs with a source; a hand calculation is a check case that tests the app; and it stays a planning aid that names the check still owed.

## Correction to the original story

The story says the check computes neither bracing, joint strength nor tipping. Two of the three have a first form since:

- **Tipping** is estimated per free-standing piece against a stated outside load, with wall fixings counted ([decision 0092](../decisions-log/0092-stability-of-a-free-standing-piece.md)).
- **Bracing** has an indicator per piece and vertical plane, "braced by …" or "not checked" ([decision 0094](../decisions-log/0094-racking-is-braced-or-not-checked.md)). So racking is no longer "not checked at all": the indicator answers, and on a large frame it answers too kindly (below, and [S40](../known-defects.md)). Until this spec is built, every answer of the statics but "does not hold" says that the joints' strength and the sideways stability are not checked, in the window, for a script and on the papers ([decision 0471](../decisions-log/0471-no-answer-reads-holds-for-what-was-not-looked-at.md)).
- **Joint strength** is not computed. Only fittings with an entered capacity are compared ([decision 0162](../decisions-log/0162-each-support-says-how-its-capacity-is-known.md)).

Built before this spec and seen to hold on a large frame planned with the app: a beam under a narrow bearing no longer reads high from its grid ([decision 0168](../decisions-log/0168-a-narrow-load-is-read-as-it-spreads.md)); a deflection limit named on a shelf gives the value a hand calculation gives ([decision 0163](../decisions-log/0163-a-deflection-limit-per-case-set-per-part.md)); a timber whose grade is entered as unknown is "not checked", never a silent C24 ([decision 0154](../decisions-log/0154-a-material-grade-names-its-class-and-source-unknown-is-not-checked.md)); a part without support says why ([decision 0164](../decisions-log/0164-a-broken-load-path-names-its-chain-and-why.md)).

So this spec is written as the difference: per criterion what the code does today, then what is missing. What is built is not specified again; the [statics guide](../user/statics.md) describes it.

## Today (checked against the code in this repository)

Paths are under `src/renderer/src/`. Line numbers are for the code this spec was written against, before anything in [Built](#built).

### Bracing

- **An indicator per piece and vertical plane.** `utils/stability.ts:281-294` (`racking`) reads the front plane and the side plane of each free-standing piece as "braced" when one part of the piece lies in that plane and is held by joints that hold to two other parts or more (`BRACE_HELD_TO` at `:278`): a sheet whose thickness lies across the plane and that spans at least half the piece's width and height there (`BRACE_SPAN` at `:276`, used at `:289`), or a diagonal, which needs no span at all (`:289`). Otherwise the plane is "not checked". The parts come from `services/static-sim.ts:2407-2431` (`stabilityParts`), the words from `services/contactText.ts:166-168`.
- **A piece is everything that hangs together** (`utils/stability.ts:160-171`, `:187-198`): parts resting on each other or joined.
- **So the answer is too kind on a large frame, and too strict on its walls** ([S40](../known-defects.md)): one diagonal in one end frame reads "braced" for a whole L-shaped frame, also for the leg it does not stand in; and sheets screwed between the posts all round a bay never count once the piece is more than twice as wide as one of them.
- **Missing:**
  - a result per bay or per connected top plate, so that a part of the piece without a brace is named;
  - what braces: a panel acting as a shear wall *with its fasteners*, a steel strap, a rigid corner. Today any joint that holds counts, a nailed 5 mm back like a screwed 18 mm panel, and nothing is said of the fasteners;
  - the direction: a plate needs walls in more than one direction, and the indicator does not say in which direction a piece is not braced.

### Joints

- **A joint holds or does not; it has no strength.** `services/static-sim.ts:2665-2670` (`fastenedJoint`) and `:2696-2701` (`jointHolds`) decide whether a joint connects ([decision 0020](../decisions-log/0020-a-joint-holds-only-when-it-can.md)). One that holds carries whatever comes.
- **The force in a joint is computed and shown, not compared.** What presses on each support is in `BoardStatic.carriedBy` (`services/static-sim.ts:2441-2472`), with the proof status "assumed: the joint's strength is not checked" for every joint and groove (`:2467`); what a joint pulls is in `BoardStatic.pulls` (`:1459-1461`).
- **Compared with a capacity** are only catalogue shelf pins, runner pairs and wall fixings (`:2461-2465`).
- **A joint without fastener data is reported, not assumed:** a screw joint without its screw holds nothing and is a contact report (`:1857-1864`). This part of the criterion is built.
- **A fastener's size is not looked at by the check.** `utils/validateProject.ts:353-374` (`validateFastener`) accepts any finite diameter and length, so a screw of length 0 loads and holds. Whether a screw reaches its second part is said only in the drilling list (`utils/drillingReach.ts`), and for a screw through a third part (`utils/fastenerPath.ts`).
- **Missing:** a capacity per joint from the fastener (type, diameter, length, number) and the timber (density, thickness, grain at the joint), following EN 1995-1-1 or a documented simplification; the comparison with the force the check already has; "not known" where the data do not give one.

### Tipping

- **Built:** `utils/stability.ts:185-273` (`pieceStability`, `onePiece`) gives each free-standing piece its weight, centre of gravity, footprint and a safety factor per direction against an outside load: a vertical load at the piece's furthest point and a horizontal push at a stated height. Rated against 1.67 (`STABILITY_REQUIRED`, `:46`).
- **The outside load is an input of the run** (`SimulationOptions.outsideLoad`, `services/static-sim.ts:703-704`), typed in the legend (`store/useUIStore.ts:343`, `:505-512`).
- **Missing:** the load is a start value in the code (`utils/stability.ts:39`, with its source in the comment) that the window holds for the session. It is not saved with the project, so a project cannot say "this piece is checked against an adult leaning on the worktop", and a script and the window can check the same file against different loads.

### Loads

- **The payload per shelf** is one number typed in the legend, 20 kg when the app starts (`store/useUIStore.ts:342`), not saved with the project. The same 20 kg is a default in the assistant's context (`services/chat.ts:14`), the impact report (`utils/impactReport.ts:154`) and the script that calls it.
- **It goes on each part, not on each area.** `services/static-sim.ts:1272-1290` (`ownLoads`): every lying part with a free top whose role holds things gets the whole number (`takesPayload`, `:176-178`; the roles without it at `:170`). A worktop in two pieces carries twice what the same worktop in one piece carries ([S43](../known-defects.md)).
- **Per part** there are a payload of its own (`Board.loadKg`, `types/furniture.ts:248`), placed loads (`Board.loads`, `:249`) and a weight from the datasheet (`Board.weightKg`, `:251`). None of them has a source.
- **An appliance placeholder without a weight** weighs 200 kg per m³ of its box (`BODY_DENSITY`, `services/static-sim.ts:137`): a constant in the code.
- **Missing:** payloads per area and per role, local loads (a person leaning, a pot on a hob) and appliance weights as project settings, each with its source, read by the window, the assistant and every script alike.

### Transparency

- **Said today:** what is not checked, in one sentence with every result (`i18n/en.json:1611-1612`); per support how its capacity is known (`BoardStatic.carriedBy`); which deflection limit a part is held against and where it comes from (`BoardStatic.deflectionCase`, `deflectionFrom`); every reason to doubt a number (`BoardStatic.unsure`, `services/static-sim.ts:625-641`); the outside load with every stability line (`services/contactText.ts:163`).
- **Not said per result:** the material values and factors a part was computed with (strength, stiffness, k_mod, k_def, γ_M). They are in the statics guide's table and in `data/materials.ts`, not at the part.
- **Not said per joint:** how the check took it. The solver knows whether a joint pressed like a contact, held as a hinge, held over its area or was clamped (`JointMode`, `services/static-fe.ts:380`; `FeOutcome.jointMode`, `:131-132`). Only "clamped" reaches the result, as the note "hangs as a cantilever" (`services/static-sim.ts:2190-2194`).

### Test

- **At the branch's base:** no hand check case runs against the app. The unit tests compare the plate and plane-stress models with textbook results on invented boards; nothing takes a hand calculation of a part of a project and asks the app for the same part.
- **Built with this spec:** see [Built](#built).

## What to build

1. **Bracing per connected top plate** (a worktop, a top, a frame of top rails joined into one): count the walls that brace it — a sheet fastened between posts with its fasteners, a diagonal, a strap, a corner held as rigid with a stated reason. Fewer than three, or all parallel, or all meeting in one line: "not braced in direction …", with the plate and the direction named. A top plate interrupted by a sink or an appliance is two plates. Never "ok": braced by what, or not braced, or not checked.
2. **A capacity per joint** from the fastener data and the timber (EN 1995-1-1, section 8, or a simplification that is written down with its source), compared with the force the check computes for that joint, shear and withdrawal apart. Without the data: "not known", never assumed.
3. **Loads as project settings with a source:** payload per area and role, local loads, appliance weights and the outside load of the stability check, saved in the project, each with where the number comes from. No load is a constant in the code; a start value is offered and marked as such.
4. **Assumptions with every result:** the material values and factors used, and for each joint how it was taken (pressing, hinge, held over its area, clamped), in the summary's level 3, the assistant's context and the script output.
5. **Hand check cases against the app:** a public format and a runner. A deviation beyond a stated tolerance fails the run; a value the app cannot give is "not comparable", never "ok".

## Acceptance criteria

From the story:

- **Bracing:** for a frame of battens, panels and connectors, the check reports for each bay whether it is braced against racking, and by what: a panel acting as a shear wall with its fasteners, a diagonal, a steel strap, or a rigid corner. A bay without bracing is reported.
- **Joints:** each joint with fasteners gets a capacity from the fastener data and the timber, following EN 1995 or an explicitly documented simplification. The check compares it with the force in that joint. Joints without fastener data are reported, not assumed.
- **Tipping:** a horizontal or vertical design load at the front edge, for example leaning on the worktop, is checked against the stabilising weight. The design loads come from project settings, not from constants.
- **Loads:** design loads (shelf loads, worktop live load, appliance weights) are inputs with a source, not assumptions inside the code.
- **Transparency:** every result shows its assumptions: material values, factors, which joint was taken as a hinge or as rigid.
- **Test:** hand check cases run against the app. A deviation beyond a stated tolerance fails the test.

## Further requirements from a piece planned with the app

A frame of posts, rails and sheets with a stone top was planned with the app and showed where the check falls short. Each case is given here in general form, with an invented model in its row in [known defects](../known-defects.md); none is an acceptance criterion yet. `tests/unit/sim-spec10.test.mjs` holds each as a test of what is wanted, marked todo, beside a control that holds today.

- **Racking is judged per connected top plate, not per piece** ([S40](../known-defects.md)). A top plate interrupted by a sink or an appliance splits the piece into parts that no longer brace each other, and nothing says so; one diagonal braces a whole L-shaped frame; walls screwed all round a bay never count. Wanted: point 1 of "What to build". At the least a diagonal braces the bay it stands in, not the piece, and a sheet screwed between two posts counts for its bay. Thin nailed back panels do not count as walls.
- **A seat block screwed to the side of a post is a support** ([S41](../known-defects.md)). A part fixed face to face to a standing part, on which another part rests, carries that part, whatever joint the resting part has to it; and its screws go into the check as shear (point 2).
- **Compression in the plane of a sheet is checked against a compressive strength** ([S42](../known-defects.md)). Without the value the part is "not checked (material value missing)", not critical and not ok. The catalogue's panel materials then need the value with its source. (Whether a part carries anything at all is a mark on the part; that is not part of this spec.)
- **Layers on a bed share load by their bending stiffness** ([S43](../known-defects.md)): a stone top on an elastic bed, a thin board under it and the board that carries both bend together, through every layer. Payload per area, not per part (point 3).
- **A thin layer in a bed is pressed, not bent** ([S44](../known-defects.md)): a few millimetres of cork or felt with a board under its whole face and a top on it takes pressure only. It gets no bending rating; where its pressure is to be checked, against a compressive strength (as two points above).
- **The strict limit of a stone top follows the load path down to the members that bend** ([S45](../known-defects.md)). Today it stops at the board directly under the stone; the battens that board is screwed to, which are what sags, keep the furniture limit. Wanted: every member the stone's load goes through until one stands (a post, the floor) is held against the stone's limit, or the card of the board says that the limit of what carries it is to be set by hand.
- **An appliance does not pass the stone limit on** ([S46](../known-defects.md)). A ceramic sink resting on two supports does not crack from their sag; the limit comes from a stone top, not from the material class of whatever rests on a part.
- **Doubled members share load** ([S47](../known-defects.md)): two battens glued along their length are one section; two screwed along their length share with slip (EN 1995-1-1 annex B), or at least by their stiffness. With the stone limit named by hand on each single batten (two points above), this turns two doubled beams critical while the pair holds by hand: the two points belong together.
- **A part turned at an angle is read as it is** ([S48](../known-defects.md)): its real box for contact, touching is no collision, and a bar between two joints is a tie or a strut, with its drillings.
- **A post with nothing under it is not "ok"** ([S49](../known-defects.md)): a standing part whose load path does not reach the floor is "without support"; a joint across more air than its fastener bridges is a finding on both parts, not a note beside an "ok".
- **"Do not load yet" names what the builder must not load** ([S51](../known-defects.md)). Today a step's caution lists a part only when its supports differ from the finished piece's (`utils/buildStates.ts:91`, `:105-110`), so it names, at every step and "only when the piece is finished", a part the finished piece's check cannot read a support for, and never a thin board that must not be knelt on before its stone lies, or a top before the frame under it is braced. Wanted: where the finished piece leaves a part without support, the step says "not known"; and a part may carry a note "do not load before …" that the builder enters.
- **A bracket across a gap is judged the same way by the drilling list and by the structural check.** The structural check counts a joint across a gap only when glue, a bed or hardware explains the gap (`services/static-sim.ts:1066-1077`, `gapExplainer` at `:2616-2639`); the drilling list decides by its own rule whether it drills such a joint (`utils/drillings.ts:147-154`, `:288-290`). One rule for both: either the bracket's own size explains the gap, and then it holds in the check and is drilled, or it does not, and then both say so.
- **A rating does not move with what shares no load path with the part,** nor with the order the parts are stored or processed in ([decision 0009](../decisions-log/0009-same-input-same-statics.md); guarded for the storage order and for parts standing apart, `tests/unit/sim-order.test.mjs`). Two things still move a result from far away: a part turned at an angle carries what lies above its bounding box (S48), and the two processing orders of a loop can give a part two loads ([S52](../known-defects.md), [decision 0025](../decisions-log/0025-loops-are-closed.md)). Where the two orders disagree by a multiple, the result is "not known", not the worse of the two as a rating.
- **Every result names its assumptions** (point 4), and **every load has a source** (point 3).

One more case belongs to [spec 04](04-drawer-runners.md): a runner travels along its part's depth whatever the assembly's front says ([S50](../known-defects.md)).

## Open questions

- **How far a joint's capacity goes.** EN 1995-1-1 gives dowel-type fasteners in shear and screws in withdrawal for timber and some panels. Glue lines, grooves, cam fittings and brackets have no such rule: "not known", or a capacity entered by the user as for a wall fixing?
- **Safety factors on the loads.** Today 100 % is the characteristic strength under a permanent load, with no factor on the load. A joint capacity after EN 1995 is a design value. One convention for parts and joints is needed before both are shown side by side.
- **What a top plate is** where no single part is one: a frame of top rails, a worktop in pieces glued to a carrier.
- **Where the load settings live:** in the project file (then they are part of the format and of a release), or in the entries file beside it, which already holds requirements with a source.
- **A rigid corner** needs a stiffness with a source ([decision 0166](../decisions-log/0166-the-whole-structure-is-not-solved-at-once-yet.md) names what exists); until then a corner braces nothing.

## Built

Of the five points of "What to build", the fifth. The cases of "Further requirements" are recorded as open rows S40 to S51 in [known defects](../known-defects.md), with their tests in `tests/unit/sim-spec10.test.mjs`.

| Point | State | Where | Test |
|---|---|---|---|
| 1. Bracing per connected top plate | not built | – | todo tests for S40 |
| 2. A capacity per joint | not built | – | – |
| 3. Loads as project settings with a source | not built | – | todo test for the payload per area (S43) |
| 4. Assumptions with every result | not built | – | – |
| 5. Hand check cases against the app | built: a public format (`abrichten-check-cases/1`: id, source, parts, load case, formula, inputs, expected values, a tolerance per value, limit, the mapping to the app) and a runner that checks every case in itself (the formula recomputed by a small parser of arithmetic, no code run) and against the app's structural check of the named parts; "not comparable" with the reason where the app has no comparable quantity, a part is missing or the loads cannot be set; a table or JSON; exit code 1 on a deviation or a case that contradicts itself ([decision 0196](../decisions-log/0196-a-hand-check-case-is-checked-in-itself-and-against-the-app.md)) | `scripts/check-cases.mjs`, [dev/check-cases.md](../dev/check-cases.md) | `tests/unit/check-cases.test.mjs` |

Acceptance criterion "Test": met by point 5 for the quantities the app has (load, span, deflection with and without creep, utilisation, stress of a material that is the same in every direction, reactions, the tipping factor). Bracing and joint capacities have nothing to compare until points 1 and 2 are built.

- **A post with nothing under it** (S49): built where a joint marks the place: a standing part whose foot joint goes across air, with nothing else at its foot, is "no adequate support" and says why ([decision 0198](../decisions-log/0198-a-standing-part-whose-foot-joint-is-across-air-stands-on-nothing.md)). The general rule (a load path that must reach the floor through what lies under the part) is open.
- **A screw of no size** holds nothing ([decision 0197](../decisions-log/0197-a-fastener-of-no-size-is-none.md), S53): the first step of "joints without fastener data are reported, not assumed" beyond a missing entry.
- **A bearing that followed the grid** (S52, a regression the same piece showed): fixed, [decision 0195](../decisions-log/0195-the-bearing-on-a-top-edge-is-all-a-part-hands-there-over-its-whole-contact.md), `tests/unit/sim-order.test.mjs`.
