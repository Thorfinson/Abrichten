# 0093. Each assembly step is checked as built, and its check list and crew are derived, never stored

- **Status:** Accepted, 2026-11-29. Superseded in part by [0322](0322-a-steps-line-carries-its-parts-and-a-part-is-named-once.md): a line of the build state and the check list carries its parts as ids; the parts not checked at a step are one line with their count. Superseded in part by [0472](0472-what-is-bought-as-one-piece-is-one-line-and-a-step-says-only-what-holds-for-it.md): the build state says "is carried and does not tip", and that swaying sideways and the screws are not checked.
- **Code:** `utils/buildStates.ts` (`buildState`, `buildStates`, `finishedState`, `stepChecks`, `TWO_PERSON_KG`, `TWO_PERSON_LENGTH_MM`), `utils/assemblySteps.ts` (`suggestSteps`, `substructureBays`, `SPLIT_SUBSTRUCTURE_PARTS`, `FRAME_LINE_MM`), the words `utils/assemblyInstructions.ts` (`buildStateLines`, `checkLines`, `wallFixingLines`), shown in `components/panels/AssemblyModePanel.tsx` and `AssemblyWorkspace.tsx`; `services/static-sim.ts` `SimulationOptions.contacts`
- **Guard:** `tests/unit/build-states.test.mjs`, `tests/unit/assembly-sequence.test.mjs`

## Context

The statics computed the finished piece only (review point R07 in [known defects](../known-defects.md#one-report-per-contact-open-review-points)). An order that installs a shelf before what carries it, or screws a bottom to one side panel before the other stands, read the same as a good one. The suggested order made one step per part role, the whole substructure in one, and a step had a title, a note and its parts, nothing about what to check or who carries what.

## Decision

- **Every step is checked as built.** For step n, the parts installed in steps 1 to n and the joints between them go through the same statics as the finished piece (`simulateStatics`), empty (no payload, nothing placed), with the wall fixings of the installed parts. It is compared with the finished piece computed the same way.
- **What it finds**, per step:
  - a part without support now that the finished piece carries: it needs a temporary support, until the first later step after which it is carried;
  - a part whose load does not reach the floor now, though it does in the finished piece: a temporary support;
  - a piece standing so far that tips on its own ([stability](0092-stability-of-a-free-standing-piece.md), centre of gravity beyond an edge): a prop, with the direction;
  - a piece only a wall fixing of unknown capacity keeps from tipping, and parts the check cannot rate now: named.
  When none of these applies, the step reads "what stands after this step stands on its own". It does not say what the outside load does at a step, nor anything about putting a part in.
- **A check list per step**, derived from the model each time: the joints made (every fastener in, the joint closed), glued joints (cannot be undone: fit dry first), standing parts (plumb), lying parts (level), a frame closed in the step (both diagonals of its front equal, with the length), wall fixings made (check the wall and the plugs; a missing capacity named), the temporary support the build state asks for, and the later steps that fasten to the parts of this step.
- **Two people** when the heaviest part of the step weighs 25 kg or more (the reference mass of ISO 11228-1 for lifting by one person) or the longest is 2 m long or more (an assumption). A part of unknown weight is named; two people are then decided by size only.
- **A finer suggestion.** A substructure of more than six parts in one assembly is suggested bay by bay: its posts grouped into frame lines along its longer axis (posts within 50 mm), the first bay the first two lines and what lies between, then one line more per bay; a rail goes into the bay where its far end lies, so every post it spans stands. A substructure spread over several assemblies gets a step per assembly. A small one in one assembly stays one step, as before.
- **Nothing is stored.** The check list, the crew and the build state follow the model and the steps; the file keeps only the steps, as before. The panel shows the shown step's build state, check list and wall fixings; the printed instruction has them on every step's page; the step list marks the steps that need two people.

## Consequences

- An order that needs a prop says so at its step, also in print. Each step costs one run of the statics (the finished piece once per version of the design); printing computes every step.
- Service and removal states (a drawer taken out, a shelf removed) are not computed. What a tool, a person leaning on it or the force of putting a part in does at a step is not checked.
- Key dimensions with tolerances per step, the person who does the step, and the reversibility of steps other than gluing are not in the check list.
