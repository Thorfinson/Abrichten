# 0003. Every part has a fixed label: short word + number

- **Status:** Accepted
- **Code:** `utils/partLabel.ts`, `services/partNumbers.ts`
- **Guard:** `tests/unit/part-name-guard.test.mjs`

## Context

In the workshop a part has to be found on paper and on the batten it is cut from. The lists, the 3D view and the drawings named parts by their names, which repeat ("Seitenwand" ten times), and the assembly instruction counted parts its own way.

## Decision

- Every part has a label made of its assembly's short word and its number within that assembly: "Herd 2", "Schub 4", "Unterbau 12". It is a plain word, short enough to write on a batten.
- The label is the same wherever the app names a part: parts column, 3D label, properties card, joint dialogs, cutting list, cut plans, nesting sheets, shop drawings, boring list, statics, hinge calculator, assembly steps and instruction, and what the AI is told.
- The number is saved with the part and does not change when other parts change. A new part, a copy or a moved part takes the next free number in its assembly. Numbers are closed up again only on request (*Teilenummern neu vergeben*, renumber parts), as one undo step.
- The short word is the first word of the assembly name until someone sets one. Two assemblies cannot share a short word. Renaming an assembly keeps its short word, so its labels stay.

## Consequences

- Every place that shows a part must go through the label (`partTitle`, `<PartName>` or the label map), or carry a `part-name-ok: <reason>` note. The guard test fails otherwise.
- Older files get their numbers when they are opened. A file written by a script has none until the app saves it.
- After deletions there are gaps in the numbers until someone renumbers.
