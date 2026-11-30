# 0344. The assistant's reading tools answer through the app's readers, within a budget that names what it left out

- **Status:** Accepted, 2026-11-30. Builds the reading tools of part 2 of [spec 11](../specs/11-assistant-and-bundle.md). Extends [0236](0236-the-assistant-reads-the-list-of-findings.md) and [0073](0073-the-ai-gets-an-id-and-its-neighbours.md).
- **Code:** `assistant/tools.ts` (`assistantTools`), `assistant/readings.ts` (`READERS`), `assistant/reference.ts`, `assistant/budget.ts` (`TOOL_BUDGET`, `withinBudget`), `assistant/window.ts` (`staticsOf`, `windowFindings`, `handFindings`), `assistant/entries.ts` (`entriesAnswer`, `entriesRead`), `utils/installationText.ts`, `utils/staticLevels.ts` (`hudStaticCounts`)
- **Guard:** `tests/unit/assistant-reading.test.mjs`, `tests/unit/assistant-proposal-preview.test.mjs`, `tests/e2e/280-assistant-reading.spec.ts`

## Context

The assistant was sent the whole project as text with every request. A project of the size the app is made for is a quarter of a million tokens that way ([spec 11](../specs/11-assistant-and-bundle.md), part 10), and what it was sent was a second wording of the model beside the views'. The spec turns that round: the standing context shrinks to an outline, and the assistant asks for what it needs.

## Decision

- **One list of tools, the same shape for every provider** (`AssistantTool`: a name, a description for the model, a JSON schema, read or propose). Reading tools:

  | Tool | Answers |
  |---|---|
  | `project_outline` | the assemblies with their counts, the totals, and what each light of the status row counts |
  | `find_parts` | parts by id, by name, of an assembly, in a region, at a plane, at one plane and not another |
  | `part_details` | up to five parts with every field the file holds, their joints and the key dimensions that name them |
  | `statics` | the answer, the counts, the "problems only" list, and a verdict per part with its reasons |
  | `findings` | the one list of findings with where the person stands with each, by its key |
  | `key_dimensions` | what each measures, its limits, its size in the model and whether it holds |
  | `room` | every element with each value and how that value is known, and what the room check finds |
  | `appliance_installation` | an appliance's niche, gaps, connection zones and fixing sides: met, not met, not known |
  | `entries` | the decisions in force, then the entries around parts, about a topic, or those open or not OK yet |
  | `proposal_impact` | the impact report between the model as it is and as a proposal would make it |
  | `actions_reference` | the actions a proposal may hold, read off the lists themselves, and what only a person may do |

  and two that propose: `propose_changes` and `propose_entries` ([0341](0341-a-change-by-the-assistant-is-a-proposal-bound-to-the-model-it-was-made-for.md), [0342](0342-the-assistants-entries-are-proposals-that-read-not-confirmed.md)). No tool decides, confirms, accepts a finding, releases or saves.
- **A tool answers through the app's own reader, and words nothing itself.** The statics and a spatial question are the reading interface's (`utils/evaluation.ts`, the fields and fixed words a script gets, [0340](0340-the-window-and-the-scripts-share-one-list-of-actions-and-one-reading-interface.md)); the findings are the list the window shows; the key dimensions, the room, an appliance's check and the entries are in the sentences of their views. The labels around them are data in English; the app's sentences are in the language the window shows.
- **Unknown stays unknown.** A part is read by its verdict, never its status alone; an open room value is "open", never a number; a check that was not worked out is named as pending, never read as "nothing found"; entries that are there and cannot be used are said as such, never as "no entries".
- **The findings tool reads the list the window shows** where a window shows one, with where the person stands (accepted by an entry, seen, open): the card that is always mounted hands the list over, and the tool waits until it is of the model now. Where no window hands one over — a script, a test — or the model changes meanwhile, it reads through the reading interface, which works out fewer checks and names the rest as pending.
- **The tools run no check on the window's thread that the window keeps off it.** The statics are the window's own background run where it is of the model asked for; else a run in the same worker, under a job kind of its own.
- **Every answer keeps to a stated budget and names what it left out** (`withinBudget`): the items in their order while they fit 6000 characters (a part in full and the impact report 12000), then one line that says how many were left out and how to ask for them. The decisions in force keep their own budget ([0193](0193-the-assistant-always-gets-the-decisions-in-force.md)).
- **A tool's `run` hands the model text.** What the text was made from is kept beside it for whoever compares (`READERS`, the test handle's `read`), whole, before the budget.
- **The list alone is loaded with the window:** names, descriptions and schemas. Each tool loads its reader when it is first called.

## Consequences

- The statics light's counts and an appliance's check lines moved out of their components into `utils/staticLevels.ts` and `utils/installationText.ts`, so the outline and the card say what the window says from one place.
- The conversation still sends the project whole until the part that builds it switches to the outline; the two budgets of its standing context stay as they are.
- The findings tool in the window gives more checks than `scripts/evaluate-project.mjs` (the drilling list, the cross-checks of the outputs): for every check both work out, the findings are the same, in the same words, which the end-to-end test holds.
- Not built: pictures of the model (part 4), explaining a finding with the numbers its check used (part 6), research and measurements (parts 5 and 7).
