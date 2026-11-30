# 0342. The assistant's entries are proposals that read "not confirmed", and it decides nothing

- **Status:** Accepted, 2026-11-30. Builds parts 3 and 6 of [spec 11](../specs/11-assistant-and-bundle.md) for the entries. Extends [0194](0194-an-entry-says-through-which-door-it-came.md): a third reading of the door, with no change to the entries file's format.
- **Code:** `design/designModel.ts` (`entryDoor`, `enteredThrough`, `unconfirmedDoor`, `proposesOnly`, `throughDoor`), `design/designSync.ts` (`windowContext`, `tryInWindow`, `writeInWindowTold`, `writeInWindow`), `design/designChecks.ts` (the reason `viaAssistant`), `design/designText.ts` (`doorText`, `reasonText`), `design/DesignPanel.tsx`, `design/designView.ts`, `assistant/entries.ts`
- **Guard:** `tests/unit/design-assistant-door.test.mjs`, `tests/unit/assistant-entries.test.mjs`, `tests/unit/assistant-entries-web.test.mjs`, `tests/unit/design-door.test.mjs`, `tests/unit/web-page-entries.test.mjs`, `tests/e2e/283-assistant-entries.spec.ts`, `tests/e2e/284-assistant-old-files.spec.ts`

## Context

What the assistant finds worth keeping becomes an entry: a question, a finding, a requirement, a measurement the person gave. An entry says through which door it came, the window or a script, and a person confirms in the window what a script entered (decision 0194). The assistant writes in the window, and is no person: written through the window's path as it was, its entry would have read "entered in the window", exactly as if the person had typed it.

Two ways to say it were weighed. A third value of `via` would have been a new word in the file, which an older build refuses as a value it does not know. The stamp already says both things that make the assistant: through the window, and by an AI.

## Decision

- **The assistant's door is a reading, not a new word.** An entry whose last write came through the window (`entered.via: "window"`) by an AI (`entered.agent: "ai"`) reads "entered by the assistant, not confirmed in the window"; confirmed, it reads "entered by the assistant, confirmed in the window". The file has no new field and no new value, and its format version stays 1. Computed and never stored (`entryDoor`), as the other readings.
- **The code path says who writes.** The window's write takes the agent from the function that calls it — a person from the entries panel, `'ai'` from the assistant's proposal — never from what is written; the door stays "window" for both, said in one place (`windowContext`).
- **Only a person confirms,** in the window, as for a script's entry: the entries panel offers "Confirm" for it, and `confirmInWindow` is refused for an AI. An edit by a person is no confirmation; an entry a person had confirmed and the assistant changed since is the assistant's again.
- **A decided entry that is the assistant's and not confirmed is not OK yet** (uncertain, the reason `viaAssistant`): a person set its status in the window, which is no confirmation. So the card, the light, the list of findings and the view an AI gets carry it, as for a script's.
- **What comes through the window from an AI decides nothing** (`proposesOnly`, in the module, so no caller can get past it): a new entry is proposed; no status is set and nothing is superseded; "checked against the model" is never the assistant's to say; an entry is changed, pointed and related, and a file named on it or taken off it ([0355](0355-an-entry-names-the-files-it-rests-on-by-hash-and-type-and-none-is-dropped-silently.md)), only while it is proposed. So the assistant cannot make an entry accept a finding: not with a new entry, not by pointing a decision in force at one. A mark "to check" and a bundle decide nothing and stay open to it. Confirming in the window and releasing a bundle are refused where they were, in the sentence a script is given.
- **An entry of the assistant's is a proposal first.** The proposing tool tries the actions as the assistant against the entries as the window holds them, without writing (`tryInWindow`: the same rules and the same context as the write); the person accepts or discards it at the card ([0341](0341-a-change-by-the-assistant-is-a-proposal-bound-to-the-model-it-was-made-for.md)). Accepted, it is one write through the window's own path, over the version it was made for. Where the held project file has no entries file yet, accepting makes it.
- **Where the window writes no entries, none is proposed:** on the web page ([0237](0237-on-the-web-page-the-entries-are-read-only-and-that-is-said-before-anything-is-typed.md)) and in a workspace that reads the design, the tool's answer is that rule's own sentence (`notWritable`), asked in the one place every write of the window asks it.
- **A script that says `agent: "ai"` is not held to this.** It may set a status, which then reads "decided by an AI", and its door is the script's, as before.

## Consequences

- Accepting the card and confirming the entry are two clicks, on purpose: the first takes a proposal into the file as a proposal, the second says "this stands as I gave it".
- An older build reads such an entry as "entered in the window": it can lose the mark, it does not refuse the file. The entry is still proposed, and names an AI in its provenance and its history.
- The window's write now tries first what it would write, and the write and the dry run apply through the same lines; the guards that pinned the text of the write follow it.
- Not built: superseding in the window; confirming several entries at once; a filter for the assistant's entries.
