# 0341. A change by the assistant is a proposal, bound to the model it was made for

- **Status:** Accepted, 2026-11-30. Builds part 3 of [spec 11](../specs/11-assistant-and-bundle.md).
- **Code:** `assistant/propose.ts` (`proposeChanges`, `proposeEntries`, `checkEffect`, `partChanges`, `acceptProposal`, `discardProposal`, `isStale`), `assistant/proposals.ts` (`useProposals`, `Proposal`), `assistant/run.ts` (`runAssistantTool`, `acceptProposal`, `discardProposal`, `proposalState`), `assistant/entries.ts` (`tryEntries`, `writeEntries`, `entriesStale`), `store/undoStep.ts` (`inOneUndoStep`), `services/checkJobs.ts` (`ProposalJob`), `assistant/window.ts` (`staticsOf`)
- **Guard:** `tests/unit/assistant-proposals.test.mjs`, `tests/unit/assistant-entries.test.mjs`, `tests/e2e/281-proposal-card.spec.ts`, `tests/e2e/282-proposal-stale-and-lock.spec.ts`

## Context

The assistant could add boards: a JSON block in its text became parts in one undo step. Everything else the model needs — moving a part, a joint, a key dimension, an entry — it could not do, and what it did do was applied without the person seeing what it would do to the checks. A person decides ([intent](../intent.md)): the assistant prepares and checks.

## Decision

- **The assistant never changes the model.** A proposing tool makes a proposal: the actions, run through the door a script has ([0340](0340-the-window-and-the-scripts-share-one-list-of-actions-and-one-reading-interface.md)) on a store beside the window's. The window's project is the very object it was: no undo step, not unsaved, the same bytes.
- **A proposal holds what it would do:** its actions, each as the dry run ran it with the ids the store took; the parts that would be added, changed and removed, with their ids and names and, for a part that moves, where it was and where it would be; the change in the load report's words; and its effect on the checks.
- **The effect on the checks is a comparison of two readings.** The model as it is and the model as proposed are read through the reading interface with the same checks worked out for each: the statics as the window shows them, the checks the list of findings runs from the model, the entries read against them. Compared by the findings' keys: those that go, those that come, those that change; the key dimensions by what each measures and whether it holds; the statics' answer before and after. The checks the comparison did not work out (the assembly steps, the drilling list, the cross-checks of the outputs) are named with the effect, never read as "no effect"; so is an entry's criterion "stands", which reads a run the window makes for its own model only.
- **Nothing of it runs on the window's thread that the window keeps off it.** The statics of the proposed model run in the window's worker, under a job kind of their own (`ProposalJob`), so they never take the place of the window's waiting run in its lane, nor the window's run theirs.
- **Accepting applies it in one undo step,** through the window's store: the same actions, the store's own rules (the design lock, the bounds a file may hold, the part numbers), the ids the proposal showed, one time for every stamp. What was applied must be what was shown, the same file content but for the time of the change; else it is taken back and said. Undone, the project is the very object from before.
- **Discarding takes the proposal away and nothing else.**
- **A proposal is bound to the state it was made for:** the project, the very object; for entries also the entries file as the window held it. For another state it is not applied and says so — "the model has changed since this proposal was made. It is not applied: have it made again" — and stays to be seen as such until it is discarded. Undo back to the very state makes it that state's proposal again. Of several that wait, accepting one makes the others stale.
- **The design lock holds.** In a workspace that reads the design (assembly, manufacturing) no change is proposed and none is accepted, also not of what that workspace itself may change; the refusal is the tool's answer in the lock's sentence, not a toast. Reading goes on.
- **What only a person may do stays so:** a call that tries is refused in the sentence a script is given, and no proposal is made. There is no tool that accepts a proposal, saves, releases or confirms.
- **A proposal that changes a confirmed assembly order says so.** The order a person confirmed would be a suggestion again ([0338](0338-a-plan-says-once-whether-its-order-is-a-suggestion-and-only-a-person-confirms-it.md)): the dry run marks it, the tool's answer and the card say it in one line, and accepting applies the same, in the one undo step. No proposal sets an order to confirmed.
- **Proposals are window state.** They are kept in no file; one that is not accepted leaves no trace in the project or in the entries. When another project is opened, what was proposed for the one before goes with it.

## Consequences

- The calls the conversation builds on: `runAssistantTool(name, input)` runs a tool by name; `acceptProposal(id)` and `discardProposal(id)` are what the card calls; `proposalState(id)` says how one ended. A test drives the same through `window.__assistant`.
- The old way — boards parsed out of the assistant's text and added at once (`services/action-parser.ts`) — is not touched here; the part that builds the conversation replaces it with `propose_changes`.
- The time of the change is the time of accepting, not of proposing.
- The comparison costs two readings of the model on the window's thread (the list's own checks, as after any change) and one run of the statics in the worker. The impact on every workshop output (`utils/impactReport`) is a reading tool of its own, on request, as costly as the file checks dialog's.
- Not built: a proposal that changes the design and writes entries in one step; editing a proposal before accepting it; accepting part of one.
