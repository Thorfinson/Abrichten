# 0366. A measurement the person gives goes to the place the app has for it, and an option is a variant compared part by part by the checks

- **Status:** Accepted, 2026-11-30. Builds part 7 of [spec 11](../specs/11-assistant-and-bundle.md). Uses [0226](0226-a-key-dimension-has-a-chain-and-a-measured-size-is-a-record.md), [0157](0157-variants-are-compared-as-the-outputs-count-them.md) and [0193](0193-the-assistant-always-gets-the-decisions-in-force.md).
- **Code:** `assistant/build.ts` (`proposeMeasurement`, `proposeVariant`, `compareOptions`), `utils/variantCopy.ts` (`variantCopy`, `withVariantInPlace`, `pairedByName`), `assistant/propose.ts` (`makeDesignProposal`, `DesignProposalOptions`), `assistant/proposalNotes.ts` (`inForceNotes`), `assistant/entries.ts` (`inForceAround`), `assistant/tools.ts`, `assistant/readings.ts`
- **Guard:** `tests/unit/assistant-build.test.mjs`, `tests/e2e/303-measure-and-variant.spec.ts`

## Context

In a conversation a person says what they measured ("the wall is 2412 mm wide", "the gap at the wall is 9 mm") and asks to try something ("the oven 140 mm further out"). The app has places for measurements: a room value with its status, a part's size as measured after machining, an entry of the kind `measurement`. It has variants: assemblies that do not count. The assistant's two proposing tools could reach all of them, with the whole room element or the whole copy typed by the model, and nothing said which place is the right one.

A variant counts in no check. Its effect on the checks is nothing, which says nothing about the option.

## Decision

- **One place per measurement, chosen by what it is** (`propose_measurement`, with the person's own words):
  - a value of a room element: the number with the status "measured" and the person named as its source, with the day and their words; the value it replaces stays in the value's history, through the store's own action (spec 07);
  - a part's size as measured after machining: the record beside the design that the chains of the key dimensions read (0226); the part keeps its size in the model;
  - neither: an entry of the kind `measurement` with the wording, known as "measured", the person named in its source line. It sets no value of the model, and that is said.
  Each is a proposal, accepted like any other. A value from the web never goes this way: it is estimated ([0364](0364-a-value-the-assistant-fills-in-is-estimated-until-a-person-confirms-it.md)).
- **An option is a variant** (`propose_variant`): a copy of an assembly — its parts, cut-outs and joints under ids of their own — that is unticked, with the change made on the copy. The change is written with the ids of the original and read for the copy. An assembly with sub-assemblies is not copied.
- **A variant is compared in place of its original.** The card's effect is what the checks would say if the variant stood where the original stands, each copy read as the part it copies, with that part's id and number: so a finding is compared with the same finding, a key dimension is read where it always was, and only what differs is said. Compared by a copy's own id, every finding would read as gone and new. The card says that this is a comparison and that accepting changes nothing that counts.
- **Choosing is the person's.** Accepting adds the variant; whether it counts is the tick in the list of assemblies. No tool chooses.
- **Two states are compared on request** (`compare_options`): two sets of assemblies that count, by the same checks, read only. Where one assembly is exchanged for one other, the second is read in place of the first, part by part of the same name; where more are exchanged, that is said, and nothing is paired.
- **A proposal names the decisions in force it touches** (0193): where it changes or removes a part that an entry in force points at, its card and the tool's answer name those entries and say that only the person supersedes one. The assistant decides nothing and supersedes nothing; no tool does.

## Consequences

- The person reads the option's worth on the card, in the checks' own words, before anything of the design changes.
- The comparison is of the checks a proposal works out (0341): the statics, the checks the list of findings runs from the model, the entries, the key dimensions. The assembly steps, the drilling list and the cross-checks are named as not worked out; `compare_options` with `full` adds the outputs.
- Pairing by name works for a variant made here, whose parts keep their names; a variant renamed part by part is compared as new and gone parts, and the answer says how many parts were paired.
- Not built: a variant of an assembly with sub-assemblies; a variant across several assemblies; a tolerance, a load or a key dimension as a measurement's place; the measured size entered at the bench in the manufacturing workspace (it is the design workspace's, 0226).
