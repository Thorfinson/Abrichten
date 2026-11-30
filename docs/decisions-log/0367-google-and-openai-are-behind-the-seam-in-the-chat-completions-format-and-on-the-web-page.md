# 0367. Google and OpenAI are behind the seam in the chat-completions format, and on the web page: tried without a key, both hosts take a request from a browser

- **Status:** Accepted, 2026-11-30. Neither module has been tried with a real key.
- **Code:** `src/shared/assistant/google.ts`, `src/shared/assistant/openai.ts`, `src/shared/assistant/openaiCompatible.ts` (`Dialect`: `outputLimit`, `failure`; `failed`; what stands beside a tool call; a model's own refusal), `src/shared/assistant/providers.ts` (the entries `google`, `openai`), `src/shared/assistant/host.ts` (`MODULES`), `scripts/build-pages.mjs` (`PROVIDER_HOSTS`)
- **Guard:** `tests/unit/assistant-google.test.mjs`, `assistant-openai.test.mjs`, `assistant-seam.test.mjs`, `assistant-host.test.mjs`, `assistant-providers.test.mjs`, `build-pages.test.mjs`; `tests/e2e/304-assistant-more-providers.spec.ts`, `180-web-page.spec.ts`, `286-assistant-key.spec.ts`

## Context

[Spec 11](../specs/11-assistant-and-bundle.md) names four providers behind one seam. Anthropic and OpenRouter are built (decision [0345](0345-the-assistant-talks-to-a-provider-through-one-seam-and-the-key-is-held-where-the-window-cannot-take-it.md)); Google and OpenAI were left as "a module behind this seam, and a line in the lists". Decision [0346](0346-a-provider-is-on-the-web-page-when-its-host-takes-a-request-from-a-browser.md) asks that a provider's host is tried from a browser before its module is built for the web page.

No key of either provider was at hand, and none may be asked for. So both modules are written from the providers' public documentation and from what their hosts answer a key they do not take.

## What was read

The providers' documentation, on 2026-11-30.

**OpenAI** (the Chat Completions reference, the list of models, the guides on web search and spend limits):

- `POST https://api.openai.com/v1/chat/completions`, the key as `Authorization: Bearer`. Tools as functions, a streamed answer, the usage with the last piece when `stream_options.include_usage` asks for it: tokens in and out, and of the input those read from a cache and those written to one. No cost.
- The most an answer may be long is `max_completion_tokens`; `max_tokens` is deprecated and not taken by the reasoning models.
- A picture is an `image_url` part (an address, or the picture as base64 data), a file a `file` part with `file_data` and `filename`.
- A model's own refusal comes in a field of its own, `refusal`, apart from the answer's text.
- The list of models gives an id, when it was made, who owns it, and a shutdown date where one is announced. Nothing on what a model can do, how long its context is, or what it costs.
- Web search in this API belongs to a model made for it, which searches with every request (`web_search_options`); its citations are an address, a title and two positions in the answer's text. The search a model decides to use itself is in another API with another wire format.

**Google** (the page on OpenAI compatibility, the list of models, thought signatures, grounding with Google Search, billing):

- The Gemini API has an interface in OpenAI's form at `https://generativelanguage.googleapis.com/v1beta/openai/`, with the key as `Authorization: Bearer`: `chat/completions` with tools as functions, pictures as `image_url` with base64 data, a streamed answer, the usage on request; and `models`. The page shows the request for the list and that an entry has an `id`; it shows no answer. It says nothing about a PDF in a conversation.
- The newer models send, with a tool call, a signature of the thinking that led to it. The next request must carry it back in its place, or the request is refused; of several calls of one answer only the first has one, and the calls stand before their answers. The page read on that day shows this in the Gemini API's own form. That the interface in OpenAI's form puts it on a tool call as `extra_content.google.thought_signature` is written from what was known of that page before, not seen on that day.
- Google's search is named for this interface only with the making of pictures: as a field of its own in the request, for one image model. Nothing says how what was found comes back. In the Gemini API's own form the example's addresses are those of a Google host that leads on to the page, not the pages' own.
- The Gemini API's own list of models says a display name and the token limits beside the id, and still nothing of tools, pictures or a PDF. Its example carries the key in the address.

## What was tried, and what was found

Tried on 2026-11-30 with headless Chromium 148, from a page served over http by a local server and from a worker of that page, with an obviously invalid key and no project data, in the way the host's guard sends a request (no redirect followed, no cookies, no referrer). A readable answer means the browser is accepted.

| Request | From the page | From a worker |
|---|---|---|
| OpenAI, `GET /v1/models`, invalid key | 401, readable: `invalid_api_key`. Its sentence repeats the key's first eight and last four characters around a row of stars | the same |
| OpenAI, `GET /v1/models`, no key | 401, readable: "Missing bearer authentication in header" | the same |
| OpenAI, `POST /v1/chat/completions`, invalid key | 401, readable, as the first | the same |
| Google, `GET /v1beta/openai/models`, invalid key | 400, readable: `INVALID_ARGUMENT`, "Please pass a valid API key" | the same |
| Google, `GET /v1beta/openai/models`, no key | 404, readable | the same |
| Google, `POST /v1beta/openai/chat/completions`, invalid key | 400, readable: the same error, as a list of one | the same |

Both hosts take a request from a browser with the key as the request's credential.

## Decision

- **Both speak the chat-completions format,** through the one place that knows it (`openaiCompatible.ts`), each with what is its own as a `Dialect`: OpenAI's API as it is, Google's Gemini API through its interface in that form. One wire format, one header for the key, and the key never in an address.
- **Both are offered on the web page.** Their hosts stand in the build script's list (`https://generativelanguage.googleapis.com`, `https://api.openai.com`), which the page's policy names beside Anthropic's and OpenRouter's, and no other.
- **What a list does not say is not known.** Neither list says what a model can do: calling tools, reading a picture, reading a PDF are each "not said", never "can". The assistant is used with such a model and the settings say that it is not known (decision [0349](0349-what-a-providers-answer-can-make-the-app-do-is-decided-by-the-conversation-loop.md)); a picture or a PDF is sent, and the provider's answer shows whether the model takes it.
- **Research is not built through either.** Neither documented interface fits the seam's `research` cleanly: a statement from the web needs its address, its title and its passage, and OpenAI's citations in this API have no passage and come from a model that searches whether asked or not; Google's interface does not say how a search's results come back. So no model of theirs is said to search the web, and the settings read "This model cannot search the web. Research is not available with it."
- **The price is not known.** Neither answer says a cost and neither list a price, and the app copies no price from memory. A conversation with such a model is held to a limit in tokens, asked for before the first request (decision [0348](0348-every-answer-says-what-it-used-and-a-conversation-has-a-limit.md)). The tokens are shown, those reused from an unchanged start among them.
- **The app names no limit of its own for an answer's length:** it does not know a model's maximum, and a number above it is refused. A limit that is given goes to OpenAI as `max_completion_tokens`.
- **A failure is said as what it is.**
  - Google answers a key it does not take as a bad request (400): said as a key that is refused. A failure worded as a list of one is read like any other.
  - OpenAI repeats the start and the end of a key it does not take. A caller may learn a key's last four characters and nothing more (decision 0345), and the host blots out only a whole key, so OpenAI's module blots out the starred word.
  - Credit that is used up and a spending limit that is reached come from OpenAI as "too many requests" with a word of their own: said as "the provider wants credit", not as "asked too often".
- **What a provider puts beside a tool call goes back with that call,** as it came, and to that provider only: this is where Google's signature travels. Another provider's module builds the answer again from what the seam holds.
- **A model's own refusal is no answer** for every provider of this format: an answer that is the refusal alone ends as declined, and nothing of it joins the conversation.
- **Where a key and a limit are set:** Google AI Studio for the key and for the project's spend cap; OpenAI's platform for the key and for the organization's or the project's spend limit. The key's field links to each.

## Consequences

- **Neither module has been tried with a real key.** Their tests play answers written from the documentation (`tests/unit/assistant-wire.mjs`); only the answers to a key that is not taken are the hosts' own. What the first real conversation may show to be different, and where to look then:
  - whether Google's list names an id with "models/" before it (the module takes both) and whether its interface takes every keyword of the tools' schemas;
  - where Google's signature stands in a streamed answer;
  - whether a PDF sent as a `file` part is read through Google's interface;
  - a failure's own words, beyond the two that were seen.
- OpenAI's list names every model of the account, those that hold no conversation too (for speech, pictures, embeddings): the list does not say which, so it is shown whole, sorted by id. The start model is found in it by name (decision [0368](0368-a-providers-start-model-is-found-in-its-list-by-the-words-of-its-name.md)).
- Google advises against a key in the code of a web page. Here no key is in the page's code: it is the person's own, typed into its field, held for the open tab in a worker, and sent to Google's host only. The advice at the key's field holds as for every provider: a key for this app alone, with a limit set at the provider.
- Research with these two needs another interface than the one built: OpenAI's other API, or the Gemini API's own form. That is a provider's module of its own kind, for the part that builds research.
- A provider can change what it takes from a browser, or its interface. The page then says that the provider could not be reached, or that its answer does not fit what the app reads; the contract tests are where to look.
