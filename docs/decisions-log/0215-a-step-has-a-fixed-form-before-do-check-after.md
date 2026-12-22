# 0215. A step has a fixed form: before, do, check, after; more steps that cannot be undone get a hold point

- **Status:** Accepted, 2026-11-29. Superseded in part by [0322](0322-a-steps-line-carries-its-parts-and-a-part-is-named-once.md): a line carries its parts as ids and names them by their number; the hold point names what the step's lines list by its lead and does not list the parts again. Superseded in part by [0472](0472-what-is-bought-as-one-piece-is-one-line-and-a-step-says-only-what-holds-for-it.md): the hold point keeps the order of the work, plumb and level are asked where they can be measured, the diagonals only of a frame.
- **Code:** `utils/assemblyInstructions.ts` (`stepForm`, `phaseLines`, `holdPoint`, `stepChecksHtml`, `StepLine.kind`), `utils/buildStates.ts` (`stepChecks`: `brittle`, `toMeasure`, `play`, `adjust`), `utils/assemblyLevels.ts` (`IRREVERSIBLE`, `cannotBeUndone`), `components/panels/AssemblyModePanel.tsx`, `components/panels/AssemblyLevels.tsx` (`HoldPoint`), words under `montage.phase`, `montage.check`, `montage.hold`
- **Guard:** `tests/unit/assembly-fixed-form.test.mjs`, `tests/e2e/157-assembly-fixed-form.spec.ts`; the binder and the instruction still print one block (`tests/unit/assembly-binder-checks.test.mjs`, `tests/e2e/100-documents-headless.spec.ts`)

## Context

A step's page had every line the checks give ([decisions 0093](0093-each-step-is-checked-as-built.md), [0141](0141-a-part-must-come-in-along-a-straight-way.md), [0212](0212-a-step-says-what-it-builds-on-how-its-parts-come-in-and-when-a-prop-can-go.md)), but under the headings of the checks that made them: "Build state", "Putting in", "Check list". Someone at the bench does not ask which check a line comes from. They ask what must be done before they start, what they do, what they measure, and what they have afterwards. "Done and checked before: step 1" and "The temporary support can go after this step" stood in one list.

Only a glued joint made a step one that cannot be undone ([decision 0183](0183-the-assembly-workspace-has-three-levels.md)), and its hold point was in the window only. And the check list did not say where there is still play.

## Decision

- **Four phases, in this order,** in the step panel, the printed instruction and the binder: *before* (the earlier steps it builds on, who does it, parts cut to measure, the temporary support to have at hand, the hold point), *do* (the parts, how they come in, fasteners, hardware, wall fixings, what cannot be undone), *check* (joints, plumb, level, square, the wall, where there is play, the key dimensions to measure here), *after* (does it stand on its own, what must not be loaded yet, what is only placed, the support that can go, the later steps that depend on it).
- **One place for the form.** `stepForm` puts every line of the check list into exactly one phase (`phaseLines`); the print renders it (`stepChecksHtml`), the window takes the same lines. No line is lost and none is said twice; a test holds that for every kind of line.
- **The parts, fasteners and hardware of a step stay lists of their own** above the form in the print (what is needed for the step); in the window they are the first blocks of "do", where they are also edited.
- **More that cannot be undone.** A step is one that cannot be undone when it glues, when it sets a slab of stone or glass (the material's category) in a bed or with glue, or one too heavy for one person to lift off again (once set down, it is not lifted off without risking a break; a light pane or shelf that is only laid in is none), or when it installs a part made to measure after a site survey (`Board.origin`: its size in the model is the planned one, and a cut cannot be undone). Each gets the hold point, with words of its own for what to do before and what if it does not fit.
- **The hold point is printed.** It is words from one function (`holdPoint`) for the window and the print: why, what to do before, who, what to check, what if it does not fit. The workshop tips stay in the window.
- **Where there is play.** The check list names the parts of a step that can still be shifted — every joint of theirs made in the step only presses (laid in loose, an elastic bed) — and the parts that take up a tolerance ([decision 0153](0153-compensation-is-stated-on-the-part-that-takes-it-up.md)), with their range: set here. In the window the compensating parts stay the section that already lists them.
- **What the design module says at a step** stays its own block below the form: it is the module's, and the app is complete without it.

## Consequences

- A printed step reads top to bottom as it is worked. The headings "Build state" and "Check list" are gone from the page; their lines are under "After" and "Check".
- The binder's step pages change with the instruction's, since both print the one block; window and export command still give the same bytes.
- Old files are untouched: nothing is stored, the form is derived.
- Not built: build sections of several steps that end in a hold point of their own; the compensating part last in every tolerance chain; a report of each step that needs measuring or marking out on site; temporary supports as parts with a role.
