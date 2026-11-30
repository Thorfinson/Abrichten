# 0237. On the web page the entries are read only, and that is said before anything is typed

- **Status:** Accepted, 2026-11-29. Superseded in part by [0356](0356-on-the-web-page-a-project-of-ones-own-has-its-entries-written-into-the-tab-and-save-hands-over-the-bundle.md): in a project of one's own the entries are written, into the tab, and leave it with "Save"; the published example stays read only, said before anything is typed, in a sentence of its own.
- **Code:** `design/designSync.ts` (`writesNoEntries`, `notWritable`), `components/findings/designFindings.ts` (`useAcceptBlocked`), `services/webPage.ts` (`IS_WEB_PAGE`), `services/webFiles.ts` (`designWrite`), i18n `webPage.entriesNotWritten`
- **Guard:** `tests/unit/web-page-entries.test.mjs`, `tests/unit/web-page.test.mjs`, `tests/e2e/180-web-page.spec.ts`

## Context

The web page keeps nothing ([decision 0240](0240-the-web-page-keeps-nothing-and-one-workflow-publishes-it.md)): it shows the entries published beside the example and has no file to write one to. That record let the page say so when a write was tried: "An action on an entry is refused in words."

Then accepting a finding became an entry ([decision 0233](0233-a-finding-is-accepted-by-an-entry.md)), and the first acceptance of a project makes its entries file. Together the two read badly on the web page:

- The entries panel offered every action on an entry and a new entry. Each one was refused after the click.
- In the list of findings "Accept …" asked for a reason. The person typed it, and then the write was refused.
- For a file of one's own, opened without entries, the window would have tried to make an entries file. For a project without a file the list said "save or open the project as a file first", which does not help there: no file is ever held that entries could lie beside.

## Decision

- **One rule says "this is the web page":** `services/webPage.ts` `IS_WEB_PAGE`. Nothing else works that out, and nothing infers it from what the bridge can or cannot do.
- **The entries ask it in one place.** `design/designSync.ts` `writesNoEntries()` gives the reason in words on the web page and null in the app. `notWritable()` answers with it first, whatever the state of the entries: loaded, none beside the file, no file held, and also where a write would make the file. Every write of the window goes through `writeInWindow`, which asks `notWritable()` before it does anything.
- **It is said before anything is typed.** The entries panel shows "Read only:" with the reason and offers no new entry, no form and no action on an entry. In the list of findings "Accept …" is off, with the reason as its title; so is turning a note of an earlier version into an entry. The hook that says why a finding cannot be accepted asks the rule before it says anything about a file.
- **It is one sentence, in German and English** (`webPage.entriesNotWritten`): the web page shows entries and cannot write any, as it keeps nothing; the desktop app can. The panel, the list of findings, a write asked for all the same and the bridge's own refusal say this sentence.
- **Reading stays whole.** The entries are shown with their checks, an entry that accepts a finding is read against the page's own findings, and the decisions log can be handed over as a download. Marking a finding as seen is the window's own mark, no entry, and works for the visit.

This supersedes decision 0240 in one point: an action on an entry is no longer offered and then refused; that it cannot be written is said up front. The bridge's refusal stays, for a write that reaches it all the same.

## Consequences

- A new way to write entries from the window has to go through `writeInWindow`, or ask `notWritable()` itself. A guard test names the files that ask the rule and the files that say the sentence.
- The web page cannot be used to try out accepting a finding. The example shows what an acceptance looks like: the published entries may hold one ([decision 0241](0241-the-example-project-is-produced-by-a-script-and-published-without-provenance.md)).
- The unit test of this rule runs the app's modules as the web page: a window and a document with the page's mark stand in before the modules load. Every other unit test is the app.
