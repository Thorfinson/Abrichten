# 0167. A part is load-bearing at a step only once it is carried as in the finished piece

- **Status:** Accepted, 2026-11-29. Adds to [0093](0093-each-step-is-checked-as-built.md) (each step checked as built). Superseded in part by [0472](0472-what-is-bought-as-one-piece-is-one-line-and-a-step-says-only-what-holds-for-it.md): a part may be loaded once everything that carries it in the finished piece is installed, also where a support takes no share yet.
- **Code:** `utils/buildStates.ts` (`BuildState.noLoadYet`, `takesLoad`, `carriedAsFinished`, check item `noLoad`), its words `utils/assemblyInstructions.ts` (`checkLines`, `montage.check.noLoad*`), reading `services/static-sim.ts` `BoardStatic.carriedBy` (decision 0162)
- **Guard:** `tests/unit/build-states.test.mjs`

## Context

Review point R07 asked that "load-bearing only after screwing" become "only after a proven support; do not load before". The build states said which parts need a temporary support at a step and which partial piece tips. A part that rests on something at its step, but not yet on everything that carries it in the finished piece, read as fine: a worktop laid on its end posts before the middle post is in, a shelf on a rail that its bracket comes under later. Loaded then, it is loaded on a span or supports the plan does not have.

## Decision

- **Load-bearing only once carried as finished.** At each step, an installed part that things are put on (a lying part whose role holds things, or one with a payload or placed loads of its own) is "not to be loaded yet" (`BuildState.noLoadYet`) while it is without support, its load path is broken, or it hands its load to other parts than in the finished piece (`BoardStatic.carriedBy`, compared as the set of parts, floor and wall it rests on). It is named with the first later step after which it is carried as finished, or "only when the piece is finished".
- **In the check list** of the step (`noLoad`): "Do not load yet: … – not carried yet as in the finished piece, only after step 3", in the panel and in print, beside the temporary support.
- **Not proven, carried as planned.** "Carried as in the finished piece" is what the finished piece's statics computes; the joints' strength is not checked there either (decision 0162). A part carried as finished at a step is as load-bearing as in the finished piece, no more.

## Consequences

- An order that puts a worktop or shelf in before all of its supports says so at its step.
- **Not built: service and removal states** (a shelf taken out, a drawer removed or pulled out, a front off its hinges). A removal state would be the finished piece without the part that comes out, computed as the build states are; a drawer pulled out needs open states in the model (the cantilever on the open runner), which it does not have. What a person leaning on the piece or putting a part in does at a step is not checked.
