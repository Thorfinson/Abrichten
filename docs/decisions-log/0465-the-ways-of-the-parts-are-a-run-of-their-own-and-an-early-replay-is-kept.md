# 0465. The ways of the parts are a run of their own, and a play asked for too early is kept

- **Status:** Accepted, 2026-12-15. Extends [0260](0260-the-checks-that-cost-a-run-are-worked-out-in-workers-once-per-version-and-only-while-shown.md) and [0351](0351-a-steps-parts-move-into-place-along-the-way-the-check-found.md).
- **Code:** `src/renderer/src/services/checkJobs.ts` (`WaysJob`), `services/checkWorker.ts` (lane `ways`), `store/useCheckRuns.ts` (`useWays`), `components/views3d/StepPicture3D.tsx`, `StepMotion3D.tsx`, `StepFixings3D.tsx` (`known`)
- **Guard:** `tests/unit/check-jobs.test.mjs`, `tests/e2e/292-step-motion.spec.ts`, `tests/e2e/200-no-long-tasks.spec.ts`

## Context

The person who builds with the app opened a step, saw no motion, pressed replay, and it played at the fifth press. The motion waits until the insertion check has found the ways (0351). That check takes less than a tenth of a second, but it was handed over together with the build states of every step, and those take from twenty seconds to a minute on a plan of that size. Until then the button did nothing and did not say why.

## Decision

- **The insertion and the reach check are a job and a worker of their own** (`ways`), asked when a step's picture is shown. The long run still gives them with the build states, for the marks and the findings: the same two calls, so the two cannot differ.
- **What was asked for while the ways are not known is played once they are**: a step forward and the replay button alike, once. Still nothing is shown that the check did not find.

## Consequences

- A step's arrows, marks and motion are there about as soon as the workspace is.
- A third worker runs while the app is open, started only when a step is first shown.
- The step panel's lines on putting in, and the marks of the step list, still come with the long run.
