# 0472. What is bought as one piece is one line, and a step says only what holds for it

- **Status:** Accepted, 2026-12-22. Extends [0223](0223-plates-that-are-one-piece-say-so.md) and [0457](0457-a-step-may-be-built-on-the-bench-and-goes-in-as-one-piece.md). Supersedes in part [0093](0093-each-step-is-checked-as-built.md) (what "stands" claims), [0141](0141-a-part-must-come-in-along-a-straight-way.md) and [0322](0322-a-steps-line-carries-its-parts-and-a-part-is-named-once.md) (the words for a part without a way in, and that every part is asked for itself), [0167](0167-load-bearing-only-once-carried-as-finished.md) (when a part may be loaded), [0212](0212-a-step-says-what-it-builds-on-how-its-parts-come-in-and-when-a-prop-can-go.md) (which free way is named, what is only placed), [0215](0215-a-step-has-a-fixed-form-before-do-check-after.md) (the hold point's order, the diagonals, plumb and level, that an appliance has no hold point) and [0466](0466-a-bench-step-without-a-part-is-where-the-glued-pieces-are-made.md) (the glued joints belong to the step that glues).
- **Code:** `src/renderer/src/utils/supplyUnits.ts` (`supplyUnits`, `onePartOf`, `withinOnePart`, `unitName`, `itemSize`), `utils/pieces.ts` (`legsOf`, `profileOf`, `profileText`, `pieceNote`, `PieceProblem`), `utils/nameWords.ts` (`placelessName`, `kindName`), `utils/orderList.ts`, `utils/barCutting.ts` (`barPartOf`, `barSectionKey`), `utils/outputCrossCheck.ts`; `utils/buildStates.ts` (`stepChecks`, `crewParts`, `saysTwoPeople`, `carriedAsFinished`), `utils/stepFrames.ts` (`framesClosedAt`), `utils/stepPieces.ts`, `utils/assemblySteps.ts` (`PlannedStep.joints`, `AssemblyPlan.oneParts`), `utils/insertionPaths.ts` (`freeSides`), `utils/assemblyInstructions.ts` (`checkLines`, `holdPoint`, `insertionProblemLines`), `utils/findings.ts`, `services/checkJobs.ts` (`stepsProject`)
- **Guard:** `tests/unit/supply-units.test.mjs`, `tests/unit/name-words.test.mjs`, `tests/unit/step-statements.test.mjs`, `tests/unit/step-frames.test.mjs`, `tests/unit/order-list.test.mjs`, `tests/unit/step-pieces.test.mjs`, `tests/unit/build-states.test.mjs`, `tests/unit/check-jobs.test.mjs`

## Context

**The order list counted plates.** An angle is modelled as two or three plates and an appliance often as several boxes. The project can say that they are one piece ([0223](0223-plates-that-are-one-piece-say-so.md)), and every list then only added "not to be ordered one by one" to rows that still counted them one by one. An angle stood in the list as two or four strips with half its section each, an oven as three ovens. Four equal feet named by their corners were four lines.

**The lines of a step contradicted each other, or the step's own text.** They were read by rules that each looked at one part and one joint:
- "One person can do it" stood over a text that asks for two, and beside a glued piece whose battens were weighed one by one.
- The step that glues the battens listed no glued joint; the later step, where the finished piece goes in, said "cannot be undone, fit dry first" and "2 joints closed".
- "Two diagonals equal, 2100 mm" was asked of a post on a rail, with the diagonal of the box around whatever the step joined.
- "Every joint closed, no gap" stood beside "lies loose, can still be shifted".
- A block of 60 mm and a sheet of 3 mm were to be checked with a spirit level.
- "Can no longer be put in" was said of a board the text tilts in; the check asks no tilting.
- "Stands on its own" was read as "is stable", which is not computed.
- A sink of stone, which one person cannot lift out again, had no hold point, because it is an appliance and no slab.

## Decision

**Lists**

- **What is ordered is a unit** (`supplyUnits`): a part, or a piece of several plates as the one thing it is bought as. The order list, the bar plan, the sheet layout, the cost, the count of bought parts in the cut list and the cross-check read this one function, so every part stands for exactly one unit and one line.
- **A profile is ordered by its length and its real section** with the wall: "L 30 × 30 × 3 mm, 2000 mm long". The plates of one leg that lie in line count as one leg. Bars of a profile are a group of their own in the bar plan. An appliance or a body of plates has no section: it is one item with its outer size and the number of plates it is drawn from.
- **Equal bought parts are one line with their count**: the same material, role and size, whichever way round they stand, and names that differ only in where the part sits (`placelessName`: "left", "rear", ", post 2", "under the left post", a fixed list of words in both languages). Any other word that differs — a model number, a colour, a size, what a handle is for — makes two lines. A line too many costs a look, a line too few orders the wrong thing. The line has the words their names share, each part keeps its own name beside its number, and the note under the list says by what they were counted together. An appliance is only counted together under the same name.
- **The app does not guess.** Parts that merely touch, parts of one name, battens glued along their length ([0455](0455-a-glued-piece-is-made-on-the-bench-and-goes-in-as-one.md)) stay parts of their own, because someone may saw each of them. Only `Board.pieceOf` makes them one, and the note under the list says where to set it.
- **A piece that cannot be one thing to order stays its plates**, and the list of findings says why: plates apart, turned, of different materials or from different places, or some sawn and some bought ready. So does a piece of a sheet material: what is bought is the sheet. The rows of such plates in the cut list do not say "not to be cut one by one", because they are.
- **A piece waits for the site survey as soon as one of its plates does.** It is bought at the length measured there, so its line reads "open: after the site survey", never "ready to order".

**Steps**

- **What goes in as one is one thing in every line** (`stepPieces`): lifted, measured, joined and named as a whole. The plates that are one part to order are one part here too (`onePartOf`), named by the main plate, and nothing is joined or glued between them.
- **A piece that stays its plates is put together by someone.** An angle of two plywood strips is cut as two strips and glued: its joint, its glue and its hold point stay. It is put together on the bench first and goes in as one.
- **A joint belongs to the step that makes it.** Where a step glues the pieces of later steps ([0466](0466-a-bench-step-without-a-part-is-where-the-glued-pieces-are-made.md)), the glued joints are that step's, with its hold point; the step the piece goes in at says "Glued already in step 3".
- **Two people** are needed for the weight or the length of what goes in as one, or because the step's own title or text says so, in either language ("zu zweit", "two people"). A person knows of an awkward place the model does not hold. Only a negation that belongs to the two people takes it back ("two people are not needed", "alone or with two people"); one that belongs to something else in the sentence does not. In doubt it is two.
- **The diagonals are asked only of a frame**: four parts around an opening, joined at every corner, the last corner made in this step. The line names the frame's parts and the size of the opening, which is what the tape measures. The opening is the one at the corners, where the tape is held: of a side made of several parts only those count that are there at both of its corners, so a block under the middle of a rail changes nothing.
- **Joints are "closed" only where the plan closes them.** Loose, bedded and drawn-with-a-gap joints are counted apart. A joint called screwed for which the plan names no screw is said.
- **The spirit level** is for parts of 200 mm and more that are not turned at an angle, and not for a sheet under 10 mm, which bends to what it lies on.
- **Only placed** is a part nothing holds: not one that runs on slides, lies on shelf pins or hangs on the wall.
- **Not to be loaded yet** is a part while something that carries it in the finished piece is not installed. That a support is there and takes no share yet is no reason to wait.
- **The hold point keeps the order of the work**: measure, then glue, then set down the stone. It asks for plumb, level and square only before glue sets.
- **What is of stone, ceramic or glass has a hold point, also an appliance**: a sink or a hob whose main plate is of it, in a bed or glued, or too heavy for one person by the weight of the whole. An oven with a pane has none.
- **No straight way in** is what the check found, so the line says that, the step before which a way was still free, and "tilting it in is not checked". It is one line for the step and one finding for what goes in as one, and the finding is marked as unsure. Parts shut in at different steps are each named with their own step and what closes them there.
- **A standing sheet fastened to one side only comes in from its free side**, a rear panel from behind, where that way is free.
- **After the step** the line says "is carried and does not tip", and what is not checked: swaying sideways, and whether the screws hold.

**A text a person wrote is not corrected by the app.** The rules read it for one thing only, the two people.

## Consequences

- The cut list keeps a row per plate of a sawn piece, with its note, because each plate has its own size, edges and holes; what is ordered is in the order list.
- A quantity on hand cannot be stated for a profile: stock on hand knows a plain section only.
- Without "One piece with" the profiles and appliances have the lines they had, plus the note. Equal bought parts are counted together all the same.
- **Left and right of the same size are counted as one kind.** Where they are not the same item, a hinge for the left and one for the right, the names must say more than the side: the model number. The note under the list says so. A place in words the list does not know makes a line more, never one less.
- The glue between the plates of a piece bought as one is no longer in the consumables. The glue of a piece that is cut as its plates is.
- Which plates are one part depends on how the material is sold, so the checks of the steps read the stock forms too (`Project.materialStock`), also in their worker.
- "Two people" is found by its usual words. A text that asks for help in other words changes nothing, nor does one that says two people are not needed.
- Not judged as a frame: one with a part turned at an angle, one whose side is made of two parts end to end, and one whose side is thicker at one corner than at the other, whose diagonals differ when it is square.
- Nothing is stored and no field is new. An accepted finding about a glued or bench-built piece without a way in opens again: it is now about the whole piece. One about a single part stays accepted.
