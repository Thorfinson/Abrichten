# 0194. An entry says through which door it came; a person confirms in the window what a script entered

- **Status:** Accepted, 2026-11-29. Superseded in part by [0444](0444-a-persons-word-given-outside-the-window-is-entered-by-a-script-as-its-own-state-never-as-a-confirmation.md): what a script or the assistant wrote reads as accepted on a person's word, never as confirmed in the window, once a script enters that person's acceptance in their own words.
- **Code:** `design/designModel.ts` (`VIAS`, `DesignContext.via`, `stamp`, `throughDoor`, `entryStanding`, `entryDoor`, the action `confirmInWindow`, `withoutProvenance`), `design/designSync.ts` (`applyInWindow`: the door "window"), `scripts/edit-design.mjs` (`editDesign`: the door "script", `door` in its result), `design/designChecks.ts` (`EntryReport.door`, the reason `viaScript`), `design/designText.ts` (`doorText`, `viaWord`), `design/DesignPanel.tsx`, `design/designView.ts`, `design/decisionsLog.ts`
- **Guard:** `tests/unit/design-door.test.mjs`, `tests/unit/design-decisions-log.test.mjs`, `tests/e2e/143-design-door.spec.ts`

## Context

A person decides ([intent](../intent.md), [0190](0190-the-app-and-each-project-keep-a-decisions-log-of-their-own.md)). An AI session records a person's decisions for them through `scripts/edit-design.mjs`, with their wording and their name; that is wanted. But the request said who writes (`agent: "person"`), and the entry then read exactly as if the person had typed it in the window: nothing told a decision the person had seen from one written in their name.

Two things in the format looked like a fit and are not: the action `confirm` and the field `checked` mean "checked against the model as it is now" ([0071](0071-an-entry-points-and-keeps-fingerprints.md)). They say nothing about who wrote the entry, and a script may run them.

## Decision

- **Two doors:** the window and a script. Every write records its door as `via` (`window`, `script`) where who, the kind of agent and the time already stand: in the entry's `provenance`, in each record of its `history`, in `checked`, and in a bundle's `released`.
- **The code path says the door, never the caller.** The window's write path names "window", `editDesign` names "script"; the request has no field for it, and an entry given with a door (`provenance.via`, `entered`, `confirmedInWindow`) is refused. Who writes (`agent`, `by`) is still the request's to say.
- **The entry as it stands has a door,** kept in `entered`: the door, who and when of the last write that changed what the entry says or how it stands, and a fingerprint of that (`seen`, from `entryStanding`: kind, statement, reason, wording, date, status, how known, variants, criterion, groups, provenance, links, relations, history; no value). One rule for every action, by what changed and not by the action's name:
  - through a script, the entry is entered by a script, and a confirmation no longer holds;
  - through the window, a new entry and one that was the window's are the window's; one a script entered stays the script's, because an edit is no confirmation; one whose door is not known stays so;
  - a write that leaves what the entry says alone (checked against the model, a mark "to check") moves nothing.
- **A person confirms in the window.** The action `confirmInWindow` records `confirmedInWindow` (who, when, the door, the fingerprint). It is refused through a script, whoever the request says writes, and for an AI. It is not `confirm`: "confirmed in the window" and "checked against the model" are two marks, and neither sets the other.
- **Four readings, never stored** (`entryDoor`): *confirmed* (a person confirmed it and it still is what was confirmed), *window*, *script*, and *not known*. A file written before the door was recorded reads "not known", never "window". So does an entry that no longer is what its stamp names: changed by an older build, or by hand.
- **Shown everywhere the entry is.** The panel says the door of every entry in use and offers "Confirm" for "entered by a script, not confirmed in the window" and for "not known"; history, provenance and "checked" name the door of their write. A decided entry that a script entered and nobody confirmed is not OK yet (uncertain), so the card, the light, the list of findings, the check lists of the outputs and the view an AI gets carry it; in the list of decisions in force it stands with the entry. The decisions log gives every entry its door, and says of a confirmed one that a script had entered it. The script's result names each entry's door.
- **Not known is said, not counted.** It is no reason of "not OK yet": every decided entry of every file written before would turn uncertain at once. The view an AI gets counts them in one line.
- **The door is no provenance.** `withoutProvenance` keeps `via` and both marks, without who and when, and binds them to what is left of the entry: it reads through the same door as before ([0191](0191-a-projects-decisions-log-is-a-page-built-from-its-entries.md)).
- **The format version stays 1.** An older build keeps the new fields. What it changes no longer matches the fingerprints, and reads "not known" in this build: an older build can cost a mark, it cannot make one.

## Consequences

- An AI session's entries need one click each from the person. That is the point: the click is the only thing a script cannot do.
- An edit in the window does not confirm an entry a script entered, also not setting its status to "decided" there. It stays marked until "Confirm".
- A bundle's release through the script is still accepted, since the window offers no bundles; the release now says "by a script".
- Superseding in the window, where the person would replace a decision themselves, is still not built ([0142](0142-the-design-module-writes-in-the-window-and-marks-the-outputs.md)).
- Not built: confirming several entries at once, and a filter for the entries a script entered.
