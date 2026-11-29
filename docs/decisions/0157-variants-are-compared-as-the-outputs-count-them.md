# 0157. Two design variants are compared as the outputs count them; choosing one ticks exactly its assemblies

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/variants.ts` (`withCounting`, `summarizeVariant`, `compareVariants`), the store's `setCountingAssemblies`; `components/modelling/VariantsDialog.tsx`
- **Guard:** `tests/unit/compensation-variants.test.mjs`, `tests/e2e/123-consumables-compensation-variants.spec.ts`

## Context

Variants are kept as assemblies ticked on or off ([decision 0004](0004-tick-counts-eye-hides.md)); comparing two meant ticking back and forth and reading every panel twice.

## Decision

- **Two states.** Variant A is the project with the assemblies ticked in the dialog; variant B the project with other assemblies ticked, or another project file, read for the comparison only and never opened.
- **As the outputs count them.** Each is summed up with the app's own rules: its parts with their labels, area per material and thickness, cost (sheet material at its price per m² and hardware, as the cost list counts them; labour and overhead left out, a missing price said), weight (as the statics weighs the parts, unknown weights counted apart), the statics' ratings (unsure and not checked apart), collisions, key dimensions and the open findings of "same function, same material". Parts are matched by id, else by label and name, and those only in one variant or with another size or material are listed.
- **Reading only.** Comparing changes nothing; "Use B" ticks exactly B's assemblies, one change. A file is only compared.

## Consequences

- Not built: rejected variants with their reasons, "what if" checks such as swapping two shelves, and the context that comes with a chosen variant.
