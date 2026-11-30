# 0361. The assistant explains a finding from the check's own numbers, reviews only on request, and never says "checked"

- **Status:** Accepted, 2026-11-30. Builds part 6 of [spec 11](../specs/11-assistant-and-bundle.md). Builds on [0180](0180-one-list-of-findings.md), [0233](0233-a-finding-is-accepted-by-an-entry.md), [0341](0341-a-change-by-the-assistant-is-a-proposal-bound-to-the-model-it-was-made-for.md), [0342](0342-the-assistants-entries-are-proposals-that-read-not-confirmed.md) and [0364](0364-a-value-the-assistant-fills-in-is-estimated-until-a-person-confirms-it.md).
- **Code:** `assistant/explain.ts` (`explainFinding`), `assistant/entries.ts` (`unmetOn`), `assistant/tools.ts` (`explain_finding`), `services/chat.ts` (`staticsInWords`, the rules of a review), `assistant/ask.ts` (`askAssistant`), `components/ai/AskAssistant.tsx`, `components/ai/ChatPanel.tsx` ("Review the plan"), `components/findings/FindingsPanel.tsx` and `components/ui/ContextMenu.tsx` (one line each)
- **Guard:** `tests/unit/assistant-explain.test.mjs`, `tests/e2e/288-assistant-check.spec.ts`, `tests/unit/assistant-context.test.mjs`

## Context

The list of findings says each finding in one line, and the view of its check shows the rest. Someone who builds for the first time reads "utilisation 112 %" or "no support" and does not know why the rule says so, what was measured, or what to change. The assistant could read the list and could not explain it from more than that line. And nothing kept it from standing beside the checks as a second source: a sentence "I found nothing" reads like a result.

## Decision

- **The checks stay rules.** The assistant runs none and is never the source of a result. Everything below reads what the checks give.
- **A finding is explained by one tool, `explain_finding`,** by the finding's key, from the list the window shows. It hands the assistant:
  - the check's own sentence, with its severity, how sure it is, and where the person stands (open, seen, accepted by an entry with its reason);
  - what that check looks at, in two or three sentences per kind of finding;
  - the numbers the check used, as far as the checks hand them on;
  - the parts involved, each with its size, material and place;
  - what would clear it.
- **The numbers are the check's own, never worked out a second way:**

  | Kind | What is handed over |
  |---|---|
  | statics, stability | the part in the statics' words: its utilisation and where, its sag against what is allowed, its load, the thickness it would need, what it rests on, why its numbers are in doubt; the contacts that touch it; whether its piece tips; what the check does not look at |
  | collision | the depth of the overlap and its box in the room's axes |
  | key dimension | its size in the model, its target, its limits, the deviation, its state |
  | room | what the room check found, and the element's values with how each is known |
  | installation | every line of the appliance's check: met, not met, not known |
  | design | the entry, as the tool `entries` gives it |
  | the others | the list carries no further numbers; the answer says so and names the view that shows them |
- **A finding that rests on a value that is estimated says so,** with the value's source ([0364](0364-a-value-the-assistant-fills-in-is-estimated-until-a-person-confirms-it.md)). Which value a check reads:

  | Value | Named with |
  |---|---|
  | an appliance's installation requirements | its installation check, and the key dimensions that are its niche sizes |
  | a part's weight, the gap a hardware item bridges | every finding of the statics and the stability: they are one run over the parts that count; and any finding about the part itself |
- **A part can be asked about in the same way:** every finding about it, each with its key, its statics in words, and the estimated values that are its own.
- **A part explained names the entries in force whose criterion it does not meet,** with the criterion and its result in the design module's words. The list of findings is not changed by this: there, an entry is a contradiction once it reads "in the model" and the model does not meet it; a requirement that is decided and not built in yet is said at its entry only. A review names such a requirement too.
- **What would clear a finding is said as the rule has it, never as a promise.** Whether a change clears it is worked out by the app when the change is proposed: the answer of `propose_changes` lists the findings that would go and those that would come. Where a check is not worked out for a proposal, that is said.
- **Accepting a finding with a reason is named as the other way, and as the person's.** The assistant has no tool for it ([0233](0233-a-finding-is-accepted-by-an-entry.md)).
- **A fix is a proposal.** The person sees it on the card with its effect on the checks, and accepts or discards it.
- **A review runs only on request.** The assistant goes through the model against the decisions and requirements in force, the list of findings, and pictures. It names what looks wrong and no rule covers.
- **Each point of a review is a proposed entry** of the kind `question` or `finding`, written as an AI's through `propose_entries`. The person accepts it; it then reads "entered by the assistant, not confirmed in the window" until they confirm it ([0342](0342-the-assistants-entries-are-proposals-that-read-not-confirmed.md)). A point is never a state of a check.
- **It never says "checked".**
  - Nothing the assistant writes sets an entry's `checked`: the action is refused for it, as deciding and confirming are.
  - **"The assistant found nothing" is nowhere a state.** A review that names nothing writes nothing: no entry, no mark, no light moves.
  - **The app adds its own line after every review:** a review is a look by an AI, not a check; what it does not name is not thereby in order; the app's checks are in the list of findings. It stands beside whatever the answer says.
  - The rules tell the assistant the same: never turn "nothing found" into "is OK", never say that a plan is checked, safe or approved.
- **Entry points that need no typing:**
  - **"Ask the assistant" at a finding,** among the finding's actions in the list of findings, and **in a part's menu.** One click opens the conversation and sends the request as the person's message: the finding's sentence and key, or the part's name and id.
  - **"Review the plan" in the conversation.**
- **A request without typing is the person's message all the same:** shown, counted and kept like one they typed. Without a key the conversation says what is missing, and the request waits in its field.
- **The entry point is one component,** `AskAssistant`, with a finding or a part id as its prop, mounted with one line where a finding's actions or a part's menu are.

## Consequences

- Outside the design workspace the conversation is not shown, as before; "Ask the assistant" is there and says so.
- The sentences about what a check looks at and what clears its finding stand in one table per kind (`assistant/explain.ts`). A test holds that every kind of finding has them. They are sentences about the rules, written beside the tool: a rule that changes has to change its sentence there.
- A finding of a kind whose check hands on no numbers is explained by its sentence, its parts and its rule alone, and says that the window's view shows the rest.
- Whether a decided requirement that the model does not meet should be a finding of the one list is not decided here. It would change what the list, the status lights and the findings document count, and is the owner's to decide.
- Not built: the checks of the assembly steps explained per step with their numbers; a review that runs on its own; a way to turn a proposed finding of a review into a rule.
