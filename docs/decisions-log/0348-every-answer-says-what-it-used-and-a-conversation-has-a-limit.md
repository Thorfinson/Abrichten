# 0348. Every answer says what it used, and a conversation has a limit: in money where the price is known, else in tokens

- **Status:** Accepted, 2026-11-30.
- **Code:** `src/shared/assistant/prices.ts` (`ANTHROPIC_PRICES`, `ANTHROPIC_PRICES_SOURCE`, `ANTHROPIC_PRICES_AS_OF`, `costAt`), `src/shared/assistant/seam.ts` (`Usage`, `addUsage`), `assistant/loop.ts` (`limitReached`, `runAssistant`), `assistant/modelUse.ts` (`priceKnown`), `assistant/settingsShape.ts` (`DEFAULT_SPEND_LIMIT_USD`, `DEFAULT_TOKEN_LIMIT`), `components/ai/ChatPanel.tsx`, `components/ai/AssistantSettings.tsx`, `utils/units.ts` (`formatUsd`)
- **Guard:** `tests/unit/assistant-loop.test.mjs`, `tests/unit/assistant-anthropic.test.mjs`, `tests/unit/assistant-seam.test.mjs`, `tests/e2e/285-assistant-conversation.spec.ts`

## Context

The assistant showed nothing of what a request used. A project of the size the app is made for is sent as a quarter of a million tokens when it is sent whole, and one question can take ten requests ([spec 11](../specs/11-assistant-and-bundle.md), part 10). The repository's owner settled: the spending limit is set in money.

## Decision

- **Every answer shows what it used:** the tokens in and out, those of them reused from an unchanged start, the provider's own web searches, and the price. The conversation shows its total, against its limit. A stopped answer and a declined request are counted too: they were paid for.
- **Where the price comes from, in this order:** what the provider reports for the request (OpenRouter says the cost with every answer); else the tokens at the model's listed price — OpenRouter's list of models carries it; Anthropic publishes its prices and reports only tokens, so they stand in one table, with the page they were read from and the day (`prices.ts`). A model that is in neither has no known price, and the app says "price not known", never nothing.
- **A conversation's limit is set in money,** in US dollars, as the providers price. It starts at 5 dollars; a person changes it or clears it, and an empty field is said as "no limit". A run that reaches the limit stops before its next request and says so, with the limit and what was used; the tools of the answer that reached it are not run. A conversation at its limit sends nothing.
- **A limit in money needs a price.** For a model whose price the app does not know, the limit cannot be held: before the first request the app says so and asks for a limit in tokens for that model, which is kept for it. Nothing is sent without one.
- **The app keeps a request small where it can here:** the start of a conversation that stays the same — the assistant's rules, the tools — is marked for a provider that prices its reuse lower, and what the assistant is told is taken once per run, so every request of a run has the same start.

## Consequences

- The table of Anthropic's prices is a copy with a date. When Anthropic changes a price, the table is read again and its day changed; a model that is not in it is run under a limit in tokens until then.
- The limit is the app's own and is looked at between requests: one request can pass it by what that request costs. The limit set at the provider is the one that cannot be passed, which is why the key's field points to it.
- The whole project still goes with every request in this build. Part 2 of spec 11 replaces it by an outline; the place for that change is `assistant/context.ts`.
