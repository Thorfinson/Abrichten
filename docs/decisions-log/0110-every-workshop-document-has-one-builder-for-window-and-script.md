# 0110. Every workshop document has one builder, which the window and a script call alike

- **Status:** Accepted, 2026-11-29. Superseded in part by [0383](0383-the-bar-plan-is-a-workshop-output-of-its-own-with-its-bars-edited-in-it.md) (the bar plan has its own builder and is no part of the cut list's) and [0384](0384-the-cut-list-lists-what-is-sawn-and-the-fasteners-stand-in-the-order-list.md) (the cut list's builder holds no fasteners).
- **Code:** `utils/cutListDocument.ts`, `utils/drillingDocument.ts`, `utils/nestingDocument.ts`, `utils/orderListDocument.ts`, `utils/dxfDocument.ts`, `utils/instructionDocument.ts`, `utils/binderDrawings.ts` (`shopDrawingsHtml`), `utils/binder.ts`, `utils/planSet.ts`, `utils/documentSet.ts` (`documentSet`, `readDocumentSettings`, `planSetRevision`, `binderOptions`), `scripts/export-documents.mjs`, `scripts/lib/app.mjs`, `scripts/lib/hidden-window.mjs`, `scripts/lib/hidden-window.cjs`
- **Guard:** `tests/e2e/100-documents-headless.spec.ts`, `tests/unit/export-documents.test.mjs`, `tests/unit/script-loader.test.mjs`

## Context

A script that regenerated a project's documents found the CSV and print builders of the cut list, the drilling list and the order list, and the drilling diagram, inside React panels: it had to copy panel code, which drifts. The shop drawings could not be made without the window at all, the headless loader needed hooks for directory and JSON imports that the edit script did not have, and the documents carried today's date, so no two runs gave the same file.

## Decision

- **One builder per document, without React.** The cut list (rows, CSV, print, the bar plan), the drilling list (CSV) and the drilling diagram per part (SVG), the sheet layout (an SVG per sheet), the shop drawings (all parts or one), the DXF, the order list (CSV, print), the assembly instruction, the plan set and the binder are each built by a function in `utils/`. The panel calls it with its fields; nothing of the document is put together in the panel. The window and a script give the same bytes for the same project and settings, and the same file names.
- **Every document carries the release mark** through `utils/releaseText.ts` ([decision 0080](0080-outputs-are-a-draft-until-released.md)); the assembly instruction now does too.
- **The settings are the panels' fields.** Sheet size, kerf, rotation and grain, bar length, the 32 mm rows, the plan sections, the binder's sections, the cut list's view and the CSV delimiter; missing ones take the panels' start values. A field that does not read is refused, never replaced by a default.
- **A day, not a clock.** A document that is dated (shop drawings, binder, a plan set not yet printed) takes a day. The window gives today; the command gives the day it is told, else the day of the project's last change, so the same file gives the same set.
- **The plan set's revision as printed.** When the model is still as it was at the last recorded plan set, the set is that revision ("Rev. 2"); otherwise the revision it would get, marked "not printed". The command never records a revision: it writes no project file.
- **One command, one folder per project.** `scripts/export-documents.mjs` writes the set (or the documents named) with a manifest: each file's document, release state, model fingerprint and SHA-256, and the settings used, but no time of the run. It refuses a folder that holds another project's set or files without a manifest, refuses a project file the loader would change, and replaces only the files its own manifest lists.
- **The binder as PDF, on request, never on the screen.** `--pdf` prints the binder's HTML to PDF with Electron in a window that is never shown or focused (not in the task bar, no Dock icon), with scripts off, no GPU, nothing from outside and a user-data folder of its own; a failure refuses the run. The PDF holds its time of creation, so it is the one file that differs between runs, and the manifest says so.
- **One loader for the scripts.** `scripts/lib/app.mjs` loads the app's TypeScript in Node with every import form the code uses (extensionless, a directory's index, JSON without an attribute) and gives the window's words; the edit scripts and the export use it.

## Consequences

- The drilling panel exports each part's diagram as SVG, and the shop drawings panel prints one part when one is chosen, so every document the command writes has its place in the window.
- A change to a document shows in the window and in the command at once; the end-to-end guard compares them byte for byte.
- The window still dates its documents today; the command's manifest says the day it used.
- The instruction's pictures without the window: [decision 0112](0112-without-webgl-the-instruction-shows-line-pictures-said-as-such.md).
- Not built: a PDF of the other documents (they print from a browser).
