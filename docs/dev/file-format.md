# Project file format

The reference for the project file, `*.abrichten.json`. What it holds, which values it may have, and what the app does with it on loading.

Paths are under `src/renderer/src/` unless they start with `src/`. Everything here was checked against the code. Where something was not checked, the page says so.

## The file

- A JSON text in UTF-8, one `Project` object (`types/furniture.ts`).
- The app writes it on save with `JSON.stringify(project, null, 2)`, its format first: `"formatVersion": 2` (`src/shared/projectFile.ts` `projectFileContent`, used by `services/projectFile.ts` `saveProjectFile` and by `scripts/edit-project.mjs`; see [Format version](#format-version)). Fields that are `undefined` are left out.
- The save dialog suggests `<project name>.abrichten.json` (`utils/changedFile.ts` `safeFileName`). The open dialog accepts `.abrichten.json` and `.json`, and a bundle, `.abrichten.zip` or `.zip` (`src/main/index.ts`; [the project folder and its bundle](#the-project-folder-and-its-bundle)).
- Without Electron (a plain browser, the E2E harness) the same text is handed to the browser as a download. On the web page it is the bundle as soon as the tab holds entries or attachments.

### How it is written

`src/main/safeWrite.ts` `safeWriteFile`:

1. A hidden temporary file `.<name>.<pid>-<8 hex>.tmp` is made in the same folder.
2. The text is written and flushed to disk.
3. The temporary file is renamed over the target. If any step fails, the target keeps its old content and the temporary file is removed.

Also: a symbolic link stays a link, and its target gets the new content. A file, folder or disk that may not be written is refused, and the target is left as it was. The new file keeps the old file's permission bits (on macOS also its extended attributes, ACL and flags, via `/bin/cp -p`).

A project file is written by `writeProjectFile` ([decision 0018](../decisions-log/0018-guarded-project-writes.md)): under a claim file `.abrichten-<key>.lock` next to it, only while the file still holds the version the window (or the script) knows, checked again just before the rename, and read back afterwards.

### How it is read

- The main process reads the file as UTF-8 (`src/main/lastFile.ts` `observe`, for `file:open` and every check). A file that is not valid UTF-8 is refused, not read with replacement characters.
- The renderer refuses more than 50,000,000 characters (`utils/changedFile.ts` `MAX_FILE_CHARS`), then calls `JSON.parse`.
- A UTF-8 byte order mark is not stripped. `JSON.parse` then fails and the file is rejected (checked with Node 24). Write files without a BOM.

### Where else project state lives

| What | Where | Content |
|---|---|---|
| Auto-save | IndexedDB database `abrichten-db`, table `projects`, key `current` (`services/storage.ts`) | The project object itself (not JSON text), plus `unsaved` (differs from the last file save), `saved` (that last saved version, or `null`), `binding` (the file that saved version is: path, resolved target, content hash; `null` for none) and `at` (when the entry was written, ISO). Written 3 s after the last change, at the latest 5 s after the first change it does not hold, at once when the window is hidden, closed or crashes, and right after every open and save (`services/autoSave.ts`), and complete only when it is on the disk (`put`). An entry without `unsaved` (older versions) counts as saved; one without `binding` is matched to the last file once by project id; one without `at` is written once more after the start. |
| Auto-save from before a crash | Same table, key `before-fault` | The whole `current` entry as it was before a drawing fault wrote the project that broke the window. „Stand von davor öffnen“ on the crash screen puts it back (`putBackStateBefore`). Gone with the next auto-save of a project the window could show. |
| Auto-save set aside | Same table, key `unreadable-<ISO time>` | An auto-save that fails the check at startup, or that a person leaves on the crash screen (starting without it, or with the state before it), is moved here, so the next auto-save cannot overwrite it (`backupAutoSave`). „Zurückgelegte Sicherung als Datei speichern“ (command palette) writes the newest as a file, as it was, and says why it did not load, if so (`services/projectFile.ts` `exportSetAsideAutoSave`). |
| What the app holds | `<userData>/app-state/<process id>.json` (`src/main/appState.ts`), one per running app, removed at quit | `{ app, stateFormat, version, pid, host, startedAt, updatedAt, file, unsaved, lastSave, readOnly }`: the file the window holds (`path`, `target`, `hash` of the version its saved state is, or `null`), unsaved changes (`null` until the window has said), the last save of this run, and a newer file format ([decision 0171](../decisions-log/0171-the-running-app-says-what-it-holds.md)). Read by `scripts/app-state.mjs` and `scripts/edit-project.mjs`, which refuses a file held with unsaved changes. A file whose process is gone is skipped and removed at the next start. |
| Design entries | `<project file name>.entwurf.json` beside the project file (`src/main/designFile.ts`), optional | The design module's decisions, requirements and reasons, pointing into the project by id; nothing of them is in the project file ([design-module-format.md](design-module-format.md), [decision 0070](../decisions-log/0070-design-entries-live-beside-the-project-file.md)) |
| Last file | `last-project-file.json` in Electron's `userData` folder (`src/main/lastFile.ts`) | `{ path, hash, target, acknowledged? }`: the file last held, the SHA-256 of its content as read or written, the file the path resolves to, and a newer version the user chose to keep the app's state over. At startup the app holds that file again when the auto-save records the same path, and asks when its content changed since ([decision 0019](../decisions-log/0019-the-open-file.md)). |

### The project folder and its bundle

A project is a folder with one layout, and the same folder as one zip file is its bundle (`src/shared/bundle.ts`, [decision 0354](../decisions-log/0354-a-project-is-a-folder-and-the-same-folder-as-one-zip-file-is-its-bundle.md)). The project file does not change because of it.

```
<name>.abrichten.json            the project file
<name>.abrichten.entwurf.json    its entries (optional)
attachments/<sha256>.<ext>       the files the entries rest on (optional)
documents/                       generated documents, and saved conversations with the assistant (optional; never read back)
```

| | |
|---|---|
| **The bundle's name** | `<name>.abrichten.zip` (`bundleFileName`). A bundle is told by its bytes, not its name: a file that begins as a zip file does (`isZip`) |
| **Attachments** | Each is named by the SHA-256 of its bytes and the ending of its type, of a fixed list: PDF, JPEG, PNG, WebP, GIF, HEIC, plain text. The entries name them ([design-module-format.md](design-module-format.md#attachments), [decision 0355](../decisions-log/0355-an-entry-names-the-files-it-rests-on-by-hash-and-type-and-none-is-dropped-silently.md)) |
| **Packed** | The project file and the entries file as they are, byte for byte; every file of `attachments/` named as an attachment is, also one no entry names; the generated files of `documents/` only when asked for, the saved conversations always. Members carry no time and come in a fixed order: the same parts give the same bytes. Nothing else of a folder goes in: never a key, the settings, the window's own marks |
| **Saved conversations** | A conversation with the assistant that a person saved is one text file of `documents/`, named `assistant-conversation-<YYYY-MM-DD>-<HHMMSS>.txt` (with `-2`, `-3` … where a second one has the same second; `conversationFileName`, `isConversationFile`). It cannot be made again from the model, so it is kept where the generated documents are not: packing a folder takes it as it lies there, and the web page holds it in the tab. Nothing reads it back ([decision 0362](../decisions-log/0362-what-a-conversation-leaves-unsaved-is-named-before-it-ends-and-it-can-be-saved-as-a-text-file.md)) |
| **Read** | The project file is the one file at the top named `*.abrichten.json` (where there is none, the one JSON file that is no entries file); a zip of the folder itself reads the same. Only the layout's files are taken. Every other member is named and not read; a name that would lead out of a folder is never taken |
| **Refused, in words** | Not a zip, no project file, several, a file twice, more than 1 GB unpacked (a bundle is packed and read in memory). The web page warns from 100 MB |
| **The desktop app** | "Open" unpacks a bundle into a folder the person chooses — that folder when it is empty, else a new folder inside it named after the project — over nothing that is there, and opens the project file in it. "Save as bundle" (command palette) packs the held project's folder as it is on disk, with the documents generated then only when ticked and the saved conversations of `documents/` in any case ([decision 0357](../decisions-log/0357-the-desktop-app-unpacks-a-bundle-into-a-folder-and-packs-the-folder-as-it-is-on-disk.md)) |
| **The web page** | "Open" takes a project file or a bundle; the entries, the attachments and the saved conversations of a project of one's own are held in the tab, and "Save" downloads the bundle as soon as there are any; the generated documents of an opened bundle are not kept ([decision 0356](../decisions-log/0356-on-the-web-page-a-project-of-ones-own-has-its-entries-written-into-the-tab-and-save-hands-over-the-bundle.md)) |
| **Without a window** | `node scripts/bundle.mjs pack PROJECT_FILE [BUNDLE] [--documents]`, `unpack BUNDLE FOLDER`, `list PROJECT_FILE|BUNDLE` (every attachment with the entries that name it and whether its file is there), `attach PROJECT_FILE FILE`. As a module: `packProject`, `unpackBundleFile`, `listBundle`, `attachFile`; the functions under them are `src/shared/bundle.ts` `packBundle(parts)` and `unpackBundle(bytes)`, and `src/main/bundleFolder.ts` `packProjectFolder(projectPath)` and `unpackInto(reading, folder)` |

Not in the file: the eye (`hiddenParts`) and the X-ray (`highlightedParts`) in `store/useUIStore.ts`, the undo history, and the global payload per shelf of the statics (`staticLoadKg`, 20 kg at start, not saved anywhere). App settings are in `localStorage` (`abrichten-settings`, `components/layout/SettingsDialog.tsx`).

## Units, axes and conventions

- **Lengths and positions:** mm, always. `displayUnit` only changes how lengths are shown (`utils/units.ts`).
- **Angles:** degrees. **Mass:** kg. **Density:** kg/m³. **Strength and modulus:** N/mm².
- **Prices:** `materialPrices` per m², hardware `unitPrice` per piece. The file stores no currency. The cost panel shows `€` (`cost.currency` in both language files).
- **Axes:** x from left to right, y up from the floor, z from the wall (z = 0, backs) towards the front (+z, where the front view and the 3D camera look from). See `utils/cutoutPlace.ts` and `components/panels/KorpusPanel.tsx`. `tests/unit/func-sample.test.mjs` checks that the sample's back panel is at z = 0.
- **Placing a board:** `width` runs along x, `height` along y and `depth` along z, before rotation. `position` is the corner with the smallest x, y and z of the unrotated board. `rotation` holds Euler angles in degrees, order XYZ (as in three.js), about the board's centre (`components/views3d/Board3D.tsx`, `utils/projection.ts`).
- **Thickness:** the smallest of the three dimensions is the thickness (`utils/boardFace.ts`). When two are equal and smallest, height is taken first, then depth, then width. The other two form the face, with u as the first and v as the second in the order width, height, depth:

| Board | Thickness | u | v |
|---|---|---|---|
| Lying (shelf, bottom) | height | width | depth |
| Side panel | width | height | depth |
| Back, front | depth | width | height |

Cutouts and edge banding are given on this face. Cost, nesting, DXF and boring work on it too.

## Top-level structure

```
Project
├── assemblies[]           Assembly
│   ├── boards[]           Board
│   │   ├── edgeBanding    EdgeBanding
│   │   ├── cutouts[]      BoardCutout
│   │   ├── loads[]        PlacedLoad
│   │   └── hardware[]     AttachedHardware
│   └── joints[]           Joint
│       └── fasteners[]    Fastener
├── parameters             { name: number }
├── materialPrices         { materialId: number }
├── customMaterials[]      Material
├── customHardware[]       CustomHardwareItem
│   ├── accessories[]      HardwareAccessory
│   └── drawerBox          DrawerBoxRules
├── hardwareBridges        { hardwareId: [from, to] }
├── assemblySteps[]        AssemblyStep
├── assemblyOrderState     'suggested' | 'confirmed'
├── room                   Room (reference geometry, never counted)
│   └── elements[]         RoomElement
│       ├── position       { x, y, z } of RoomValue
│       ├── width, height, depth   RoomValue
│       └── keepFree       { depth, margin } of RoomValue
└── release                ProjectRelease (the outputs released for cutting)
    ├── parts              { partId: { label, name, groups } }
    ├── joints             { jointId: { a, b, hash } }
    └── data               { materials, hardware }
```

Assemblies are one flat list. Nesting is given by `parentId`, not by containment.

### How to read the tables

- **Required: yes** means that without a valid value the file is rejected (for the project, an assembly or a board), or the entry is dropped (for everything inside a board or a joint, and for list entries).
- **Required: filled** means the loader fills in a default when the value is missing or invalid.
- **Required: no** means the field may be left out.

The last column says what loading does with a missing or invalid value. All rules are in `utils/validateProject.ts`.

## Project

| Field | Type | Unit | Meaning | Required | If missing or invalid |
|---|---|---|---|---|---|
| `formatVersion` | integer | – | The file format the file is written in ([decision 0170](../decisions-log/0170-a-project-file-names-its-format.md)); the app writes its own (2) first in every file. Missing: format 1, the format of every build before the field. See [Format version](#format-version). An older build keeps it as an unknown field and names it. | no | 1 or 2: not kept in the project, not reported (the next save writes 2). Above 2, or not a whole number from 1: kept as it is, the project is read only, said first in the load report |
| `id` | string | – | Identifies the project. The startup question and the file ⌘S suggests depend on it. | filled | New UUID, unless a non-empty string |
| `name` | string | – | Project name, one line | filled | Control characters become a space, trimmed; empty becomes `Projekt` (with `textLanguage` stated: that language's word, the other beside it, [below](#translations)) |
| `assemblies` | array | – | All assemblies, flat | **yes** | Not an array: file rejected |
| `displayUnit` | `"mm"`, `"cm"`, `"m"` | – | Unit lengths are shown in | filled | `"mm"` |
| `language` | `"de"`, `"en"` | – | Kept as read and written back; a new project has `"de"`. Nothing in the app reads it for what it shows or says: the window's language is the app's, kept on the computer, and switching it changes no project; the assistant and the names of the niche sizes follow the window ([decision 0421](../decisions-log/0421-the-windows-language-is-the-apps-switching-it-changes-no-project-and-the-assistant-answers-in-it.md)). A script can set it (`setLanguage`). Says nothing about the language of the texts: that is `textLanguage`. Files of builds before decision 0421 hold the window's language when they were saved. | filled | `"de"` for anything but `"en"` |
| `textLanguage` | `"de"`, `"en"` | – | The language the project's texts are written in, in their own fields; the other language stands beside each text in `translations` ([Translations](#translations), [decision 0418](../decisions-log/0418-a-text-keeps-its-own-language-in-its-field-and-its-translation-stands-beside-it-in-the-object-that-holds-it.md)). Not `language`. Missing: not stated — every text reads as written and no translation is read. An older build keeps it as an unknown field and names it. | no | Anything else: dropped (reported) |
| `createdAt` | string | – | When the project was made. The app writes ISO 8601; the format is not checked. | filled | Now, unless a non-empty string |
| `updatedAt` | string | – | The store sets it on every change | filled | Now, unless a non-empty string |
| `parameters` | object name → number | mm | Named sizes used in formulas | no | Entries dropped unless the name matches `^[A-Za-z_]\w*$` (ASCII letters, digits, `_`) and the value is a finite number |
| `materialPrices` | object material id → number | per m² | Price per material. Missing: guide prices in `data/defaultPrices.ts` | no | Entries with a non-finite value dropped; no range check |
| `roleFinishes` | object role → `{ kind, sealedEdges?, note? }` | – | The surface finish of every part of a role that states none of its own (`Board.finish`, [decision 0136](../decisions-log/0136-a-surface-finish-says-whether-glue-holds.md)). Missing: none. An older build keeps it unread. | no | Not an object: dropped (reported); an entry whose key is no role or whose finish is not usable: dropped (reported) |
| `materialGrades` | object material id → `{ strengthClass, source? }` | – | The grade of a solid wood, catalogue or project alike ([decision 0154](../decisions-log/0154-a-material-grade-names-its-class-and-source-unknown-is-not-checked.md)): see [Material grade](#material-grade). The statics computes the material with its class's values; `"unknown"`: its parts are not checked. Missing for a material: its own values, as before. An older build keeps it unread. | no | Not an object: dropped (reported); an entry whose class is none or whose key is empty: dropped (reported) |
| `consumables` | ConsumableSettings | – | How the order list estimates the consumables ([decision 0155](../decisions-log/0155-consumables-are-estimated-from-the-model-said-as-guide-values.md)): see [Consumables](#consumables). Missing: the guide values. An older build keeps it unread. | no | Not an object: dropped (reported); a value out of its bounds: dropped (reported); none left: dropped |
| `materialStock` | object material id → array of StockForm | – | How each material is bought, catalogue and project materials alike ([decision 0134](../decisions-log/0134-each-material-says-how-it-is-bought.md)): its forms in order. See [Stock form](#stock-form). Missing for a material: by its category (`data/materials.ts` `DEFAULT_STOCK`: solid wood bars and sheets, panels sheets, stone, glass and metal cut by the supplier). An older build keeps it unread and lays every material out as sheets. | no | Not an object: dropped (reported); per material: not a list, or no usable form left: dropped (reported); at most 10 forms |
| `stockOnHand` | array of StockOnHand | – | What of the materials is on hand, as quantities the order list sets against the need ([decision 0203](../decisions-log/0203-stock-on-hand-is-a-quantity-set-against-the-need.md)). See [Stock on hand](#stock-on-hand). Missing: nothing stated. An older build keeps it unread and orders the whole need. | no | Not a list: dropped (reported); an entry that is not usable, or a second one for the same thing: dropped (reported); none left: dropped; at most 200 |
| `customMaterials` | array of Material | – | The project's own materials | no | See [Custom material](#custom-material) |
| `customHardware` | array of CustomHardwareItem | – | The project's own hardware | no | See [Custom hardware](#custom-hardware) |
| `hardwareBridges` | object hardware id → `[from, to]` | mm | Gap a catalogue hardware item bridges in this project (statics) | no | Ranges cleaned as `bridgesMm`; bad entries dropped; an empty map dropped |
| `assemblySteps` | array of AssemblyStep | – | Assembly instruction steps, in order | no | Not an array: dropped. See [Assembly step](#assembly-step) |
| `assemblyOrderState` | `'suggested'` or `'confirmed'` | – | Where the order of the assembly steps comes from, said once for the whole plan: a suggestion of the app or a script that nobody has confirmed, or confirmed by a person in the window. Shown only while there are steps; the app drops it with the last step. A script (`scripts/edit-project.mjs`) can set `'suggested'` and cannot set `'confirmed'`, and its change of the order of a confirmed plan makes it `'suggested'` again; so can and cannot a proposal of the assistant, which says it before it is accepted. Part of the assembly plan: the assembly workspace changes it, a release does not hold it ([decision 0338](../decisions-log/0338-a-plan-says-once-whether-its-order-is-a-suggestion-and-only-a-person-confirms-it.md), `utils/assemblyOrderState.ts`) | no | Any other value: dropped. Written by format 2 only: a copy for format 1 leaves it out |
| `laborHours` | number | h | Labour for the cost panel | no | Dropped unless finite; no range check |
| `laborRate` | number | per h | Hourly rate | no | Dropped unless finite |
| `overheadPct` | number | fraction | Overhead, 0.15 = 15 % | no | Dropped unless finite; no range check |
| `room` | Room | – | The room as reference geometry: shown and checked against the parts, never counted (spec 07). Missing: no room, as before. An older build keeps it as an unknown field and names it. | no | Not an object: dropped (reported). See [Room](#room) |
| `release` | ProjectRelease | – | The workshop outputs released for cutting: what the parts that count were then, as hashes ([decision 0080](../decisions-log/0080-outputs-are-a-draft-until-released.md)). Missing: a draft, never released, as before. An older build keeps it as an unknown field and marks no output. | no | No time or no fingerprint: dropped (reported), the outputs are a draft. See [Release](#release) |
| `planSets` | PlanSetLog | – | The printed plan sets and the parts as the last one saw them ([decision 0103](../decisions-log/0103-a-plan-set-is-drawn-from-the-model-and-printed-sets-are-revisions.md)). Written when a plan set is printed, also in the assembly workspace. Missing: no set printed yet. An older build keeps it as an unknown field. | no | Not an object: dropped (reported). See [Plan set log](#plan-set-log) |
| `tolerances` | object `{ cutMm?, thicknessMm?, positionMm? }` | mm | How exactly the workshop holds a cut size, a sheet's thickness and the place of one part on another, ± ([decision 0226](../decisions-log/0226-a-key-dimension-has-a-chain-and-a-measured-size-is-a-record.md)): what a key dimension's tolerance chain takes each link with (`utils/toleranceChains.ts`). A value not stated is not 0: a chain with such a link has no worst case. An older build keeps it unread. | no | Each value 0 to 100, else dropped (reported); none left: the field is dropped |
| `workshopSettings` | WorkshopSettings | mm | The sheet the sheet layout lays the parts out on (size, kerf, rotation, grain) and the stock bars of the bar plan (length, kerf, trim per end), for every output that lays out sheets or bars: the sheet layout, the bar plan, the order list, the workshop binder and a script's documents ([decision 0265](../decisions-log/0265-one-set-of-workshop-settings-kept-in-the-project.md)). See [Workshop settings](#workshop-settings). Missing: the start values (2800 × 2070 mm, kerf 3 mm; bars 4000 mm, kerf 5 mm, 10 mm per end), as before. A release holds them once they differ from the start values. An older build keeps it unread. | no | Not an object: dropped (reported); a value out of its bounds or of the wrong kind: dropped (reported); none left: dropped |
| `measured` | object part id → `{ width?, height?, depth? }` | mm | The sizes of a part as measured after machining, by the names of its sizes ([decision 0226](../decisions-log/0226-a-key-dimension-has-a-chain-and-a-measured-size-is-a-record.md)). A record beside the design: the part and every output keep the model's sizes; the tolerance chains take the measured size. A record of a part that is not in the project is kept and never read. An older build keeps it unread. | no | A size above 0 up to 100,000, else dropped (reported); a part with none left is dropped |
| `findingNotes` | array of FindingNote | – | Notes on findings of the checks that an earlier version kept here ([decision 0211](../decisions-log/0211-a-finding-is-open-seen-or-accepted-with-a-reason.md)): seen, or accepted with a reason. **No longer written and no longer applied** ([decision 0234](../decisions-log/0234-notes-on-findings-in-the-project-file-are-kept-and-no-longer-applied.md)): a file that has them keeps them, every finding they name is open, and loading says so. Missing: none. | no | Not an array: dropped (reported). See [Finding note](#finding-note) |
| `keyDimensions` | array of KeyDimension | – | Key dimensions between faces of parts, with their limits ([decision 0102](../decisions-log/0102-a-key-dimension-is-an-annotation-checked-against-the-model.md)). Missing: none, as before. An older build keeps it as an unknown field and names it. | no | Not an array: dropped (reported). See [Key dimension](#key-dimension) |
| `translations` | Translations | – | The project's own texts in the other language: its name, the notes of `roleFinishes` (`roleFinishes.worktop.note`), the sources of `materialGrades` (`materialGrades.fichte.source`). See [Translations](#translations). Written last in the object. An older build keeps it as an unknown field and names it. | no | See [Translations](#translations) |

## Release

Written by the store's `setReleased` (the release dialog, or `scripts/edit-project.mjs`), read by `utils/release.ts` `releaseState`: the outputs read as released exactly while the parts that count give the same `fingerprint`, and after a change they name what changed, from the hashes below. The hashes are short change detectors over the fields (`hashText`, cyrb53, over a canonical JSON with sorted keys), not a seal. Read by `utils/release.ts` `cleanRelease`; unknown fields stay.

| Field | Type | Meaning | Required | If missing or invalid |
|---|---|---|---|---|
| `at` | string | When it was released, ISO 8601 | **yes** (for the release) | Missing or empty: the release is dropped (reported) |
| `fingerprint` | string, hex | One hash over `parts`, `joints` and `data` | **yes** (for the release) | Not hex: the release is dropped (reported) |
| `parts` | object part id → `{ label, name, groups }` | Per part that counted: its label and name then, and per group (`name`, `size`, `place`, `material`, `edges`, `cutouts`, `machining`, `hardware`, and `wallFixings` only when the part has any, [decision 0085](../decisions-log/0085-what-else-a-release-holds.md)) a hex hash of those fields | filled | Not an object: `{}`. An entry without label, name or groups dropped, a hash that is not hex dropped (reported): the release can then only be void |
| `joints` | object joint id → `{ a, b, hash }` | Per joint that counted: its two parts and a hash of its type, parts, place, fasteners (with their stated positions), side driven from and note | filled | As `parts` |
| `data` | object → hex string | `materials`, `hardware`: hashes of the project's own materials (with `materialStock` and `roleFinishes` when set) and hardware; `keyDimensions`: a hash of the key dimensions, only when there are any ([decision 0085](../decisions-log/0085-what-else-a-release-holds.md)); `workshop`: a hash of the workshop settings, only while they differ from the start values ([decision 0265](../decisions-log/0265-one-set-of-workshop-settings-kept-in-the-project.md)). A part's `edges` group holds its `front`, its `material` group its `origin` and `finish`, each only when set, so a release made before them holds | filled | Not an object: `{}`; a value that is not hex dropped |
| `texts` | `{ project: { hash, count }, entries?: { hash, count }, in?: { lang?, parts? } }` | The translations at the release, **not** in `fingerprint` ([decision 0428](../decisions-log/0428-a-release-keeps-a-hash-of-the-translations-apart-from-its-fingerprint-and-says-when-they-changed.md)): per file a hash (14 hex digits) over every translation the window shows and a print says — its text and the side it was made to match (`text`, `of`, `ahead`, `same`), not `unread` — and over every object's stated `base`; `count`: how many texts had a translation. `entries`: the entries file beside the project, where the window held one (none there: an empty one, count 0); a script's release (`scripts/edit-project.mjs`) reads no entries file and leaves it out. While the release holds, a different hash is said beside it ("translations changed since the release", with both counts) and never voids it; releasing again while the parts are the same takes in the translations of now. Missing: a release made before it was kept, said as "translations not recorded at the release" where there are translations, never as changed. `in`: the language the release's labels and names (`parts`) are written in ([decision 0452](../decisions-log/0452-every-area-is-converted-and-a-record-keeps-the-language-of-what-it-recorded.md)): `lang` the project's text language then (missing where none was stated: said as written), `parts` by id each part whose texts were in the other; a part that is gone is said with the tag of its own language. Missing: a release made before it was kept, said with the language stated now. An older build keeps it as an unknown field; a copy for format 1 leaves it out and names it | no | Not an object, or a `project` without a hex `hash` and a whole `count` from 0: dropped (reported), the release then reads "not recorded"; an `entries` that does not read: left out (reported). Unknown fields stay |

## Assembly

| Field | Type | Unit | Meaning | Required | If missing or invalid |
|---|---|---|---|---|---|
| `id` | string | – | Assembly id, unique in the whole project | filled | New UUID, unless a non-empty string; an id already used by an earlier assembly also gets a new one (reported) |
| `name` | string | – | Name, one line | filled | Cleaned like the project name; empty becomes `Baugruppe` (with `textLanguage` stated: `Assembly` in English, the other beside it) |
| `parentId` | string | – | Parent assembly. Missing: top level. Siblings keep their order in the list. | no | Dropped when it names no assembly, the assembly itself, or closes a cycle (`utils/assemblyTree.ts` `sanitizeParents`) |
| `visible` | boolean | – | The tick: `false` takes the assembly out of the view and out of every list and total (`utils/activeParts.ts`). Not the eye. | filled | `true` for anything but `false` |
| `shortName` | string | – | Word for the part labels (`Herd` in `Herd 2`). Missing: the first word of the name. | no | Control characters and runs of spaces become one space, trimmed, cut to 64 characters (`utils/partLabel.ts`); empty dropped |
| `front` | `"+z"`, `"-z"`, `"+x"`, `"-x"` | – | Where the front of its parts faces ([decision 0131](../decisions-log/0131-the-part-front-names-its-edges.md)), for its parts and those of its sub-assemblies that state none: `"+x"` for a run along the left wall. Missing: as its parent says, else `"+z"`, as before. An older build keeps the field unread and names every edge as for `"+z"`. | no | Dropped (reported) |
| `boards` | array of Board | – | The boards of this assembly | **yes** | Not an array: file rejected |
| `joints` | array of Joint | – | Joints stored in this assembly | filled | `[]` |
| `translations` | Translations | – | Its `name` and its `shortName` in the other language: the short word of a label follows the language ("Regal 2" / "Shelf 2"), the number stays. See [Translations](#translations) | no | See [Translations](#translations) |

## Board

| Field | Type | Unit | Meaning | Required | If missing or invalid |
|---|---|---|---|---|---|
| `id` | string | – | Board id, unique in the whole project | filled | New UUID, unless a non-empty string; an id already used by an earlier board, in any assembly, also gets a new one. Both are reported, a missing id too ([decision 0016](../decisions-log/0016-ids-are-unique-and-kept.md)) |
| `name` | string | – | Part name, one line | filled | Cleaned; empty becomes `Brett` (with `textLanguage` stated: `Board` in English, the other beside it) |
| `width` | number | mm | Size along x before rotation | **yes** | File rejected unless 0 < value ≤ 100,000 |
| `height` | number | mm | Size along y before rotation | **yes** | As `width` |
| `depth` | number | mm | Size along z before rotation | **yes** | As `width` |
| `position` | `{x, y, z}` | mm | Corner with the smallest x, y, z of the unrotated board | **yes** | File rejected unless all three are finite and within ±100,000 |
| `rotation` | `{x, y, z}` | degrees | Euler angles, order XYZ, about the board's centre | filled | `{0, 0, 0}` unless all three are finite; no range check |
| `materialId` | string | – | A catalogue material (`data/materials.ts`) or a `customMaterials` id | filled | `"spanplatte"` unless a non-empty string. Unknown ids are not checked. |
| `color` | string | – | Display colour, `#rgb`, `#rgba`, `#rrggbb` or `#rrggbbaa` | filled | `"#D2B48C"` |
| `grainDirection` | `"width"`, `"height"`, `"depth"` | – | The dimension the grain runs along | no | Dropped |
| `thicknessAxis` | `"width"`, `"height"`, `"depth"` | – | The dimension that is the sheet thickness. Missing: the smallest ([decision 0028](../decisions-log/0028-a-part-may-name-its-thickness.md)). An older build ignores it. | no | Dropped (reported) |
| `role` | `"visible"`, `"carcass"`, `"back"`, `"substructure"`, `"drawer"`, `"worktop"`, `"plinth"`, `"appliance"`, `"bought"` | – | Part role for lists and cost (`BOARD_ROLES`). Missing: not assigned. `appliance` and `bought` are not sawn: out of cut list, sheet layout and sheet cost, listed as items. `appliance` alone makes metal or glass over 30 mm thick a placeholder for the statics, which carries and is not computed itself. An older build drops `"bought"` on load (and reports it). | no | Dropped |
| `front` | `"+z"`, `"-z"`, `"+x"`, `"-x"` | – | Where the part's front faces in the room ([decision 0131](../decisions-log/0131-the-part-front-names-its-edges.md)): the names of its edges and faces ("E4 vorne"), how its drawing lies and the front edge a runner's holes are measured from follow it; left and right as seen from in front. Missing: as its assembly says (`Assembly.front`), else `"+z"`, as before. An older build keeps the field unread. | no | Dropped (reported) |
| `finish` | `{ kind, faces?, sealedEdges?, note? }` | – | The part's surface finish ([decision 0136](../decisions-log/0136-a-surface-finish-says-whether-glue-holds.md)): `kind` one of `"raw"`, `"oiled"`, `"waxed"`, `"lacquered"`, `"painted"`, `"filmFaced"`, `"melamine"`, `"sealed"`; `sealedEdges` true when its cut edges are sealed too; `note` one line; `faces` `{ min?, max? }` the finish of one face where it differs from `kind` ([decision 0228](../decisions-log/0228-a-face-may-have-its-own-finish-and-cut-edges-of-a-coated-board-are-checked.md)): `min` the face at the start of the thickness axis, `max` the far one, on a part only (dropped on a role, reported), a face that repeats `kind` or names no known finish is dropped. A glued joint is judged by the face it lies on, and the cut edges of a part with a film-faced or melamine face are reported until banded or `sealedEdges`. An older build keeps `faces` unread. Printed in the cut list and the drawings; only a raw face takes glue, a sealed edge none, and a glued joint (glued, dowel, biscuit, dovetail, lap) on such a surface is reported. Missing: as its role says (`Project.roleFinishes`), else not given (not judged). An older build keeps it unread. | no | An unknown `kind`: the finish dropped (reported); `sealedEdges` other than true dropped (reported); `note` cleaned to one line |
| `installation` | ApplianceInstallation | – | An appliance's installation requirements, entered per project from its manual ([decision 0137](../decisions-log/0137-an-appliance-states-its-installation.md)); the furniture around it is checked against them. See [Installation requirements](#installation-requirements). Missing: none stated, nothing checked. An older build keeps it unread. | no | Not an object, or nothing usable in it: dropped (reported); unusable entries dropped (reported) |
| `origin` | `"stock"`, `"purchase"`, `"supplier"`, `"survey"`, `"ready"` | – | Where the part comes from ([decision 0135](../decisions-log/0135-where-a-part-comes-from.md)): stock on hand (laid out in groups of its own and not ordered), bought material (as before), cut by the supplier (in the supplier's cut order with its finished size, not nested), made to measure after a site survey (listed with its planned size, not nested), bought ready (not sawn, like the role `bought`). The order list can group by it. Missing: bought material, by the material's stock form. An older build keeps the field unread. | no | Dropped (reported) |
| `partNo` | integer | – | Part number within its assembly, 1 to 99,999 | filled | See [Part numbers](#part-numbers) |
| `writtenMark` | string | – | What a person wrote on the cut piece in the workshop, as written, e.g. `"3b"` ([decision 0467](../decisions-log/0467-what-is-written-on-a-cut-piece-is-kept-on-its-part.md)): shown behind the part's number in the assembly steps, the findings and the drilling list in the window, in place of it on the model in the step view, and in the parts tables of the assembly instruction and the binder. Not part of a release, of a finding's basis or of a plan set's change list; a copy of the part does not take it. The same characters in every language. Missing: nothing written on it. An older build keeps it unread. | no | Cleaned to one line of at most 12 characters; empty or not a string: dropped (reported) |
| `edgeBanding` | EdgeBanding | – | Which edges are banded (`e1`–`e4`, true or missing) and `thickness`, the band thickness in mm on every banded edge: each banded edge is sawn that much smaller (`utils/cuttingDims.ts` `cutFace`). Without `thickness` the cut size is the model size. An older build ignores `thickness`. | no | Kept if it is an object; a `thickness` that is not a number above 0 and at most 10 is dropped (reported); the rest is not checked |
| `cutouts` | array of BoardCutout | – | Openings through the thickness | no | Not an array: dropped. Bad entries dropped. |
| `machining` | array of MachiningStep | – | Grooves, rebates, chamfers and rounds that do not go through (spec 08). See [Machining step](#machining-step). An older build keeps the field unread and does not show the steps. | no | Not an array: dropped. Bad entries dropped (reported). |
| `endCuts` | array of EndCut | – | The ends of the part that are sawn at an angle, at most one entry per end ([decision 0379](../decisions-log/0379-a-part-states-the-ends-it-is-sawn-at-an-angle-on-in-its-own-terms-and-its-box-stays-the-stock-piece.md)). See [End cut](#end-cut). The part keeps its sizes: its box is the stock piece and its length the length over the long points. Missing: both ends square. An older build keeps the field unread and reads the part as its box. | no | Not an array: dropped. An entry that does not read is dropped whole (reported with its rule); one that reads but does not fit the part is kept and said where it is read. |
| `hardware` | array of AttachedHardware | – | Hardware on this board | no | Not an array: dropped. Bad entries dropped. |
| `loadKg` | number | kg | Payload on this board in the statics. Missing: the global payload per shelf. | no | Dropped unless 0 to 1,000 |
| `loads` | array of PlacedLoad | – | Loads placed on the board | no | Bad entries dropped; at most 50 kept |
| `weightKg` | number | kg | The part's own weight (an appliance's datasheet). Missing: volume × density; for metal or glass over 30 mm thick without the role `appliance`: not known, and the statics does not check the part. Entered from half of what it weighs solid, it says that such a part is solid, and it is computed ([decision 0471](../decisions-log/0471-no-answer-reads-holds-for-what-was-not-looked-at.md)). | no | Dropped unless 0 to 1,000 |
| `weightBasis` | `{ status?, source? }` | – | Where that weight comes from and how it is known ([value basis](#value-basis)): `status: "estimated"` while the assistant filled it in and no person has confirmed it. Missing: as a person entered it. | no | Dropped without a usable `weightKg`; see [value basis](#value-basis) |
| `deflectionLimit` | `"general"`, `"shelf"`, `"tile"`, `"stone"`, or a number | – (a number: N of span/N) | The deflection limit the statics checks the part against ([decision 0163](../decisions-log/0163-a-deflection-limit-per-case-set-per-part.md)): span/300 (general), span/400 (a shelf under load for years), span/360 (ceramic tile on it), span/720 (stone), or its own span divisor for a warning, critical at N / 1.5. A part that is stone or carries stone keeps at least span/720. Missing: as before, span/300, or span/720 for stone and what carries it. An older build keeps the field unread. | no | Dropped (reported) unless a case or a number from 50 to 2,000 |
| `wallFixings` | array of WallFixing | – | How the part is fixed to a wall (decision [0091](../decisions-log/0091-a-wall-carries-only-through-a-wall-fixing.md)). See [Wall fixing](#wall-fixing). An older build keeps the field unread and computes the part as without it. | no | Not an array: dropped. Bad entries dropped (reported). |
| `compensation` | Compensation | – | The tolerance the part takes up — a shim, an adjustable foot, a levelling strip ([decision 0153](../decisions-log/0153-compensation-is-stated-on-the-part-that-takes-it-up.md)). See [Compensation](#compensation). A key dimension that names the part (`compensatedBy`) is judged against it; the step that installs it says compensation is planned there. Missing: it compensates nothing. An older build keeps it unread. | no | No known kind or axis, or nothing it takes up: dropped (reported) |
| `materialReason` | string | – | Why the part's material or thickness differs from the other parts of its role and size, one line ([decision 0152](../decisions-log/0152-same-function-same-material-is-a-finding-an-exception-gives-its-reason.md)): the finding of "same function, same material" is then accepted with it. Missing: none recorded. An older build keeps it unread. | no | Cleaned to one line; empty or not a string: dropped (reported) |
| `carriesNothing` | boolean | – | The part carries nothing but itself — a plinth facing, a cladding strip, a cover ([decision 0220](../decisions-log/0220-a-part-may-say-that-it-carries-nothing.md)): the statics never takes it as a support, puts no payload on it and does not count it as standing ground against tipping; the part that lies on it says so. `false`: it carries, said (this ends the guess for a thin facing). Missing: it carries what rests on it, as before. An older build keeps it unread and counts the part as a support. | no | Dropped (reported) unless `true` or `false` |
| `pieceOf` | string | – | The plate is a leg of a piece of several plates — an angle, a channel, a T or a tube profile ([decision 0223](../decisions-log/0223-plates-that-are-one-piece-say-so.md)): the id of the piece's main plate, which is no leg itself. The statics takes the plates of one piece that touch as rigidly joined; the order list and the bar plan count them once, unless the material comes as sheets or the plates differ in material or origin, and the cut list's rows say that they are one piece, with its section ("L 30 × 30 × 3"; [decision 0472](../decisions-log/0472-what-is-bought-as-one-piece-is-one-line-and-a-step-says-only-what-holds-for-it.md)). A main plate that is missing, a leg itself or the part itself: the part stays a part of its own, and the check says so. Missing: a part of its own. An older build keeps it unread. | no | Dropped (reported) unless a non-empty string |
| `widthFormula`, `heightFormula`, `depthFormula` | string | – | Formula for that dimension, e.g. `"B - 36"` or `"=H-18"` | no | Dropped unless a string |
| `translations` | Translations | – | Its texts in the other language: `name`, `materialReason`, `finish.note`, `compensation.note`, a cut-out's purpose by the cut-out's id (`cutouts[id:c1].purpose`), a wall fixing's note by its id (`wallFixings[id:w1].note`), the installation's `source` and the notes and names of its gaps, connections and fixings by their place (`installation.gaps[0].note`), and where its weight comes from (`weightBasis.source`, a citation). See [Translations](#translations) | no | See [Translations](#translations) |

Formulas use `+ - * /`, parentheses, numbers with a dot or comma, parameter names and an optional leading `=` (`utils/formulaEval.ts`). A size with a formula is what the formula gives with the project's `parameters`, rounded to tenths of a mm (`utils/boardFormulas.ts`, [decision 0015](../decisions-log/0015-size-and-formula-stay-together.md)). Loading applies every formula and reports each size that changes. The store applies them when a parameter is set or renamed (`store/useProjectStore.ts` `setParameter`, `renameParameter`). A size set by hand (handle, arrow keys, calculator, a typed number) drops its formula. A formula that gives no usable size leaves the size as it is.

### Edge banding

| Field | Type | Meaning | Required |
|---|---|---|---|
| `e1` | boolean | Edge along u, at v = 0 | no |
| `e2` | boolean | Edge along u, at v = end | no |
| `e3` | boolean | Edge along v, at u = 0 | no |
| `e4` | boolean | Edge along v, at u = end | no |

Placement from `utils/faceDrawing.ts` `edgeSegment`. On an unrotated board that is:

| Board | E1 | E2 | E3 | E4 |
|---|---|---|---|---|
| Lying | back (wall side) | front | left | right |
| Side panel | back | front | bottom | top |
| Back, front | bottom | top | left | right |

`tests/unit/boardGeometry.test.mjs` checks the lying and the side panel case. The comments in `types/furniture.ts` (and the unused `edgeE1`… keys in the language files) call E1 the front edge and E2 the back edge. The code does not match them; this page follows the code.

The names in the table are for a part whose front faces +z. A part or assembly whose front faces elsewhere (`front`) names its edges from there: on a run along the left wall (`"+x"`), the edge at the larger x is the front ([decision 0131](../decisions-log/0131-the-part-front-names-its-edges.md), `utils/partFront.ts`; `tests/unit/part-front.test.mjs`).

### Cutout

A rectangle (a hole inside, or a notch at the edge) or a round hole, always through the full thickness. It sits on the face: x along u, z along v.

| Field | Type | Unit | Meaning | Required | If missing or invalid |
|---|---|---|---|---|---|
| `id` | string | – | Cutout id | filled | New UUID |
| `shape` | `"circle"` | – | Missing: a rectangle | no | Any other value dropped (a rectangle) |
| `x` | number | mm | Distance along u from the reference edge | **yes** | Entry dropped unless finite and within ±100,000 |
| `z` | number | mm | Distance along v from the reference edge | **yes** | As `x` |
| `width` | number | mm | Size along u; a circle's diameter | **yes** | As `x` |
| `depth` | number | mm | Size along v | **yes** | As `x`. For a circle it is set to `width`. |
| `uFrom`, `vFrom` | `"min"`, `"max"` | – | The edge x (or z) is measured from. `"max"`: x is the gap between the far edge and the cutout, so the cutout keeps its place from that edge when the board changes size. Missing: from 0. | no | Dropped |
| `purpose` | string | – | What the cutout is for, in words ("Steckdose"), one line. Printed after the cutout in the cut list and in it on the DXF's TEXT layer (spec 07). An older build keeps it as an unknown field. | no | Control characters become a space, trimmed; empty or not a string: dropped (reported) |
| `roomElementId` | string | – | The room element it frees (`RoomElement.id`). The room check follows the opening along the part's thickness to the element and says whether it is clear, blocked by a part, or no longer behind it ([decision 0043](../decisions-log/0043-a-cutout-names-what-it-frees.md)). An id the room does not have is kept and reported by the check as missing. | no | Not a non-empty string: dropped (reported) |

Loading does not check where the cutout lies on the board. That is decided when it is used (`utils/geometry.ts` `cutoutProblems`): one off the face, one that would split the board, or one that overlaps another is not built; one reaching past the edge is cut back to it. Rectangles that share a stretch of edge are one shape ([decision 0132](../decisions-log/0132-cutouts-that-share-an-edge-are-one-shape.md), `cutoutLayout`): holes side by side one stepped pocket, a hole beside a notch part of that notch.

### Machining step

A groove, rebate, chamfer or round that does not go through ([decision 0032](../decisions-log/0032-machining-from-a-named-edge.md)). It runs along one face edge, named as for edge banding, and sits on one face of the part; it is measured from that edge, so it keeps its place from it when the board changes size.

| Field | Type | Unit | Meaning | Required | If missing or invalid |
|---|---|---|---|---|---|
| `id` | string | – | Step id | filled | New UUID |
| `kind` | `"groove"`, `"rebate"`, `"chamfer"`, `"round"` | – | What it is | **yes** | Entry dropped |
| `edge` | `"e1"`, `"e2"`, `"e3"`, `"e4"` | – | The face edge it runs along and is measured from | **yes** | Entry dropped |
| `face` | `"min"`, `"max"` | – | The face it is on: at the start of the thickness axis, or the far one (on a lying board `"min"` is the underside) | **yes** | Entry dropped |
| `offset` | number | mm | Groove: from the edge to its near flank | groove | Entry dropped unless 0 to 100,000 |
| `width` | number | mm | Groove, rebate: across the edge | groove, rebate | Entry dropped unless 0 < value ≤ 100,000 |
| `depth` | number | mm | Groove, rebate: into the face | groove, rebate | As `width` |
| `size` | number | mm | Chamfer: its leg (45°); round: its radius | chamfer, round | As `width` |
| `length` | number | mm | Groove: its length along the edge. Missing: through. | no | Entry dropped unless 0 < value ≤ 100,000 |
| `start`, `startFrom` | number, `"min"` / `"max"` | mm | A stopped groove's start, from the edge's start (`"max"`: from its end) | no | `start`: entry dropped unless 0 to 100,000; `startFrom`: dropped |

Loading does not check whether the step fits the board. Where it is used (`utils/machining.ts` `placeStep`), a step as deep as the board is thick or deeper, one past the face, or a chamfer or round larger than the board is not built, and one longer than its edge is built to the end of the edge; every output says so.

### End cut

An end of a part sawn at an angle ([decision 0379](../decisions-log/0379-a-part-states-the-ends-it-is-sawn-at-an-angle-on-in-its-own-terms-and-its-box-stays-the-stock-piece.md)), stated in the workpiece's own terms: moving or turning the part changes nothing of it. A cut only takes material away from the part's box, so the part's sizes stay the stock piece and its length is the length over the long points.

**The part's own frame.** `l` runs along the part's length, `w` along its width, `t` through its thickness, each from 0 at the start of that size's own axis to the size. The sizes' own axes are the part's x (`width`), y (`height`) and z (`depth`) before its `rotation`; an unrotated part has them along the room's. Which size is which follows the cut list (`utils/endCuts.ts` `partFrame`, from `utils/cuttingDims.ts` and `utils/boardFace.ts`): the thickness is the size `thicknessAxis` names, else the smallest (of equal smallest ones `height` before `depth` before `width`); of the other two the longer is the length and the shorter the width (at a tie the one that comes first of `width`, `height`, `depth` is the length; a banded edge counts less its band's thickness, as the cut list has it). A part whose sizes are changed so that these change places has its cuts read in the new frame.

| Field | Type | Unit | Meaning | Required | If missing or invalid |
|---|---|---|---|---|---|
| `end` | `"min"`, `"max"` | – | Which end: `"min"` at `l = 0`, `"max"` at `l = L`. One entry per end. | **yes** | Entry dropped; so is a second entry for the same end |
| `across` | `"width"`, `"thickness"` | – | The section size the saw line runs across. `"width"`: the cut plane is square to the face, the cut is seen at an angle on the face, its long and short point lie on the two edges (the cut list's width, not the field `width`). `"thickness"`: square to the edge, the points lie on the two faces. Below, `a` is that coordinate (`w` or `t`) and `S` its size. | **yes** | Entry dropped |
| `cuts` | array of `{ angle, long }` | – | One cut, or two that meet in a ridge. | **yes** | Entry dropped unless one or two entries, each with both fields |
| `cuts[].angle` | number | ° | The angle from the square end: 0 would be square. | **yes** | Entry dropped unless above 0 and at most 89 |
| `cuts[].long` | `"min"`, `"max"` | – | The side of `a` the cut's long point lies toward (`"min"`: `a = 0`, `"max"`: `a = S`). The cut sets the end back toward the other side. Of two cuts one has `"max"` and the other `"min"`. | **yes** | Entry dropped; two cuts toward the same side: entry dropped |
| `ridge` | number | mm | Two cuts: where their ridge lies, from the `"min"` side of `a`. Above 0 and below `S`. | with two cuts | Two cuts without a ridge above 0, or a ridge with one cut: entry dropped. A ridge at `S` or beyond does not fit: kept, said, the end not cut |

**Where a cut passes.** A cut keeps the full length at its long point, `a = p`, and sets the end back by `|a − p| · tan(angle)` on the side it covers: with `long: "max"` it covers `a ≤ p`, with `long: "min"` it covers `a ≥ p`.

- One cut: `p = S` for `long: "max"`, `p = 0` for `long: "min"`. Its short point lies `S · tan(angle)` back.
- Two cuts: `p = ridge` for both. The cut with `long: "max"` lies between the `"min"` side and the ridge, the one with `long: "min"` between the ridge and the `"max"` side.
- At end `"max"` the part is kept where `l ≤ L − setback(a)`, at end `"min"` where `l ≥ setback(a)`.

**What reads and what fits** ([decision 0381](../decisions-log/0381-an-end-cut-that-does-not-read-or-fit-is-refused-where-it-is-set-and-one-the-part-outgrew-is-kept-and-said.md)). An entry that does not read (the last column above) is refused where it is set — the store's `updateBoard`, so the window, `scripts/edit-project.mjs` and a proposal of the assistant, each with the rule in words — and dropped whole on loading. An entry that reads but does not fit the part is refused where it is set and kept on loading: a ridge at `S` or beyond leaves that end square; cuts of the two ends that meet (along one of the part's four long edges nothing would be left) leave both ends square. Every output says so and it is a finding. `"endCuts": null` through a script takes the field away.

**What follows it** ([decision 0380](../decisions-log/0380-what-follows-the-body-of-a-part-with-cut-ends-and-what-still-reads-its-box.md)): the 3D view in both looks, the plan set and the pictures, the collision check, the cut list and bar plan, the shop drawing and the DXF. The statics, the joints, the drillings, snapping and key dimensions read the part as its box.

**A worked example in numbers.** A batten 60 × 40 that is to run at 50° from the floor up into a corner: its head lies against a plumb face and under a level one, its foot stands on a level face.

- The part: `{ "width": L, "height": 60, "depth": 40, "rotation": { "x": 0, "y": 0, "z": 50 } }`. Its length is its `width` (the part's x), its width its `height` (60, the part's y), its thickness its `depth` (40). Turned +50° about z, its length points up to the right, (cos 50°, sin 50°, 0) = (0.6428, 0.7660, 0), and `w` grows up to the left, along (−0.7660, 0.6428, 0): the side `w = 0` is the lower right one.
- The head is end `"max"`, two cuts across the width with the ridge in the middle of it:
  `{ "end": "max", "across": "width", "cuts": [{ "angle": 50, "long": "max" }, { "angle": 40, "long": "min" }], "ridge": 30 }`
  - the first cut (50°, the angle of the turn, between `w = 0` and the ridge) is plumb, its face looks along +x; its edge at `w = 0` lies 30 · tan 50° = 35.75 back;
  - the second (40° = 90° − 50°, between the ridge and `w = 60`) is level, its face looks up; its edge at `w = 60` lies 30 · tan 40° = 25.17 back.
- The foot is end `"min"`, one level cut: `{ "end": "min", "across": "width", "cuts": [{ "angle": 40, "long": "max" }] }`. Its long point is the edge at `w = 60`, which stands on the level face; the edge at `w = 0` lies 60 · tan 40° = 50.35 back.
- The length over the points, for a rise `H` from the level face under the foot to the level face over the head: from the foot's long point (`l = 0`, `w = 60`) to the ridge (`l = L`, `w = ridge`) the part rises `L · sin 50° − (60 − ridge) · cos 50°`, so `L = (H + (60 − ridge) · cos 50°) / sin 50°`. For `H = 1000` and `ridge = 30`: `L = (1000 + 30 · 0.642788) / 0.766044 = 1330.58`. In general, for a part whose length rises at θ from the level and that leans across one size `W` only, with a level foot: `L = (H + (W − ridge) · cos θ) / sin θ`, the plumb cut is θ from the square end and the level cut 90° − θ.
- Where the box lies: the ridge is the point of the corner, `(xc, yc)`. The corner of the box at `l = 0`, `w = 0` is then `o = (xc, yc) − L · (0.6428, 0.7660) − ridge · (−0.7660, 0.6428)`, the middle of the box `c = o + L/2 · (0.6428, 0.7660) + 30 · (−0.7660, 0.6428)` (half the width across), and `position` (the min corner of the box as stored, before the rotation about its middle) `(c.x − L/2, c.y − 30, z)`.
- A part that leans the other way (turned −50°, or by 130°) has the sides swapped: `utils/endCuts.ts` `roomCut(part, end, "plumb" | "level")` gives the size across, the angle and the side for any rotation, and the card's buttons use it. `tests/unit/end-cuts.test.mjs` holds this example.

### Placed load

A load on the board's width × depth plane, from its min corner.

| Field | Type | Unit | Meaning | Required | If missing or invalid |
|---|---|---|---|---|---|
| `id` | string | – | Load id | filled | New UUID |
| `x` | number | mm | Along the width | **yes** | Entry dropped unless finite and within ±100,000 |
| `z` | number | mm | Along the depth | **yes** | As `x` |
| `kg` | number | kg | The load | **yes** | Entry dropped unless 0 to 1,000 |
| `w` | number | mm | Size along the width | **yes** | Entry dropped unless 0 < value ≤ 100,000 |
| `d` | number | mm | Size along the depth | **yes** | As `w` |

The patch must lie within the board's width × depth, with 0.5 mm tolerance. Otherwise the entry is dropped.

### Wall fixing

A fixing of the part to a wall: the only way a wall carries anything in the statics and the stability check (the room itself is never counted, [decision 0042](../decisions-log/0042-the-room-is-shown-and-checked-never-counted.md)).

| Field | Type | Unit | Meaning | Required | If missing or invalid |
|---|---|---|---|---|---|
| `id` | string | – | Fixing id | filled | New UUID |
| `kind` | `"hanger"`, `"anchor"`, `"antiTip"` | – | A cabinet hanger on a rail or hooks, screws with wall plugs (both carry the part's weight and hold it to the wall), or an anti-tip angle or strap (holds against tipping away from the wall, carries no weight) | **yes** | Entry dropped (reported) |
| `side` | `"back"`, `"front"`, `"left"`, `"right"` | – | The part's side toward the wall, in the room's axes: back is the smallest z (the wall behind), left the smallest x. Missing: back | no | Dropped (reported) |
| `wallId` | string | – | The room element (a wall) it goes into, to name it. The statics does not read it; the side says where the wall is. Missing: "the wall behind", not named | no | Dropped unless a non-empty string |
| `quantity` | integer | pieces | How many, 1 to 1,000 | filled | 1 unless a whole number from 1 to 1,000 (reported when the file had another value) |
| `capacityKg` | number | kg | What one piece holds, as the maker or a test states it: the load for a hanger or an anchor, the pull for an anti-tip fixing. Missing: not known, and the checks say so | no | Dropped unless above 0 and at most 1,000 (reported) |
| `heightMm` | number | mm | Its height above the part's bottom edge: the lever the stability check takes. Missing: the part's top | no | Dropped unless 0 to 100,000 (reported) |
| `note` | string | – | The fixing as bought or done, one line | no | Cleaned to one line; empty dropped |

Loading does not check that the part touches a wall, or that `wallId` names an element of the room.

### Installation requirements

What an appliance needs of the furniture around it (`Board.installation`, [decision 0137](../decisions-log/0137-an-appliance-states-its-installation.md)), entered from its manual; the app carries no maker's data. Sides are in the room's axes (`"+x"` right, `"-x"` left, `"+y"` above, `"-y"` below, `"+z"` front, `"-z"` behind), places from the min corner of the appliance's box. Read by `utils/installation.ts` `cleanInstallation`, checked by `installationCheck` against the parts that count.

| Field | Type | Unit | Meaning | If missing or invalid |
|---|---|---|---|---|
| `source` | string | – | Where the values come from (the manual, its page), one line | Cleaned to one line; empty dropped |
| `status` | `"estimated"` | – | How the requirements are known ([decision 0364](../decisions-log/0364-a-value-the-assistant-fills-in-is-estimated-until-a-person-confirms-it.md)): estimated while the assistant filled them in from a source and no person has confirmed them; the installation check then says so with every result. Missing: as a person entered or confirmed them | Any other value dropped; dropped too where no requirement is left |
| `niche` | `{ width?, height?, depth? }` of `{ min?, max? }` | mm | The clear niche: between the nearest parts beside, below and above it; its width across the appliance's front and its depth from the part behind it to the front faces of the parts beside it (`front`, or the assembly's; missing: width along x, depth along z from the part at −z, [decision 0222](../decisions-log/0222-a-niche-follows-the-appliances-front-and-its-sizes-are-key-dimensions.md)). Each size is also a key dimension the appliance states: listed after the project's own, never stored. Nothing below an appliance on the floor: from the floor level y = 0. A side without a part is "not known", never met | A limit that is not 0 to 100,000 dropped (reported) |
| `gaps` | array of `{ side, mm, note? }` | mm | A free gap it needs on a side (ventilation): to the nearest part there; nothing there is free in the model | An entry without a side or with no usable size dropped (reported) |
| `connections` | array of `{ name, x, y, z, width, height, depth }` | mm | A zone that must stay free of furniture (a socket, a water connection), from the appliance's min corner; a part with a cut-out over the zone frees it there; a part reaching into it is named | An entry without a usable box dropped (reported) |
| `fixings` | array of `{ side, note? }` | – | A side where it is fixed to the furniture: a part must touch it there (within 2 mm) | An entry without a side dropped (reported) |

### Value basis

Where a value comes from and how it is known (`Board.weightBasis`, `CustomHardwareItem.basis`; [decision 0364](../decisions-log/0364-a-value-the-assistant-fills-in-is-estimated-until-a-person-confirms-it.md)). A value the assistant fills in is estimated, in the one key for how a value is known ([decision 0218](../decisions-log/0218-how-a-value-is-known-has-one-key.md)), until a person confirms it in the window; the checks that use it say so (`utils/estimatedValues.ts`). An appliance's installation requirements carry the same mark as `installation.status`, with the installation's own `source` line.

| Field | Type | Meaning | If missing or invalid |
|---|---|---|---|
| `status` | `"estimated"` | Filled in by the assistant and confirmed by no person. Missing: as a person entered or confirmed it | Any other value dropped |
| `source` | string | Where the value comes from, one line: a page's title and address with the day it was read, a data sheet's name | Cleaned to one line; empty dropped |

A basis with neither is dropped. The store sets the mark with `markEstimated` and takes it off with `confirmEstimated`, which keeps the source line; confirming is a person's, in the window: `scripts/edit-project.mjs` and the assistant are refused it, and both may mark. A proposal of the assistant marks every such value it makes or changes by itself.

### Attached hardware

| Field | Type | Meaning | Required | If missing or invalid |
|---|---|---|---|---|
| `hardwareId` | string | A catalogue item (`data/hardware.ts`) or a `customHardware` id | **yes** | Entry dropped. Unknown ids are not checked. |
| `quantity` | number | Pieces, 0 to 1,000 | **yes** | Entry dropped |
| `edge` | `"e1"`, `"e2"`, `"e3"`, `"e4"` | The face edge the item sits at, named as for edge banding. For a hinge: the hinge side, the cups are drilled along it (`services/boring-calc.ts`). Missing: not given; the boring list puts the cups on the left and says so. An older build keeps the field and ignores it. | no | Dropped (reported) |

## Joint

| Field | Type | Unit | Meaning | Required | If missing or invalid |
|---|---|---|---|---|---|
| `id` | string | – | Joint id, unique in the whole project | filled | New UUID, unless a non-empty string; an id already used by an earlier joint also gets a new one (reported) |
| `type` | `"butt"`, `"miter"`, `"dado"`, `"rabbet"`, `"dowel"`, `"biscuit"`, `"screw"`, `"pocket_screw"`, `"dovetail"`, `"lap"`, `"glued"`, `"bed"` (elastic bed), `"loose"` (laid in loose) | – | Kind of joint. `"bed"` and `"loose"` only press ([decision 0021](../decisions-log/0021-press-only-joints.md)); a build before them reads them as `"butt"` and reports the change. | filled | `"butt"` |
| `boardA`, `boardB` | string | – | The two boards, by id, in any assembly | **yes** | Joint dropped when either names no board in the project |
| `position` | `{x, y, z}` | mm | Where the joint is. The app puts it at the middle of the region where the boards touch (`utils/geometry.ts` `computeJointPosition`). | **yes** | Joint dropped unless all three are finite. No range check. |
| `fasteners` | array of Fastener | – | Screws, dowels and so on | filled | `[]`; bad entries dropped |
| `note` | string | – | Workshop note | no | Dropped unless a string |
| `fastenFrom` | `"a"`, `"b"` | – | The board its fasteners are driven in from, `boardA` or `boardB` (spec 05). Missing: told from the boards, the one that touches with its face; face to face a driven fastener is then not drilled ([decision 0030](../decisions-log/0030-every-drilling-from-one-list.md)). An older build keeps the field unread. | no | Dropped (reported) |
| `translations` | Translations | – | Its `note` in the other language. See [Translations](#translations) | no | See [Translations](#translations) |

A joint is stored in one assembly's `joints`, but it belongs to its two boards. It counts when both boards count, wherever it is stored (`utils/activeParts.ts` `activeJoints`).

### Fastener

| Field | Type | Unit | Meaning | Required | If missing or invalid |
|---|---|---|---|---|---|
| `id` | string | – | Fastener id | filled | New UUID |
| `type` | `"wood_screw"`, `"confirmat"`, `"dowel_pin"`, `"biscuit"`, `"pocket_screw"`, `"angle_bracket"`, `"joist_hanger"`, `"nail"`, `"flat_connector"`, `"cam_lock"` | – | Kind. What each needs drilled: `data/fasteners.ts`. For a `"cam_lock"`, `diameter` is the housing's and `length` its distance from the edge; for brackets and plates, width and leg length. A build before `"flat_connector"` and `"cam_lock"` drops such a fastener and its load report says so. | **yes** | Entry dropped |
| `diameter` | number | mm | Diameter | **yes** | Entry dropped unless finite and within ±100,000. Zero and negative values pass. |
| `length` | number | mm | Length | **yes** | As `diameter` |
| `quantity` | number | – | Pieces, 0 to 1,000. Need not be whole. | **yes** | Entry dropped |
| `headType` | `"countersunk"`, `"pan"`, `"hex"` | – | Head | filled | `"countersunk"` |
| `material` | `"steel"`, `"stainless"`, `"brass"`, `"aluminium"` | – | Material, printed in the fastener list and the order list. `"aluminium"` (rivets, aluminium screws) came later: an older build reads it as `"steel"` and its load report says so. | filled | `"steel"` |
| `positions` | array of numbers | mm | Where each piece sits along the joint, as distances from the end of the contact `positionsFrom` names (spec 05; `utils/drillings.ts` `fastenerPlaces`). Given, the pieces are these and `quantity` is their number; the drilling list, the DXF, the 3D bodies and the reach check use them. Missing: `quantity` pieces spread evenly between the end distances. An older build keeps the field unread and spreads evenly ([decision 0101](../decisions-log/0101-fastener-places-stated-per-joint.md)). | no | Entries that are not numbers from 0 to 100,000 dropped, at most 100 kept; none left: dropped; `quantity` set to their number (each reported) |
| `positionsFrom` | `"min"`, `"max"` | – | The end of the contact the positions are measured from: `"min"` its start in the room (left, bottom, back), `"max"` its far end (right, top, front) | no | Missing: `"min"`; anything else, or without `positions`: dropped (reported) |
| `positionsAcross` | array of numbers | mm | Where the pieces sit across the joint ([decision 0468](../decisions-log/0468-fasteners-of-two-joints-that-meet-in-the-wood-are-said-and-a-fastener-may-state-its-place-across-the-joint.md); `utils/drillings.ts` `acrossAt`): from the start of the contact across its line (left, bottom, back); of a fastener fixed into each part (`fastenFrom` `"each"`) from the corner or the seam along the leg. One number for every piece, or one per piece in the order of `positions` (without them: in the order of the even spread). The drilling list, the DXF, the 3D view, the reach check and the check of crossing fasteners read it. Missing: in the middle. An older build keeps the field unread and sets the pieces in the middle. | no | Not one number and not as many as pieces, an entry that is not a number from 0 to 100,000, or on a bracket or plate: the whole list dropped (reported). A list per piece goes too when an entry of `positions` was dropped |
| `fastenFrom` | `"a"`, `"b"`, `"each"` | – | How this screw or nail is driven ([decision 0130](../decisions-log/0130-a-bracket-screw-goes-into-one-part.md)): `"a"`/`"b"` through that board first into the other, before the joint's `fastenFrom`; `"each"` fixed into each part on its own from outside the joint — an angle bracket's or a plate's own screws: half of the pieces into each part (stated `positions` alternately A, B), on the bracket's leg, a pilot hole as long as the screw that must not come out of the part's other face; never a through-screw, so never "too short". The drilling list, the DXF and the reach check (from inside the corner) read it. Missing: as the joint says, as before. An older build keeps the field unread and drills the pieces as through-screws. | no | Dropped (reported) |
| `intoA` | whole number | pieces | Of a fastener fixed into each part (`fastenFrom` `"each"`): how many of its pieces go into `boardA`; the rest go into `boardB` ([decision 0200](../decisions-log/0200-a-bracket-states-its-split-and-reaches-over-a-gap.md)). Of stated `positions` the first `intoA` are part A's. Screws of two sizes for the two legs are two rows, each with all its pieces in one part (0, or the quantity). Missing: half into each part, as before. An older build keeps the field unread and splits half and half. | no | Not a whole number from 0 to `quantity`, or on a fastener that is not fixed into each part: dropped (reported) |
| `seat` | `"+x"`, `"-x"`, `"+y"`, `"-y"`, `"+z"`, `"-z"` | – | Of a fastener with a body (`"angle_bracket"`, `"joist_hanger"`, `"flat_connector"`): the side of the joint it sits on, as a direction of the room ([decision 0376](../decisions-log/0376-an-angle-sits-in-an-inner-corner-read-from-the-parts-boxes-and-its-joint-may-state-the-side.md); `utils/fastenerSeat.ts` `jointSeat`). An angle sits in the inner corner on that side of the part that meets with its end or edge: one leg on that part's face looking that way (`"-y"`: under it), the other on the face of the part that reaches past it there. A flat connector lies across the seam on the two parts' faces looking that way. The drilling list (the bracket's own screws), the 3D body and the reach check follow it. A side that names no inner corner as the parts lie, or that lies across the joint, is not followed, and the check of the body says so. Missing: the app chooses — an angle the corner it took before, or the next one that no other part is in and that it fits; a plate as before. An older build keeps the field unread and places the body by its own rule. | no | Not one of the six, or on a fastener without a body: dropped (reported) |

## Stock form

How a material is bought (`Project.materialStock`, [decision 0134](../decisions-log/0134-each-material-says-how-it-is-bought.md)); read by `utils/stockForms.ts` `cleanMaterialStock`, applied by `partSupply`: a part goes on bars when its material comes as bars and the part is up to 100 mm wide (solid wood also at least 20 mm thick, as before) or the material has no sheets; from sheets when it comes as sheets; else by the piece, by the m², or cut by the supplier.

| Field | Type | Unit | Meaning | Required | If missing or invalid |
|---|---|---|---|---|---|
| `kind` | `"sheet"`, `"bar"`, `"piece"`, `"area"`, `"supplierCut"` | – | Sheets (nested at their size), bars (planned at their length), by the piece (counted per finished size), by the m² (summed, priced per m²), cut by the supplier (a cut order with finished sizes) | **yes** | Entry dropped (reported) |
| `lengthMm` | number | mm | A sheet's size along its grain (sheet X), a bar's length. Missing: the sheet layout's or the bar plan's | no | Dropped (reported) unless above 0 and at most 100,000; on another kind dropped |
| `widthMm` | number | mm | A sheet's size across the grain. Missing: the sheet layout's | no | As `lengthMm`; only on a sheet |
| `allowanceMm` | number | mm | A bar's planing allowance on the section: it is bought rough, this much wider and thicker than the finished part ([decision 0202](../decisions-log/0202-bars-bought-rough-and-a-list-that-names-its-model.md)). The order list orders the raw section and names the finished one. Missing: bought at the finished section. An older build keeps the field unread | no | Dropped (reported) unless above 0 and at most 100; only on a bar or a sheet. On a sheet it is the allowance on the thickness: a glued sheet planed to thickness, ordered at the raw thickness ([decision 0205](../decisions-log/0205-a-glued-sheet-is-planed-to-thickness-and-its-parts-cut-out-oversize.md)) |
| `lengthAllowanceMm` | number | mm | A bar's allowance in length per piece: each piece takes this much more of its bar in the bar plan. Missing: none | no | Dropped (reported) unless above 0 and at most 1000; only on a bar or a sheet. On a sheet each part is cut out this much longer and wider, and the sheet layout lays the rough parts out ([decision 0205](../decisions-log/0205-a-glued-sheet-is-planed-to-thickness-and-its-parts-cut-out-oversize.md)) |
| `supplier` | string | – | Who sells or cuts it, one line; the cut order groups by it | no | Cleaned to one line; empty dropped |
| `oneOff` | `true` | – | The material cannot be bought again in this form ([decision 0204](../decisions-log/0204-an-order-line-says-whether-it-is-ready-and-a-one-off-says-so.md)): its order line, its sheets in the layout and its bars in the bar plan say so. An older build keeps the field unread | no | Anything but `true`: dropped (reported) |

## Stock on hand

A quantity of a material that lies in the workshop (`Project.stockOnHand`, [decision 0203](../decisions-log/0203-stock-on-hand-is-a-quantity-set-against-the-need.md)); read by `utils/stockForms.ts` `cleanStockOnHand`, set against the need by `utils/orderList.ts`. The parts marked as from stock on hand (`Board.origin`) take from it first; what is left is set against the bought line of the same material and thickness. Unknown fields stay.

| Field | Type | Unit | Meaning | Required | If missing or invalid |
|---|---|---|---|---|---|
| `kind` | `"sheet"`, `"bar"`, `"area"` | – | What the quantity counts: whole sheets, whole bars, or m² | **yes** | Entry dropped (reported) |
| `materialId` | string | – | The material, catalogue or project | **yes** | Entry dropped (reported) |
| `thicknessMm` | number | mm | The finished thickness of the parts it is for, as the sheet layout and the bar plan group them | **yes** | Entry dropped (reported) unless above 0 and at most 100,000 |
| `widthMm` | number | mm | A bar: the finished width of its section | bars | A bar without it: entry dropped (reported); on another kind dropped |
| `qty` | number | sheets, bars or m² | How many are on hand: whole for sheets and bars | **yes** | Entry dropped (reported) unless above 0 and at most 100,000, and whole for sheets and bars |

## Material grade

The grade of a solid wood (`Project.materialGrades`, by material id, [decision 0154](../decisions-log/0154-a-material-grade-names-its-class-and-source-unknown-is-not-checked.md)); read by `utils/materialGrades.ts` `cleanMaterialGrades`, applied by `gradedMaterial` for the statics (`utils/activeParts.ts` `staticInputs`). A grade on a material that is not solid wood is kept but not applied.

| Field | Type | Unit | Meaning | Required | If missing or invalid |
|---|---|---|---|---|---|
| `strengthClass` | `"C14"` … `"C40"`, `"D18"` … `"D70"`, `"unknown"` | – | A timber strength class of EN 338:2009 (`data/materials.ts` `STRENGTH_CLASSES`): the statics takes its f_m,k, f_c,0,k, E_0,mean and ρ_mean. `"unknown"`: old or ungraded stock, no bending strength, so its parts are not checked | **yes** | The grade is dropped (reported) |
| `source` | string | – | Who graded it and how ("Händler, visuell"), one line | no | Cleaned to one line; empty dropped |

## Consumables

How the order list estimates the consumables (`Project.consumables`, [decision 0155](../decisions-log/0155-consumables-are-estimated-from-the-model-said-as-guide-values.md)); read by `utils/consumables.ts` `cleanConsumables`. Each value is optional: a missing one takes the guide value (`CONSUMABLE_GUIDE`), which the list says. Unknown fields stay.

| Field | Type | Unit | Meaning | Guide value | If invalid |
|---|---|---|---|---|---|
| `glueKgPerSqm` | number | kg/m² | Glue per m² of glued contact | 0.15 | Dropped unless 0.001 to 10 |
| `finishLPerSqm` | number | l/m² | Oil, wax, lacquer, paint or sealer per m² and coat; also edge sealant | 0.05 | Dropped unless 0.001 to 10 |
| `finishCoats` | integer | – | Coats of a finish | 2 | Dropped unless 1 to 20; rounded |
| `beadMlPerM` | number | ml/m | A bead of silicone along an elastic bed, per m (cartridges of 310 ml) | 20 | Dropped unless 0.1 to 1,000 |
| `piecesPerBox` | integer | – | Screws and nails per box | 200 | Dropped unless 1 to 100,000; rounded |

## Workshop settings

The sheet layout's and the bar plan's settings for every output (`Project.workshopSettings`, [decision 0265](../decisions-log/0265-one-set-of-workshop-settings-kept-in-the-project.md)); read by `utils/workshopSettings.ts` `cleanWorkshopSettings`, edited where each half is read: the sheet in the sheet layout, the bars in the bar plan ([decision 0383](../decisions-log/0383-the-bar-plan-is-a-workshop-output-of-its-own-with-its-bars-edited-in-it.md)). Each value is optional: a missing one takes the start value (`WORKSHOP_DEFAULTS`); the app writes only what differs from it. A material's own sheet size or bar length (`Project.materialStock`) still comes first. Unknown fields stay.

| Field | Type | Unit | Meaning | Start value | If invalid |
|---|---|---|---|---|---|
| `sheetWidthMm` | number | mm | The sheet's first side, the one the grain runs along by default | 2800 | Dropped unless above 0 up to 10,000 |
| `sheetHeightMm` | number | mm | The sheet's second side | 2070 | Dropped unless above 0 up to 10,000 |
| `sheetKerfMm` | number | mm | The saw cut between two parts on a sheet | 3 | Dropped unless 0 to 20 |
| `allowRotation` | boolean | – | Parts may be turned by 90°, but for those whose grain the structural check relies on | false | Dropped unless true or false |
| `sheetGrain` | `"width"`, `"height"` | – | Which sheet side carries the sheet's grain | `"width"` | Dropped unless one of them |
| `barStockMm` | number | mm | The length of one stock bar | 4000 | Dropped unless above 0 up to 20,000 |
| `barKerfMm` | number | mm | The saw cut between two pieces on a bar | 5 | Dropped unless 0 to 20 |
| `barTrimMm` | number | mm | Cut off at each end of a bar before use | 10 | Dropped unless 0 to 500 |

## Compensation

A part that takes up a tolerance (`Board.compensation`, [decision 0153](../decisions-log/0153-compensation-is-stated-on-the-part-that-takes-it-up.md)); read by `utils/compensation.ts` `cleanCompensation`. Unknown fields stay.

| Field | Type | Unit | Meaning | Required | If missing or invalid |
|---|---|---|---|---|---|
| `kind` | `"shim"`, `"foot"`, `"strip"`, `"other"` | – | A shim or packer, an adjustable foot, a levelling strip, another compensating part | **yes** | The compensation is dropped (reported) |
| `axis` | `"x"`, `"y"`, `"z"` | – | The room axis it takes up a deviation along (a foot: `"y"`) | **yes** | As `kind` |
| `minusMm`, `plusMm` | number | mm | How much less and more it can give than its size in the model, 0 to 1,000; at least one above 0 | one of them | A value out of range dropped; none above 0 left: the compensation is dropped (reported) |
| `note` | string | – | What is meant ("Stellfuß 100–125 mm"), one line | no | Cleaned to one line; empty dropped |

## Custom material

| Field | Type | Unit | Meaning | Required | If missing or invalid |
|---|---|---|---|---|---|
| `id` | string | – | Material id, used in `Board.materialId` | **yes** | Entry dropped unless a string |
| `name` | string | – | German name. With `nameEn` one text in two languages (`utils/texts.ts` `TEXT_PAIRS`, [decision 0418](../decisions-log/0418-a-text-keeps-its-own-language-in-its-field-and-its-translation-stands-beside-it-in-the-object-that-holds-it.md)); a material holds no `translations` | filled | The id |
| `nameEn` | string | – | English name; the same as `name`: it reads the same in both languages | filled | `name` |
| `category` | `"solid_wood"`, `"panel"`, `"stone"`, `"glass"`, `"metal"` | – | Category | filled | `"panel"` |
| `density` | number | kg/m³ | Density | filled | 0 ("not given") unless > 0: parts of the material are not checked ([decision 0024](../decisions-log/0024-unknown-is-not-checked.md)). Builds before it filled in 750. |
| `eModul` | number | N/mm² | Modulus of elasticity | filled | 0 ("not given") unless > 0; before: 10,000 |
| `bendingStrength` | number | N/mm² | Bending strength | filled | 0 ("not given") unless > 0; before: 80 |
| `compressiveStrength` | number | N/mm² | Compressive strength | no | Dropped unless > 0 |
| `eModulAcross` | number | N/mm² | Modulus of elasticity across the grain (across the face grain of a plywood, along the minor axis of an OSB); `eModul` is the one along it. Missing: solid wood E/30, any other category the same in every direction, as before ([decision 0060](../decisions-log/0060-values-along-and-across-the-grain.md)). With a value that differs from `eModul` the check uses each part's grain direction. An older build keeps it and ignores it. | no | Dropped (reported) unless > 0 |
| `bendingStrengthAcross` | number | N/mm² | Bending strength across the grain. Missing: solid wood f/60, any other category the same in every direction. As `eModulAcross`. | no | Dropped (reported) unless > 0 |
| `kmod` | number | – | Strength factor under permanent load. Missing: by category (`data/materials.ts`). | no | Dropped (reported) unless 0 < k_mod ≤ 1 |
| `kdef` | number | – | Creep factor. Missing: by category. | no | Dropped (reported) unless 0 ≤ k_def ≤ 10 |
| `defaultThickness` | array of numbers | mm | Thicknesses offered | filled | Values outside 0 < v ≤ 100,000 dropped; none left gives `[18]` |
| `color` | string | – | Hex colour | filled | `"#C8A882"` |
| `grain` | boolean | – | Has a grain (the 3D arrow, the properties card). The structural check does not read it: it uses a part's direction when the material is solid wood or gives values across that differ (`data/materials.ts` `grainDependent`). | filled | `false` unless exactly `true` |
| `look` | string | – | The look the realistic view draws the material with, by its name in `utils/realisticLooks.ts` `LOOKS` (`"oak"`, `"marble"`, `"steel"` …; [decision 0371](../decisions-log/0371-every-material-has-a-look-in-one-table-and-a-material-may-name-one.md)). Missing: the look of its category (a panel by whether it has a grain). A name this build does not know is kept as written and has no look: the material is drawn in neutral grey and named in the view. Read by the realistic look only, by no list, check or output. An older build keeps it as an unknown field. | no | Dropped (reported) unless a non-empty line of at most 40 characters; surrounding spaces removed |

## Custom hardware

| Field | Type | Unit | Meaning | Required | If missing or invalid |
|---|---|---|---|---|---|
| `id` | string | – | Hardware id, used in `AttachedHardware.hardwareId` | **yes** | Entry dropped unless a string |
| `name` | string | – | German name. With `nameEn` one text in two languages, as a material's | filled | The id |
| `nameEn` | string | – | English name | filled | `name` |
| `category` | string | – | The app knows `hinges`, `slides`, `shelfPins`, `handles`, `camLocks` (`data/hardware.ts`), but any non-empty string loads | filled | `"hinges"` |
| `drillingDiameter` | number | mm | Bore diameter | no | Dropped unless 0 < value ≤ 100,000 |
| `unitPrice` | number | per piece | Price. 0 is read as no price: a missing price loads as 0, so the two cannot be told apart, and the cost list says "no price" and that its total is incomplete ([decision 0272](../decisions-log/0272-a-sum-with-a-missing-price-says-it-is-incomplete.md)) | filled | 0, unless finite and ≥ 0 |
| `manufacturer` | string | – | Maker, one line | no | Cleaned to one line; dropped when empty or not a string |
| `bridgesMm` | `[from, to]` | mm | The gap this hardware bridges between its board and the next (a drawer runner: 12.5 to 13). Only such a range lets the statics count a support or joint across air. | no | Two finite numbers, sorted, 0 ≤ from ≤ to ≤ 100 (`data/hardware.ts` `cleanBridgesMm`); otherwise dropped |
| `articleNo` | string | – | The maker's article (order) number. The order list groups by it. | no | Cleaned to one line; dropped when empty or not a string (reported) |
| `nominalLengthMm` | number | mm | Nominal length, a runner's NL (the length class it is sold in). The drawer calculator takes the box length from it, the pulled-out check its travel. | no | Dropped (reported) unless 0 < value ≤ 10,000 |
| `loadCapacityKg` | number | kg | What one piece carries, as the maker states it. Shown in the catalogue; the statics does not read it (it compares only catalogue shelf pins). | no | Dropped (reported) unless 0 < value ≤ 10,000 |
| `basis` | `{ status?, source? }` | – | Where the item's data come from and how they are known ([value basis](#value-basis)): `status: "estimated"` while the assistant filled them in and no person has confirmed them. Missing: as a person entered them. | no | See [value basis](#value-basis) |
| `accessories` | array of Accessory | – | What is bought with the item (couplings, a synchronisation rod). See [Accessory](#accessory). | no | Not an array: dropped. Bad entries dropped (reported); at most 50 kept |
| `drawerBox` | DrawerBoxRules | – | A runner's rules for the drawer box. See [Drawer box rules](#drawer-box-rules). | no | Not an object: dropped. Bad values inside dropped (reported) |
| `translations` | Translations | – | Its accessories' names by their place (`accessories[0].name`) and where its data come from (`basis.source`, a citation) in the other language. See [Translations](#translations) | no | See [Translations](#translations) |

For a catalogue item, the range comes from `Project.hardwareBridges[id]`, else from the catalogue itself (`data/hardware.ts` `bridgesOf`). The built-in items carry no article number, no accessories and no box rules; the built-in runners give their nominal length ([decision 0050](../decisions-log/0050-runner-data-lives-on-the-hardware-item.md)).

The last five fields came with spec [04](../specs/04-drawer-runners.md). All five are cleaned by one rule, on loading and in the store (`utils/validateProject.ts` `cleanHardwareData`). A build before them keeps them as unknown fields, writes them back unchanged and lists them once in the load report.

The `category` decides what the app does with an item. A value the app does not know is kept as it is and shown as "other" in the catalogue (`data/hardware.ts` `isKnownCategory`); such an item is counted in cost and order list, but gives no bores and no box rules.

### Accessory

| Field | Type | Unit | Meaning | Required | If missing or invalid |
|---|---|---|---|---|---|
| `name` | string | – | What it is, one line | filled | Cleaned to one line; empty: the article number; neither: the entry is dropped |
| `articleNo` | string | – | The maker's article number | no | Cleaned to one line; dropped when empty |
| `quantity` | number | – | Pieces per piece of the item as it is counted on the part (`AttachedHardware.quantity`). A share is allowed (0.5 rods per runner); the order list rounds the sum up. | **yes** | Entry dropped unless 0 < value ≤ 1,000 |
| `unitPrice` | number | per piece | Price | no | Dropped unless finite and ≥ 0: "no price" in the order list |

An accessory has no id. In the load report, entries of the list pair up by their name.

### Drawer box rules

Every value is optional and in mm. A missing one is not given: the calculator says what it could not work out, and never fills in a value (`utils/drawerBox.ts` `planDrawerBox`).

| Field | Meaning | If invalid |
|---|---|---|
| `sideDeductionMm` | Taken off the clear opening width on each side: box outer width = opening − 2 × this | Dropped unless 0 to 100 |
| `lengthDeductionMm` | Taken off the nominal length: box length = NL − this. Missing: the box is as long as NL. | Dropped unless 0 to 500 |
| `heightDeductionMm` | Taken off the clear opening height: the highest box side that fits | Dropped unless 0 to 500 |
| `bottomRaiseMm` | The bottom sits this far above the lower edge of the sides (room for an under-mount runner) | Dropped unless 0 to 200 |
| `sideThicknessMm` | The side thickness the runner is made for | Dropped unless above 0 and at most 100 |
| `pushGapMm` | Free space behind the front that push-to-open needs; the pulled-out check pushes the drawer in by this | Dropped unless 0 to 50 |

## Assembly step

| Field | Type | Meaning | Required | If missing or invalid |
|---|---|---|---|---|
| `id` | string | Step id | filled | New UUID; a repeated id also gets a new one |
| `title` | string | Title, one line | filled | `Schritt <n>`, where n is the step's place in the file's list (with `textLanguage` stated: `Step <n>` in English, the other beside it) |
| `note` | string | Note | no | Dropped unless a non-empty string |
| `boardIds` | array of strings | The boards installed in this step, in order | filled | `[]`. Non-strings and unknown board ids are dropped. A board listed in two steps stays only in the first. |
| `view` | object | The step's own picture view in the printed instruction and the workshop binder ([decision 0184](../decisions-log/0184-a-step-may-choose-its-picture-view.md), `utils/stepView.ts`): `from` {x, y, z}, the direction from the model towards the camera in the room's axes (its length does not matter), and `frame`, `model` (the whole model, also when missing) or `step` (the parts installed up to and with the step). Missing: the fixed view, from the front right, a little from above. An older build keeps it unread and draws the fixed view. | no | Dropped (reported) when `from` is missing, not three finite numbers up to 1000, or zero; a `frame` it does not know is dropped |
| `bench` | boolean | `true`: the step is built on the bench ([decision 0457](../decisions-log/0457-a-step-may-be-built-on-the-bench-and-goes-in-as-one-piece.md), `utils/stepPieces.ts`): its parts that are joined to each other in it are put together first and go in as one piece. With no part in `boardIds` it is the step where the glued pieces of the later steps are made ([decision 0466](../decisions-log/0466-a-bench-step-without-a-part-is-where-the-glued-pieces-are-made.md)), their glued joints with them ([decision 0472](../decisions-log/0472-what-is-bought-as-one-piece-is-one-line-and-a-step-says-only-what-holds-for-it.md)). Missing: the parts go in one by one. An older build keeps it unread. | no | Dropped (reported) unless `true` |
| `translations` | Translations | Its `title` and `note` in the other language. See [Translations](#translations) | no | See [Translations](#translations) |

Steps are in order. Fasteners are not stored with a step. A joint belongs to the step in which the second of its two boards is installed (`utils/assemblySteps.ts`). A board in no step is not planned yet.

## Room

The room the furniture stands in, as reference geometry (spec [07](../specs/07-room-reference.md)): walls, the floor, skirting, sockets, switches, valves, pipes and openings. It is shown in every view and checked against the parts that count, but it is never a part: no list, total, sheet layout, boring list, drawing, statics, weight or assembly step reads it ([decision 0042](../decisions-log/0042-the-room-is-shown-and-checked-never-counted.md)). Read by `utils/roomModel.ts` `validateRoom`; checked by `utils/roomChecks.ts`. A script writes it through `scripts/edit-project.mjs` (`setRoom`, `setRoomElement`, `removeRoomElement`); the window edits it through the same actions, in the room list, and reads a description by the same rule (`utils/roomImport.ts`, [decision 0083](../decisions-log/0083-the-room-is-edited-in-the-window.md)).

| Field | Type | Meaning | Required | If missing or invalid |
|---|---|---|---|---|
| `elements` | array of RoomElement | The pieces of the room | filled | Not an array: `[]`. Entries that are not objects dropped (reported) |

### Room element

A box along the project's axes, placed like an unrotated board ([decision 0040](../decisions-log/0040-room-axes-and-the-finished-surface.md)): x from left to right, y up from the floor, z from the back wall to the front. Two walls meeting in an inside corner: the back wall's finished surface at z = 0 (facing `+z`), the left wall's at x = 0 (facing `+x`), the floor's at y = 0.

| Field | Type | Unit | Meaning | Required | If missing or invalid |
|---|---|---|---|---|---|
| `id` | string | – | Element id, unique in the room; a cutout names it in `roomElementId` | filled | New UUID (reported as added, so the file keeps it); an id used twice gets a new one, the first keeps it (reported) |
| `kind` | `"wall"`, `"floor"`, `"skirting"`, `"socket"`, `"switch"`, `"valve"`, `"pipe"`, `"box"`, `"opening"` | – | What it is. A wall is a finished surface (also a ceiling); an opening (window, door, hatch) has no body and frees the wall or floor it is in; everything else is solid for the check | filled | `"box"` (reported), so it is still checked as solid |
| `name` | string | – | Its name, one line; findings name it | filled | Cleaned like a part name; empty becomes `Raumelement` (with `textLanguage` stated: `Room element` in English, the other beside it) |
| `position` | `{x, y, z}` of RoomValue | mm | The min corner of its box, or the side each value says (`at`) | filled | Each coordinate missing or unusable: open |
| `width`, `height`, `depth` | RoomValue | mm | Size along x, y, z: above 0, up to 100,000 | filled | Missing or unusable: open |
| `facing` | `"+x"`, `"-x"`, `"+y"`, `"-y"`, `"+z"`, `"-z"` | – | The side of its box that faces the room: a wall's finished surface, where gaps are measured from; the side a socket stands out to and its keep-free zone lies. Missing: not said (a floor faces up); a wall without it has no gap (unknown) | no | Dropped (reported) |
| `tolerance` | number | mm | How far the real surfaces may lie from the stated ones, ±. A part that hits the element only within it is reported as "within the tolerance" ([decision 0041](../decisions-log/0041-room-values-open-and-within-tolerance.md)). Missing: exact | no | Dropped (reported) unless 0 to 1,000 |
| `toleranceSides` | object side → number | mm | The tolerance of single sides of its box, ± by the side it moves (`"+x"` … `"-z"`): a junction box exact in how far it stands out (`"+z": 1`) but ±10 along the wall. A side named here takes it, the others `tolerance`; a finding is judged on the side the part is on and names that tolerance ([decision 0133](../decisions-log/0133-room-tolerance-per-side-and-zones-of-several-boxes.md)). The keep-free zones move with it. Missing: `tolerance` on every side, as before. An older build keeps it unread. | no | Entries whose key is no side or whose value is not 0 to 1,000 dropped (reported); none left: dropped |
| `keepFree` | `{ depth, margin? }` of RoomValue | mm | Space that must stay free in front of it (on its facing side): `depth` out from its face, `margin` round it (missing: none). 0 or more | no | Not an object: dropped (reported); `depth` missing: open |
| `keepFreeZones` | array of `{ name?, depth, margin?, sides? }` | mm | Further zones to keep free, each checked like `keepFree` and named in its findings ("Steckdose · Kabel"): room for the plug and a strip for the cable are two. `depth` out from the facing side; across, the element's extent moved out on each side by `sides` (side → RoomValue, within ±100,000; below 0 it stays inside the element's extent, `"-y": 300` reaches 300 mm down), a side not named by `margin`, else 0 ([decision 0133](../decisions-log/0133-room-tolerance-per-side-and-zones-of-several-boxes.md)). An open value makes the zone's check unknown, named by its path (`keepFreeZones[0].sides.-y`). Missing: none. An older build keeps it unread and checks only `keepFree`. | no | Not an array: dropped (reported); entries that are not objects dropped (reported); a `sides` key that is no side dropped (reported); `name` cleaned to one line |
| `note` | string | – | A note | no | Dropped unless a string |
| `translations` | Translations | – | Its texts in the other language: `name`, `note`, a zone's name by its place (`keepFreeZones[0].name`), and the `source` and `reason` of each room value and of each record of its history (`position.x.source`, `width.history[2].reason`, `keepFreeZones[0].sides.-y.source`). See [Translations](#translations) | no | See [Translations](#translations) |

### Room value

Every number of the room says how it is known. An open value has no number, never 0; a check that needs it answers "unknown" ([decision 0041](../decisions-log/0041-room-values-open-and-within-tolerance.md)).

| Field | Type | Meaning | Required | If missing or invalid |
|---|---|---|---|---|
| `value` | number | mm. Present exactly when the status is not open | yes, unless open | Unusable (out of range, not finite): the value becomes open, the number is dropped (reported) |
| `status` | `"measured"`, `"photo"`, `"estimated"`, `"computed"`, `"assumed"`, `"open"` | How it is known | **yes** | Missing or unknown: open, the number dropped (reported) — a number without its status is not used |
| `source` | string | Where it comes from (a measuring sheet, a photo), one line | no | Cleaned to one line; empty dropped |
| `at` | `"min"`, `"middle"`, `"max"` | A position only: which side of the element the number gives (a socket's height to its middle: `"middle"`; the top of a skirting: `"max"`). Missing: `"min"`, the corner | no | Dropped (reported); on a size too |
| `life` | `"valid"`, `"toCheck"`, `"superseded"` | Where it stands, apart from how it is known. A superseded value is kept but used as open. Missing: valid | no | Dropped (reported) |
| `reason` | string | Why it replaced the value before it, one line | no | Cleaned to one line; empty dropped |
| `history` | array of earlier values | The values it replaced, oldest first, each with the fields above except `history`. Kept, never used. The store adds the replaced value when a script changes a value without giving a history of its own (`utils/roomModel.ts` `withHistory`) | no | Entries read by the same rules; entries that are not objects dropped |

A short room: the back wall measured, a socket whose depth is not known yet.

```json
"room": {
  "elements": [
    { "id": "wall-back", "kind": "wall", "name": "Wand hinten", "facing": "+z", "tolerance": 3,
      "position": { "x": { "value": -100, "status": "measured" }, "y": { "value": 0, "status": "measured" }, "z": { "value": -100, "status": "measured" } },
      "width": { "value": 3200, "status": "measured" }, "height": { "value": 2500, "status": "estimated" }, "depth": { "value": 100, "status": "assumed" } },
    { "id": "socket", "kind": "socket", "name": "Steckdose", "facing": "+z",
      "position": { "x": { "value": 400, "status": "photo", "source": "Foto 1" }, "y": { "value": 340, "status": "measured", "at": "middle" }, "z": { "value": 0, "status": "measured" } },
      "width": { "value": 80, "status": "measured" }, "height": { "value": 80, "status": "measured" }, "depth": { "status": "open" },
      "keepFree": { "depth": { "value": 60, "status": "estimated" } } }
  ]
}
```

## Key dimension

Besides the stored ones, the app lists one key dimension per niche size of every appliance that counts (`Board.installation.niche`, [decision 0222](../decisions-log/0222-a-niche-follows-the-appliances-front-and-its-sizes-are-key-dimensions.md)): derived on every read with the id `niche:<part id>:<width|height|depth>`, numbered after the stored ones, never written to `keyDimensions`.

A dimension between a face of one part and a face of another that the plan must hold (`utils/keyDims.ts`, [decision 0102](../decisions-log/0102-a-key-dimension-is-an-annotation-checked-against-the-model.md)). It changes no part: the app measures it in the model and says whether it holds — ok, out, to be marked (never ok), or not checked with the reason. Shown on the parts in 3D, in the key dimension panel, on the shop drawings and at its assembly step. A script writes it through `scripts/edit-project.mjs` (`setKeyDimension`, `removeKeyDimension`).

| Field | Type | Unit | Meaning | Required | If missing or invalid |
|---|---|---|---|---|---|
| `id` | string | – | Identifies it | filled | New UUID; a repeated id gets a new one |
| `name` | string | – | What it is, one line | filled | Control characters become a space; empty becomes `Maß` (with `textLanguage` stated: `Dimension` in English, the other beside it) |
| `a`, `b` | object `{ boardId, face }` | – | Its two ends: a part by id and the face of it that looks to that side of the room: `"+x"` right, `"-x"` left, `"+y"` top, `"-y"` bottom, `"+z"` front, `"-z"` back. The dimension is their distance along the axis both lie across. A part that is not there is kept: the check says "a part is not in the project". | **yes** | Entry dropped (reported) |
| `target` | number | mm | The target, 0 to 100,000 | **yes** | Entry dropped (reported) |
| `minus`, `plus` | number | mm | How far below and above the target it may lie, 0 to 100,000 (0: exact) | no | Missing: not given, the check says so instead of a result; anything else dropped (reported) |
| `limit` | `"atLeast"` \| `"atMost"` | – | A limit on one side only ([decision 0225](../decisions-log/0225-the-gaps-there-are-are-reported-and-a-limit-may-be-one-sided.md)): `atLeast` not smaller than `target − minus` and open above ("a gap of at least 3"), `atMost` not larger than `target + plus` and open below; the side it states takes 0 when missing. Missing: both sides, by `minus` and `plus`. An older build keeps it unread and judges both sides or says "limits not given". | no | Any other value: dropped (reported), the dimension is judged on both sides |
| `source` | string | – | Where the target comes from, one line | no | Empty: dropped |
| `compensatedBy` | string | – | The part that takes up a deviation, by id | no | Not a non-empty string: dropped (reported) |
| `checkStepId` | string | – | The assembly step at which it is checked, by id | no | As `compensatedBy`; a step that is not there is kept and named so |
| `mark` | boolean | – | Not final: marked on the workpiece; the model's value is provisional, never ok | no | Not a boolean: dropped (reported) |
| `translations` | Translations | – | Its `name` and `source` in the other language. See [Translations](#translations) | no | See [Translations](#translations) |

## Plan set log

What the printed plan sets were (`utils/planSetLog.ts`, [decision 0103](../decisions-log/0103-a-plan-set-is-drawn-from-the-model-and-printed-sets-are-revisions.md)): each set a revision, and the parts and joints as the last one saw them, so the next set can say what changed since. The app writes it when a set is printed (store `recordPlanSet`, also `scripts/edit-project.mjs`); nothing reads it but the plan set and the binder.

| Field | Type | Meaning | Required | If missing or invalid |
|---|---|---|---|---|
| `revisions` | array of `{ n, date, fingerprint, changes }` | Each printed set: its number (1, 2 …), when (ISO 8601), the model's fingerprint (8 hex digits), and what changed since the set before: `{ kind: "added" \| "removed" \| "changed" \| "joints" \| "room", label, what? }` (`"room"`: the room the sheets show changed, decision 0201; an older build drops such a change, reported), `what` from `"size"`, `"position"`, `"rotation"`, `"material"`, `"details"`; `id`, the part's id ([decision 0428](../decisions-log/0428-a-release-keeps-a-hash-of-the-translations-apart-from-its-fingerprint-and-says-when-they-changed.md)): a line names a part that is still there by its label and name in the line's language, one that is gone, and a change recorded without an id, by `label` as recorded (a copy for format 1 leaves `id` out and names it). The last 50 are kept. | filled | Not an array: `[]`; a revision without a whole number from 1, a date or a fingerprint dropped, a change of an unknown kind dropped, an `id` that is no text dropped (reported) |
| `parts` | object part id → `{ l, s, p, r, m, o }` | Each part that counted at the last set: its label and name, size `w×h×d`, place `x,y,z`, turn `x,y,z`, material id, and a hash of its cutouts, machining, edges, hardware, grain and role | filled | Not an object: `{}`; an entry without all six strings dropped (reported) |
| `jointsHash` | string | A hash of the joints and key dimensions that counted at the last set | filled | `""` |
| `roomHash` | string | A hash of the room as the sheets of the last set showed it, `""` without a room ([decision 0201](../decisions-log/0201-the-plan-set-shows-the-room-and-dimensions-from-its-corner.md)); the next set says "room changed" from it. The room is in no fingerprint of the model | filled when a set is printed | Missing: not known, no change of the room is said until the next set; not a string: dropped (reported) |
| `textsIn` | `{ lang?, parts? }` | The language the labels and names in `parts` are written in ([decision 0452](../decisions-log/0452-every-area-is-converted-and-a-record-keeps-the-language-of-what-it-recorded.md)), as the release's `texts.in`; each change the next set finds keeps the language of its label (`lang` on the change: a language, or `""` where none was stated then) | filled when a set is printed | Missing: a set printed before it was kept; a change then names a part that is gone with the language stated now. Not usable: dropped (reported) |

## Finding note

A note on one finding of the checks as an earlier version wrote it (`utils/findingNotes.ts`, [decision 0211](../decisions-log/0211-a-finding-is-open-seen-or-accepted-with-a-reason.md)). Where a person stands with a finding is no longer kept in the project file ([decision 0233](../decisions-log/0233-a-finding-is-accepted-by-an-entry.md)): an accepted finding is an entry of the design module in the entries file beside the project ([format](design-module-format.md#an-entry-that-accepts-a-finding)), "seen" is a mark of the window, and "resolved" is derived.

What the app does with a file that has notes ([decision 0234](../decisions-log/0234-notes-on-findings-in-the-project-file-are-kept-and-no-longer-applied.md)): loading checks each note as the table says and keeps the list; no note changes a finding's state; the load report says in one line how many notes of each state the file holds and that they no longer apply (the line changes nothing, and is said once per project). The list of findings shows them under "Earlier notes", turns an accepted one into an entry and takes a note away. The app writes none: the store's `setFindingNote` and `scripts/edit-project.mjs` only take one away (`null`); a script that tries to set one is refused and told where the state lives now.

| Field | Type | Meaning | Required | If missing or invalid |
|---|---|---|---|---|
| `key` | string | The finding it is about: its check and what it is about, as the list keyed it then (`collision:<part>:<part>`, `statics:<part>` …). Up to 400 characters, one line. Some keys have another form since (they name a cut-out, a machining step and an assembly step by id); a note with an old form no longer finds its finding, but for two parts that collide, whose order is read either way. | **yes** | Note dropped (reported); a second note with the same key dropped |
| `state` | `"seen"`, `"accepted"` | What was noted then: seen (looked at, still to do), or accepted (left as it is, with the reason). Neither is applied now. | **yes** | Note dropped (reported) |
| `kind` | string | The check the finding comes from, one of the kinds of `utils/findings.ts` `FINDING_KINDS` | **yes** | Note dropped (reported) |
| `severity` | `"critical"`, `"warning"`, `"unknown"`, `"notChecked"`, `"info"` | The finding's severity when it was noted. With another severity now, the list says that the finding changed since. | **yes** | Note dropped (reported) |
| `reason` | string | Why. One line, up to 600 characters. | for `accepted` | Trimmed; an accepted note without one dropped (reported) |
| `basis` | hex string | A hash of what the note was written on: the finding's parts as they were (not name, colour, number), its number and its step. With another basis now, the list says that the finding changed since. | no | Dropped unless 1–32 hex digits; without it only the severity is compared |
| `text` | string | The finding's words when it was noted, shown once the checks no longer give it | no | Trimmed to one line; empty dropped |
| `at` | string | When it was noted (ISO 8601) | no | Empty dropped; the format is not checked |

## Translations

Every text a person reads stands in German and in English ([spec 13](../specs/13-two-languages.md), [decision 0418](../decisions-log/0418-a-text-keeps-its-own-language-in-its-field-and-its-translation-stands-beside-it-in-the-object-that-holds-it.md)). A text keeps the language it was written in, in its own field, as before; `Project.textLanguage` says which language that is. The other language stands beside it in `translations` on the object that holds it, by the text's path there. The one rule is `utils/texts.ts`: which texts there are (`TEXT_PATHS`), how the two languages stand to each other, what the window shows and a print says. No fingerprint reads a translation ([decision 0419](../decisions-log/0419-a-translation-is-in-no-fingerprint.md)); a release keeps a hash of them apart and says beside it when they changed ([Release](#release) `texts`, [decision 0428](../decisions-log/0428-a-release-keeps-a-hash-of-the-translations-apart-from-its-fingerprint-and-says-when-they-changed.md)).

`translations` is always the last field of the object that holds it: loading puts it there, and a save writes it there whatever field an edit added after it, so a saved file loads and saves again byte for byte (`src/shared/projectFile.ts` `projectFileContent`, [decision 0453](../decisions-log/0453-a-saved-project-file-writes-every-objects-translations-last.md)).

| Field | Type | Meaning | If missing or invalid |
|---|---|---|---|
| `base` | `"de"`, `"en"` | The language this object's own fields are written in, where it is not the project's `textLanguage` (an object made while the window was in the other language) | Anything else: dropped (reported) |
| `de`, `en` | object path → TranslatedText | The object's texts in that language, by their path | Not an object: dropped (reported). A record in the object's own language (`base`, else `textLanguage`): dropped (reported) — its text is the field — but for a quote said in the other language. Any other key: kept as an unknown field and named |

**A text's path** in its object: fields joined by `.`, an entry of a list by its id where it has one (`cutouts[id:c1].purpose`, `wallFixings[id:w1].note`), else by its place (`installation.gaps[0].note`, `accessories[0].name`), a key of a map as a field (`roleFinishes.worktop.note`, `materialGrades.fichte.source`, `keepFreeZones[0].sides.-y.source`). An id or key with `.`, `[` or `]` cannot be named in a path. The texts of each object are listed in its table above (`translations`); the strings of the file that are no text — ids, times, hashes, the records of a release, a plan set and old finding notes, formulas and codes, makers' and suppliers' names, article numbers, file names, addresses, colours — are named in `NOT_TRANSLATED` with their reason, and a material's and a hardware item's name is the pair `name` / `nameEn` (`TEXT_PAIRS`). `tests/unit/texts-registry.test.mjs` holds every string member of the file's types against these three.

**TranslatedText**, one text in the other language:

| Field | Type | Meaning | Required |
|---|---|---|---|
| `text` | string | The text in this language, cleaned by its field's own rule (a name one line) | yes, unless `same` |
| `of` | string, hex or `""` | The hash of the field's text it was made to match (`textHash`: 8 hex digits); `""` when it was written while the field was empty | **yes** |
| `ahead` | `true` | A person changed it after both languages were in step: the field's text is the older one | no |
| `same` | `true` | It reads the same in both languages (a name, a size): no `text` | no |
| `unread` | `"script"`, `"assistant"` | Written by a script or the assistant; no person has read it in the window since | no |
| `app` | `true` | Written by the app in its own words, in both languages at once ([decision 0427](../decisions-log/0427-the-apps-own-words-in-a-stored-text-are-written-in-both-languages.md)): a word loading fills in for a missing name, a suggested step's title, a new step's, a preset's or the carcass tool's name, the room's corner. A door's run never marks it `unread`; where the app's words hold a text a door wrote and no person read, it carries that `unread` too. A person who writes either side makes a record without it. An older build keeps it with the record | no |

A record that does not read (no `of`, a `text` that is no text, `ahead` or `same` other than `true`, both `same` and `text`, another `unread`, `app` other than `true`) is dropped and reported. Fields it does not know are kept and named.

**A material's and a hardware item's two names** (`name`, `nameEn`) are both filled wherever the app writes one — loading, the store adding or changing an item, the window's forms: the English name, where none is given, the German one (`utils/texts.ts` `pairNames`, decision 0427).

**How the two stand** is computed from `of` and `ahead`, never stored (`utils/texts.ts` `textState`): in step (`of` is the hash of the field's text); the translation older (another hash); the field older (`ahead`); both changed (another hash and `ahead`); only in the other language (the field empty); the same in both (`same`); not translated (no record). Without a stated language — no `textLanguage`, no `base` — every text reads as written and no translation is read.

**A quote** — an entry's `wording`, a result from the web's `title` and `passage`, a citation (`provenance.source`, `weightBasis.source`, a hardware item's `basis.source`) — stays as it was said, in its own language; its translation reads as the translation of a quote. Where its translation stands in the object's own language (and none in the other), the quote is in the other language.

**Kept as they are, named once on loading, never read** (an unknown field's line, [decision 0017](../decisions-log/0017-unknown-fields-are-kept-and-named.md)): a language this build does not know; a path that is no text of the object, whatever it holds; a path whose text is gone (a cut-out no longer on the part: "the text this translation belongs to is gone"); translations in a project without `textLanguage`, in one line with their number. None makes the project unsaved.

**What loading fills in** stands in both languages where `textLanguage` is stated: a part without a name is `Board` in an English project with `Brett` beside it in German, `Brett` in a German one with `Board` beside it; the same for the project, an assembly, a step, a room element and a key dimension (`utils/texts.ts` `LOADER_DEFAULTS`); the other language's record is marked as the app's (`app`), and the store fills in the same words where a room element or a key dimension is written without a name. Without it the German word, as before. Every other text the app writes in its own words is written so too ([decision 0427](../decisions-log/0427-the-apps-own-words-in-a-stored-text-are-written-in-both-languages.md), `withAppText`).

`translations` is written last in its object. An older build keeps `textLanguage` and every `translations` as unknown fields, writes them back and names them; a copy for format 1 leaves them out and names them. The entries file has the same field on an entry and a bundle ([design-module-format.md](design-module-format.md)).

```json
{ "formatVersion": 2, "id": "kitchen", "name": "Sample kitchen", "textLanguage": "en",
  "assemblies": [ { "id": "a1", "name": "Base cabinet left", "shortName": "Base",
    "boards": [
      { "id": "b7", "name": "Side left", "cutouts": [ { "id": "c1", "x": 40, "z": 300, "width": 80, "depth": 80, "purpose": "Socket" } ],
        "translations": { "de": { "name": { "text": "Seite links", "of": "0858f115" },
                                   "cutouts[id:c1].purpose": { "text": "Steckdose", "of": "1ec1ed3c", "unread": "script" } } } },
      { "id": "b9", "name": "Blende", "translations": { "base": "de" } } ],
    "joints": [ { "id": "j3", "type": "screw", "boardA": "b7", "boardB": "b9", "position": { "x": 0, "y": 0, "z": 0 }, "fasteners": [], "note": "pre-drill",
      "translations": { "de": { "note": { "text": "vorbohren, 3 mm", "of": "104ceaa3", "ahead": true } } } } ],
    "translations": { "de": { "name": { "text": "Unterschrank links", "of": "1bcfc4fd" }, "shortName": { "text": "Unterbau", "of": "02c06046" } } } } ],
  "translations": { "de": { "name": { "text": "Musterküche", "of": "088a01ad" } } } }
```

(The parts' sizes and places are left out here.) The side's German name is in step; the cut-out's German purpose was written by a script and no person has read it; the joint's German note was changed by a person after both were in step, so its English note is the older one; the part "Blende" has its own texts in German in an English project, and no English yet.

### Accepted on a person's word

`acceptedByWord` on the project: translations a person accepted on their word given outside the window, entered by a script ([decision 0444](../decisions-log/0444-a-persons-word-given-outside-the-window-is-entered-by-a-script-as-its-own-state-never-as-a-confirmation.md), `utils/byWord.ts`). Not a confirmation in the window: such a translation reads "accepted on the word of …, not read in the window". A list, one acceptance per word, oldest first; a text stands in one acceptance at most. No fingerprint reads it: a word moves no release, plan set or finding's mark.

| Field | Type | Meaning | If missing or invalid |
|---|---|---|---|
| `by` | string | Who gave the word | May be missing (a file published without provenance: it reads "the owner's word"); not a text: the acceptance is dropped (reported) |
| `at` | `YYYY-MM-DD` | The day | As `by` |
| `wording` | string | The words as said | As `by` |
| `translations` | `{ "en" or "de": { "wording": { text, of, unread? } } }` | The words' translation beside them, in the language they were not said in ([decision 0451](../decisions-log/0451-a-persons-word-is-confirmed-where-every-translation-is-and-its-words-stand-with-their-translation-beside-them.md)): the record of a translation (see [Translations](#translations)), made to the words (`of`), written by the script that enters the word (`unread: "script"`). The words stay as said; the window, the decisions log and a print say the translation beside them in the other language, as a quote's. Published without provenance it goes with the words | Missing: the words alone. One that does not read (a language other than de/en, a path other than `wording`, a record without text or `of`): dropped, the words stay (reported) |
| `via` | `"script"` | The door it came through | Anything else: dropped (reported) |
| `texts` | object | By object (`"project"`, `"board:b7"`, `"joint:j3"`, `"step:s1"`, `"roomElement:w1"`, `"keyDimension:k1"`, `"hardware:h1"`, `"assembly:a1"`): by language and the text's path, the 8-hex hash of the translation as it was accepted (`acceptedHash`) | An object whose texts do not read: left out (reported); an acceptance left with none is dropped |

A translation stands accepted while it bears no `unread` mark and its hash is the one kept; changed since (a script's new one is marked again by its door, a person's in the window is read), it reads as what it is. A person who confirms it in the window takes it out of the acceptance. An older build keeps the field as an unknown field; a copy for format 1 leaves it out and names it.

```json
"acceptedByWord": [ { "by": "the owner", "at": "2026-12-02", "wording": "All of it is accepted.", "via": "script",
  "texts": { "board:b7": { "de": { "name": "3f1a09c2" } }, "project": { "de": { "name": "8e02b7d4" } } } } ]
```

## IDs and references

These objects have an `id`: project, assembly, board, joint, fastener, cutout, placed load, custom material, custom hardware item, assembly step, room element, key dimension. Parameters are keyed by name, prices, stock forms and grades by material id, hardware bridges by hardware id. An attached hardware entry has no id. The store's `addHardwareToBoard` keeps one entry per `hardwareId` on a board; the loader does not enforce that.

Any non-empty string is a valid id. The app does not parse them. It makes them in two forms: 8 base-36 characters in the store (`store/useProjectStore.ts` `uid`), and UUIDs for cutouts, loads and fasteners, and for ids the loader fills in.

| From | Field | Refers to | If the target is missing on load |
|---|---|---|---|
| Board | (none) | Belongs to the assembly whose `boards` holds it | – |
| Assembly | `parentId` | `Assembly.id` | Link dropped (top level), reported |
| Joint | `boardA`, `boardB` | `Board.id` in any assembly | Joint dropped, reported |
| Assembly step | `boardIds[]` | `Board.id` | Id dropped, reported |
| Cutout | `roomElementId` | `RoomElement.id` in `Project.room` | Kept; the room check reports the cutout's element as missing |
| Board | `materialId` | Catalogue material or `customMaterials[].id` | Not checked. The cost panel still counts the board, under its raw id. |
| Attached hardware | `hardwareId` | Catalogue item or `customHardware[].id` | Not checked |
| Project | keys of `materialPrices` | Material ids | Not checked |
| Project | keys of `hardwareBridges` | Catalogue hardware ids | Not checked |
| Board | `*Formula` | Names in `parameters` | Not reported. A formula that names a missing parameter gives no size and leaves the size as it is. |

Assembly, board and joint ids must be unique in the whole project, because joints and steps look boards up across all assemblies. The loader enforces this: an id already used earlier in the file gets a new one, and the report names it and says which id was used twice ([decision 0016](../decisions-log/0016-ids-are-unique-and-kept.md)). The first entry keeps its id, so joints and steps that name it point at the first board. Ids of cutouts, loads and fasteners only need to be unique in their list; a repeat there is reported and kept.

The project `id` matters for scripts: the startup question about a changed file only comes when the file holds the same project id as the app's auto-save.

## Part numbers

`partNo` numbers the parts within an assembly. With the assembly's short word it forms the part label, `Herd 2` (`utils/partLabel.ts`).

- **On load:** `numberParts` gives every board without a valid number (missing, not a whole number from 1 to 99,999, or a repeat of an earlier one in the same assembly) the next free number of its assembly: the highest valid number plus 1, in list order. A file without any numbers gets 1, 2, 3 … per assembly.
- Numbers filled in for missing ones are not reported, and they do not make the project count as unsaved. A replaced number (a repeat, or 0) is reported.
- **On every change:** the store numbers new parts the same way, in the same undo step. New and duplicated boards, and boards moved to another assembly, get a new number.
- **Never twice:** the next number comes after the highest the assembly has given since it was last renumbered, kept in `Assembly.lastPartNo` (a whole number from 1 to 99,999; missing: the highest in use; anything else dropped and reported). So a deleted part's number is not given to the next new part. An older build ignores the field and gives highest + 1 again.
- **On save:** the numbers in the store are written to the file.
- So a file written by a script has no numbers until the app saves it. If the user opens it and changes nothing, it still counts as saved, and the file keeps no numbers.
- "Teilenummern neu vergeben" (`services/partNumbers.ts`, cutting list and command palette) renumbers 1, 2, 3 … without gaps, after asking.

## What loading checks and changes

Every way in goes through `validateProject` in `store/useProjectStore.ts` `loadProject`: opening a file, restoring the auto-save at startup, and the startup question "Datei laden". The sample project goes through it too (`components/onboarding/WelcomeDialog.tsx`). `validateBoard` also checks boards from the AI.

### Rejected outright

Only these stop the load. The project in the app stays as it was, and the status bar names the reason, for example `assemblies[0].boards[2].width must be a positive number up to 100000 mm`.

1. The text is not valid JSON (a BOM counts), or is longer than 50,000,000 characters.
2. The root is not an object, or `assemblies` is not an array.
3. An assembly is not an object, or its `boards` is not an array.
4. A board is not an object.
5. A board's `width`, `height` or `depth` is not a number greater than 0 and at most 100,000 mm.
6. A board's `position` is not `{x, y, z}` with finite numbers within ±100,000 mm.

An auto-save that is rejected is moved to its backup key, and the app starts with an empty project. A changed last file that is rejected is reported, and the app keeps its state.

The app itself never makes a board that 5 or 6 would refuse: the project store refuses any change (a drag, a nudge, a resize, a calculator) that would give a board such a size or position, and says so (`store/useProjectStore.ts` `set`, with `utils/validateProject.ts` `boardProblem`).

### Repaired

Everything else is repaired. Bad list entries are dropped, bad values get their default, names lose control characters and outer spaces. The tables above give each rule. Nothing is moved or resized to fit, except that a circle's `depth` is set to its `width`.

### Reported

`utils/loadChanges.ts` `describeLoadChanges` compares the file as read with the checked project. It reports five kinds, each with the name of the part or assembly from the file:

- **removed:** a field or list entry that was in the file is gone, e.g. `Worktop: load 1 removed (30 kg)`.
- **changed:** a value is different, e.g. `Bottom: cutout 1, depth 80 → 50`. A size that follows its formula says so: `Seite: Höhe 500 → 700 (Formel „H - 20“)`. A list of plain values that was only put in order is one change: `bridgesMm [13,12.5] → [12.5,13]`.
- **duplicate:** two entries in one list have the same id, or two assemblies hold a board (or a joint) with the same id.
- **unknown:** a field this version does not know. It is kept as it is ([Unknown fields](#unknown-fields)). So is a translation it keeps and does not read: a path that is no text, a text that is gone, translations of a project without `textLanguage` ([Translations](#translations)).
- **added:** a board had no id and got one. The file should keep it, so it is reported ([decision 0016](../decisions-log/0016-ids-are-unique-and-kept.md)).
- **format:** the file is of a newer or an unreadable format: read only, said first, e.g. `Projekt: Dateiformat 3 ist neuer als diese App (Format 2) – nur lesen: …`. It changes nothing, so it does not make the project unsaved.

Whenever the report is shown for a file, a line at its head names the file's format: `Dateiformat 1 (ohne Angabe) · diese App liest und schreibt Format 2` (`utils/loadChanges.ts` `fileFormatLine`).

Not reported:

- Fields the loader only adds: defaults, ids for entries other than boards, part numbers for parts without one.
- Values that are `null` in the file. They count as absent.
- Fields abolished on purpose (`highlight`).

The report is shown in a window that stays until it is closed (`components/onboarding/LoadChangesDialog.tsx`). When anything but an unknown field was reported, the project counts as unsaved. See the [model sheet](model/load-reports.md).

Known wrong reports: none at present (for other defects see [known-defects.md](../known-defects.md)). The script below reproduces any report.

### Not checked

- That `materialId` and `hardwareId` name something that exists.
- The values inside `edgeBanding`.
- `kmod` and `kdef` of a custom material.
- Where a cutout lies on its board (decided when it is used, see [Cutout](#cutout)).
- The sign of a fastener's diameter and length, and whether its quantity is whole.
- Ranges of `materialPrices`, the labour fields and `rotation`.
- The format of `createdAt` and `updatedAt`.
- Whether `visible` agrees within a subtree.

## Compatibility

### Format version

The file names its format in `formatVersion` ([decision 0170](../decisions-log/0170-a-project-file-names-its-format.md), `src/shared/projectFile.ts` `FORMAT_VERSION`, `formatState`):

| Format | Files | What this app does with it |
|---|---|---|
| 1 | every file without `formatVersion`: written by any build before the field (waves 1 to 4, and older) | reads it as before; the next save writes format 2 |
| 2 | written by this app or `scripts/edit-project.mjs` | reads and writes it |
| 3 and above, or not a whole number from 1 | a newer app, or a writer that does not know the field | opens it **read only**: the title says „nur lesen“, the load report says why, ⌘S and `scripts/edit-project.mjs` refuse (`newer-format`), `projectFileContent` throws `ReadOnlyFormatError`. The field stays on the project, also in the auto-save |

**A file for an older app.** „Für eine ältere App speichern (Format 1) …“ (command palette) and `scripts/check-project.mjs --write-for 1 OUT FILE` write a copy for an app of format 1 through the export dialog (never over the file the window holds): every field that format does not know is left out and named in the status bar (or the script's result), a field this app does not know either is kept and named, and format 1 gets no `formatVersion`. What format 1 knows is frozen in `utils/fileFormat.ts` `FORMAT_FIELDS`: the fields of waves 1 to 4. A field added since is format 2 by itself. So far these are, besides `formatVersion`: `Board.deflectionLimit`, `Board.compensation`, `Board.materialReason`, `Board.carriesNothing`, `Board.pieceOf`, `Project.materialGrades`, `Project.consumables`, `Project.tolerances`, `Project.measured`, `Project.stockOnHand`, `Project.findingNotes`, `Project.workshopSettings`, `KeyDimension.limit`, `finish.faces`, `Fastener.intoA`, `PlanSetLog.roomHash`, `AssemblyStep.view`, `AssemblyStep.bench`, the marks of an estimated value (`Board.weightBasis`, `installation.status`, `CustomHardwareItem.basis`: the values themselves stay), `Project.textLanguage` and `translations` on every object that has them (the texts themselves stay in their fields) and, of a stock form in `Project.materialStock`, `allowanceMm`, `lengthAllowanceMm` and `oneOff`; a copy for format 1 leaves each out and names it (`tests/unit/file-format-new-fields.test.mjs`).

**When the format is raised.** When a file of this build could be misread by the build before: a new value of a known field (a joint type, a role), a changed meaning. The fields of the format before are then frozen in `FORMAT_FIELDS` (`tests/unit/file-format-version.test.mjs` fails while one is missing). A new field that an older build keeps as unknown needs no new format. Not done: a new value of a known field is not converted or left out in a copy for an older format.

### Fields that may be missing

Only the fields marked **yes** in the tables are needed. A file without the others loads, and their absence is not reported. Where the code names the meaning of a missing field:

| Field | Missing means |
|---|---|
| `Project.formatVersion` | Format 1: read as before, written as format 2 on the next save |
| `Assembly.visible` | Counts (older files, `utils/activeParts.ts`) |
| `Assembly.parentId` | Top level |
| `Assembly.shortName` | First word of the name |
| `Project.textLanguage` | Not stated: every text reads as written, no translation is read, the loader's words are German |
| `translations` (on any object) | No text of the object in the other language: each reads "not translated" once a language is stated |
| `Board.partNo` | Numbered on load (older files: 1, 2, 3 … per assembly) |
| `Board.role` | No role |
| `Board.front`, `Assembly.front` | As the assembly (up the tree) says, else the front faces +z, as before |
| `Board.rotation` | Not rotated |
| `Board.loadKg` | The global payload per shelf |
| `Board.weightKg` | Volume × density |
| `Board.weightBasis`, `Board.installation.status`, `CustomHardwareItem.basis` | The value is as a person entered it: known, and no check says otherwise |
| `Board.loads`, `cutouts`, `machining`, `hardware`, `edgeBanding` | None |
| `Board.endCuts` | Both ends square: the part is its box, as before |
| `Board.wallFixings` | Not fixed to any wall: no wall carries it |
| `WallFixing.side`, `capacityKg`, `heightMm` | The wall behind; capacity not known; at the part's top |
| `Joint.fastenFrom` | From the boards: through the one that touches with its face |
| `Fastener.positions`, `positionsFrom` | `quantity` pieces spread evenly between the end distances; measured from the start of the contact |
| `Fastener.positionsAcross` | In the middle of the contact, or of a bracket's leg |
| `Fastener.fastenFrom` | As the joint says (`Joint.fastenFrom`, else from the boards) |
| `Fastener.intoA` | Half of the pieces into each part (the one more of an odd count into part A; stated positions alternately) |
| `Fastener.seat` | The app chooses where the bracket or plate sits: an angle in the corner it took before or the next free one, a plate as before |

| `MachiningStep.length` | A groove through the whole edge |
| `BoardCutout.shape` | Rectangle |
| `BoardCutout.uFrom`, `vFrom` | Measured from 0 |
| `BoardCutout.purpose`, `roomElementId` | No purpose named; not checked against the room |
| `Project.room` | No room: nothing drawn, nothing checked, the room light not shown |
| `Project.keyDimensions` | No key dimensions |
| `Project.planSets` | No plan set printed yet: the next is revision 1 |
| `KeyDimension.minus`, `plus` | Limits not given: the value is shown, not judged |
| `RoomElement.facing`, `tolerance`, `keepFree` | Not said (a floor faces up); exact; nothing to keep free |
| `RoomElement.toleranceSides`, `keepFreeZones` | `tolerance` on every side; no further zone |
| `RoomValue.at`, `life` | The min corner; valid |
| `Material.kmod`, `kdef` | By category |
| `Material.eModulAcross`, `bendingStrengthAcross` | Solid wood: E/30 and f/60 across the grain; any other category: the same in every direction |
| `Material.look` | The look of its category in the realistic view |
| `CustomHardwareItem.bridgesMm`, `Project.hardwareBridges` | Bridges no gap (catalogue value for catalogue items) |
| `CustomHardwareItem.articleNo`, `nominalLengthMm`, `loadCapacityKg` | Not given: the order list groups the item by its id, the calculator has no box length, no capacity is shown |
| `CustomHardwareItem.accessories`, `drawerBox` | None; a runner without box rules gives no box in the calculator |
| `Project.assemblySteps` | Nothing planned |
| `Project.assemblyOrderState` | Nothing is said about where the order of the steps comes from (steps made by hand, a file of before) |
| `Project.findingNotes` | No notes of an earlier version. (With or without them, every finding is open unless an entry of the design module accepts it) |
| `Project.materialPrices` | Guide prices |
| `Project.materialStock` | Each material bought as its category says (solid wood bars and sheets, panels sheets at the panels' size, as before; stone, glass and metal cut by the supplier) |
| `Project.stockOnHand` | Nothing on hand stated: the whole need is ordered, but for the parts marked as from stock |
| `Project.workshopSettings` | The start values: sheets of 2800 × 2070 mm with a kerf of 3 mm, no rotation, the grain along the width; bars of 4000 mm, kerf 5 mm, 10 mm trimmed at each end |
| `Board.origin` | Made from bought material, by its material's stock form |
| `Board.finish`, `Project.roleFinishes` | The role's finish, else not given: shown nowhere, no glue check |
| `Board.installation` | No installation requirements: nothing checked |
| `Project.laborHours`, `laborRate`, `overheadPct` | 0 in the cost panel |
| Auto-save entry `unsaved` | Saved (older versions, `services/storage.ts`) |
| Auto-save entry `at` | Not known; the entry is written once more after the start |

When each field came in is not recorded here; the list is what the code itself says about missing fields.

`types/furniture.ts` says a cutout on a lying board means "x along the width and z along the depth, as before". How older files stored cutouts on standing boards was not checked.

### Abolished

- `Assembly.highlight`: the X-ray used to be saved with the assembly. It is view state now (`highlightedParts` in `store/useUIStore.ts`). Loading drops it without a report, and it is not written again. It is the only entry in `RETIRED` in `utils/loadChanges.ts`.

### Unknown fields

Fields the app does not know are kept on every object, written back on the next save, and listed in the load report as unknown, for example `Seite: Ausschnitt 1, chamfer – unbekanntes Feld, bleibt unverändert erhalten (2)` ([decision 0017](../decisions-log/0017-unknown-fields-are-kept-and-named.md)). The fields the app knows are listed per kind of object in `utils/validateProject.ts` `KNOWN_FIELDS`; the typecheck fails when a field of `types/furniture.ts` is missing there. A map by id holds no fields of its own, its keys are ids; where what it holds is a kind of object, `MAP_KINDS` names it (the stock forms in `materialStock`, by material id), so an unknown field of a stock form is listed like any other and a copy for an older format leaves out what that format does not know of it.

- A kept unknown field changes nothing, so on its own it does not make the project unsaved.
- Each unknown field is listed the first time a project shows it, not at every start from the auto-save. The app remembers which it listed per project id in `localStorage` (`abrichten-unknown-fields-seen`).
- Inside a map (`parameters`, `materialPrices`, `hardwareBridges`) the keys are names, not fields; nothing there is unknown.

## Minimal example

The smallest file that loads is `{ "assemblies": [] }`. The loader fills in a new id, the name `Projekt`, `mm`, `de` and the dates.

A short complete file, a side panel and a bottom joined with three screws:

```json
{
  "id": "shelf-1",
  "name": "Small shelf",
  "displayUnit": "mm",
  "language": "en",
  "createdAt": "2026-01-15T10:00:00.000Z",
  "updatedAt": "2026-01-15T10:00:00.000Z",
  "assemblies": [
    {
      "id": "a1",
      "name": "Shelf",
      "visible": true,
      "boards": [
        {
          "id": "b-left",
          "name": "Side left",
          "width": 18, "height": 600, "depth": 300,
          "position": { "x": 0, "y": 0, "z": 0 },
          "rotation": { "x": 0, "y": 0, "z": 0 },
          "materialId": "multiplex-birke",
          "color": "#E8D5B0"
        },
        {
          "id": "b-bottom",
          "name": "Bottom",
          "width": 400, "height": 18, "depth": 300,
          "position": { "x": 18, "y": 0, "z": 0 },
          "rotation": { "x": 0, "y": 0, "z": 0 },
          "materialId": "multiplex-birke",
          "color": "#E8D5B0"
        }
      ],
      "joints": [
        {
          "id": "j1",
          "type": "screw",
          "boardA": "b-bottom",
          "boardB": "b-left",
          "position": { "x": 18, "y": 9, "z": 150 },
          "fasteners": [
            { "id": "f1", "type": "wood_screw", "diameter": 4, "length": 40, "quantity": 3, "headType": "countersunk", "material": "steel" }
          ]
        }
      ]
    }
  ]
}
```

Run through `validateProject` and `describeLoadChanges`, it loads with no reported change. The app adds `"partNo": 1` and `"partNo": 2` to the boards and writes them on the next save, with `"formatVersion": 2` first. The bundled sample, `assets/sample-project.json`, also loads with no reported change.

### Checking a file from Node

The validator runs in Node ≥ 22.18, which imports TypeScript directly. Keep the script outside the repository and run it from the repository root:

```js
// node <path>/check-file.mjs my.abrichten.json
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// the app imports siblings without an extension (Vite style); let Node try "<spec>.ts"
registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const src = pathToFileURL(resolve('src/renderer/src')).href
const { validateProject } = await import(`${src}/utils/validateProject.ts`)
const { describeLoadChanges, formatLoadChange } = await import(`${src}/utils/loadChanges.ts`)

const raw = JSON.parse(readFileSync(process.argv[2], 'utf-8'))
const project = validateProject(structuredClone(raw))   // throws where the app rejects the file
for (const c of describeLoadChanges(raw, project)) console.log(formatLoadChange(c, 'en'))
```

No output means the app would load the file unchanged. Node prints a `MODULE_TYPELESS_PACKAGE_JSON` warning first; it is harmless.

## Tests

- `tests/unit/store-validate.test.mjs`: the limits and defaults of the loader.
- `tests/unit/load-changes.test.mjs`, `tests/e2e/45-load-changes.spec.ts`: the report, and that the project then counts as unsaved.
- `tests/unit/part-label.test.mjs`: part numbers and labels.
- `tests/unit/save-file.test.mjs`: safe writing, file names, read-only refusals.
- `tests/unit/bundle.test.mjs`, `tests/unit/bundle-folder.test.mjs`, `tests/unit/web-bundle.test.mjs`, `tests/e2e/293-web-bundle.spec.ts`, `tests/e2e/294-web-old-files.spec.ts`: the project folder and its bundle — the layout's rules, the folder on a disk with the desktop app's channels and the command, the web page's tab, and the page in a browser.
- `tests/unit/file-changed.test.mjs`, `tests/e2e/36-changed-file.spec.ts`: the startup question about a changed file.
- `tests/unit/func-sample.test.mjs`: the bundled sample project.
- `tests/unit/room-model.test.mjs`, `tests/unit/room-headless.test.mjs`: the room, its values and statuses, and writing it from a script.
- `tests/unit/hardware-data.test.mjs`: the hardware fields of spec 04 (article number, nominal length, capacity, accessories, box rules).
- `tests/unit/file-format-version.test.mjs`, `tests/e2e/131-file-format.spec.ts`: the format version, a newer file read only, a copy for format 1; `tests/unit/file-format-new-fields.test.mjs`: the fields that came with format 2, left out of that copy and named.
- `tests/unit/round-trip.test.mjs`: open, edit, save and reopen without unintended change (ready-for-use A01).
- `tests/unit/estimated-values.test.mjs`: the marks of an estimated value (`installation.status`, `weightBasis`, a hardware item's `basis`) — kept, cleaned, set and confirmed, and what the checks say of them.
- `tests/unit/app-state.test.mjs`: the running app's state file, and a script that does not edit over unsaved work.
- `tests/e2e/133-set-aside-auto-save.spec.ts`: an unreadable auto-save given back as a file.
- `tests/unit/auto-save.test.mjs`, `tests/e2e/344-work-not-lost.spec.ts`: when the auto-save is written, what is said of it, the crash screen, and a start without the stored project.
- `tests/unit/texts-load.test.mjs`: translations in both files — the published example read and written again byte for byte, a file with translations on every kind of object, what is dropped and reported, what is kept and named, what an older build keeps, the loader's words in both languages; `tests/unit/texts-model.test.mjs`: paths, states, what is shown and printed, the transitions; `tests/unit/texts-registry.test.mjs`: every string of the file's types named; `tests/unit/texts-fingerprints.test.mjs`: no fingerprint reads a translation.
