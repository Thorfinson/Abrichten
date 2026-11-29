# 0272. A sum with a missing price says it is incomplete

- **Status:** Accepted, 2026-11-29
- **Code:** `data/hardware.ts` (`hardwarePrice`), `utils/usage.ts` (`hardwareCostRows`, `HardwareCostRow.noPrice`), `utils/costExport.ts` (`lineHasNoPrice`, `costGaps`, `costTotalText`, `costPrintParts`), `components/panels/CostPanel.tsx`, `utils/variants.ts` (`summarizeVariant`)
- **Guard:** `tests/unit/cost-incomplete.test.mjs`, `tests/e2e/212-cost-incomplete.spec.ts`

## Context

The cost list read "Gesamtkosten €926,51" in large bold type while three materials showed "Kein Preis" and seventeen pieces of a hardware item whose product was still open were counted as €0,00 and added as 0. A total that leaves out what has no price is the cost form of a false OK. The one note said "Ein Material hat keinen Preis" whatever the number, and named none.

How a missing price is stored: a material's price is the project's own (`materialPrices`, a key per material), else the built-in guide price, else none (`data/defaultPrices resolvePrice`, source `none`); an own price of 0 is a key that was typed and can be told from no key. A hardware item's `unitPrice` is a number the project file requires: loading turns a missing or unreadable one into 0 (`utils/validateProject`), and the hardware form saves an empty field as 0. So a 0 on a hardware item cannot be told from a price never given. Every catalogue item has a price above 0.

## Decision

- **A hardware item without a price has none, and a price of 0 counts as none** (`hardwarePrice`): the conservative reading, since the file cannot tell the two apart. A missing item (neither in the catalogue nor in the project) has none either. A material without an own or a guide price has none; an own price of 0 stays a price, because it was typed.
- **A line without a price reads "Kein Preis" / "no price" and "–", never 0,00,** and adds nothing.
- **A total with such a line is a lower bound and says so:** "mind. €… – unvollständig (n Materialien, m Beschläge ohne Preis)" / "at least … – incomplete (…)", each material and item counted once however many role groups it stands in (`costGaps`). In the panel in the colour of what is not known (`STATE_CLASSES.unknown`), in the print in its print colour, in the CSV as the total row's text (`costTotalText`, one function for all three). A subtotal with such a line reads "mind. …" too.
- **The notes name what has no price,** with the number: "3 Materialien haben keinen Preis und fehlen in der Summe: …", and the same for hardware items. A missing item keeps its own note, which says how to put it back.
- **Bought parts and appliances are no sheet material and have no price field;** they stay out of the total and are said in one line that opens to the list ("28 Kaufteile und Geräte nicht in der Summe ▸"). They do not make the total incomplete: there is no price the person could give them here, and the total says what it sums.
- **A guide price is an estimate** and is marked in the colour of "with care" (decision 0218), not in the craft accent.
- The variant comparison says "too low" for a hardware item without a price as well as for a material.

## Consequences

- An old project whose own hardware items were entered without a price now shows them as "Kein Preis" and its total as incomplete; nothing in the file changes, and an item entered at 0 on purpose reads the same until a price is given.
- The order list (`utils/orderList.ts`) still takes a hardware item's 0 as a price; it should ask `hardwarePrice` too, so both lists read the same item the same way.
- Open: a way to say "this item costs nothing" on purpose (a part on hand) would need a field of its own; until then a 0 is read as not given.
