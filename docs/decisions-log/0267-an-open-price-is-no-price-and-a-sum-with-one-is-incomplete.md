# 0267. An open price is no price, and a sum with one is at least that and incomplete

- **Status:** Accepted, 2026-11-29. Superseded in part by [0331](0331-a-list-row-is-one-line-what-every-row-shares-is-said-once-and-a-flag-stands-for-a-column-of-dashes.md): on the screen a line says "Kein Preis" once, in the unit price, and its state is a dot with a number.
- **Code:** `utils/orderList.ts` (`givenPrice`, `orderTotalIncomplete`, `orderTotalText`, `OrderText.atLeast`), `utils/orderListDocument.ts` (`orderText`, the print's foot), `components/panels/OrderListPanel.tsx`
- **Guard:** `tests/unit/order-list-honest.test.mjs`, `tests/e2e/207-order-list-honest.spec.ts`, `tests/e2e/153-order-stock-and-state.spec.ts`

## Context

The order list's lines without a price read "Kein Preis", and a note said the sum was then too low — but a hardware item whose price is open read €0,00 per piece and €0,00 in total: the item's price field cannot be left empty, so an open price is written as 0 (the published example has a dozen such items). Below the table the sum stood in large bold digits as if it were the total. A total with a missing price is not a total; it is the price form of a false OK.

## Decision

- **A price of 0 is a price not given.** The order list takes a unit price only when it is above 0 (`givenPrice`), for an item and an accessory alike: an article is never free, and 0 is how an open price is written. The line reads "Kein Preis", in the colour of "not known" on the screen, never as a fault and never as €0,00.
- **A sum with a line without a price is a lower bound.** While any line that is ordered has no price, the sum reads "mind. €… – unvollständig" / "at least €… – incomplete" (`orderTotalText`): in the panel's foot in the unknown colour, with the note as its tooltip; in the print's foot, marked; in the CSV's total row. A list whose every line has a price reads the plain sum, as before. Stock on hand is no line to price.
- **The settings above the list are two lines:** the workshop settings (decision 0265) and the consumables' rates with the stock on hand, folded behind one "ändern"; the same verb for the same kind of action ("Einstellen…", "Ändern" and "Edit" before).
- **A row's state is one chip** (decision 0266): ready in the calm grey, an estimate as not checked, open and unknown as a chip that lists what the line waits for and the design module's entries on its parts, each once with its title.
- **A column empty in every line is left out on the screen** (the article number); the print and the CSV keep their columns.

## Consequences

- The cost panel takes the same rule for hardware (`hardwarePrice(item)` in `data/hardware.ts`, from the branch that made the cost total honest): loading turns a missing price into 0 and the item's form saves an empty field as 0, so 0 cannot be told from "not given". The order list keeps the rule locally (`givenPrice`) until the two are made one. A material's own price of 0 is an explicit key of `Project.materialPrices` and stays a price in both.
- A project that really has a free article has to say so another way (a note); the list will not count it as priced.
