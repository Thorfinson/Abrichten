# 0389. In German what joins two parts is a "Verbindungsmittel", everywhere

- **Status:** Accepted, 2026-12-01
- **Code:** `i18n/de.json` (`joints.fastener`, `func.addFastener`, `func.noFasteners`, `func.removeFastener`, `montage.fasteners`, `montage.fastenersAll`)
- **Guard:** `tests/unit/fastener-word.test.mjs`

## Context

Screws, dowels, cam connectors and brackets had four German words. Some forty texts say "Verbindungsmittel": the order list's heading, the cross-checks, the drilling list's notes, the joint dialog's own fields for a fastener's direction and seat, the statics, the release. The joint dialog headed the same things "Befestigungsmittel", added one with "+ Befestiger" and said "Keine Befestiger"; the assembly step's panel, the assembly instruction and the binder's assembly section headed a step's fasteners "Befestigung", and the instruction's list of all of them "Alle Befestigungsmittel". "Befestigung" is also the word for how something is fixed: an appliance's fixing to the furniture, a wall fixing.

The repository's owner approved the one word (2026-12-01).

## Decision

- **A fastener is a "Verbindungsmittel"** in every German text of the window and of a document. No text says "Befestigungsmittel" or "Befestiger".
- **"Befestigung" stays where it says how something is fixed, not what with:** "Befestigung am Möbel" and the fixing sides of an appliance (`install.*`), the kind of a wall fixing (`wallFixing.kind`: a hanger, screws with plugs, an anti-tip angle), "Wandbefestigung", a part's own fixing in the statics' sentences ("seine Befestigung in den Seiten"), and the load report's word for an appliance's fixing sides.
- **English is unchanged,** and so are the keys.

## Consequences

- **German documents that changed, by their words only:** the assembly instruction heads a step's fasteners "Verbindungsmittel" and its list of all of them "Alle Verbindungsmittel"; the workshop binder's assembly section heads them the same, and the first column of the fastener table under the binder's cut list is "Verbindungsmittel". English documents are byte for byte what they were.
- In the joint dialog the section and the button that adds to it carry the same word ("Verbindungsmittel", "+ Verbindungsmittel").
- A test that found the button by "Befestiger" or the step's heading by "Befestigung" finds it by "Verbindungsmittel".
- **Not changed:** in English a step's fasteners are headed "Fixings" and "All fixings" (`montage.fasteners`, `montage.fastenersAll`), while every other English text says "fasteners", and "fixing" is also the English word for an appliance's and a wall's fixing. That is one thing under two names in English and is not settled here.
