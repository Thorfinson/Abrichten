# 0299. A number is shown one way, and a word and a shortcut each have one place

- **Status:** Accepted, 2026-11-30. Supersedes [0280](0280-settings-apply-at-once-and-the-shortcuts-have-one-place.md) in part: a shortcut is written in one table that the overview reads, not in the overview itself.
- **Code:** `utils/units.ts` (`localeOf`, `formatPlain`, `formatQuantity`, `formatMoney`, `formatAreaMm2`, `formatValue`), `utils/shortcuts.ts` (`SHORTCUTS`, `SHORTCUT_GROUPS`, `HUD_SHORTCUTS`, `shortcutKeys`, `shortcutLabel`, `shortcutShort`, `withShortcut`), `utils/localName.ts` (`localName`, `uiLang`), `components/overlays/ShortcutsOverlay.tsx`, `components/overlays/ContextHUD.tsx`, `components/layout/CommandPalette.tsx`
- **Guard:** `tests/unit/number-format.test.mjs`, `tests/unit/words-and-shortcuts.test.mjs`, `tests/e2e/222-settings-shortcuts.spec.ts`, `tests/e2e/34-mac-shortcuts.spec.ts`, `tests/e2e/207-order-list-honest.spec.ts`, `tests/e2e/212-cost-incomplete.spec.ts`, `tests/e2e/73-order-list.spec.ts`

## Context

Numbers were formatted in each component: `toFixed` in the measuring tool (a point in the German window, "45.3°"), about twenty-five `toLocaleString` calls of their own, one of them in the system's locale rather than the window's language (the statics legend's scale), and money in two forms — "€12,50" in the cost list, the order list and the variants, "12,50 €" in the hardware list (UI review 2026-11-29, 3 and 7). The shortcuts were written in three places that disagreed — the overview, the HUD and the command palette ("Ctrl K" in the HUD, "Ctrl+K" in the overview; "Del" in the German palette, "Entf" in the overview) —, and about seventy German/English ternaries in components bypassed the JSON files, so the check that both languages have every word could not see them: the properties card, the parts column, the Korpus generator, the crash screen, the assistant's hint (in the project's language, not the window's).

## Decision

- **One formatter** in `utils/units.ts`: `formatPlain` for a number, `formatQuantity` for a number with its unit, `formatValue` for a length in the project's unit, `formatAreaMm2` for the measuring tool's areas and `formatMoney` for a price. They take the UI language's numbers — a decimal comma in German, a point in English —, put a space before a unit (a degree sign stands right after the number), and never show "-0".
- **Money is the locale's currency format** (`Intl`, euros): "12,50 €" in German, "€12.50" in English, in the cost list, the order list (on screen, in the print and the CSV), the hardware list and the variants.
- **A word has one place:** every word of the window goes through `t()` and the two JSON files; no component chooses a word by the language itself (`lang === 'de' ? … : …`, a `*De:` field), except the language choice, which names each language in its own words. A catalogue item's name in the window's language is read through `localName`.
- **A shortcut has one place, the table in `utils/shortcuts.ts`:** its key as it is shown and what it does, in the overview's words and, where the HUD says less, in the HUD's. The overview, the HUD, the command palette and the properties card's tooltips read it; a key is handled in `hooks/useKeyboard.ts` (Ctrl+K in the palette), and the guard checks every letter key of the table is handled there.
- **No component formats a number by hand:** `toFixed(` and a `toLocaleString(` of its own are counted in `components/` and `design/`, and the counts can only fall (both are 0).

## Consequences

- The order list's CSV and print say "20,00 €" where they said "€20,00".
- The measuring tool's angle and area read "45,3°" and "25 cm²" in German.
- The HUD says "Ctrl+K" as the overview does, the German palette "Entf" for delete; the card's tooltips name the key from the table ("Löschen (Entf)").
- Not changed: the AI's prompts (`services/chat.ts`) keep their German and English text side by side; they are no words of the window. The printed documents' own number helpers outside the components, which read the same locale.
