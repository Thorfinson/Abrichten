# 0428. A release keeps a hash of the translations apart from its fingerprint and says when they changed

- **Status:** Accepted, 2026-12-02. Superseded in part by [0452](0452-every-area-is-converted-and-a-record-keeps-the-language-of-what-it-recorded.md): a part that is gone is said with the tag of the language its record kept, not of the one the project states now.
- **Code:** `utils/release.ts` (`releaseTexts`, `translationsNow`, `releaseTextsNotes`, `releaseTextsHold`, `cleanRelease`), `utils/releaseText.ts` (`releaseMarkOf`, `releaseNames`, `releaseTextsNoteText`), `utils/planSetLog.ts` (`changesBetween`, `changeNames`), `utils/saidText.ts` (`recordedText`), `store/useProjectStore.ts` (`setReleased`), `components/release/ReleasePanel.tsx`, `components/release/ReleaseMark.tsx` (`windowEntries`)
- **Guard:** `tests/unit/release-translations.test.mjs`, `tests/e2e/340-release-translations.spec.ts`

## Context

No fingerprint reads a translation ([decision 0419](0419-a-translation-is-in-no-fingerprint.md)): a release for cutting holds while the texts are translated, because the parts and sizes are what is released. But a release is also what a person looked at before saying "cut". An invented case: a shelf unit written in German is released; then a script writes the English of every part's name. The English cut list now says words no person read at the release, and nothing told so.

And the release's own words named parts as stored. Its list of what changed since a release, and the plan set's revision line, read "Regal 5 changed (size)" on an English sheet whose parts are labelled "Shelf 5" (known defect E67).

## Decision

- **A release keeps the translations apart from its fingerprint** (`ProjectRelease.texts`): per file one hash over every translation the window shows and a print says — its text and the side it was made to match (`text`, `of`, `ahead`, `same`) — and over every object's stated language (`base`), and how many texts have a translation. Who wrote a translation and whether a person read it (`unread`) are not in it: confirming changes no translation. The fingerprint stays as it was (decision 0419).
- **Of the project file always, of the entries file where the one who releases holds it:** the release dialog hands in the entries file the window holds (none beside the project: an empty one). A script's release reads no entries file and keeps nothing of it.
- **While the release holds, what changed in the translations is said beside it and never voids it:** "translations changed since the release (3 at the release, 4 now)" — a translation added, changed, taken away, or an object's language stated —, and how many no person has read ("1 translation not read by a person (†)"). On every mark: the band of each output, the release dialog, every print, CSV, DXF and SVG, and the one line at the foot of a printed page ("… – the release still holds – …"). A release that no longer holds says only what changed in the parts.
- **A release made before this was kept says "translations not recorded at the release"**, and only where there are translations now; never "changed". The same for an entries file a release did not read.
- **Releasing again while the parts are the same takes in the translations of now:** the dialog offers it where the translations changed or were not recorded ("Release again with the translations of now …"); a new release, with its time. With nothing new it changes nothing, as before.
- **Before releasing, the dialog counts the translations a script or the assistant wrote and no person read** — printed with "†" — in both files. Nothing blocks; it is said.
- **The band of each output and every print speak of the project file's translations; the dialog of both files.** The outputs and the export command are built where no entries file is held, and one reading must say the same on the screen and on paper (known defect E88).
- **A part is named in the mark's language:** the release's list of what changed and the plan set's revision line name a part that is still there by its label — the label's word in that language — and its name now, through the resolver, as the window shows or a print says it; a part that is gone by the label and name the record kept, in the language the project's texts are written in, with that language's tag where the line is in the other ("Regal 2 Seite rechts [DE] removed"). Each change of a plan set now keeps its part's id (`PlanSetChange.id`); one recorded before is said as recorded. A part renamed since a set was printed is named by its name now.
- **A finding's state holds across a translation:** its mark reads no text, and an acceptance's reason comes in already said in the reader's language (the entries' rule).

## Consequences

- One hash per file, not one per language and not one per text. A print in one language can say the other language's text (the newer side of an older one, with its tag), so every translation matters to every print; a hash per text would add tens of kilobytes to a translated kitchen. The counts tell a translation added from one changed only roughly; which texts changed the Texts panel lists (spec 13, part P4).
- An older build keeps `texts` as an unknown field and the release holds there; a release made again there has none, and this build then says "not recorded". A copy for format 1 leaves `texts` and a change's `id` out and names them.
- A gone part's recorded name is tagged with the project's text language as it is now: a part whose texts were written in the other language (its own `base`) gets the wrong tag (known defect E89).
- Closes known defect E67.
