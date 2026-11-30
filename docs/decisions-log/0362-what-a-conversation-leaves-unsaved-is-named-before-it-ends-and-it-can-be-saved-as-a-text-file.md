# 0362. What a conversation leaves unsaved is named before it ends, it can be saved as a text file of the project, and a project's first entry is written in the entries panel

- **Status:** Accepted, 2026-11-30. Builds part 8 of [spec 11](../specs/11-assistant-and-bundle.md), and closes a gap parts 3 and 9 left. Extends [0354](0354-a-project-is-a-folder-and-the-same-folder-as-one-zip-file-is-its-bundle.md), [0356](0356-on-the-web-page-a-project-of-ones-own-has-its-entries-written-into-the-tab-and-save-hands-over-the-bundle.md) and [0357](0357-the-desktop-app-unpacks-a-bundle-into-a-folder-and-packs-the-folder-as-it-is-on-disk.md).
- **Code:** `assistant/outcomes.ts` (`unsavedOutcomes`), `assistant/conversationFile.ts` (`conversationText`, `saveConversation`), `src/shared/bundle.ts` (`conversationFileName`, `isConversationFile`, `keptDocuments`, `BundleAPI.documentSave`), `src/main/bundleFolder.ts` (`saveConversationFile`, `readProjectFolder`), `src/main/bundleIpc.ts` (`document:save`), `src/preload/bundle.ts`, `services/webFiles.ts` (`documentSave`), `components/ai/ChatPanel.tsx`, `assistant/leaveGuard.ts` (`useLeaveGuard`, called by `components/web/WebPageNotice.tsx`), `design/designSync.ts` (`applyInWindow`), `design/DesignPanel.tsx`, `components/layout/CommandPalette.tsx`
- **Guard:** `tests/unit/assistant-conversation-saved.test.mjs`, `tests/unit/bundle-conversations.test.mjs`, `tests/e2e/289-assistant-nothing-lost.spec.ts`, `tests/e2e/299-first-entry.spec.ts`, `tests/integration/bundle.spec.ts`, `tests/unit/design-module-guard.test.mjs`

## Context

A conversation is not the project's memory. On the web page it ends with the tab; the desktop app keeps it between starts, and "New Chat" empties it. What it came to — a change the assistant proposed, a source it found — was lost with it unless the person had taken it over, and nothing said so.

Two smaller things stood in the way of taking over:

- **A project without entries could not get its first entry in the window,** except by accepting a finding: the entries panel showed itself only once a project had entries.
- **The bundle had no place for a conversation.** Its `documents/` held generated documents, which a bundle opened on the web page does not keep.

## Decision

### What is not saved is named

- **By rule, without asking a model** (`unsavedOutcomes`). Two kinds:
  - **the proposals that wait:** a change to the design, entries, a measurement the person gave — whatever the assistant proposed and the person neither accepted nor discarded;
  - **the sources the conversation showed that no entry of the project holds.** Each address once, web addresses only. A source counts as taken over once any entry holds its address, wherever in the entry it stands. A source that a waiting proposal would keep ("Take over as a source", [0363](0363-a-result-from-the-web-is-kept-in-the-entry-itself-and-a-file-handed-over-is-stored-whole.md)) is named once, as that proposal.
- **Named before the conversation ends, each time:**

  | The conversation ends by | What happens |
  |---|---|
  | "New Chat" | the panel names what is unsaved first; "Start a new one anyway" goes on, "Back" stays |
  | closing the panel | the same, with "Close anyway" |
  | leaving the tab, on the web page | the browser asks before the tab is left; when the person stays, the conversation opens and names what is unsaved |
- **The person takes over where each thing lives:** a proposal at its card, a source as an entry. What they do not take over goes.
- **A proposal is not thrown away by ending the conversation.** It keeps waiting at its card until the person accepts or discards it; it is gone with the window. The panel says so.
- **Where the panel goes another way** — Esc, the toolbar's button, another workspace — it cannot ask: the message line then says how much of the conversation is not in the project yet, and that the assistant names it.
- **With nothing unsaved, nothing is asked.**
- **The desktop app's close question stays the project's own.** The desktop app keeps the conversation between starts, so closing the window ends none.

### A conversation saved into the project

- **On request,** with "Save conversation" in the panel, and from the list of what is unsaved.
- **As one text file under `documents/`,** named by the time it was saved: `assistant-conversation-<YYYY-MM-DD>-<HHMMSS>.txt`, with a count where a second one has the same second. Never over a file that is there.
- **A record for a person to read:** what was said in its order, the tools an answer called, the sources it named with their addresses, what it used. Pictures and attached files are named by their line, not included.
- **Its first lines say what it is not:** a result of a check, a decision or a measurement. Nothing in the app reads it back; what a conversation found counts only once it is an entry.
- **The layout's one rule knows it** (`src/shared/bundle.ts`): `documents/` holds what is generated, which can be made again and is never read back, and the saved conversations, which cannot be made again and are kept.
  - **Desktop app:** the file is written beside the project file. "Save as bundle" takes the saved conversations from the folder, whether documents are ticked or not.
  - **Web page:** the file is held in the tab and leaves with "Save", in the bundle. A bundle opened again keeps its saved conversations; its generated documents are still not kept, and that is said.
- **Nothing else can be written this way:** the bridge takes only a name a saved conversation has, for the project file the window holds, and never the published example.
- **Without a project file the conversation is not saved,** and the panel says that it is saved beside one.

### The first entry of a project

- **The command "Design entries" opens the entries panel whenever it is asked,** also before a project has entries.
- **Without entries the panel says so and offers the form.** The entry a person writes there makes the entries file beside the project file. It is the person's, through the window.
- **An entry the assistant proposes does the same once the person accepts it** ([0342](0342-the-assistants-entries-are-proposals-that-read-not-confirmed.md)); it stays the assistant's, proposed and not confirmed.
- **Without a project file the panel says that entries lie beside one,** and offers nothing to write.
- **Where the window writes no entries, it writes no first entry either:** the assembly and the manufacturing workspace, the web page's published example.

## Consequences

- The module still shows nothing of itself in a project without entries: no light, no section on the card. The command is the one way to the panel until there is an entry. The command palette is a place that imports the design module now, and the guard names why.
- A source is matched by its address as text. An entry that holds the address with another spelling does not count; the source is then named again, which errs on the side of saying too much.
- A saved conversation may hold what the person typed about their project. It is a file of the project like its entries; the published example is produced without `documents/`.
- Not built: taking a source over as an entry from the list of what is unsaved (the conversation's own control does that); a conversation read back or searched; a limit on how many are kept.
