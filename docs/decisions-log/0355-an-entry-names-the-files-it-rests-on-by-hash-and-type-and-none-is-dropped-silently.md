# 0355. An entry names the files it rests on by hash and type, and none is dropped silently

- **Status:** Accepted, 2026-11-30
- **Code:** `design/designModel.ts` (`DesignAttachment`, the actions `attach` and `detach`, `DesignContext.attachments`, `entryStanding`, `withoutProvenance`), `src/shared/bundle.ts` (`ATTACHMENT_TYPES`, `attachmentFileName`, `attachmentTypeOf`, `namedAttachments`, `attachmentReport`, `soundAttachmentNames`), `design/attachmentActions.ts`, `design/DesignAttachments.tsx`, `design/attachmentText.ts`, `design/designSync.ts` (`readAttachmentsNow`), `src/main/bundleFolder.ts` (`addAttachment`, `listAttachments`), i18n `design.attachment.*`
- **Guard:** `tests/unit/design-attachments.test.mjs`, `tests/unit/bundle.test.mjs`, `tests/unit/bundle-folder.test.mjs`, `tests/e2e/293-web-bundle.spec.ts`, `tests/e2e/295-entry-attachments.spec.ts`

## Context

An entry knew a source as one line of text ([format](../dev/design-module-format.md)): "the oven's data sheet". The file that line names was no part of anything the app reads. It lay beside the project, was renamed or lost, and a project handed on came without it. The repository's owner settled that a file a person adds is stored whole in the bundle: a data sheet, a photo ([spec 11](../specs/11-assistant-and-bundle.md), part 9).

## Decision

- **An entry names a file by the SHA-256 of its bytes and its media type**, in a new optional field: `attachments: [{ hash, type, name? }]`. `name` is the name it was added under, to show it and to save it again. The entry holds nothing else of the file.
- **The file is `attachments/<sha256>.<ext>`** in the project's folder and in its bundle ([decision 0354](0354-a-project-is-a-folder-and-the-same-folder-as-one-zip-file-is-its-bundle.md)). Its name says its hash, so the same bytes added twice are one file, two entries can rest on it, and whether a file is the one an entry names can be checked without trusting a name.
- **A fixed list of documents and pictures:** PDF, JPEG, PNG, WebP, GIF, HEIC, plain text (`ATTACHMENT_TYPES`). The kind is read from the ending of the file's name. Anything else is refused in words: nothing a system would run, and nothing that carries a script, is stored or handed to a system to open.
- **An entry names only a file that is there.** The action `attach` (entry, `{ hash, type, name? }`) is written against the files in `attachments/` as they are now, which the caller lists (`DesignContext.attachments`: the names whose bytes have the hash they say). A file that is not there, or a folder that was not read, is refused, as a link is written only to an object that is there. A new entry may bring attachments under the same rule. `detach` (entry, hash) lets go of one, also of one that is missing.
- **Letting go of a file does not delete it.** A file no entry names is kept, in the folder and in the bundle, and named. It is deleted only on purpose, in the entries panel: into the system's bin in the desktop app, out of the tab on the web page.
- **What the entries name is held against what is there, by one rule** (`attachmentReport`), for the window, the main process and `scripts/bundle.mjs`:

  | | Reads |
  |---|---|
  | named, the file is there with those bytes | present |
  | named, no such file | missing |
  | named, a file of that name with other bytes | damaged: not the file the entry names |
  | a file named as an attachment is, that no entry names | kept, and named |
  | a file in `attachments/` that is not named as one | left where it is, in no bundle, and named |

  The window says it once per state of things when a project is loaded or changes, and the entries panel keeps saying it, where it is dealt with. With entries that cannot be used nothing is said about attachments: what they name is not known then.
- **What an entry rests on is part of how it stands.** The hash and type of its attachments go into the fingerprint the door marks are bound to ([decision 0194](0194-an-entry-says-through-which-door-it-came.md)): a script that attaches a file makes the entry the script's, until a person confirms it. An entry without attachments has the fingerprint it had before the field was there.
- **Without provenance an entry names no file** (`withoutProvenance`): a maker's data sheet is a source, and not the project's to publish. The published example carries no attachments, `scripts/publish-example.mjs` writes the four files it wrote before, and what is published names nothing that could be missing.
- **A result from the web is no attachment.** Its passage, its address and the date it was read belong in the entry itself (spec 11, part 5); the page is not stored. That is another part's to build.

## Consequences

- The field does not raise the entries file's version ([decision 0192](0192-an-entry-gives-its-reason-apart-from-statement-wording-and-source.md)): an older build keeps `attachments` as a field it does not know, writes it back and names it. It ignores the folder.
- A type outside the list is a problem of the file, for this build and for an older one: shown with it, never written.
- How code adds an attachment to an entry in the window: `attachInWindow(entryId, { name, bytes })` (`design/attachmentActions.ts`). It asks whether the entries may be written, stores the bytes through the bridge (`attachmentAdd`), and applies `attach`. From a script: `node scripts/bundle.mjs attach PROJECT_FILE FILE`, then the action `attach` through `scripts/edit-design.mjs`.
- The design module's report of what is "not OK yet" does not read the folder: a missing attachment is said by the attachments' own report, not as one of the four kinds.
- Not built: a preview of a picture or a page in the window, and reading an attachment's text.
