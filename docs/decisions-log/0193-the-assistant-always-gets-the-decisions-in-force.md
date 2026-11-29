# 0193. The assistant always gets the decisions in force, in short, within a stated budget

- **Status:** Accepted, 2026-11-29
- **Code:** `design/designView.ts` (`designView`, `designViewText`, `IN_FORCE_BUDGET`, `DesignView.inForce`), `design/designAi.ts` (`designAiContext`), `services/chat.ts` (`serializeProjectContext`, rule 5), `scripts/edit-design.mjs` (`--show`)
- **Guard:** `tests/unit/design-in-force.test.mjs`, `tests/unit/design-entries.test.mjs`, `tests/e2e/142-design-ai-in-force.spec.ts`

## Context

The assistant got the entries around the selected parts, or with nothing selected those that are open or not OK yet ([0073](0073-the-ai-gets-an-id-and-its-neighbours.md)). A decision in force about the whole piece ("all visible wood is birch plywood") points at no part. It reached the assistant only while it was still open, and never once a part was selected: the assistant then proposed boards against a decision it had not been shown, and nothing told it that decisions are not its to take.

## Decision

- **Always the decisions in force.** Whatever the question, the view holds every entry that is decided or in the model and not superseded: its id, kind, status, statement and reason, one line each, in the order written, before the entries around the selection. It is said when there are none.
- **In force is the status,** whatever the kind: a decided requirement binds like a decided decision. A proposed entry is not in force.
- **Not a person's decision is said with it.** An entry an AI or a tool decided is listed with "decided by an AI, not by a person" ([0072](0072-four-kinds-of-not-ok-and-typed-criteria.md)), so it is not taken for one.
- **A superseded entry is never listed as in force,** and its statement is not in the view. Where the question reaches it, it is named as before: "Superseded, do not use: E4 (superseded by E5)".
- **A stated budget, and nothing cut silently.** The lines of the decisions in force may take 8000 characters (`IN_FORCE_BUDGET`); the heading says so. They are taken in the order written while they fit; one that does not fit is passed over, and the view names how many are missing and their ids. No stored weights decide which.
- **The rest of the view stays:** the entries around the selection or a topic with their neighbours, or the open and not-OK ones, each with why it is shown. "Left out" now counts the entries the view names nowhere: neither shown nor listed as in force.
- **The assistant is told what they are.** The system prompt's rules say: the assistant decides nothing; the decisions in force hold for the whole piece, also for parts not selected; a suggestion against one of them is named as such, with the entry's id, before boards are output; only the person changes a decision, by superseding it. The rule stands with the assistant's other rules in `services/chat.ts`, and names the heading the view uses.
- **Only with the module,** as before: without an entries file that can be used, the context holds nothing of it.

## Consequences

- The open point of 0190, "a decision in force about the whole piece does not reach it without a selection", is closed.
- An entry in force that is also around the selection stands twice, once in short and once with its detail. That costs a line and keeps the first list complete.
- A project with more decisions in force than the budget holds gets the oldest in full and the rest by id; the assistant can be asked about one by selecting its parts, and `--show --topic` prints it.
- The rule is an instruction to a language model, not a lock: the assistant can still propose boards against a decision. What it changes goes through the person, who applies a proposal or does not.
