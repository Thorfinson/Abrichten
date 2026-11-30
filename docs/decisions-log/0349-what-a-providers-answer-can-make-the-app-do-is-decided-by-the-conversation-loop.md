# 0349. What a provider's answer can make the app do is decided by the conversation loop, in the window

- **Status:** Accepted, 2026-11-30.
- **Code:** `assistant/loop.ts` (`runAssistant`), `assistant/validateInput.ts` (`inputProblems`), `assistant/modelUse.ts` (`assistantRefusal`, `modelNotes`), `assistant/context.ts` (`assistantContext`), `assistant/tools.ts` (`assistantTools`), `assistant/settingsShape.ts` (`readSettings`), `src/shared/assistant/standIn.ts`, `assistant/standInDoor.ts`, `src/shared/assistant/anthropic.ts` (`echo`, `startMark`)
- **Guard:** `tests/unit/assistant-loop.test.mjs`, `assistant-seam.test.mjs`, `assistant-validate-input.test.mjs`, `assistant-anthropic.test.mjs`, `assistant-settings.test.mjs`; `tests/e2e/285-assistant-conversation.spec.ts`

## Context

With tools, an answer of a provider is no longer only text: it names a tool and an input, and the app acts on it ([spec 11](../specs/11-assistant-and-bundle.md), parts 2 and 3). What an answer may make the app do, and what it may not, needs one place. The providers also differ in how an answer ends: cut off, declined, paused in the middle of their own tools, or with an input that was streamed and never checked.

## Decision

- **The loop runs in the window,** where the tools are, and asks a provider only through the transport (decision [0345](0345-the-assistant-talks-to-a-provider-through-one-seam-and-the-key-is-held-where-the-window-cannot-take-it.md)). One run answers one message of the person.
- **A tool runs only on an input its schema allows.** The app checks every input against the tool's schema before the tool runs, because a provider that streams an input as it is written does not. A schema that uses a word the app cannot check refuses the input with that word; it is not guessed at.
- **A call is answered, never dropped:** an input that is no JSON, a tool that is not there, an input the schema refuses and a tool that fails are each answered as an error, in words the model can act on. Several calls of one answer are run in their order and answered together, in one message.
- **The tools of an answer that did not end as an answer are never run:** one cut off at its length limit, one the provider declined, one the person stopped, and one that reached the conversation's limit. Where the conversation must still hold an answer for each call, it says "not run" and why.
- **A declined request is no answer.** Nothing of it joins the conversation; the app says that the provider declined. With Anthropic the request is first run again on the model Anthropic names for it, in the same call, and only what still ends declined is a refusal.
- **A paused turn of a provider's own tools is sent again as it came,** without a word added, a few times; an answer that calls tools without end is stopped after thirty requests.
- **A model that cannot call tools is refused for the assistant, in words,** before anything is sent; so is a model the provider's list does not name. A model whose provider does not say what it can do (a custom endpoint) is used, and the settings say that it is not known. What else a model lacks — web research, images, a PDF — is said in the settings, and the kind of work is not offered with it.
- **An answer goes back to its provider as it came.** With Anthropic that includes the model's thinking, which is good only for the start it was written after: where the start has changed since — the project did — the thinking of earlier answers is left out, as the API asks, and nothing else of them.
- **What the assistant is told before the conversation has one place** (`assistant/context.ts`): what stays the same, and what follows the project.
- **Every test uses the stand-in provider,** which speaks the seam from a script; the real providers' modules are tested against recorded answers in their own wire format. No test asks a real provider.
- **Settings and conversations of before load as they were:** the model that was chosen stays the chosen one at the provider it belonged to, the delimiter stays, and a conversation is read as the conversation it was.

## Consequences

- With no tools yet (`assistantTools()` is empty until part 2 is built), a conversation works as before: describing a piece or sending a sketch gives boards, taken over in one undo step.
- A person who had chosen a model without tool calls at OpenRouter is told so and chooses another; before, any model that answered was taken.
- Research is wired through the seam — a provider's own web search and reading, sources with address, title and passage — and is switched off: the loop is called with `research: false` until part 5 is built.
