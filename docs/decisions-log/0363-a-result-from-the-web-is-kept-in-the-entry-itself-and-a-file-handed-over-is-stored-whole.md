# 0363. A result from the web is kept in the entry itself, never as a page; a file the person handed over is stored whole

- **Status:** Accepted, 2026-11-30. Builds part 5 of [spec 11](../specs/11-assistant-and-bundle.md) for what research keeps, and the part of [0355](0355-an-entry-names-the-files-it-rests-on-by-hash-and-type-and-none-is-dropped-silently.md) that was left to it ("a web result kept as a source"). Extends [0191](0191-a-projects-decisions-log-is-a-page-built-from-its-entries.md): what of a web result is provenance.
- **Code:** `design/designModel.ts` (`DesignWebSource`, `DesignEntry.web`, `isWebAddress`, `checkWeb`, `entryStanding`, `withoutProvenance`, `EDITABLE`), `design/designText.ts` (`webSourceLine`), `design/designView.ts`, `design/decisionsLog.ts`, `design/DesignPanel.tsx`, `assistant/sources.ts`, `assistant/research.ts` (`proposeSource`, `takeOverSource`, `MAX_PASSAGE`), `assistant/entries.ts` (`writeEntries`, `dryRunEntries`), `assistant/proposals.ts` (`ProposalFile`), `assistant/loop.ts`, `components/ai/AnswerSources.tsx`, `components/assistant/ProposalCard.tsx`
- **Guard:** `tests/unit/design-web-source.test.mjs`, `tests/unit/assistant-research.test.mjs`, `tests/e2e/301-research.spec.ts`

## Context

The assistant researches through the provider's own web search and reading, and a provider returns sources: an address, a title, a passage. Until now they were shown in the conversation and gone with it. The owner settled what is kept: of a page read from the web only the result, never the whole page; a file the person adds is stored whole. The entries know a kind `source` and a `provenance` with one line of source; they had no place for an address that is a link, a passage, or the day something was read.

A model can retype a passage wrongly, and can name an address it never read. An entry that says "this was read there" must not rest on either.

## Decision

- **One field, in the entry itself.** An entry may hold `web`: the address (http or https, nothing else), the title, the day it was read, the passage. No attachment, and no copy of the page anywhere. The entries file's format version stays 1: an older build keeps the field as one it does not know, writes it back and names it.
- **The day it was read is part of the source.** The conversation loop gives every source its day: the provider's, where it says one, else the moment its answer arrived (`assistant/sources.ts`). The conversation shows it, keeps it between starts, and the entry takes it.
- **The passage is the one the conversation was given.** `propose_source` takes an address, finds the sources the conversation holds for it, and writes their passage; some words of the passage choose among several. An address the conversation did not read is refused, with the addresses it did read. The generic `propose_entries` refuses an entry's `web`: it is written by the one tool that holds it against what was read. A script writes it as it writes any field.
- **A passage is short.** It is cut at 2000 characters and says so: of a page only the result is stored.
- **"Take over as a source"** at a shown source makes the same proposal without typing: its statement is the source's title, it points at the parts selected in the model, and it is written when the person accepts it at the card. The entry is then proposed, by an AI, and reads "entered by the assistant, not confirmed in the window" ([0342](0342-the-assistants-entries-are-proposals-that-read-not-confirmed.md)).
- **A requirement taken from a source** is a proposed entry of its own that reads from the source entry (`reads`), with a criterion where the app has one. Once a person decides it, the app checks it by rule, without the assistant.
- **A file the person handed over** at the conversation's attach control (a data sheet as a PDF, a photo) is read by a model that reads it, without web research. A source entry for it names the file in its source line; the card offers the file for the entry, ticked. Accepted so, the file is stored first, whole, among the project's attachments, and the entry names it in the same write, so no entry names a file that is not there (0355). Unticked, the entry is written without it. A file of a conversation kept from an earlier start is no longer held, and that is said.
- **Without provenance,** a source entry keeps its address and its title, and loses the day and the passage: spec 11 says a source entry keeps its address; when something was read is provenance, and a maker's words are not the project's to publish. The result reads as a valid file.
- **Part of how the entry stands:** address, title, day and passage are in the fingerprint the door marks hold; an entry without the field has the fingerprint it had before.

## Consequences

- A statement that is worth keeping costs one click, and what is kept can be read again at its address.
- The address in `web.url` and the line in `provenance.source` are two places for where an entry comes from. The tool writes only the first for a web result and only the second for a file, so neither says the other's fact twice.
- The app reads no page itself: it cannot check a passage against the page, only against what the provider returned in this conversation.
- Not built: a passage with its page number for a file handed over (the model's own reading goes into the statement, the file is there to check it); opening the address from the decisions log's page as more than its text; taking several sources over at once; a source entry changed in the entry form (it shows the field, `updateEntry` changes it).
