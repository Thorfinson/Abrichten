# 0236. The assistant reads the list of findings the window shows, with its states, within a stated budget

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/findingsContext.ts` (`findingsContextText`, `FINDINGS_CONTEXT_BUDGET`), `components/findings/useFindingsContext.ts` (`useFindingsContext`), `services/chat.ts` (`saidByStaticsSections`), `components/ai/ChatPanel.tsx`, words under `findings.ai`
- **Guard:** `tests/unit/findings-ai-context.test.mjs`, `tests/e2e/173-findings-ai-context.spec.ts`

## Context

The assistant was sent the project, the statics in words (each part's rating, the contacts, the stability, the load balance) and the design entries ([decisions 0073](0073-the-ai-gets-an-id-and-its-neighbours.md), [0193](0193-the-assistant-always-gets-the-decisions-in-force.md)). It was not sent what the other checks find: a collision, a part that cannot be put in, a fastener out of reach, a cut-out that is not built, a key dimension out of its limits. And it could not know where the person stands with a finding: it would raise again what the person had accepted with a reason ([decision 0233](0233-a-finding-is-accepted-by-an-entry.md)).

The window has one list of findings ([decision 0180](0180-one-list-of-findings.md)). A second collection for the assistant would be a second place for the same facts.

## Decision

- **The same list.** The assistant gets the list the window shows: every check's findings in the check's own sentence, the design module's entries not OK yet, and where the person stands with each. One function gives it as text (`useFindingsContext`: the window's list, then `findingsContextText`). Nothing else in the assistant's context collects findings, and the text function runs no check.
- **The window's words.** The text is made with the i18n runtime's `t`, because the findings' sentences use plural forms; the translation without the runtime (`translateFrom`) cannot say them.
- **Accepted is said as accepted.** A finding an entry accepts stands apart, with the entry's id and its reason, and never among the open ones. Its heading tells the assistant not to treat it as open and not to suggest fixing it unasked. A finding that changed since it was accepted is open again and names the entry. Seen is said beside the check: it is still to do.
- **The statics sections stay, and are not said twice.** They say more than the list's one line: where a part is used most, by how much, its deflection, what it rests on. So they are kept, with the tests that pin them. The findings section leaves out what they say already — a part's rating, the stability and racking of a piece, the load balance (`saidByStaticsSections`, kept beside those sections) — and says how many these are. It adds what they do not say, also from the statics: what lies on a part that carries nothing, a facing counted as a support, a piece of several plates. An accepted finding of the statics is still named as accepted, because the statics sections do not know that.
- **A stated budget, and nothing cut silently.** The findings' lines may take 6000 characters; the heading says so. They are taken worst first while they fit, the open ones before the accepted; one that does not fit is passed over, and the text counts what is missing, by open and accepted.
- **Not worked out is said.** The checks whose results are not there yet are named as in the window. Before the first run the text says that nothing is known, never that nothing was found. Findings that are only for the record are counted, not listed.
- **Its place.** After the project and its statics, before the design entries.

## Consequences

- The open point of [0211](0211-a-finding-is-open-seen-or-accepted-with-a-reason.md) and [0216](0216-a-finding-says-how-sure-it-is-apart-from-how-bad.md), "the AI context reading the list with its states and its certainty", is closed.
- An entry that is not OK yet can stand twice: as a finding of the list, and among the design entries when nothing is selected. That costs a line and keeps the list whole.
- The statics run once more for the statics sections, as before; the findings section takes its statics from the window's list.
- The text is an instruction to a language model, not a lock.
- Not built: the list in the view a script prints (`scripts/edit-design.mjs --show`), and a choice of findings by the selected parts.
