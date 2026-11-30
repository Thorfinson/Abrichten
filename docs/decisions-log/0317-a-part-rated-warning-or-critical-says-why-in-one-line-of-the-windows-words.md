# 0317. A part rated warning or critical says why in one line, in the window's words

- **Status:** Accepted, 2026-11-30. Adds to [0224](0224-outside-evaluations-come-through-one-interface-with-a-contract.md) (what an outside evaluation hands on: a part's `why`).
- **Code:** `utils/staticReason.ts` (`ratedText`, `runnerOver`); read by `scripts/evaluate-project.mjs` (a part's `why`); the words `i18n` `sim.ratedWhy`, `sim.ratedUse`, `sim.ratedSag`, with the window's `sim.labelMax`, `sim.labelBreak`, `sim.labelBuckling`, `sim.labelSag`, `sim.location`, `sim.pinLoadShort`, `sim.wallLoadShort`
- **Guard:** `tests/unit/static-reason.test.mjs`

## Context

A script's evaluation gives each part a status, a verdict and `why`: the app's own sentences for what is said about the part ("not checked: …", "no adequate support: …", "unsure: …"). A part rated warning or critical by its own numbers had none of these notes, so its `why` was empty: a script, or an assistant reading the result, saw "critical" and nothing else, where the window shows the utilisation, the place on the part where it is highest, and the sag against what is allowed. The sentences the window has for it are the short labels on the model and the cells of its table; the assistant's context has its own wording in code.

## Decision

- **One line** for a part rated warning or critical (`ratedText`): its rating, then what makes it so,
  - a fitting that carries more than it holds, first: its shelf pins, its wall fixings ([decision 0091](0091-a-wall-carries-only-through-a-wall-fixing.md)), its runner pair ([decision 0121](0121-a-runner-pair-carries-its-drawer.md)), in the words the window has for each;
  - how much it is used and where: "max. 86 %", from 100 % "Breaks · 112 %" or "Buckling · 104 %", "used most at x 470 · z 20": the place the table's "where" names, in mm along the part's face from its left, back or bottom end;
  - where it spans, its sag against what its limit allows, and the limit: "Sag 3.3 mm (allowed 1.4), limit span/720 (stone)".
- **The window's words.** The line is composed of the label and table words the window already uses; new are only the frame around them. It has one place, and the window, the list of findings and the assistant's context can read it there.
- **A script's evaluation hands it on** as the first entry of the part's `why`. A part rated ok has no such line; a part without support or not checked says why by its own notes, as before. The contract's fields do not change ([decision 0224](0224-outside-evaluations-come-through-one-interface-with-a-contract.md): `why` is text for people, a tool does not parse it).

## Consequences

- An evaluation of a file with parts rated warning or critical now says for each which number makes it so.
- Not done: the window's own level 3 and the assistant's context still compose these numbers themselves; they can read `ratedText` instead. The label on the model of a part that is critical only for its runner pair names the part's sag, which is not what fails; the line here names the runner.
