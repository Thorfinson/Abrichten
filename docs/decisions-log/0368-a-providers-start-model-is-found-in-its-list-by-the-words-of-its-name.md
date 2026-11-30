# 0368. A provider's start model is found in its list by the words of its name; where the list does not name it, the settings say so

- **Status:** Accepted, 2026-11-30.
- **Code:** `src/shared/assistant/startModel.ts` (`modelNamed`, `wordsOf`), `src/shared/assistant/providers.ts` (`startChoice`, `startModel`, `start.words`, `start.orFirstWithTools`), `components/ai/AssistantSettings.tsx`; i18n `ai.model.startNamed`, `ai.model.startMissing`, `ai.model.startInstead`
- **Guard:** `tests/unit/assistant-start-model.test.mjs`, `assistant-providers.test.mjs`, `assistant-seam.test.mjs`; `tests/e2e/304-assistant-more-providers.spec.ts`, `180-web-page.spec.ts`

## Context

The repository's owner named the model each provider starts with ([spec 11](../specs/11-assistant-and-bundle.md), "Settled by the owner"): Opus 5.5 at Anthropic and through OpenRouter, "Gemini Neon" at Google, "Sol 6.2" at OpenAI. These are names; the exact id is the provider's list's, and a list is read with a key. Anthropic's id is fixed and known, and OpenRouter's entry is found by its listed name. For Google and OpenAI the app has only the two names, and an id written down from memory would be a guess that fails silently on the day it is wrong.

## Decision

- **The app writes down no id of a model it knows by name.** "Gemini Neon" and "Sol 6.2" are looked for in the provider's list, once the list is read, as the words of the name: "gemini" and "neon", "sol" and "6.2".
- **Case and separators do not count.** An id and a listed name are read as their words: runs of letters and runs of digits. A model matches when its id or its name holds every word of the wanted name. A word that is several words itself ("6.2") must stand together and in its order: "5.6 … 2026" does not hold it, and neither does "6.25".
- **Of several models that match, the plainest is taken:** the one with the fewest other words (a dated or a special variant has more), then the shortest id, then the first listed.
- **Where the list does not name the model,** the first listed model that can call tools stands in, for Google and OpenAI, and the settings say in words that the named start model was not found and which model the app starts with instead.
- **"Not said" is never read as "can".** A model stands in only when the list says that it can call tools. Where the list says nothing of what its models can do, none stands in: no model is chosen, the settings say that the named start model was not found, and the person chooses one. Nothing is sent before.
- **Anthropic and OpenRouter keep their rule:** the fixed id, the listed name, and nothing stands in. OpenRouter's list is of many makers' models at many prices; which of them to pay for is a person's choice, not the list's order.
- **Before the list is read** the settings name the start model by the name the owner gave: "Starts with Sol 6.2: the model is looked up in the provider's list once a key is set."
- **A model the person chose is the model in use,** whatever the list's start model is.

## Consequences

- With the lists as they are documented today (decision [0367](0367-google-and-openai-are-behind-the-seam-in-the-chat-completions-format-and-on-the-web-page.md)), Google's and OpenAI's say nothing of what a model can do, so no model ever stands in there: a list without the named model leaves the choice to the person. The stand-in is the rule for the day a list says what its models can do.
- A list that names only variants of the model gives the plainest of them. The settings show the model in use by its id, so a person sees which it is.
- When a provider renames or retires the model, nothing in the app has to change for the app to say so: the sentence appears, and the person chooses. To follow a new name, the words in `providers.ts` change.
- The sentence "was not found" is said for Anthropic and OpenRouter too, where before the list only showed "choose a model".
