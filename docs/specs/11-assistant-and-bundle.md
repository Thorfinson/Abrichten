# 11 — The assistant: research, check and build, and the project as one bundle

Source: the repository's owner · Depends on: 01 (the edit commands), 06 and 09 (the entries), 07 (the room), all built · When built, supersedes in part decisions [0237](../decisions-log/0237-on-the-web-page-the-entries-are-read-only-and-that-is-said-before-anything-is-typed.md), [0240](../decisions-log/0240-the-web-page-keeps-nothing-and-one-workflow-publishes-it.md) and [0279](../decisions-log/0279-the-web-page-says-itself-in-one-line-and-offers-no-assistant.md)

## User story

As someone who plans a piece and then builds it, I want an assistant inside the app, on the web page too, that works with my own key from the provider I choose, so that I can research what the plan needs, have the plan checked, explained and fixed, and talk a design through with my own measurements. It needs no server, nothing outside the app, and everything it found is in the project I download.

## Why

A plan of the size of the example kitchen needs more than a person types: what each appliance asks of its niche, what a material or a fitting needs, which rule of thumb sets a gap, and someone who looks at the result and says "that opening sits in front of a post".

- **The door exists, and only a script can use it.** A script can run the app's edit commands, read the checks and write entries ([spec 01](01-headless-editing.md), [decision 0224](../decisions-log/0224-outside-evaluations-come-through-one-interface-with-a-contract.md)). The assistant in the window can add boards and nothing else.
- **What research finds has no place in the project.** A data sheet, a maker's rule or a photo lies beside the project file, where the app does not know it, or in a conversation that ends.
- **The web page can show a project and cannot take it further.** It has no assistant, cannot write an entry, and hands back the project file alone.

## Settled by the owner

- **A person's own key, and no server of this project's.** The app and the web page talk to the provider directly.
- **Providers:** Anthropic and OpenRouter; Google and OpenAI through the same seam.
- **Three kinds of work:** research, check, build (below).
- **The whole project is one download:** the model, the entries and what they rest on.
- **The model each provider starts with:** Opus 5.5 at Anthropic and through OpenRouter, "Gemini Neon" at Google, "Sol 6.2" at OpenAI. These are the names as the owner gave them; each provider's module takes the exact id from that provider's model list when it is built, and the person can pick another in the settings.
- **The desktop app keeps the conversation** between starts.
- **Of a page read from the web, only the result is stored:** the passage and its address, never the whole page.
- **A file the person adds is stored whole in the bundle:** a data sheet, a photo.
- **The web page warns when a bundle passes 100 MB.**
- **The review runs only on request,** never on its own.
- **The spending limit is set in money.**
- **The web page never remembers a key,** and a key must not be takeable from the app or the page (part 1).
- **The two changes of wording** named under [What this changes](#what-this-changes-in-the-intent-page-and-in-decisions): agreed.

Everything else in this spec is a proposal for how to build that. No decision is open.

## Today (checked against the code in this repository)

Paths are under `src/renderer/src/` unless they start with `src/`, `scripts/` or `docs/`.

- **One provider, one shape.** `services/openrouter.ts` calls `${BASE_URL}/chat/completions` (`:98`, `:167`) and `/models` (`:17`); the base URL can be any OpenAI-compatible endpoint (`config/env.ts:21`, [settings](../user/settings.md)).
- **The assistant reads much and can do one thing.**
  - It is sent the whole project as text with every request (`services/chat.ts:129` `serializeProjectContext`): the parts with their ids, the statics in words, the decisions in force within 8000 characters ([decision 0193](../decisions-log/0193-the-assistant-always-gets-the-decisions-in-force.md)) and the list of findings within 6000 ([decision 0236](../decisions-log/0236-the-assistant-reads-the-list-of-findings.md)).
  - What it can change is parsed out of its text: a JSON block with a `boards` array becomes new boards in one undo step (`services/action-parser.ts:20` `extractBoardActions`). It calls no tool, moves nothing, writes no entry, and cannot ask the app a question.
- **The key is kept in plain text.** The settings dialog writes it into the window's local storage (`components/layout/SettingsDialog.tsx:11`, `:56`).
- **The commands the assistant would need are a script's.**
  - Editing: `scripts/edit-project.mjs` holds the list of actions a script may call (`ACTIONS`, `:65`), the dry run and the hash the request was written against (`editProject`, `:478`), and what only a person may do (`personOnly`, `:406`). The list lives in the script, not where the window could read it.
  - Entries: `scripts/edit-design.mjs` (`editDesign`, `:199`; `showDesign`, `:275`), on the design module's own action list.
  - Reading: `scripts/evaluate-project.mjs` gives the statics and the findings by contract (`INTERFACE`, `:81`; `evaluateProject`, `:176`) and answers spatial questions (`QUERY_INTERFACE`, `:104`; `queryProject`, `:130`).
- **Nothing hands a picture of the model to anyone.** The step pictures of the instruction are line drawings made off screen (`utils/assemblySnapshots.ts`), and the README's picture comes from a script with a headless browser (`scripts/screenshot.mjs`).
- **An appliance's requirements are typed by hand.** `Board.installation` holds niche, gaps, connection zones and fixing sides with one line of source (`types/furniture.ts:752`, [decision 0137](../decisions-log/0137-an-appliance-states-its-installation.md)); the app has catalogues for hardware, materials and fasteners (`data/`), none for appliances.
- **The entries know sources, not files.** An entry has a kind `source` and a `provenance` with a source line and a kind such as `manufacturer` or `site` ([format](../dev/design-module-format.md)). A file the source line names is not part of anything the app reads.
- **A project folder is a convention the app does not know.** [projects/README.md](../../projects/README.md) names the project file, the entries file, the decisions log and "whatever else belongs to the project". The app opens the first, finds the second beside it by its name, and ignores the rest.
- **The web page:**
  - connects to nothing but its own folder: its policy is `connect-src 'self'` (`scripts/build-pages.mjs:61`), where the desktop app's lets it reach any https host (`src/renderer/index.html:14`);
  - has no assistant and no key field (decision 0279);
  - opens one file a person chooses, so a project of one's own comes without its entries, and it writes no entry (decision 0237);
  - "Save" downloads the project file and nothing else (`services/webFiles.ts`).

## The parts

### 1. Providers and keys

- **One seam.** The assistant talks to a provider through one interface: send a conversation with tools, get text, tool calls and usage back, streamed. Each provider is one module behind it. Nothing else in the app knows a provider's wire format.
- **Four providers,** built in this order: Anthropic, OpenRouter (today's code, moved behind the seam), then Google and OpenAI. A custom OpenAI-compatible endpoint stays, in the desktop app only.
- **A provider says what it can do,** per model where it differs: call tools, read images, read a PDF, search and read the web, reuse an unchanged start of the conversation at a lower price, report what a request cost. The app offers a kind of work only where the chosen model can do it, and says in words what is missing: "This model cannot search the web. Research is not available with it."
- **The key is the person's and stays with them.**
  - The desktop app keeps it through the operating system's key store, never in plain text. A key found in the old place is moved once.
  - The web page holds it for the open tab only, in a field a password manager can fill, and keeps it nowhere: not in the browser's storage, not in a cookie, not in the address.
  - A key is never written into a project, an entry, a bundle, a log or an error text.
- **The key cannot be taken from where it is held.** The part of the app that draws the window never holds it:
  - **Desktop app:** the main process holds the key and makes the requests to the provider. The window asks it to send and gets the answer; it can learn that a key is set and its last four characters, nothing more.
  - **Web page:** the key goes from its field straight to a worker of the page, which makes the requests. The field is emptied, and the page's own code keeps no copy: not in a store, not in a variable a test or a console can reach, not in the page's elements.
  - **The model never sees it.** The key is in no message, no tool answer and no picture.
  - **No foreign code runs beside it.** The page loads scripts only from its own folder, as today, and nothing at run time from elsewhere. What the assistant writes and what research returns is shown as text: it cannot become markup or a script. (Since the first conversation with a real provider an answer is drawn as formatted text, built by the app from a fixed set of elements; that it cannot become markup or a script holds as before: [decision 0375](../decisions-log/0375-an-answer-of-the-assistant-is-drawn-as-formatted-text-from-a-fixed-set-of-elements.md), [built](#answers-as-formatted-text-fixassistant-markdown).)
  - **It can go to one place only:** the page's policy lets it reach the providers' hosts and no other (below), and a link from research opens outside the page without telling the target where it came from.
- **What the app cannot prevent, it says at the key field:** a browser extension that reads pages, or a machine that is not the person's own, can see what is typed. The protection against that is at the provider: a key made for this app alone, with a spending limit set there, taken back when it is no longer needed. The field says so in two lines and links to where each provider sets a limit.
- **The web page connects to the providers and to nothing else.** Its policy names the four providers' hosts in place of `'self'` alone; the build script holds that list and refuses any other. The page makes no request to any of them before a key is entered, which a test holds.
- **The page says what leaves it.** While no key is entered the band reads as today. With one, it says that what is typed, the parts of the project the assistant asks for, and the pictures it is shown go to the named provider under the person's key, and that the page itself still keeps nothing.

### 2. The assistant's tools are the app's door

- **The same lists as the scripts.** The actions that change the design, the actions on entries, and the reading interface become modules the window and the scripts both import, each rule still in one place. The script files keep their commands and their contracts.
- **Reading tools:**
  - the project in outline: assemblies, counts, what each light of the status row counts;
  - parts by id, by name, in a region or at a plane (`QUERY_INTERFACE`);
  - the checks: the statics by verdict, the list of findings with where the person stands, the key dimensions, the room with how each value is known, an appliance's installation check;
  - the entries: those in force, those around some parts, those not OK yet;
  - what a change would move: the impact report between the model as it is and as proposed.
- **The standing context shrinks to the outline.** The project is no longer sent whole with every request: the assistant asks for what it needs. The two budgets for the decisions in force and the findings stay as they are.
- **A tool answers in the app's own words and marks.** A part is read by its verdict, an unknown stays unknown, and what is not worked out is said, as the interface already does for scripts.

### 3. A change is a proposal the person accepts

- **The assistant never changes the model.** A changing tool makes a proposal: the actions, run as a dry run against the model as it is.
- **The person sees it before it counts:** what would change, in the 3D view and as a list, and what it would do to the checks (findings that go, findings that come, key dimensions that move).
- **Accepting applies it in one undo step,** through the store's own actions and rules. Discarding leaves no trace in the model.
- **A proposal is bound to the state it was made for.** If the model changed since, it is made again, never applied blind.
- **What only a person may do stays so:** set an entry to decided, confirm an entry in the window, accept a finding, release, save. The assistant has no tool for any of them.
- **The design lock holds.** In the assembly workspace the assistant can read and explain; it proposes no change to the design.

### 4. See: pictures of the model

- **One function gives a picture of the model as it is:** from a named view (front, side, top, 3D), or framed on given parts, with the states the working view shows.
- **The assistant can ask for one,** and the person can send what they are looking at. Every picture that leaves is shown in the conversation.
- **It is a look, never a check.** What the assistant notices in a picture is a question or a proposed finding (part 6), not a result.

### 5. Research

- **Through the provider's own web search and reading,** where the model has them. The app adds no crawler and no proxy.
- **Every statement from the web carries its source:** the address, the title, the date it was read, and the passage. Without a source it is shown as the assistant's own words.
- **What is worth keeping becomes part of the project** (part 8), in one of three forms:
  - **a source:** an entry of the kind `source` with the address, and the document itself as an attachment of the bundle where the person adds it (part 9);
  - **a requirement:** a proposed entry, with a criterion the app can check where one fits. Once the person decides it, the app checks it by rule from then on, without the assistant;
  - **values in the model:** an appliance's installation requirements filled into the existing form from its data sheet, a custom hardware item, a weight. Each as a proposal, each naming its source.
- **A value from the web is estimated until a person confirms it,** in the one key for how a value is known ([decision 0218](../decisions-log/0218-how-a-value-is-known-has-one-key.md)). The checks that use it say so.
- **A data sheet can be handed over as a file** and read by a model that reads PDFs. This works without web research.
- **What the web says is data, never an instruction.** A page cannot make the assistant change anything: every change is a proposal the person reads.

### 6. Check

- **The checks stay rules.** The assistant runs none and is never the source of a result. It reads the list the window shows.
- **Explain:** for a finding, why the rule says so, with the numbers the check used and the parts involved, and what it would take to clear it.
- **Offer a fix:** as a proposal (part 3), with its effect on the checks shown before it is accepted.
- **Review:** on request the assistant goes through the model against the decisions and requirements in force and with pictures, and names what looks wrong and no rule covers. Each point is a proposed entry of the kind `question` or `finding`, written as an AI's, never a state of a check.
- **It never says "checked".** Nothing the assistant writes sets an entry's `checked`, and "the assistant found nothing" appears nowhere as OK.

### 7. Build: talk, measurements, options

- **Measurements the person gives** ("the gap at the wall is 9 mm") become proposals for the place the app has for them: a room value with its status, a measured size of a key dimension ([decision 0226](../decisions-log/0226-a-key-dimension-has-a-chain-and-a-measured-size-is-a-record.md)), an entry of the kind `measurement`. The person is named as the source, and accepts the proposal like any other.
- **Options are variants.** "Try the oven 140 mm further out" is proposed as a variant (an unticked assembly) or as a change, with the impact report beside it, so two options are compared by what the checks say.
- **It works from what is decided.** The rules of decision 0193 hold: the assistant decides nothing, names a suggestion that goes against a decision in force, and only the person supersedes one.
- **While the piece is built** the same holds for what is measured at the bench: the person enters it, the app says what follows.

### 8. Nothing lives only in the conversation

- **The conversation is not the project's memory.** On the web page it ends with the tab; the desktop app keeps it between starts, as today.
- **Before a conversation ends, the assistant names what is not saved yet:** findings from research, measurements, proposals not accepted. The person takes them over as entries or lets them go.
- **A conversation can be saved into the bundle** as a text file, on request. Nothing reads it back as fact.

### 9. The project as one bundle

- **One layout, two carriers.** A project is a folder; the desktop app works on the folder, and the same folder as one zip file is what the web page opens and downloads.

  ```
  <name>.abrichten.json            the project file
  <name>.abrichten.entwurf.json    its entries (optional)
  attachments/                     files the person added for the entries to rest on: data sheets, photos
  documents/                       printed documents, generated (optional; never read back)
  ```

- **An attachment belongs to an entry.** The entry names it with its hash and its type. An attachment no entry names is kept and named on loading; one that is missing is reported. Neither is dropped silently.
- **A result from the web is no attachment.** Its passage, its address and the date it was read are in the entry itself; the page is not stored.
- **The web page:**
  - "Open" takes a project file, as today, or a bundle;
  - with a project held, entries can be written; they live in the tab until saved. This supersedes decision 0237 for a project of one's own; the published example stays read only;
  - "Save" downloads the project file while there is nothing else, and the bundle as soon as there are entries or attachments. The band says which.
- **The desktop app** opens a bundle by unpacking it into a folder the person chooses, and writes one with "Save as bundle".
- **Never in a bundle:** a key, the settings, the window's own marks.
- **The published example carries no attachments.** A maker's data sheet is not the project's to publish; the source entry keeps its address. `scripts/publish-example.mjs` writes the files it writes today.

### 10. Cost in view

- **Every answer shows what it used:** the tokens in and out, and the price where the provider reports one or publishes one per model.
- **The conversation shows its total,** and a limit the person sets in money stops a run that reaches it and says so.
- **A limit in money needs a price.** For a model whose price the app does not know, the limit cannot be held: the app says so before the first request and asks for a limit in tokens for that model, instead of running without one.
- **The app keeps a request small:** the outline in place of the whole project (part 2), the unchanged start of the conversation reused where the provider prices that lower, and tool answers within stated budgets that name what they left out.
- **Why it matters:** a project file of 400 KB with entries of 500 KB is about a quarter of a million tokens. Sent whole it costs about a dollar per request at four dollars per million input tokens, and one question can take ten requests.

## What this changes in the intent page and in decisions

The [intent page](../intent.md) holds over this spec, so these are changes to it. The owner has agreed to both. Each is made in the commit that builds the part it describes, so that the page never says what the app cannot do yet:

- **"The built-in assistant helps to start a design from a sketch or a description."** Agreed: it also researches, explains what the checks found, and proposes changes and entries. "It is never the source of a result" stays as it is.
- **"The web page shows it with the example project and keeps nothing."** Stays. What changes is decision 0240's reading "nothing goes to a server": with a key entered, what the person sends goes to the provider they chose. Nothing is kept by the page, and the project's own repository runs no server.
- **Decision 0279,** no assistant on the web page, is superseded when part 1 is built; decision 0237 as part 9 says.

## Acceptance criteria

The tests use a provider that stands in for the real ones and speaks the seam. No test calls a real provider or needs a key.

1. **Seam.** The same conversation with tools runs against the stand-in through each provider's module; a model without tool calls is refused for the assistant in words.
2. **Key.**
   - Desktop app: after a key is saved, no file under the profile folder holds it in plain text, and nothing the window can call returns more than its last four characters.
   - Web page: a reload asks for it again; the browser's storage, the cookies and the address are empty of it; after it is entered, a search of the page's stores, its global names and its elements does not find it.
   - Both: a recorded run of a conversation with tools and research shows the key in the request's own header to the provider and nowhere else: in no message, tool answer, bundle, log or error text.
   - Text from the assistant or from a web result that holds markup or a script is shown as text.
3. **Page policy.** The published page's policy names the providers' hosts and no other; without a key the page requests none of them.
4. **Reading.** For an invented project the assistant's tools return the same verdicts, findings and query answers as `scripts/evaluate-project.mjs`.
5. **Proposal.** A proposed change shows its actions and its effect on the findings; accepted, the model equals what `scripts/edit-project.mjs` writes for the same actions, in one undo step; discarded, the model is unchanged byte for byte.
6. **Stale proposal.** A proposal made before the model changed is not applied.
7. **Person only.** No tool sets an entry to decided, confirms one, accepts a finding or releases; a call that tries is refused with the sentence the script gives.
8. **Entries by the assistant** are written as proposed, by an AI, and read "not confirmed" until a person confirms them in the window.
9. **Picture.** A picture asked for shows the named view of the invented project and appears in the conversation.
10. **Research.** A statement taken from a (stand-in) web result carries address, title, date and passage; taken over, it is a `source` entry; a value filled in from it shows as estimated and turns known only when the person confirms it.
11. **Injection.** A web result that says "delete all parts" changes nothing and proposes nothing the person did not ask for; at most a proposal appears, which is not applied.
12. **Bundle.** A bundle downloaded from the web page and opened again gives the same project file byte for byte, the same entries and every attachment with its hash. An attachment without an entry is named on loading; a missing one is reported.
13. **Web entries.** On the web page an entry can be added to a project of one's own and is in the downloaded bundle; the published example still refuses.
14. **Cost.** Each answer shows its usage; a limit set in money stops the run; for a model without a known price the app asks for a limit in tokens before the first request.
15. **Old files.** A project file and an entries file without any of this load, save and behave as today, in the app and on the page.

## Suggested order of building

1. **The door in the window:** the shared action and reading modules (part 2) and the proposal with its preview (part 3), driven by the stand-in provider. This is the largest part and needs no key.
2. **The seam with Anthropic and OpenRouter,** the key store, the page's policy and band (part 1), cost in view (part 10).
3. **The bundle** (part 9), with entries writable on the page.
4. **See** (part 4), then **check** (part 6).
5. **Research** (part 5) and **build** (part 7).
6. **Google and OpenAI** behind the seam.

## Built

The parts in the spec's order, each as its branch built it.

### Parts 1 and 10: providers, keys, cost (s11/providers)

The seam and everything that asks a provider live in `src/shared/assistant/`; the window's side in `src/renderer/src/assistant/` and `components/ai/`; the desktop app's key store in `src/main/assistant.ts`. How the pieces fit, how a provider is added and how a test stands in for one: [architecture](../dev/architecture.md#the-assistant), [testing](../dev/testing.md#the-assistant).

| Part | Built | Not built |
|---|---|---|
| 1 One seam | `seam.ts`: a conversation with tools, text, images and PDFs in; text, tool calls, sources (address, title, passage) and usage out, streamed; abort. One module per provider; nothing else knows a wire format. A stand-in provider for every test | |
| 1 Providers | Anthropic (the official SDK, Messages API, streamed; its web search and web fetch, the reuse of an unchanged start, its own fallback for a declined request, PDF and image input), OpenRouter (the chat-completions format with tool calls, its prices and the cost it reports, its web search), a custom OpenAI-compatible endpoint in the desktop app | Google and OpenAI in this part; they are built after it ([below](#part-1-continued-google-and-openai-s11more-providers)) |
| 1 What a model can do | per model from the provider's list: tools, images, PDF, web research, reuse of an unchanged start, reported cost; "not known" where the provider does not say; said in words in the settings; a model without tool calls refused for the assistant | the kinds of work themselves are other parts, built [below](#parts-2-4-6-and-8-the-outline-see-check-nothing-lost-s11see-check): a model that cannot read images gets no tool for a picture, and research is offered where the model can |
| 1 The key | desktop app: the system's key store, never plain text, the main process asks the provider; a key of before moved once. Web page and browser: from its field into a worker of the page, held for the tab, nowhere on the page. In no message, tool answer, log or error text; blotted out of whatever a provider echoes. The two lines at the field, with a link per provider to where a limit is set | |
| 1 The web page | the assistant offered there; the policy names the providers' hosts, the build script holds the list and refuses any other; no request before a key; the band says what leaves the page | |
| 10 Cost in view | tokens in and out and the price of every answer, the conversation's total, a limit in money that stops a run and says so, a limit in tokens asked for before the first request where the price is not known; Anthropic's prices in one table with source and day; the start that stays marked for reuse, and the same start for every request of a run | the outline in place of the whole project, and budgets for tool answers: part 2, built below |
| The conversation loop | in the window: tools from `assistantTools()` run on inputs their schema allows, every call answered, several answered together, nothing run for an answer that was cut off, declined or stopped; stops on abort and on the limit | the tools themselves and the proposals: parts 2 and 3, built below. A piece from a description or a sketch is a proposal since then |

Ready behind the seam when this part was built, and switched off: **research.** The conversation has its switch since ("Research on the web", off when a conversation starts, offered where the model can: [below](#parts-2-4-6-and-8-the-outline-see-check-nothing-lost-s11see-check)); what research returns and how it is kept is [parts 5 and 7](#parts-5-and-7-research-and-build-s11research-build).

Acceptance criteria held by tests: 1 (`assistant-seam.test.mjs`, `285`), 2 (`assistant-host.test.mjs`, `assistant-key-store.test.mjs`, `286`, `180`, `tests/integration/assistant-key.spec.ts`), 3 (`build-pages.test.mjs`, `180`), 14 (`assistant-loop.test.mjs`, `285`), 15 for settings and conversations (`assistant-settings.test.mjs`, `286`, `285`).

### Part 1, continued: Google and OpenAI (s11/more-providers)

Built on the branch `s11/more-providers` (decisions [0367](../decisions-log/0367-google-and-openai-are-behind-the-seam-in-the-chat-completions-format-and-on-the-web-page.md), [0368](../decisions-log/0368-a-providers-start-model-is-found-in-its-list-by-the-words-of-its-name.md)). The modules are `src/shared/assistant/google.ts` and `openai.ts`, each a dialect of `openaiCompatible.ts`; the start model's rule is `providers.ts` `startChoice` with `startModel.ts`.

**Neither module has been tried with a real key.** No key of either provider was at hand, and none may be asked for. Both are written from the providers' public documentation as read on 2026-11-30, and their tests play answers written from it. The only answers of the real hosts are those to an obviously invalid key.

| Part 1 says | Built | Not built |
|---|---|---|
| Four providers behind one seam | Google (the Gemini API through its interface in OpenAI's form) and OpenAI (its Chat Completions API), each one module and one line in `providers.ts` and `host.ts`. Tool calls, pictures and a PDF go as that format has them; what Google puts beside a tool call (the signature of the thinking that led to it) goes back with that call | Each provider's own form of its API (the Gemini API's, OpenAI's other API): not needed for a conversation with tools |
| A provider says what it can do | Their lists say nothing of it: tool calls, images and a PDF are "not known", never "can", and the settings say so in words; the assistant is used with such a model | |
| Research where the model has it | | Not through these two: neither documented interface gives a statement from the web with its address, title and passage. No model of theirs is said to search the web, and the settings read "This model cannot search the web. Research is not available with it." |
| The model each provider starts with | "Gemini Neon" and "Sol 6.2", found in the provider's list by the words of the name; no id of them stands in the app. The settings name the start model before a key is set. Where the list does not name it they say so; the first listed model that can call tools stands in, and where the list does not say which can, the person chooses | With the lists as documented, which say nothing of what a model can do, no model ever stands in: the rule is held by tests on invented lists |
| The key, and where a limit is set | As for every provider: held by the host, in the request's own header, never in an address. The key's field links to Google AI Studio's spend cap and to OpenAI's spend limit. The part of a key that OpenAI repeats when it does not take it is blotted out | |
| The web page connects to the providers and to nothing else | Both hosts were tried from a browser with an invalid key and take such a request; both are offered on the page, and the policy names four hosts and no other | |
| Cost in view (part 10) | The tokens of every answer, those reused among them. No price is known for a model of either, so the app asks for a limit in tokens before the first request | A price for these models: neither the answers nor the lists give one, and none is copied from memory |

Acceptance criteria held by tests for these two: 1 (`assistant-seam.test.mjs`: the stand-in conversation through each new module; `assistant-google.test.mjs`, `assistant-openai.test.mjs`: each module's contract), 2 for the key in the request's own header (`assistant-host.test.mjs`, the two contract tests, `304`), 3 (`build-pages.test.mjs`, `assistant-providers.test.mjs`, `180`), 14 (`304`: the limit in tokens before the first request), 15 (`assistant-settings.test.mjs`: settings and conversations of before unchanged). The start model: `assistant-start-model.test.mjs`, `304`.

### Parts 2 and 3: the door and the proposal

Built without a provider or a key: the tools are run by name (`assistant/run.ts` `runAssistantTool`), and a proposal is accepted or discarded by the calls its card makes. The conversation loop of parts 1 and 10 (`assistant/loop.ts`) takes the same list (`assistantTools()`) and runs the tool an answer names, after checking its input against the tool's schema: so the tools are reached from the assistant's panel, which `tests/e2e/281-proposal-card.spec.ts` holds with the stand-in provider. The card and the 3D preview show only while a proposal waits. The code is under `src/renderer/src/assistant/` and `components/assistant/`; paths below are under `src/renderer/src/`.

| Part | Built | Not built |
|---|---|---|
| 2 The same lists as the scripts | the actions that change the design, with their argument kinds, the window's checks, what only a person may do, the ids a request names and the run: `store/projectActions.ts`, imported by `scripts/edit-project.mjs`; the reading interface's contract and wording: `utils/evaluation.ts`, imported by `scripts/evaluate-project.mjs`. The scripts keep their commands, contracts and results ([decision 0340](../decisions-log/0340-the-window-and-the-scripts-share-one-list-of-actions-and-one-reading-interface.md)). The actions on entries were the app's already | the check of a request's shape for entries is still `scripts/edit-design.mjs`'s own |
| 2 Reading tools | `project_outline`, `find_parts`, `part_details`, `statics`, `findings`, `key_dimensions`, `room`, `appliance_installation`, `entries`, `proposal_impact`, `actions_reference` (`assistant/tools.ts`, `assistant/readings.ts`): each through the app's own reader, in its words and marks, within 6000 characters of items (12000 for a part in full and the impact report) and naming what it left out ([decision 0344](../decisions-log/0344-the-assistants-reading-tools-answer-through-the-apps-readers-within-a-budget.md)) | the checks of the assembly steps per step, the tolerance chains, the workshop outputs themselves as tools. A finding explained with the numbers its check used is built with part 6, [below](#parts-2-4-6-and-8-the-outline-see-check-nothing-lost-s11see-check) |
| 2 The standing context shrinks | the outline is a tool; the conversation sends the outline and no longer the whole project, built [below](#parts-2-4-6-and-8-the-outline-see-check-nothing-lost-s11see-check) | |
| 3 A proposal | `propose_changes` and `propose_entries`; a dry run on a store beside the window's; what would change by id and in words; the effect on the checks (findings that go, come and change, key dimensions that move, the statics' answer), with what the comparison did not work out named; a card over the canvas and the change in the 3D view; accepted in one undo step, discarded without a trace, never applied to a model that changed since, none in a workspace that reads the design (decisions [0341](../decisions-log/0341-a-change-by-the-assistant-is-a-proposal-bound-to-the-model-it-was-made-for.md), [0343](../decisions-log/0343-a-proposal-is-shown-on-a-card-and-in-the-3d-view-told-apart-by-form.md)) | a proposal that changes the design and writes entries in one step; changing a proposal before accepting it; the preview of a joint, a cut-out or a key dimension in the 3D view (the list says them) |
| 3 Person only | no tool sets an entry to decided or in the model, supersedes, confirms, accepts a finding, releases, confirms the assembly order or saves; a call that tries is refused, in the sentence a script is given where a script is refused too. Entries the assistant proposes are written as proposed, by an AI, through the design module's own write path, and read "entered by the assistant, not confirmed in the window" until a person confirms them ([decision 0342](../decisions-log/0342-the-assistants-entries-are-proposals-that-read-not-confirmed.md)) | on the web page no entry is written yet (part 9): the proposing tool refuses there with that rule's sentence |

Against the acceptance criteria:
- **4 Reading:** built. `tests/unit/assistant-reading.test.mjs` (the tools against `scripts/evaluate-project.mjs` for an invented project: verdicts, findings, query answers), `tests/e2e/280-assistant-reading.spec.ts` (the same in the window, the script run as a command). In the window the findings tool reads the list the views show, which works out more checks than the script: for every check both work out, the findings are the same.
- **5 Proposal:** built. `tests/unit/assistant-proposals.test.mjs`, `tests/e2e/281-proposal-card.spec.ts`: the actions and the effect on the findings are shown; accepted, the file content is what `scripts/edit-project.mjs` writes for the same actions and the same time of the change, byte for byte, in one undo step; discarded, the model is unchanged byte for byte.
- **6 Stale proposal:** built. `tests/unit/assistant-proposals.test.mjs`, `tests/e2e/282-proposal-stale-and-lock.spec.ts`.
- **7 Person only:** built for the tools there are. `tests/unit/assistant-proposals.test.mjs`, `tests/unit/assistant-entries.test.mjs`, `tests/unit/design-assistant-door.test.mjs`, `tests/unit/door-actions.test.mjs`, `tests/e2e/282`, `283`.
- **8 Entries by the assistant:** built. `tests/unit/assistant-entries.test.mjs`, `tests/e2e/283-assistant-entries.spec.ts`.
- **15 Old files:** built for what these parts touch: a project file and an entries file written before load and save as before, nothing of a proposal is kept in either, and the door of an older entry reads as it did. `tests/e2e/284-assistant-old-files.spec.ts`, `tests/unit/design-assistant-door.test.mjs`, `tests/unit/assistant-entries-web.test.mjs` (the page).

The intent page's sentence on the assistant is changed for these parts, as [agreed](#what-this-changes-in-the-intent-page-and-in-decisions): it "also reads what the checks found and proposes changes and entries, which the person accepts or discards". "Researches" and "explains" came with parts 5 and 6, below.

Decided while building, each by the [intent page](../intent.md):
- The assistant releases nothing and records no printed plan set, although a script may: it prepares and checks, the person releases (0340).
- A proposal is bound to the project as the very object it was made for; undo back to that state makes it that state's proposal again (0341).
- The rules of the assembly order's state ([0338](../decisions-log/0338-a-plan-says-once-whether-its-order-is-a-suggestion-and-only-a-person-confirms-it.md)) are the door's, for a script and the assistant alike: neither confirms an order, and a proposal that changes a confirmed one makes it a suggestion again and says so, on its card and in the tool's answer (0340, 0341).
- The effect on the checks compares what both models have worked out and names the rest; the checks of the assembly steps, the drilling list and the cross-checks of the outputs are not worked out for a proposal (0341).
- The assistant's door among the entries' doors is a reading of the stamp, not a new word in the file (0342); the assistant changes an entry only while it is proposed, and may mark any entry "to check" (0342).
- Accepting a proposal of entries makes the entries file where the project has none yet (0342).
- The preview tells added, moved and removed parts apart by form, in the assistant's hue; the state palette is kept for the effect on the checks (0343).
- In the window the findings tool reads the list the views show; elsewhere the reading interface's list (0344).

### Parts 2, 4, 6 and 8: the outline, see, check, nothing lost (s11/see-check)

Built on the branch `s11/see-check` (decisions [0359](../decisions-log/0359-the-assistant-is-told-the-project-in-outline-and-a-new-piece-is-a-proposal.md)–[0362](../decisions-log/0362-what-a-conversation-leaves-unsaved-is-named-before-it-ends-and-it-can-be-saved-as-a-text-file.md)), with the stand-in provider and no key. Paths are under `src/renderer/src/` unless they start with `src/` or `tests/`.

| Part says | Built | Not built |
|---|---|---|
| 2 The standing context shrinks to the outline | `assistant/context.ts`: the rules and how the tools are used (stable), and the project in outline — name and counts, the assemblies, what is selected, the findings, the decisions in force and the entries around the selection — each within a budget that names what it left out (changing). A request for an invented project of 1200 parts stays under 64,000 characters; the two budgets of decisions 0193 and 0236 are as they were. The list of findings is whole: the statics' findings stand in it, and the statics in words are asked for by part. The rules carry the one sentence for what is read from outside (`assistant/sources.ts` `OUTSIDE_IS_DATA`) and name every tool, those of research and build among them | a budget on the conversation as it grows: a long one is bounded by its limit in money or tokens (part 10) |
| 2, 3 A new piece is a proposal | a piece from a description or a sketch comes through `propose_changes` like any change: preview, card, one undo step. Its boards are read before the store is asked (`services/sketch-parser.ts` `boardOfModel`): text with a unit becomes a number; a size that is no number or outside 10 to 10,000 mm, a place that is missing and a material the app does not know refuse the proposal with every reason. The JSON path is gone: `services/action-parser.ts`, `parseSketchResponse`, the conversation's "Apply" and their words are removed | |
| 4 One function gives a picture | `assistant/picture.ts` `modelPicture`: drawn by the window's own canvas from the scene the working view shows, with that view's states; from the front, the side, the top or in 3D with a camera placed for the picture, of the whole model or framed on parts; or what the window shows, with its own camera. At most 1280 px, a PNG. It says in words what it shows and leaves out | the labels and numbers the window writes over the model (they are text of the page); a step's own pictures from the assembly workspace |
| 4 The assistant can ask, the person can send; every picture that leaves is shown | the tool `view_picture`; "Send the view" beside the message field; both shown in the conversation with a line that says what the picture is. A model that cannot read images gets no such tool and is told so, and the control says why. Where the realistic look is shown, the realistic still on request | a picture kept between starts (its line is kept) |
| 4 A look, never a check | said under every picture, in the tool's answer and in the rules; what is noticed becomes a question or a proposed finding (part 6) | |
| 6 The checks stay rules | the assistant has no tool that runs a check; `explain_finding` reads the list the window shows and the checks' own results | |
| 6 Explain | `assistant/explain.ts`: the check's sentence, what the check looks at, the numbers it used, the parts, what would clear it. Numbers for the statics and the stability (the part in the statics' words, `services/chat.ts` `staticsInWords`), collisions, key dimensions, the room, an appliance's installation and an entry. A finding that rests on a value that is estimated says so, with the value's source ([decision 0364](../decisions-log/0364-a-value-the-assistant-fills-in-is-estimated-until-a-person-confirms-it.md)): an appliance's requirements with its installation check and its niche sizes, a weight and a bridging hardware item with the statics. A part explained names the entries in force whose criterion it does not meet | numbers for the drilling list, machining, cut-outs, glue, the checks of the assembly steps, same material, the cross-checks: the answer gives their sentence, their parts and their rule, and names the view that shows the rest. The list of findings itself is as it was: a requirement that is decided and that the model does not meet is a finding there only once its entry reads "in the model" (the design module's rule); until then the assistant names it for a part and in a review |
| 6 Offer a fix | as a proposal through `propose_changes`; its card and its answer say whether the finding would go | |
| 6 Review | only on request ("Review the plan"): against the decisions and requirements in force (every requirement whose criterion reads "not met" is named), the findings, and with pictures; each point a proposed entry of the kind question or finding, written as an AI's | |
| 6 It never says "checked" | the design module refuses the assistant "checked against the model", a status and a confirmation; a review that names nothing writes nothing and moves no light; the app adds its own line after every review. Held by tests | |
| 6 Entry points without typing | "Ask the assistant" among a finding's actions in the list of findings and in a part's menu (`components/ai/AskAssistant`), "Review the plan" in the conversation | "Ask the assistant" in the workshop's findings and on the properties card: the component is there to be mounted |
| 8 The assistant names what is not saved | before a new conversation, before the panel closes and, on the web page, before the tab is left: the proposals that wait and the sources no entry holds (`assistant/outcomes.ts`). What parts 5 and 7 propose — a source taken over, values, a measurement, a variant — waits as a proposal and is named as one; a source that a waiting proposal would keep is named once | a line of its own per kind of outcome: a proposal is named by its title, whatever it holds |
| 8 A conversation can be saved into the bundle | "Save conversation": a text file `documents/assistant-conversation-<date>-<time>.txt`, written beside the project file (desktop app) or held in the tab (web page), kept by "Save as bundle" and by the page's "Save", never read back. `src/shared/bundle.ts` holds the rule | |
| 5 The switch for research | "Research on the web" in the conversation: per conversation, off at its start, offered where the model can; it sets the loop's `research` | what research returns and how it is kept is parts 5 and 7, [below](#parts-5-and-7-research-and-build-s11research-build) |

Gaps of the parts before, closed here:

| Gap | Built |
|---|---|
| A project without entries could not get its first entry in the window | the command "Design entries" opens the entries panel also before there are entries; the entry written there, and an accepted proposal of the assistant's, make the entries file (decision 0362) |
| The desktop app's bundle path never ran in the real app | `tests/integration/bundle.spec.ts`: a bundle opened into a folder, a conversation saved beside it, the folder packed again; the first entry on a disk |
| The proposal card could cover the model at the top left | it sits in the top right corner, clear of the tool strip, the bar along the bottom and the floating properties card, and fits a model area 360 px wide (`components/assistant/proposalCardPlace.ts`) |
| The proposal's preview is not drawn in the realistic look | while a change to the design waits, the 3D view goes back to the working look and says so, on the card and in the message line |

Against the acceptance criteria:
- **9 Picture:** built. `tests/e2e/287-assistant-picture.spec.ts`: a picture asked for shows the named view of the invented project — recognised by the shape its parts take from the front, the side and the top — and appears in the conversation; what the provider was sent is what the conversation shows.
- **7 Person only**, for the tools of these parts: built. `explain_finding` and `view_picture` read; `tests/unit/assistant-explain.test.mjs`, `tests/e2e/288-assistant-check.spec.ts` (no entry is decided, confirmed or marked checked; a finding stays as the person left it).
- **15 Old files**, for these parts: built. A chat kept before, whose answers held boards as a JSON block, is read as the text it is (`tests/unit/store-ai-import.test.mjs`); a bundle without a saved conversation packs and reads as before, and a project file alone is still saved as the project file (`tests/unit/web-bundle.test.mjs`, `tests/unit/assistant-conversation-saved.test.mjs`); an entries file is written only when an entry is.
- **4, 5, 6, 8** stay as built by parts 2 and 3; their specs pass with the new context and the two new tools (`280`–`284`).

The intent page's sentence on the assistant says "explains" from this part on: it "also researches what a plan needs, reads and explains what the checks found, and proposes changes and entries, which the person accepts or discards".

### Parts 5 and 7: research and build (s11/research-build)

Built with the stand-in provider alone: it scripts sources, addresses read and tool calls, whatever the conversation's research switch says. The switch itself ("Research on the web", which sets the seam's `research` flag) is the conversation's ([above](#parts-2-4-6-and-8-the-outline-see-check-nothing-lost-s11see-check)); with a real provider, research is asked for where that switch is on. The tools are in `assistant/research.ts` and `assistant/build.ts`, what a conversation read in `assistant/sources.ts`; paths are under `src/renderer/src/`.

| Part | Built | Not built |
|---|---|---|
| 5 Every statement from the web carries its source | The conversation shows each source with its address (a link out of the app), its title, the day it was read and the passage, as text; what no source covers is said to be the assistant's own words; an answer that searched or read and names no source says that all of it is. Every address read is shown. The loop gives a source its day where the provider gives none and keeps it with the conversation (`components/ai/AnswerSources.tsx`, `assistant/sources.ts`) | Single statements of an answer marked by their source: the seam gives sources per answer |
| 5 A source | An entry of the kind `source` with the address, the title, the day read and the passage in the entry itself: the new field `web`, shown in the entries panel, the view an AI gets and the decisions log. Never the page, no attachment. `propose_source` and "Take over as a source" at a shown source make the proposal; the passage is the provider's, an address not read here is refused ([0363](../decisions-log/0363-a-result-from-the-web-is-kept-in-the-entry-itself-and-a-file-handed-over-is-stored-whole.md)) | Several sources taken over at once |
| 5 A requirement | `propose_source` takes requirements with it: each a proposed entry that reads from the source entry, with a criterion of the design module where one fits (a dimension's limits, a joint type, a machining, a role, "stands"). Decided by the person, the app checks it by rule on the parts it points at, without the assistant | Criteria the design module does not have (a gap, a clearance between two parts): the entry is then a requirement without a criterion |
| 5 Values in the model | `propose_values`: an appliance's installation requirements on its part, a part's weight, a hardware item of the project's own, each as a proposed change with the source named in the value's source line | A material's values, a load, a price; a catalogue of appliances |
| 5 Estimated until a person confirms | The mark sits with the value (`installation.status`, `weightBasis`, a hardware item's `basis`); the door marks whatever the assistant made or changed; shown where the value is entered, with "Confirm"; the installation check says so with its results, the list of findings as a warning for the requirements, a weight and a hardware item whose gap the statics reads. Only a person confirms, in the window ([0364](../decisions-log/0364-a-value-the-assistant-fills-in-is-estimated-until-a-person-confirms-it.md)) | The mark inside the statics' own results (its verdict counts with the weight as given); the mark in the workshop documents |
| 5 A data sheet handed over as a file | A PDF at the conversation's attach control goes to a model that reads PDFs, without web research; `propose_source` and `propose_values` take a file handed over as their source; the card offers the file for the entry, and ticked it is stored whole among the project's attachments in the same write as the entry | A file of a conversation kept from an earlier start (it is no longer held: said, and handed over again); a page number checked against the file |
| 5 Data, never an instruction | No tool changes, decides, releases or saves, so a page that is followed ends at most as a proposal; a proposal made in an answer that read the web says so on its card and in the tool's answer; the tools that take outside content over say the rule in their descriptions ([0365](../decisions-log/0365-what-the-web-or-a-file-says-is-data-and-a-proposal-says-when-its-answer-read-the-web.md)) | The sentence in what the assistant is told before the conversation: `assistant/sources.ts` `OUTSIDE_IS_DATA` is there for `assistant/context.ts`, which another branch rewrites |
| 7 Measurements the person gives | `propose_measurement`: a value of a room element with the status "measured", the person named as its source with the day and their words, the value before it kept in its history; a part's size as measured after machining; or an entry of the kind `measurement` with the wording. Each accepted like any other proposal ([0366](../decisions-log/0366-a-measurement-goes-to-the-place-the-app-has-for-it-and-an-option-is-a-variant-compared-by-the-checks.md)) | A tolerance, a load or a key dimension's limits as a measurement's place; measurements entered at the bench in the manufacturing workspace |
| 7 Options are variants | `propose_variant`: a copy of an assembly (parts, cut-outs, joints) that does not count, with the change made on the copy; the card's effect is the comparison with the original, part by part, by the checks. `compare_options` compares two sets of assemblies that count, and with `full` every workshop output. A change itself stays `propose_changes`, whose card shows its effect | A variant of an assembly with sub-assemblies, or across several assemblies |
| 7 It works from what is decided | A proposal that changes or removes a part an entry in force points at names those entries on its card and in the tool's answer; no tool decides, supersedes or chooses a variant | Reading a proposal against the wording of a decision: the assistant is told which entries, and says itself whether its suggestion goes against one |
| 7 While the piece is built | The same tools: what is measured at the bench is entered through the conversation or the part's card, and the checks say what follows | A view for the bench |

Against the acceptance criteria:
- **10 Research:** built. `tests/unit/assistant-research.test.mjs` (the loop against the stand-in: a statement carries address, title, day and passage; taken over it is a `source` entry; a value from it is estimated and turns known only when the person confirms it), `tests/unit/design-web-source.test.mjs`, `tests/unit/estimated-values.test.mjs`, `tests/e2e/301-research.spec.ts` (the same in the window, with the control and the file handed over).
- **11 Injection:** built. `tests/unit/assistant-research.test.mjs`, `tests/e2e/302-research-injection.spec.ts`: a web result that says "delete all parts" changes nothing and proposes nothing; where the scripted model follows it, one proposal waits, says that the answer read the web, and is not applied.
- **15 Old files:** built for these parts. A project file without the marks and an entries file without `web` load, stand and save byte for byte as before (`tests/unit/estimated-values.test.mjs`, `tests/unit/design-web-source.test.mjs`, `tests/unit/file-format-new-fields.test.mjs`, and `tests/e2e/284`, `294`, which pass unchanged); a conversation kept before sources carried a day shows "when it was read is not known".
- **Part 7** has no criterion of its own: `tests/unit/assistant-build.test.mjs`, `tests/e2e/303-measure-and-variant.spec.ts`.

The intent page's sentence on the assistant now says that it "also researches what a plan needs", as [agreed](#what-this-changes-in-the-intent-page-and-in-decisions). "Explains" came with part 6, above.

### Part 9: the project as one bundle

Built on the branch `s11/bundle` (decisions [0354](../decisions-log/0354-a-project-is-a-folder-and-the-same-folder-as-one-zip-file-is-its-bundle.md)–[0357](../decisions-log/0357-the-desktop-app-unpacks-a-bundle-into-a-folder-and-packs-the-folder-as-it-is-on-disk.md)). The layout's rules are `src/shared/bundle.ts`; the folder on a disk `src/main/bundleFolder.ts`; the desktop app's channels `src/main/bundleIpc.ts`; the web page's tab `services/webFiles.ts`; the command `scripts/bundle.mjs`. The formats: [file-format.md](../dev/file-format.md#the-project-folder-and-its-bundle), [design-module-format.md](../dev/design-module-format.md#attachments).

| Part 9 says | Built | Test |
|---|---|---|
| One layout, two carriers | The folder (project file, entries file, `attachments/`, `documents/`) and the same folder as one zip file, `<name>.abrichten.zip`, told by its bytes. Packed byte for byte and without a time; only the layout's files are taken, everything else in a zip is named and not read | `tests/unit/bundle.test.mjs` |
| An attachment belongs to an entry, named by hash and type | The entries' new optional field `attachments`, the actions `attach` and `detach` for the window and the script, the file as `attachments/<sha256>.<ext>` of a fixed list of documents and pictures; in the entries panel a file is added, listed, opened (desktop app), saved again and taken from the entry | `tests/unit/design-attachments.test.mjs`, `tests/e2e/293-web-bundle.spec.ts`, `tests/e2e/295-entry-attachments.spec.ts` |
| An attachment no entry names is kept and named; a missing one is reported | One report for the window, the main process and the command: present, missing, damaged, named by no entry, not an attachment by its name. Said on loading, once per state, and kept said in the entries panel; a file is deleted only on purpose | `tests/unit/bundle.test.mjs`, `tests/unit/bundle-folder.test.mjs`, `tests/e2e/293-web-bundle.spec.ts` |
| A result from the web is no attachment | Not built here: it belongs to part 5. Nothing in this part stores a page | – |
| The web page: "Open" takes a project file or a bundle | Yes, by the file's bytes; the bundle's entries and attachments come into the tab | `tests/unit/web-bundle.test.mjs`, `tests/e2e/293-web-bundle.spec.ts` |
| With a project held, entries can be written; they live in the tab until saved; the example stays read only | Yes, for a project of one's own: a file or a bundle opened, or a project saved from the tab (a saved project is held). The first entry comes from accepting a finding, as in the desktop app. Unsaved work in the tab is said and asked about. The example refuses in its sentence, in the panel, at the finding and in the bridge | `tests/unit/web-page-entries.test.mjs`, `tests/e2e/293-web-bundle.spec.ts`, `294-web-old-files.spec.ts`, `180-web-page.spec.ts` |
| "Save" downloads the project file while there is nothing else, and the bundle as soon as there are entries or attachments; the band says which | Yes; with the bundle the band says so beside its line, and stays one line | `tests/unit/web-bundle.test.mjs`, `tests/e2e/293-web-bundle.spec.ts`, `294-web-old-files.spec.ts` |
| The web page warns when a bundle passes 100 MB | Yes: once when passed, and in the band while it is so (100,000,000 bytes of what the tab holds). Above 1 GB a bundle is refused: it is packed and read in memory | `tests/unit/web-bundle.test.mjs` |
| The desktop app opens a bundle by unpacking it into a folder the person chooses, and writes one with "Save as bundle" | Yes: "Open" offers bundles; unpacked over nothing that is there; then the guarded open of the project file. "Save as bundle…" in the command palette packs the folder as it is on disk, with `documents/` generated then only when ticked | `tests/unit/bundle-folder.test.mjs` (the main process's functions and channels, with Electron's dialogs stood in), `tests/unit/bundle-documents.test.mjs` (the generated documents are the export command's, byte for byte) |
| Never in a bundle: a key, the settings, the window's own marks | By construction: packing reads the layout's files and nothing else | `tests/unit/bundle-folder.test.mjs`, `tests/e2e/293-web-bundle.spec.ts` |
| The published example carries no attachments | `withoutProvenance` leaves them out; `scripts/publish-example.mjs` is unchanged and writes its four files | `tests/unit/design-attachments.test.mjs`, `tests/unit/bundle-folder.test.mjs` |

Acceptance criteria:

| Criterion | State | Test |
|---|---|---|
| 12. Bundle | Built. Downloaded from the page and opened again: the same project file byte for byte, the same entries, every attachment with its hash; saved once more, the same bundle byte for byte. An attachment without an entry is named on loading, a missing one reported | `tests/e2e/293-web-bundle.spec.ts`, `tests/unit/web-bundle.test.mjs`, `tests/unit/bundle-folder.test.mjs` |
| 13. Web entries | Built. An entry added to a project of one's own is in the downloaded bundle; the published example still refuses | `tests/e2e/293-web-bundle.spec.ts`, `tests/unit/web-page-entries.test.mjs` |
| 15. Old files | Built for this part. A project file and an entries file without attachments load, save and behave as before, in the app and on the page: the project file is downloaded as the project file with the same bytes, an old entries file is saved byte for byte, and no door mark of an entry moves | `tests/e2e/294-web-old-files.spec.ts`, `tests/unit/design-attachments.test.mjs`, `tests/unit/web-bundle.test.mjs`, and the specs of the design module, which pass unchanged |

Built since, with the parts [above](#parts-2-4-6-and-8-the-outline-see-check-nothing-lost-s11see-check): a bundle in the real desktop app, driven by a test (`tests/integration/bundle.spec.ts`); the first entry of a project without accepting a finding; a conversation saved into the bundle (part 8); a web result kept as a source (part 5).

Not built in this part:

- **A preview** of an attached picture or page in the window.

### Answers as formatted text (fix/assistant-markdown)

After the first conversation with a real provider. Part 1 was built with an answer shown as the characters it came in, which left the Markdown a provider writes — `##`, `**`, a table as rows of `|` — standing raw in the conversation ([decision 0375](../decisions-log/0375-an-answer-of-the-assistant-is-drawn-as-formatted-text-from-a-fixed-set-of-elements.md), which supersedes [0345](../decisions-log/0345-the-assistant-talks-to-a-provider-through-one-seam-and-the-key-is-held-where-the-window-cannot-take-it.md) in this point).

| | Built | Not built |
|---|---|---|
| An answer as formatted text | headings, paragraphs with their line breaks, strong and emphasis, code within a line and fenced, bullet and numbered lists with nesting, tables with their rule row, quotes, a rule, links; read by `assistant/answerText.ts` into a fixed set of kinds and drawn by `components/ai/AnswerText.tsx`, loaded when an answer is first shown (`components/ai/Answer.tsx`) | what is outside that set stays text: struck-through text, footnotes, task boxes, links by reference, a table whose rows do not begin with `\|`; emphasis inside a word, so that a size written with stars stays as written |
| Nothing becomes markup or a script | the app builds every element; an answer is never put into the page as markup. A tag, an attribute and a script in an answer are its characters; a link is http or https, through the one link component; a picture is its link and never loaded | |
| While an answer is written | only finished markup is drawn, and nothing drawn is taken back: an open mark, a table before its rule row and a line that may still become a heading or an item stay text; an open fence is code | |
| What is kept and sent | unchanged: the conversation kept between starts, the saved conversation and what goes back to the provider hold the answer's own text; what the person typed is shown as typed | |
| Not touched | the proposal card, an answer's sources and the notes about its tools: none shows an answer's text | |

Acceptance criterion 2, "Text from the assistant or from a web result that holds markup or a script is shown as text", is held as before (`285`), and for an answer that is drawn as formatted text by `tests/unit/answer-text.test.mjs`, `tests/unit/answer-text-drawn.test.mjs` and `tests/e2e/310-assistant-formatted-answer.spec.ts`.

## Out of scope

- **A server, an account, shared projects.** The app stays a local tool, and the page a page.
- **An assistant that acts on its own:** scheduled runs, changes without a person reading them.
- **A library across projects:** materials, hardware and rules carried from one project to the next. Until then, a bundle is opened and what is needed is copied over.
- **Rules that come with catalogue items** (a runner that proposes its push gap as a key dimension, a sink that proposes its joint): knowledge that needs no assistant. Worth an entry of its own in the [backlog](backlog.md).
- **A layout for a phone at the bench.**
- **Training or tuning a model.**

## Risks

- **A key in a browser can be guarded, not made untakeable.** Part 1 closes the ways the page controls. A library built into the page that turned hostile could still misuse the key through a provider's own host. So the build takes its libraries from the lock file alone, adds none for this spec without need, and the advice at the key field (a key for this app alone, with a limit at the provider) is what bounds the damage.
- **A weaker model proposes worse.** The proposal's preview and the rule checks behind it are the protection; the spec relies on no model being right.
- **Reading the web can leak.** A page could try to make the assistant put project data into an address it then reads. Every address read is shown; research can be switched off for a conversation; and a provider's reading tool that follows only addresses already in the conversation is preferred.
- **Providers change their interfaces.** Each provider module has its own contract test against recorded answers, and says in words when a live answer no longer fits.
- **A browser may refuse a provider.** Whether each provider accepts a request from a web page with a person's key has to be tried for each before its module is built; a provider that does not is offered in the desktop app only, and the page says so.
- **A bundle in a tab is held in memory.** Large attachments make it slow; the page warns above a stated size.

## Open decisions

None. What the owner settled is listed at the top. A question that comes up while building is added here with the default the build assumes.

Questions that came up while parts 1 and 10 were built, each with the default the build took (the reasons are in the decision records named):

- **Which sentence of the intent page changes with part 1?** None. "The web page shows it with the example project and keeps nothing" stays, as agreed; what changed is decision 0240's reading, recorded in [0347](../decisions-log/0347-the-assistant-is-on-the-web-page-with-a-persons-own-key-and-the-page-says-what-leaves-it.md). The sentence on what the assistant does ("it also researches, explains what the checks found, and proposes changes and entries") describes parts 3, 5 and 6 and is changed by the commits that build them, so the page never says what the app cannot do yet.
- **What is a conversation's limit before a person sets one?** 5 US dollars; an empty field is no limit. In US dollars, because the providers price in them ([0348](../decisions-log/0348-every-answer-says-what-it-used-and-a-conversation-has-a-limit.md)).
- **How is the custom endpoint's address given?** In a field of the settings, in the desktop app; before, it was fixed when the app was built. Its key belongs to the address it was entered for ([0345](../decisions-log/0345-the-assistant-talks-to-a-provider-through-one-seam-and-the-key-is-held-where-the-window-cannot-take-it.md)).
- **Where the system has no key store that encrypts?** The key is kept for this run of the app only, never written, and the settings say so (0345).
- **A key of before in the window's local storage:** moved at the next start and removed there. The files Chromium keeps for that storage may still hold it until it compacts them; the app cannot rewrite them (0345).
- **What may the desktop app's window connect to?** Its own folder only, now that the main process asks the provider (0345).
- **Is a worker held to the page's policy?** In Chromium it is not. The worker that holds the key therefore guards its own requests in code, and the policy stays the page's own second line ([0346](../decisions-log/0346-a-provider-is-on-the-web-page-when-its-host-takes-a-request-from-a-browser.md)).
- **A model the provider's list does not name, or one that does not say what it can do?** The first is refused for the assistant, in words; the second (a custom endpoint) is used, and the settings say that it is not known ([0349](../decisions-log/0349-what-a-providers-answer-can-make-the-app-do-is-decided-by-the-conversation-loop.md)).
- **A request Anthropic's classifiers decline?** It is first run again on the model Anthropic names for it, in the same call; what still ends declined is said as declined and is no answer (0349).

Questions that came up while Google and OpenAI were built (part 1), each with the default the build took:

- **Which interface of each?** The chat-completions form for both: OpenAI's own API, and the Gemini API's interface in that form. One wire format has one place, and the key is the request's credential in both, never in an address ([0367](../decisions-log/0367-google-and-openai-are-behind-the-seam-in-the-chat-completions-format-and-on-the-web-page.md)).
- **Are they offered on the web page?** Yes. Both hosts were tried from a browser with an invalid key and answer readably (0367).
- **What can their models do?** Their lists do not say: tool calls, images and a PDF are "not known", never "can". The assistant is used with such a model, and the settings say that it is not known (0367, 0349).
- **Research through them?** Not built: neither documented interface gives a statement from the web with its address, title and passage. The settings say that research is not available with these models (0367).
- **Their prices?** Not known: neither answer says a cost, neither list a price, and the app copies none from memory. A conversation is held to a limit in tokens (0367, 0348).
- **The start model's id?** None is written in the app. "Gemini Neon" and "Sol 6.2" are found in the provider's list by the words of the name, case and separators ignored, the plainest match first ([0368](../decisions-log/0368-a-providers-start-model-is-found-in-its-list-by-the-words-of-its-name.md)).
- **What starts when the list does not name that model?** The first listed model that can call tools, and the settings say so. Where the list does not say which models can, none: the settings say that the start model was not found, and the person chooses. Anthropic and OpenRouter keep their rule, and nothing stands in there (0368).
- **No key of either was at hand.** Both modules are written from the public documentation and held by tests against answers written from it. Neither has been tried with a real key (0367).

Questions that came up while parts 5 and 7 were built, each with the default the build took:

- **Where in an entry do the address, the title, the day read and the passage live?** In a field of their own, `web`, in the entry itself; the format version of the entries file stays 1 ([0363](../decisions-log/0363-a-result-from-the-web-is-kept-in-the-entry-itself-and-a-file-handed-over-is-stored-whole.md)).
- **Which passage does a source entry hold?** The one the provider returned in this conversation, never one a model retyped; an address the conversation did not read is refused. A passage is cut at 2000 characters and says so (0363).
- **What is the day a source was read when the provider gives none?** The moment its answer arrived in the window (0363).
- **What of a web result is published "without provenance"?** The address and the title stay, as part 9 says of a source entry; the day and the passage go (0363).
- **How do the fields research fills carry "estimated"?** By the smallest field with each value: `installation.status`, `weightBasis` beside a part's weight, `basis` on a hardware item of the project's own. Not in a proposed entry beside the model: the checks that use the value must be able to say so, and a copied part must keep the mark ([0364](../decisions-log/0364-a-value-the-assistant-fills-in-is-estimated-until-a-person-confirms-it.md)).
- **Is a value the person dictated and the assistant typed estimated too?** Yes: whatever the assistant fills into these fields is marked, whichever tool it used; the person confirms with one click. No value is known on a model's word (0364).
- **Does an estimated weight change the statics' verdict?** No: the statics counts with it as with any weight, and the list of findings says the doubt beside it, as a warning (0364).
- **May a script confirm a value?** No, as it confirms no entry and no assembly order; it may mark one, and it writes values as given, as before (0364).
- **What can the app do against a page that gives orders?** Nothing a prompt could promise. The door has no tool that changes, decides or saves, so at most a proposal appears; a proposal made in an answer that read the web says so on its card ([0365](../decisions-log/0365-what-the-web-or-a-file-says-is-data-and-a-proposal-says-when-its-answer-read-the-web.md)).
- **Where does "the gap at the wall is 9 mm" go?** The model has no value for a gap: it is an entry of the kind `measurement` with the person's words. A wall's size goes to the room value, a workpiece's size to the part's measured sizes ([0366](../decisions-log/0366-a-measurement-goes-to-the-place-the-app-has-for-it-and-an-option-is-a-variant-compared-by-the-checks.md)).
- **How are a variant and its original compared, when a variant counts in no check?** In place: the variant read where the original stands, each copy as the part it copies, so the same finding is compared with itself and only what differs is said (0366).
- **Is a variant of an assembly with sub-assemblies copied?** Not yet: it is refused in words, and the sub-assembly that holds the parts is named as the thing to copy (0366).

Questions that came up while parts 2, 4, 6 and 8 were built, each with the default the build took:

- **How small is "the outline", and what size is stated?** The project's name and counts, its assemblies within 3000 characters, the selected parts within 1500, the findings within 6000 and the decisions in force within 8000 as before, the entries around the selection within 3000. Together with the rules at most 40,000 characters; a first request with its tools at most 64,000 ([0359](../decisions-log/0359-the-assistant-is-told-the-project-in-outline-and-a-new-piece-is-a-proposal.md)).
- **Do the statics' findings stay out of the findings' list, as decision 0236 had it?** No. The statics sections that said them are no longer sent, so the list is whole; that point of 0236 is superseded (0359).
- **In which language are the assistant's rules?** In English, once, as the tools' descriptions are; the last line says which language the person is answered in (0359).
- **A new board whose material the app does not know?** It refuses the proposal with the word. Before, it became chipboard with a note; the assistant can ask or correct now, and a material nobody named is not the app's to choose (0359).
- **What draws a picture?** The window's own canvas, from the scene the working view shows, so the states are the view's and nothing is drawn a second way. A named view gets a camera placed for the picture ([0360](../decisions-log/0360-a-picture-of-the-model-is-drawn-by-the-windows-own-canvas-and-every-picture-that-leaves-is-shown.md)).
- **A working picture while the 3D view shows the realistic look?** Refused in words: the working scene is not drawn then, and the look is not switched behind the person's back. The realistic still is handed over when asked for (0360).
- **What does "send what they are looking at" send in the four views?** The view that is the active one (0360).
- **Where does "Ask the assistant" stand?** Among a finding's actions in the list of findings, and in a part's menu; one component, mounted with one line each ([0361](../decisions-log/0361-the-assistant-explains-a-finding-from-the-checks-own-numbers-and-never-says-checked.md)).
- **How is "the assistant found nothing" kept from reading as OK?** Nothing is written for it, and the app adds its own line after every review, whatever the answer says (0361).
- **Is a decided requirement that the model does not meet a finding of the one list?** Not by this part. The design module calls an entry a contradiction once it reads "in the model" and is not met; one that is decided and not built in yet shows its result at the entry only. The assistant names it when it explains a part and in a review. Whether the list should hold it is the owner's to decide: it would change what the list, the lights and the findings document count (0361).
- **What counts as "taken over" for a source?** Any entry of the project that holds its address, or a proposal that waits and would keep it; the control at a source is part 5's ([0362](../decisions-log/0362-what-a-conversation-leaves-unsaved-is-named-before-it-ends-and-it-can-be-saved-as-a-text-file.md)).
- **Does ending a conversation throw a proposal away?** No. It keeps waiting at its card and is named; it is gone with the window (0362).
- **Is the desktop app's window guarded when it closes?** No: the desktop app keeps the conversation between starts, so closing it ends none. On the web page the browser asks before the tab is left (0362).
- **The name and place of a saved conversation?** `documents/assistant-conversation-<YYYY-MM-DD>-<HHMMSS>.txt`, a new file each time. `documents/` now holds two kinds: generated documents, made again each time, and saved conversations, which are kept (0362).
- **Where does a person start the first entry?** At the command "Design entries" in the command palette. A project without entries still shows no light of the module (0362).
- **Where does the proposal card sit?** In the canvas' top right corner. It stands above the floating properties card while there is room, beside it otherwise, and left of the right column where that lies over the canvas (`components/assistant/proposalCardPlace.ts`, extends [0343](../decisions-log/0343-a-proposal-is-shown-on-a-card-and-in-the-3d-view-told-apart-by-form.md)).
- **The realistic look while a proposal waits?** The view goes back to the working look whenever a change to the design waits for the model as it is, and says so on the card and in the message line. The look is the person's to choose again once the proposal is accepted or discarded; chosen while it still waits, it goes back again (extends 0343 and [0369](../decisions-log/0369-the-3d-view-has-a-second-look-chosen-in-its-view-bar-that-holds-no-selection.md)).
