# 0364. A value the assistant fills into the model is estimated until a person confirms it, and the mark sits with the value

- **Status:** Accepted, 2026-11-30. Builds part 5 of [spec 11](../specs/11-assistant-and-bundle.md) for values in the model. Uses the one key of [0218](0218-how-a-value-is-known-has-one-key.md); extends [0137](0137-an-appliance-states-its-installation.md) and [0340](0340-the-window-and-the-scripts-share-one-list-of-actions-and-one-reading-interface.md).
- **Code:** `types/furniture.ts` (`ApplianceInstallation.status`, `ValueBasis`, `Board.weightBasis`, `CustomHardwareItem.basis`), `utils/estimatedValues.ts`, `utils/installation.ts` (`InstallationCheck.estimated`, `cleanInstallation`), `utils/installationText.ts` (`installationEstimatedText`), `utils/findings.ts`, `utils/validateProject.ts`, `store/useProjectStore.ts` (`markEstimated`, `confirmEstimated`), `store/projectActions.ts` (`estimatedAfterRun`, `personOnly`), `assistant/propose.ts`, `assistant/research.ts` (`proposeValues`), `components/overlays/ApplianceInstallationFields.tsx`, `components/ui/EstimatedMark.tsx`
- **Guard:** `tests/unit/estimated-values.test.mjs`, `tests/unit/assistant-research.test.mjs`, `tests/unit/file-format-new-fields.test.mjs`, `tests/unit/load-unknown-fields.test.mjs`, `tests/e2e/301-research.spec.ts`

## Context

Research can fill values into the model: an appliance's installation requirements from its data sheet, a weight, a hardware item. Spec 11 says such a value is estimated until a person confirms it, in the one key for how a value is known, and that the checks which use it say so. The three places had no room for that: the installation requirements have one line of source and no status, a part's weight is a number, a hardware item has no word about where its data come from. A value typed in by a model read as known the moment it was accepted.

Two ways were weighed for where the mark lives. A list at the project, by id, is one field; but a copied part would lose its mark and read as known. The mark therefore sits with the value, as a room value carries its own status.

## Decision

- **Three small fields, one meaning.** `Board.installation.status: 'estimated'`; `Board.weightBasis: { status?: 'estimated', source? }` beside `weightKg`; `CustomHardwareItem.basis: { status?, source? }`. Missing, or without a status: the value is as a person entered or confirmed it, as before. "Estimated" is the key's own word (`knownKind`), shown in its colour.
- **Whatever the assistant fills in is marked.** After the actions of a proposal, the installation requirements, weights and hardware items it made or changed are marked through the store (`estimatedAfterRun`), whichever action set them — also one whose mark it took off. So the assistant cannot make such a value that reads as known. A copy keeps what its original has. `propose_values` sets the mark itself and names the source in the value's source line: a title, an address and the day read, or a file's name.
- **Only a person confirms,** in the window: at the installation form, at the weight field, in the list of the project's own hardware. The mark goes and the source line stays. `confirmEstimated` is on the list of actions and refused to a script and to the assistant alike, in one sentence; both may mark a value (`markEstimated`). An edit is no confirmation.
- **The checks that use the value say so.** The installation check carries `estimated` and says with its results that "met" is met against values nobody has confirmed, in the form, in the assistant's reading and in the list of findings (a warning, unsure). The list of findings says the same of a weight, and of a hardware item whose gap the statics reads, under the statics: the results stand, and the doubt is said beside them. A value of an assembly that does not count, and an item no check reads, stay marked and give no finding.
- **A script is not held to the marking:** it writes values as given, as before, and may set or leave the mark. Only the assistant's door marks by itself.
- **Old files are as they were:** a file without the fields has no mark and gets none. The fields are of format 2; a copy for format 1 leaves them out and names them, and the values stay.

## Consequences

- Accepting a proposal and confirming a value are two steps, on purpose, as for the assistant's entries ([0342](0342-the-assistants-entries-are-proposals-that-read-not-confirmed.md)): the first takes the value into the model, the second says "I compared it with its source".
- A value the person dictated and the assistant typed is marked too. That is one click more, and no value is ever known on a model's word.
- The statics counts with an estimated weight as with any weight: its verdict does not become "unknown". The finding says the doubt; a deeper mark in the statics' own results is not built.
- Not built: the mark on other values (a material's values, a load, a price); the mark in the workshop documents; confirming several values at once; a status for single requirements of an installation (the mark is for all of them, as they come from one source).
