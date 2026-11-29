# 0235. An entry's id is refused only when an entry has it or had it; the file keeps the numbers that were never given

- **Status:** Accepted, 2026-11-29
- **Code:** `design/designModel.ts` (`addEntry`, `DesignFile.freeEntryNos`, `entryNo`, `namedBy`, `readDesign`), words `design.refused.idUsed`, `design.refused.idPointedAt`
- **Guard:** `tests/unit/design-entry-ids.test.mjs`, `tests/unit/design-entries.test.mjs`

## Context

An entry's id is fixed and is never given twice (the entries file's [format](../dev/design-module-format.md)). Other entries, bundles, the decisions log and everything outside the file — a note, a conversation — name an entry by it. The app gives the ids of its own series, `E<n>`, and the file keeps the highest number given (`lastEntryNo`), so the next entry takes the one after it.

The rule was kept by one comparison: an id of that series at or below the highest number was refused as "already used". That also refused a number no entry ever had. A project's log that exists already, with its own numbers, could then be brought in only in rising order and never with a gap filled later.

What the comparison protected is real. No action removes an entry: a superseded one stays in the file. But an entry can be taken out of a file by hand, and then nothing but the counter remembers that its number was given. A test pins that case for the highest number.

## Decision

- **An id is refused when an entry of the file has it.** The same number written otherwise is the same number: "E07" beside "E7".
- **It is refused when the file shows that an entry had it.** For the app's series: every number up to the highest counts as given unless the file lists it as never given. For any id: one that a relation of an entry or a bundle still names, though no entry has it.
- **The file keeps the numbers that were never given.** An entry written with a number of its own above the highest passes over the numbers in between. They are recorded as ranges in `freeEntryNos`. An entry may then name one of them; it leaves the list. A file without the list has no free numbers.
- **The app's next number is the one after the highest, always.** An entry written without an id never takes a free number below.
- **A file with gaps written before keeps them.** Its gaps are not listed as free, so they count as given. The refusal says that a number is free only where the file lists it so.

## Consequences

- A log is brought in with `scripts/edit-design.mjs` with its own numbers, in any order: the newest entry first, the older ones after it.
- An entry taken out of a file by hand does not get its number back for another entry: the lowest, a middle one and the highest alike.
- The format version stays 1 ([decision 0192](0192-an-entry-gives-its-reason-apart-from-statement-wording-and-source.md)). An older build keeps the field and writes it back. It refuses a lower number as before, and what it passes over itself is not listed: that can cost a free number, it cannot free a given one.
- Not covered: an id of the writer's own form (not `E<n>`) that was taken out by hand and that nothing points at any more. The file has no record of it, and it can be given again.
- The window still gives the next number only; a number of one's own is the script's.
