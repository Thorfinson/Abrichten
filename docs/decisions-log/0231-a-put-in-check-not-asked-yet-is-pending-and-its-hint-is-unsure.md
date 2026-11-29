# 0231. Without planned steps the put-in check that was not asked yet is pending, and its hint is unsure

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/findings.ts` (`collectFindings`, `FindingSources.suggested`), `utils/insertionSuggested.ts` (`insertionBySuggestedOrder`)
- **Guard:** `tests/unit/insertion-without-steps.test.mjs`, `tests/unit/findings.test.mjs`, `tests/unit/finding-certainty.test.mjs`, `tests/unit/evaluate-contract.test.mjs`

## Context

Three decisions met here. Without planned assembly steps the suggested order is asked whether each part can be put in ([decision 0206](0206-without-planned-steps-the-suggested-order-is-asked.md)). A check that was not worked out is pending, never "nothing found" ([decision 0180](0180-one-list-of-findings.md)), and the interface for outside evaluations names the checks it does not run ([decision 0224](0224-outside-evaluations-come-through-one-interface-with-a-contract.md)). And every finding says how sure it is apart from how bad ([decision 0216](0216-a-finding-says-how-sure-it-is-apart-from-how-bad.md)).

The list of findings took the answer of the suggested order as an optional source: handed nothing, it said nothing. So the evaluation interface, which runs the statics only, left this one check out without naming it, and the window's list read as "nothing found" for the moment before the answer was there. Each of the first two decisions was kept by its own branch; together they left a check that could be missing unseen. And the hint came out as decided, although it is judged along an order the app assumed, as its own sentence says.

The suggestion itself changed too: it now reads the insertion check and puts a part in before what would close its way ([decision 0214](0214-the-suggested-order-reads-the-insertion-check-and-tipping.md)).

## Decision

- **Not asked is pending.** When no steps are planned and the list is handed no answer of the suggested order, it names the put-in check as pending. `null` still says that the check is not there: steps are planned and judged as planned, or no order can be suggested.
- **One suggested order.** The hint asks the order the assembly workspace suggests, through the same function with its defaults. What it reports is what no order the suggestion found could put right.
- **The hint is unsure.** A part blocked along the suggested order is a warning with the certainty "unsure": the check gives a result and says itself that it rests on an assumed order. A part whose way is not known is open, as its severity says.

## Consequences

- A result of the evaluation interface for a project without steps holds `insertion` in `pending`, beside the drilling list. Its fields are unchanged.
- In the window the list says "not worked out yet" for the put-in check until its answer is there, as for every other check that costs a run.
- A closed box with a shelf between its sides no longer gets the hint: the suggested order puts the shelf in before the lid. The tests that pinned the old silence and the old order were changed with this.
- Not built: the evaluation interface running the check itself, and handing on a finding's certainty (a new field of its contract).
