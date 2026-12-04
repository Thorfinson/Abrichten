# Design module: the entries file

The reference for the design module's entries file (specs [06](../specs/06-design-decisions.md) and [09](../specs/09-design-module.md)): where it lies, what it holds, what the app checks, and how it is written. The project file ([file-format.md](file-format.md)) does not change because of it: nothing of the module goes into the project file ([decision 0070](../decisions-log/0070-design-entries-live-beside-the-project-file.md)).

Paths are under `src/renderer/src/` unless they start with `src/` or `scripts/`.

## The file

- **Where:** in the folder of the project file, named after it: the project file's final `.json` (any case) replaced by `.entwurf.json`, or `.entwurf.json` appended when it has none (`src/shared/designFile.ts` `designFileName`). `Musterregal.abrichten.json` → `Musterregal.abrichten.entwurf.json`.
- **Text:** JSON in UTF-8, written with `JSON.stringify(design, null, 2)` (`designFileContent`). A byte order mark makes it unreadable, as for the project file. At most 10,000,000 bytes (`src/main/designFile.ts`).
- **Optional:** without it the module is off and shows nothing. A project file opened without one behaves as without the module. The window makes the file in one case: the first finding accepted in the list of findings ([an entry that accepts a finding](#an-entry-that-accepts-a-finding)).
- **Written:** by the window (a new entry, its fields, links, relations, a check, a status; a finding accepted in the list of findings) and by `scripts/edit-design.mjs`, both through `writeProjectFile` (`src/main/safeWrite.ts`, [decision 0018](../decisions-log/0018-guarded-project-writes.md)): over the version the writer read only (none expected: there must be none yet), under a claim `.abrichten-<key>.lock` of its own, checked again just before the rename, read back.
- **Read:** by the main process next to the project file the window holds (`src/main/designFile.ts` `readDesignFile`, IPC `design:read`), when the window takes another project file, on window focus and every 2.5 s (`design/designSync.ts`); an unchanged file (same SHA-256) is not read again.
- **Checked** as it is (`design/designModel.ts` `readDesign`); nothing is repaired or dropped. A file with a problem is shown with its problems and is never written, by the window or the script, until it is corrected by hand. Unknown fields are kept, written back and named.
- **Not in git:** `.gitignore` leaves `*.entwurf.json` out, as it leaves `*.abrichten.json` out. The one exception is the example published on purpose, `projects/example-kitchen/`, whose entries file is written [without provenance](#without-provenance).

## Top level

| Field | Type | | Meaning |
|---|---|---|---|
| `format` | `"abrichten-entwurf"` | required | Tells an entries file from a project file |
| `version` | integer ≥ 1 | required | Format version; this build writes 1. A higher one is shown, never written. A new optional field does not raise it: an older build keeps a field it does not know, writes it back and names it ([decision 0192](../decisions-log/0192-an-entry-gives-its-reason-apart-from-statement-wording-and-source.md)) |
| `project` | `{ id }` | optional | The project id the entries were written for. Another id is said in the panel (copies share an id: a hint) |
| `lastEntryNo` | integer ≥ 0 | optional | The highest entry number given ("E7" → 7): a new entry takes the next, so an id is never given twice |
| `freeEntryNos` | `[from, to][]` | optional | The numbers below `lastEntryNo` that were never given: passed over when an entry was written with a higher number of its own. Ranges of whole numbers ≥ 1, both ends in, ascending and apart. An entry may name one of them as its id; it then leaves the list ([decision 0235](../decisions-log/0235-an-entry-may-take-a-number-that-was-never-given.md)). Missing: none, every number up to `lastEntryNo` counts as given |
| `entries` | Entry[] | required | The entries, in the order written |
| `bundles` | Bundle[] | optional | Sets of entries released together |

## Entry

| Field | Type | | Meaning |
|---|---|---|---|
| `id` | text | required, unique | Fixed and never reused. Given by the app as `E<n>` (the number after the highest), or by the writer: refused when an entry has it or had it ([the ids](#an-entrys-id)) |
| `kind` | `decision` · `requirement` · `question` · `finding` · `measurement` · `source` | required | What it is |
| `statement` | text, not empty | required | What it says |
| `reason` | text | | Why it is so, in words about the piece |
| `wording` | text | | The person's own words. Where they are recorded is `provenance.source` |
| `date` | `YYYY-MM-DD` or ISO time | | Date of the wording or decision |
| `status` | `proposed` · `decided` · `inModel` · `superseded` | required | The decision status. `superseded` only through the action `supersede` |
| `known` | `measured` · `readOff` · `computed` · `assumed` · `decided` · `open` | | How it is known; `assumed` and `open` read as uncertain |
| `variants` | `{ text, rejected?, reason? }[]` | | Variants considered; `rejected: true` with its reason |
| `provenance` | `{ source?, sourceKind?, version?, by?, agent?, at?, via? }` | | Where it comes from. `source`: where it comes from or is recorded, one line; `sourceKind`: `model` · `decisionLog` · `review` · `expert` · `manufacturer` · `site` · `other`; `agent`: `person` · `ai` · `tool`; `version`: the state it was read from (a hash, a document version) |
| `links` | Link[] | | What it points at in the model, or among the findings of the checks |
| `relations` | `{ kind, to }[]` | | Relations to other entries by id; `kind`: `concerns` · `reads` · `dependsOn` · `raises` · `supersedes` |
| `check` | Criterion | | A criterion the app evaluates on every part the entry points at |
| `checked` | `{ at?, by?, agent?, via? }` | set by the app | Last checked against the model (`confirm`). Not "confirmed in the window" |
| `entered` | `{ via?, at?, by?, agent?, seen? }` | set by the app | Through which door the entry came as it stands: the last write that changed what it says or how it stands ([the door](#the-door-window-or-script)) |
| `confirmedInWindow` | `{ at?, by?, agent?, via?, seen? }` | set by the app | A person confirmed the entry in the window as it stood (`confirmInWindow`) |
| `toCheck` | text | | Marked to be looked at again, with the reason (`markToCheck`) |
| `groups` | (`geometry` · `carpentry` · `statics` · `installation` · `manufacturer` · `design` · `use` · `ordering`)[] | | The competence groups whose view it asks for |
| `attachments` | `{ hash, type, name? }[]` | | The files it rests on ([attachments](#attachments)): a data sheet, a photo. Each once per entry |
| `web` | `{ url, title?, readAt?, passage? }` | | The result from the web it rests on ([a result from the web](#a-result-from-the-web)): its address, title, the day it was read and the passage. Never the page |
| `history` | `{ status, at?, by?, agent?, via?, reason? }[]` | set by the app | Every status it had, oldest first |
| `translations` | Translations | | Its texts in the other language, by their path: `statement`, `reason`, `toCheck`, `variants[0].text`, `variants[0].reason`, `history[1].reason`, and the quotes `wording`, `web.title`, `web.passage`, `provenance.source`, which stay as said and may be in the other language than the entry's own texts ([file-format.md](file-format.md#translations), [decision 0418](../decisions-log/0418-a-text-keeps-its-own-language-in-its-field-and-its-translation-stands-beside-it-in-the-object-that-holds-it.md)). The entry's language is its `base`, else the project's `textLanguage`. Not part of what the entry says: `entryStanding` does not read it ([decision 0419](../decisions-log/0419-a-translation-is-in-no-fingerprint.md)). A record that does not read, or one in the entry's own `base` but for such a quote, is a problem of the file; a language or path this build does not know, or a text that is gone, is an unknown field, kept and named. An older build keeps the field as unknown, writes it back and names it |

## Link

| Field | Type | | Meaning |
|---|---|---|---|
| `kind` | `part` · `joint` · `cutout` · `roomElement` · `step` · `finding` | required | What it points at |
| `id` | text | required | The object's id in the project file (`Board.id`, `Joint.id`, `BoardCutout.id`, `RoomElement.id`, `AssemblyStep.id`); for a finding its key in the list of findings (`utils/findings.ts` `Finding.key`, such as `collision:<part>:<part>`) |
| `field` | `width` · `height` · `depth` · `thickness` · `material` · `role` · `grain` · `x` · `y` · `z` | parts only | The one field it reads (live, from the model) |
| `seen` | `{ <aspect>: <14 hex digits> }` | set by the app | Fingerprints of the object when the link was written or last checked ([decision 0071](../decisions-log/0071-an-entry-points-and-keeps-fingerprints.md)): a part's `size`, `position`, `material`, `role`, `joints`, `machining`; a field link its field; a joint, cutout or room element `self`; a step `self`, what is built after it (its parts and those of the steps before); a finding `self`, its mark: one hash of its severity and its basis — its parts as they are, its number, its step (`utils/findingStates.ts` `findingMark`). No value |

A link is written only to an object that is there, and to a finding the checks give now. One whose object is gone later stays and is reported. A link to a step makes the entry's criterion be checked as built after that step, on every part the entry points at ([decision 0142](../decisions-log/0142-the-design-module-writes-in-the-window-and-marks-the-outputs.md)); a file with a step link is read by this build only (an older one names the link kind as a problem and writes nothing).

A link to a finding ([decision 0233](../decisions-log/0233-a-finding-is-accepted-by-an-entry.md)) is read against the findings the caller hands the module (`utils/findingStates.ts` `FindingsNow`); the module runs no check. It is refused for a key the checks do not give, for a finding whose check was not worked out, where no findings were handed in, for an entry's own state (the keys `design:<entry>`) and for a finding the list tells from another only by a count at the end of its key. Later, a finding that is gone is reported as a missing object is; one that changed (another mark) as a changed part is. A finding that is not known — no findings handed in, its check not worked out — is neither: nothing is said about the link. A file with a finding link is read by this build only (an older one names the link kind as a problem and writes nothing).

## Attachments

An entry names the files it rests on; the files themselves lie in `attachments/` beside the project file, and in the project's bundle ([decision 0355](../decisions-log/0355-an-entry-names-the-files-it-rests-on-by-hash-and-type-and-none-is-dropped-silently.md); the folder and the bundle: [file-format.md](file-format.md#the-project-folder-and-its-bundle)).

| Field | Type | | Meaning |
|---|---|---|---|
| `hash` | 64 hex digits, lower case | required | The SHA-256 of the file's bytes |
| `type` | `application/pdf` · `image/jpeg` · `image/png` · `image/webp` · `image/gif` · `image/heic` · `text/plain` | required | Its media type (`src/shared/bundle.ts` `ATTACHMENT_TYPES`): a fixed list of documents and pictures |
| `name` | text | | The name it was added under, to show it and to save it again |

- **The file** is `attachments/<hash>.<ext>` (`attachmentFileName`), the ending by the type: `pdf`, `jpg`, `png`, `webp`, `gif`, `heic`, `txt`. The same bytes are one file, whichever entries name them.
- **Written only for a file that is there:** `attach` is refused for a file that is not in `attachments/` with the bytes its name says, and where the folder was not read (`DesignContext.attachments`). `detach` lets go of one, also of one that is missing; the file is not touched.
- **Held against the folder by one rule** (`src/shared/bundle.ts` `attachmentReport`): present; missing (no such file); damaged (a file of that name with other bytes). A file named as an attachment is that no entry names is kept and named; a file in `attachments/` with another name is left where it is, in no bundle, and named. The window says it when a project is loaded and in the entries panel; `node scripts/bundle.mjs list PROJECT_FILE` prints it.
- **Part of how the entry stands:** the hash and type of its attachments are in the fingerprint the door marks hold (`entryStanding`), the name is not. An entry without attachments has the fingerprint it had before the field was there.
- **An older build** keeps `attachments` as a field it does not know, writes it back and names it; a type outside the list is a problem of the file.
- **From a script:** first the file, then the entry.

```
node scripts/bundle.mjs attach PROJECT_FILE "Datenblatt Backofen.pdf"      → { "names": { "hash": "…", "type": "application/pdf", "name": "Datenblatt Backofen.pdf" } }
```

```json
{ "expectedSha256": "…", "agent": "person", "actions": [{ "action": "attach", "args": ["E3", { "hash": "…", "type": "application/pdf", "name": "Datenblatt Backofen.pdf" }] }] }
```

## A result from the web

An entry may rest on a result read from the web. What is kept of it is in the entry itself: the passage and where and when it was read. The page is not stored, and a web result is no attachment ([decision 0363](../decisions-log/0363-a-result-from-the-web-is-kept-in-the-entry-itself-and-a-file-handed-over-is-stored-whole.md)).

| Field | Type | | Meaning |
|---|---|---|---|
| `url` | text | required | The address: `http` or `https`, without a space. Anything else (a script's address, a file's, a text) is a problem of the file |
| `title` | text | | The page's title |
| `readAt` | `YYYY-MM-DD` or a full ISO time | | When it was read |
| `passage` | text | | The passage the entry rests on, as it was read |

- **Written by the assistant only for what its conversation read:** its tool `propose_source` takes the passage and the day from the sources the provider returned for that address, cuts a passage at 2000 characters and says so, and refuses an address the conversation did not read. `propose_entries` refuses the field. A person takes a shown source over with "Als Quelle übernehmen" / "Take over as a source"; either way it is a proposal first.
- **From a script:** `addEntry` takes the field, `updateEntry` replaces it, and `"web": null` takes it away; an unknown field in it is refused, one a file already holds is kept and named.
- **Part of how the entry stands:** address, title, day and passage are in the fingerprint the door marks hold (`entryStanding`). An entry without the field has the fingerprint it had before the field was there.
- **Shown** in the entries panel (the address as a link out of the app, the passage as text), in the view an AI gets and in the decisions log.
- **Without provenance** the address and the title stay and the day and the passage go ([below](#without-provenance)).
- **An older build** keeps `web` as a field it does not know, writes it back and names it.

## An entry that accepts a finding

A finding of the checks is accepted while an entry accepts it (`design/designModel.ts` `acceptedFindings`): the entry is of the kind `decision`, in force (`decided` or `inModel`, not superseded), gives a `reason`, and has a link of the kind `finding` to the finding's key. Nothing else is stored for it. A proposal, an entry without a reason and an entry of another kind accept nothing.

- **It holds for the finding as it was.** The list of findings reads the finding as accepted only while the link's `seen.self` is the finding's mark now. A finding that changed is open again and names the entry; the entry is to check, and `confirm` takes the mark again.
- **In the window,** "Accept …" in the list of findings writes it in one write: `addEntry` (`kind: decision`, `status: inModel`, the person's reason, the link) and `confirm`. The statement names the check and no value.
- **From a script:**

```json
{ "expectedSha256": null, "agent": "person", "by": "…", "actions": [
  { "action": "addEntry", "args": [{ "kind": "decision", "status": "decided", "statement": "Der Fachboden greift in die Seite, bleibt so",
      "reason": "Die Nut wird vor Ort gefräst", "links": [{ "kind": "finding", "id": "collision:fb:sl" }] }] },
  { "action": "confirm", "args": ["E1"] } ] }
```

  The script runs every check of the list to know the findings (for `payloadKg` kg per shelf, default 20, named in the result as `findingsFor`). Its entry reads "entered by a script, not confirmed in the window" like any other. In the result each entry lists `accepts`: per finding `accepted`, `changed`, `gone` or `unknown`.
- **Taken back** at the entry: another status, or a superseding entry. A superseded entry accepts nothing.

## Criterion

| `kind` | Further fields | Met when |
|---|---|---|
| `dimension` | `field`: `width` · `height` · `depth` · `thickness`; `min` and/or `max` (mm, ≥ 0, `min` ≤ `max`) | the part's value lies in the range |
| `jointType` | `type`: a joint type of the model | a joint that counts, of that type, touches the part (unknown for a part of an unticked assembly) |
| `machining` | `machining`: `groove` · `rebate` · `chamfer` · `round`; `face`?: `min` · `max`; `edge`?: `e1`–`e4` | the part has such a step (its own or one a joint asks for) that can be made as given |
| `role` | `role`: a part role | the part has that role |
| `stands` | – | the part is carried without a temporary support: in the finished piece (not without support, its load reaches the floor), and with a step named, also as built after that step (no temporary support, no prop, `utils/buildStates`); unknown where the statics cannot rate it |

Each part is met, not met or unknown; unknown is never met ([decision 0072](../decisions-log/0072-four-kinds-of-not-ok-and-typed-criteria.md)). With a step named, a part not installed by then does not meet any criterion, and a joint counts only once both its parts are installed.

## Bundle

A bundle here is a set of entries released together. The project's bundle, its folder as one zip file, is another thing: [file-format.md](file-format.md#the-project-folder-and-its-bundle).

| Field | Type | | Meaning |
|---|---|---|---|
| `id` | text | required, unique | Given as `B<n>` or by the writer |
| `title` | text | required | What the bundle is |
| `entries` | entry ids | required | The entries released together |
| `released` | `{ at?, by?, agent, via? }` | set by the app | Released by a person (`releaseBundle`), and through which door |
| `translations` | Translations | | Its `title` in the other language, as an entry's translations |

## Actions

The window and the script apply the same actions (`design/designModel.ts` `DESIGN_ACTIONS`, `applyDesignAction`); each is refused with a reason and changes nothing when it breaks a rule or changes nothing.

| Action | Arguments | Does |
|---|---|---|
| `addEntry` | entry without `seen`, `checked`, `history`, `toCheck`; of `translations` only `{ base }` | adds it (`proposed` unless it says `decided` or `inModel`), its links checked against the model and fingerprinted; returns its id: the one it names, if that is free ([the ids](#an-entrys-id)), else the next of the app's series. Its texts are in the language it names, else in the window's or the request's `writtenIn` where that is not the project's ([translations](#translations-of-an-entry)) |
| `updateEntry` | id, `{ kind?, statement?, reason?, wording?, date?, known?, variants?, provenance?, check?, groups?, web? }` | changes those fields; `null` removes one. `translations` is refused: they have actions of their own |
| `setStatus` | id, `proposed` · `decided` · `inModel`, reason? | sets the status, with a history record |
| `supersede` | new id, old id, reason? | the old entry becomes superseded (kept, never used), the new one names it |
| `link` / `unlink` | id, link / id, kind, object id | points at an object that is there, or at a finding the checks give now / stops pointing (also at one that is gone) |
| `relate` / `unrelate` | id, kind, other id | a relation to another entry (not `supersedes`) |
| `attach` / `detach` | id, `{ hash, type, name? }` / id, hash | names a file that is in `attachments/` now, once / stops naming it (also one that is missing); the file itself is not touched ([attachments](#attachments)) |
| `confirm` | id | checked against the model now: fingerprints taken again, `checked` set, `toCheck` cleared |
| `confirmInWindow` | id | a person confirms the entry as it stands: `confirmedInWindow` set. Only through the window and only by a person; a script is refused, whoever it says writes. Refused when there is nothing to confirm (the window's own entry, one confirmed already) |
| `markToCheck` | id, reason | marks it to be looked at again |
| `addBundle` / `releaseBundle` | `{ id?, title, entries }` / id | a bundle; released by a person only |
| `translateEntry` | id or `{ bundle: id }`, `de` · `en`, `{ <path>: text \| null \| { same: true } }`, `{ of?: { <path>: hash } }`? | writes the translation beside each text named, never the text itself; refused in the text's own language ([translations](#translations-of-an-entry)) |
| `confirmTranslation` | id or `{ bundle: id }`, `de` · `en`, paths? | a person read the translations in that language and they say the same: in step and read. Only through the window and only by a person |
| `setEntryBase` | id or `{ bundle: id }`, `de` · `en` | states the language its texts are in; refused where it holds translations in that language |
| `takeTextTable` | `de` · `en`, rows | takes a table of texts written outside the file; returns what each row did |
| `acceptByWord` | `"all"` or ids of entries and bundles, `{ by, at: "YYYY-MM-DD", wording, translation? }` | a person's acceptance given in words outside the window ([decision 0444](../decisions-log/0444-a-persons-word-given-outside-the-window-is-entered-by-a-script-as-its-own-state-never-as-a-confirmation.md)): each entry named gets `acceptedByWord` `{ by, at, wording, via: "script", seen, texts? }` — `seen` the entry as it then stands, `texts` by language and path the hash of each translation it accepted; a proposed entry becomes decided by the person (a history record, agent person, through the script), a question stays proposed; every translation a script or the assistant wrote loses its `unread` mark. Only through the script door with the agent `person`, and only with a name, a day and the words, none empty; never the window's, never the assistant's (`proposesOnly`). A bundle gets `texts` only. `translation`: the words in the other language, `{ "en": "…" }` (one language, not empty), kept on each stamp as `translations` beside the words, written by the script and read by no person ([decision 0451](../decisions-log/0451-a-persons-word-is-confirmed-where-every-translation-is-and-its-words-stand-with-their-translation-beside-them.md)). Returns how many entries and translations |

The window offers `addEntry`, `updateEntry` (kind, statement, reason, wording, the provenance's source, date, how known, variants, criterion), `link` and `unlink` (the parts selected in the model, a step; a finding is linked by accepting it in the list of findings, and unlinked in the entries panel), `relate` and `unrelate`, `attach` and `detach` (a file from a file dialog, stored first), `confirm`, `confirmInWindow` and `setStatus`, and `translateEntry`, `confirmTranslation` and `setEntryBase` (an entry's or a bundle's texts side by side, "DE · EN"; the form of an entry written in the other language); `supersede`, `markToCheck`, `takeTextTable` and the bundles go through the script.

## An entry's id

An id is never given twice ([decision 0235](../decisions-log/0235-an-entry-may-take-a-number-that-was-never-given.md)). `addEntry` refuses an id

- that an entry of the file has — also the same number of the app's series written otherwise ("E07" beside "E7");
- of the app's series, `E<n>`, at or below the highest number, unless the file lists the number in `freeEntryNos`: every other number up to the highest counts as given, also one whose entry was taken out of the file by hand;
- that a relation of an entry or a bundle still names, though no entry has it.

An entry written without an id takes the number after the highest, never a free one below. An entry written with a number above the highest passes over the numbers in between; they go into `freeEntryNos`. So a log that exists already is brought in with its own numbers in any order:

```json
{ "expectedSha256": null, "agent": "person", "actions": [
  { "action": "addEntry", "args": [{ "id": "E12", "kind": "decision", "statement": "…" }] },
  { "action": "addEntry", "args": [{ "id": "E3", "kind": "decision", "statement": "…" }] } ] }
```

A file with gaps that was written before the free numbers were kept does not list them: its gaps count as given.

## The door: window or script

Every write records the door it came through ([decision 0194](../decisions-log/0194-an-entry-says-through-which-door-it-came.md)): `via` is `window` or `script`, in every stamp the app writes (`provenance`, the records of `history`, `checked`, `released`, `entered`, `confirmedInWindow`). The code path sets it: the window's write names `window`, `scripts/edit-design.mjs` names `script`. A request has no field for it, and an entry given with `provenance.via`, `entered` or `confirmedInWindow` is refused; `updateEntry` keeps the `via` of the provenance as recorded.

`entered` and `confirmedInWindow` each hold `seen`: a fingerprint (14 hex digits, no value) of what the entry said and how it stood then — kind, statement, reason, wording, date, status, how known, variants, criterion, groups, provenance, links, relations and history; not `checked`, `toCheck`, the links' fingerprints or the doors (`design/designModel.ts` `entryStanding`). One fingerprint is in it: the mark of a link to a finding, because which finding an entry accepts is part of what it says. A script that takes that mark again for a finding that changed therefore makes the entry the script's. A stamp holds only while the entry still is what it names. From them an entry reads, computed and never stored (`entryDoor`):

| Reads | When |
|---|---|
| confirmed in the window | `confirmedInWindow.seen` is the entry as it stands |
| entered in the window | `entered.seen` is the entry as it stands, and `entered.via` is `window` |
| entered by a script, not confirmed in the window | the same, and `entered.via` is `script`. A decided entry is then uncertain, one of the four kinds of "not OK yet" |
| entered by the assistant, not confirmed in the window | the same, `entered.via` is `window` and `entered.agent` is `ai`: the assistant writes in the window and is no person ([decision 0342](../decisions-log/0342-the-assistants-entries-are-proposals-that-read-not-confirmed.md)). No new field and no new word: a reading of the two the stamp already has. A decided entry is then uncertain, as a script's |
| accepted on the word of …, not read in the window | `acceptedByWord.seen` is the entry as it stands, and it is not confirmed in the window or entered there ([decision 0444](../decisions-log/0444-a-persons-word-given-outside-the-window-is-entered-by-a-script-as-its-own-state-never-as-a-confirmation.md)): a person's word given outside the window, entered by a script. No longer "entered by a script (or by the assistant), not confirmed", nor "decided by an AI or a tool" |
| not known | anything else: a file written before the door was recorded, or an entry changed since by an older build or by hand. Never "window" |

What a write does to them, by what it changes: a script write that changes what the entry says or how it stands sets `entered` to the script and removes `confirmedInWindow`; a window write does the same for the window on a new entry and on one that was the window's or confirmed (written by the assistant, the entry is then the assistant's, and a confirmation no longer holds), leaves a script's or the assistant's entry theirs (an edit is no confirmation) and one not known as it is. A write that changes neither (`confirm`, `markToCheck`) moves nothing. Only `confirmInWindow` clears "entered by a script" and "entered by the assistant".

**What the assistant may write.** The assistant in the window proposes and decides nothing (`design/designModel.ts` `proposesOnly`): a new entry is `proposed`; it sets no status, supersedes nothing and never marks an entry as checked against the model (`confirm`); it changes, points and relates an entry, and names a file on it or takes one off (`attach`, `detach`), only while that entry is proposed. Confirming in the window and releasing a bundle are a person's, as for a script. A mark "to check" and a bundle decide nothing and stay open to it. Each of its writes is a proposal first, which a person takes over in the window ([decision 0341](../decisions-log/0341-a-change-by-the-assistant-is-a-proposal-bound-to-the-model-it-was-made-for.md)). A script that says `agent: "ai"` is not held to this.

## Translations of an entry

Every text of an entry and a bundle stands in German and in English ([spec 13](../specs/13-two-languages.md), [decision 0423](../decisions-log/0423-an-entrys-translation-is-not-part-of-what-it-says-it-moves-no-door-and-the-persons-wording-stays-as-said.md)). The text keeps its own language in its field; the other language stands in `translations` beside it, by the text's path ([the field](#entry), [file-format.md](file-format.md#translations)). The entry's language is its `translations.base`, else the project's `textLanguage`; where neither says, no translation is written (`translateEntry` is refused until one of them is stated).

- **Not part of what the entry says.** `entryStanding` does not read `translations`: translating, confirming a translation or stating the language moves no door, takes back no confirmation in the window and makes nothing "not OK yet". A superseded entry is translated too: it stays in the log.
- **Written by its own actions only.** `translateEntry` writes the translation beside each text named and never the text itself: in the text's own language it is refused (what an entry says is changed with `updateEntry`). A text: written; `null`: taken away; `{ "same": true }`: it reads the same in both languages. `addEntry` takes of `translations` only `{ "base": … }`, `updateEntry` none.
- **Who wrote it.** A person in the window writes a translation read; one the assistant writes reads "translated by the assistant, not read by a person", one a script writes "translated by a script, not read by a person" (`unread`, set by the code path, also where no door is named), until a person confirms it in the window with `confirmTranslation` — which a script and the assistant cannot. A request may name the hash of the text it translated (`{ "of": { "statement": "<8 hex digits>" } }`, `utils/texts.ts` `textHash`): a text changed since lands as older.
- **The assistant translates any entry,** a decided one too; it states the language only of a proposed entry.
- **Quotes stay as said.** `wording`, `provenance.source`, `web.title` and `web.passage` are never written by a translation; their translation stands beside them. A quote said in the other language than the entry's texts (a German wording in an entry written in English) has its translation in the entry's own language, and that tells its language. A translation of a quote is written in the other language than the quote's: `translateEntry(id, "en", { "wording": … })` for a German wording.
- **A person who writes the older side** — in the window, the text whose translation a person wrote later, or where both changed — has both in step again; a script's edit changes only the text, and the state follows from the hash.
- **New entries in the other language.** An entry written in the window while it is in the other language than the project's texts says so (`translations.base`); so does one a script adds with `"writtenIn"` in its request.
- **A table written outside the file** comes in with `takeTextTable(lang, rows)`: `lang` is the language of the rows' `old` texts (a row's `oldLang` says otherwise for it). A row `{ "kind": "entry" | "bundle", "id", "path", "old", "new" }` is that text's; one with only `old` and `new` applies to every text of the entries and bundles that reads exactly as `new`. Each text taken gets `old` as its translation made against `new` and reads as written by the door that brought it; where the text moved on since, it lands as older; `old` equal to `new` says the text reads the same in both languages; a row in the text's own language is skipped, one that finds nothing says so. The action returns per row what it did to each text (`taken`, `older`, `same`, `skipped`, `unchanged`, `unstated`).

```json
{ "expectedSha256": "…", "agent": "ai", "actions": [
  { "action": "translateEntry", "args": ["E3", "en", { "statement": "Sides of 18 mm multiplex", "variants[0].text": "Chipboard" }, { "of": { "statement": "1f0c9a2e" } }] },
  { "action": "takeTextTable", "args": ["en", [{ "old": "Edges stay visible", "new": "Kanten bleiben sichtbar" }]] } ] }
```

**Shown** in the window's language: the entries panel, the card, the step section and the state chips through the one rule (`utils/texts.ts`, `design/EntryText.tsx`), with the marks of decision 0420 (the other language's text with its tag where it has none, an older side, a translation not read); "DE · EN" on an entry or a bundle shows its texts side by side, where a person writes the other language and confirms (`design/DesignTranslations.tsx`). The edit form of an entry written in the other language writes its statement, reason and variants as their translation; variants are added or removed in the entry's own language. **Printed** in the language of the words: the decisions log, the view an AI gets, the part and step notes and the list of findings, tagged where a text has none and with "†" where no person read it. The topic search (`--show --topic`, the assistant's entries tool) finds an entry by either language and says when the hit is in the other.

## Writing without a window

```
node scripts/edit-design.mjs [--dry-run] [--lang de|en] PROJECT_FILE REQUEST.json|-
node scripts/edit-design.mjs --show [--lang de|en] [--part ID ...] [--topic WORD] PROJECT_FILE
node scripts/edit-design.mjs --texts de|en [--state missing|older|unread|all] [--lang de|en] PROJECT_FILE
```

The request: `{ "expectedSha256": <hash of the entries file> | null, "agent": "person" | "ai" | "tool", "by"?: "…", "at"?: "YYYY-MM-DD", "payloadKg"?: 20, "writtenIn"?: "de" | "en", "actions": [{ "action": "addEntry", "args": [...] }] }`. `writtenIn` is the language of the texts of the entries the request adds ([translations](#translations-of-an-entry)). `--texts` lists, read only, every text of the entries and bundles to be had in that language — not translated (`missing`), older than its text (`older`), translated by a script or the assistant and not read (`unread`), or `all` (the default) — each with its owner, path, language, text, the hash a translation made against it names (`of`), its state and its translation; texts whose language is not stated are counted (`unstated`). The filled-in listing comes back as `translateEntry` with those hashes. `payloadKg` is read only when an entry points at a finding: the script then works out the list of findings for that payload per shelf. `agent` and `by` say who writes; through which door is not the request's to say: every write of the script records `via: "script"`. The project file is read and never written; one the loader would repair is refused. The result is one JSON object: the entries file, the hashes before and after, what each action returned, and every entry with its status, its door and its reasons for "not OK yet". Exit code 0: written (or would be); 1: refused, both files byte-identical; 2: wrong use. `--show` prints the view an AI gets ([decision 0073](../decisions-log/0073-the-ai-gets-an-id-and-its-neighbours.md)): always the decisions in force, in short and within a stated budget ([decision 0193](../decisions-log/0193-the-assistant-always-gets-the-decisions-in-force.md)), then the entries around the parts named, about a topic, or those open or not OK yet.

## The decisions log as a page

`decisions-log.md` (`src/shared/designFile.ts` `DECISIONS_LOG_FILE`) is the entries file as a page to read, built by `design/decisionsLog.ts` `decisionsLogMarkdown` ([decision 0191](../decisions-log/0191-a-projects-decisions-log-is-a-page-built-from-its-entries.md)). It is generated and never edited: a decision is changed in the entries.

- **From the window:** the entries panel, "Decisions log (.md)"; the switch "without provenance".
- **Without a window:** `node scripts/export-documents.mjs PROJECT_FILE OUTDIR --only decisionsLog`; with `--settings FILE.json` holding `{ "decisionsLog": { "provenance": false } }` for the switch. The same bytes as the window's for the same files and language. Without an entries file that reads, the page is not written and the manifest's notes say why.
- **What it holds:** every entry in the order written, with id, kind, status, statement, reason, who decided and when, who put it into the model, who entered it and from which source, date, how known, what it points at (labels, no values; a finding by its kind of check and the parts its key names, with the key), variants, what it supersedes, relations, criterion, groups, what is not OK yet, and the wording. A superseded entry stays, its statement struck through, with what superseded it.
- **Who decided** is read from the record that set the entry to decided, else from who wrote it (its provenance, by name and kind only); never from who put it into the model, which is a line of its own ([decision 0245](../decisions-log/0245-who-decided-an-entry-is-never-who-put-it-into-the-model.md), `design/designChecks.ts` `decidedRecord`, `decidedBy`). The mark "decided by an AI or a tool" reads it the same way.
- **In one language,** that of its words (the window's; `--lang` of the export command): every text of an entry in it by the print rule of [decision 0420](../decisions-log/0420-a-text-is-shown-in-the-windows-language-and-printed-in-one-chosen-language-where-it-has-none-the-other-languages-text-stands-with-its-tag.md) — tagged ("[DE]") where it has none in that language, with "†" where a script or the assistant translated it and no person has read it; the door line adds "translated by a script (the assistant), not read by a person". The wording stands as said; where it was said in the other language, its translation follows ("Translation of the wording"), and so does a source's and a page's ([decision 0423](../decisions-log/0423-an-entrys-translation-is-not-part-of-what-it-says-it-moves-no-door-and-the-persons-wording-stays-as-said.md)). Where the entries state a language, the head line says it and counts the texts printed in the other language and those not read. Without a stated language the page is as before.

## Without provenance

What counts as provenance is one rule: `design/designModel.ts` `withoutProvenance(design)` takes an entries file as read and returns it without its provenance. The decisions log's switch is that function followed by the same page; a script that writes an entries file to publish calls the same function and writes its result (`designFileContent`). The file given is not touched, and the result reads as a valid entries file.

`scripts/publish-example.mjs` is that script ([decision 0241](../decisions-log/0241-the-example-project-is-produced-by-a-script-and-published-without-provenance.md)): it writes the example project's entries file through this function, and `scripts/build-pages.mjs` publishes an example only when its entries are what the function returns for them.

| | Fields |
|---|---|
| **Left out** | who: `by`; when: `at`, and the entry's `date`; the source: `provenance.source`, `sourceKind`, `version`; the wording: `wording` — in the entry, in `provenance`, in every record of `history`, in `checked`, `entered` and `confirmedInWindow`, and in a bundle's `released`. And the files the entry rests on, `attachments`: a maker's data sheet is a source, and not the project's to publish. What is published names no file, so the published example carries no attachments and none is missing there. Of a result from the web (`web`): the day it was read, `readAt`, and the passage, `passage` — when is provenance, and a maker's words are not the project's to publish |
| **Kept** | `id`, `kind`, `status`, `statement`, `reason`, `known`, `variants`, `links` with `seen`, `relations`, `check`, `groups`, `toCheck`; of `web` the address and the title (a source entry keeps its address, [decision 0363](../decisions-log/0363-a-result-from-the-web-is-kept-in-the-entry-itself-and-a-file-handed-over-is-stored-whole.md)); every record of `history` with its `status` and `reason`; unknown fields; bundles with id, title and entries; `translations` of what is kept, with their marks (`unread` too: a script's translation still reads as one) — but the translations of what is left out (`wording`, `provenance.source`, `web.passage`) go with it (`PROVENANCE_TEXTS`, [decision 0423](../decisions-log/0423-an-entrys-translation-is-not-part-of-what-it-says-it-moves-no-door-and-the-persons-wording-stays-as-said.md)) |
| **A word's stamp** | `acceptedByWord` stays without `by`, `at` and `wording`, bound to what is left of the entry, and without the translations of what is left out; it reads "accepted on the owner's word, not read in the window" |
| **Kept on purpose** | `agent` (person, AI, tool), wherever it stands: it names nobody, and without it a decision an AI took would read as a person's. And `via` (window, script): without it an entry a script entered would no longer say so |
| **A mark stays a mark** | `checked` and `released` stay as objects without who and when (empty, `{}`, when nothing else is in them): an entry checked against the model does not read as never checked. `entered` and `confirmedInWindow` stay too, without who and when, with `seen` taken again from what is left of the entry: it reads through the same door as before. A `provenance` left with nothing in it is removed |

A pointer at a finding is a link like any other ([an entry that accepts a finding](#an-entry-that-accepts-a-finding)): its `id`, the finding's key, which names parts by id, and its `seen.self`, the finding's mark, are kept. Published, such an entry still accepts the finding, and the acceptance holds for the finding as the published project file gives it. The look-over of `scripts/publish-example.mjs` reads neither as a text: it does not flag a finding's key, whatever the ids in it read like.

## Minimal example

```json
{
  "format": "abrichten-entwurf",
  "version": 1,
  "project": { "id": "musterregal" },
  "lastEntryNo": 2,
  "entries": [
    {
      "id": "E1", "kind": "decision", "statement": "Seiten aus 18 mm Multiplex", "status": "proposed",
      "links": [{ "kind": "part", "id": "sl" }, { "kind": "part", "id": "sr", "field": "thickness" }],
      "relations": [{ "kind": "raises", "to": "E2" }]
    },
    {
      "id": "E2", "kind": "requirement", "statement": "Seiten mindestens 18 mm", "status": "decided",
      "check": { "kind": "dimension", "field": "thickness", "min": 18 },
      "links": [{ "kind": "part", "id": "sl" }, { "kind": "part", "id": "sr" }]
    }
  ]
}
```

A file written by hand like this has no fingerprints yet: its entries read as never checked until someone checks them.

## Tests

`tests/unit/design-entries.test.mjs` (reading, actions, pointers, propagation, criteria, the four kinds, the AI view), `tests/unit/design-outputs.test.mjs` (the check list per part in the outputs, entries checked at a step), `tests/unit/design-headless.test.mjs` (the script and the main process's read and write), `tests/unit/design-reason.test.mjs` (an entry's reason, through the actions, the script and the views), `tests/unit/design-in-force.test.mjs` (the decisions in force in the view an AI gets, the budget, the assistant's rule), `tests/unit/design-door.test.mjs` (the door of every write, the mark of a script's entry, confirming in the window), `tests/unit/design-decisions-log.test.mjs` (the decisions log as a page, from the builder and from the export command; the entries without provenance), `tests/unit/finding-acceptance.test.mjs` (a link to a finding, an entry that accepts one, changed, gone and not known, from a script), `tests/unit/design-entry-ids.test.mjs` (an id is never given twice, a number never given may be named), `tests/unit/design-attachments.test.mjs` (the files an entry rests on: the field, the actions, the door, without provenance, the words), `tests/unit/design-module-guard.test.mjs` (the module stays apart), `tests/e2e/80-design-entries.spec.ts`, `81-design-writes.spec.ts`, `117-design-window-edit.spec.ts`, `118-design-outputs.spec.ts`, `140-design-decisions-log.spec.ts`, `141-design-reason.spec.ts`, `142-design-ai-in-force.spec.ts`, `143-design-door.spec.ts` and `171-finding-accepted.spec.ts` (the window). A result from the web: `tests/unit/design-web-source.test.mjs` (the field, the actions, without provenance, the view and the log), `tests/unit/assistant-research.test.mjs` and `tests/e2e/301-research.spec.ts` (written from what a conversation read, shown in the panel). Translations: `tests/unit/design-translations.test.mjs` (the actions, the doors, quotes, the table, the search), `tests/unit/design-decisions-log.test.mjs` (the log in each language, without provenance), `tests/unit/design-assistant-door.test.mjs` (the assistant translates, a person confirms), `tests/unit/design-headless.test.mjs` (`--texts`, `writtenIn`, the table by script) and `tests/e2e/334-entries-two-languages.spec.ts` (the window).
