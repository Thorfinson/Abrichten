# 0470. Work is stored every few seconds, and the crash screen says what was kept

- **Status:** Accepted, 2026-12-22. Extends [0019](0019-the-open-file.md) and [0240](0240-the-web-page-keeps-nothing-and-one-workflow-publishes-it.md).
- **Code:** `services/autoSave.ts` (`createAutoSave`, `startAutoSave`, `QUIET_MS`, `LONGEST_WAIT_MS`, `copyTime`), `services/storage.ts` (`put`, `saveProjectToDB`), `services/unsavedWork.ts` (`hasUnsavedWork`, `guardLeaving`), `services/projectFile.ts` (`restore`, `isAsRestored`, `startWithoutProject`), `components/ErrorBoundary.tsx`, `components/layout/StatusBar.tsx`
- **Guard:** `tests/unit/auto-save.test.mjs`, `tests/unit/web-page.test.mjs`, `tests/e2e/344-work-not-lost.spec.ts`

## Context

The auto-save is the copy of the project in the app's own database, for the case that the app ends without a save. It waited for three quiet seconds, and every change began the wait anew: someone who changed something every second or two had no copy at all. Its timer belonged to the window's main component. A drawing fault takes that component away, and with it went the waiting copy and the question before the window is left. The crash screen that came instead said "The project is auto-saved", also on the web page, where nothing is ever stored; it offered to go on or to reload, and a reload brought back the state from before.

The status bar said "Auto-saved ✓" for two seconds after a write, whatever had changed since, and a copy that could not be written after an open or a save was said nowhere in the window.

## Decision

- **Two waits.** The copy is written 3 s after the last change, as before, and during steady work at the latest 5 s after the first change it does not hold. Five seconds are one or two edits. On the example (182 parts, 368 joints, with its last saved version beside it) a write takes the window's thread 4 to 7 ms, while a part that is being moved costs it about 80 ms a frame, with the old auto-save as with the new. So a drag needs no exception.
- **At once** when the window is hidden, closed or reloaded, when a drawing fault is caught, and after every open and save. A write is copied, handed over and committed in one turn (`put`): one begun while the page goes away is finished without it. The database library's own write is not; it lost the change in every one of four tries.
- **The writing and the leave question are no part of a component.** `main.tsx` starts both before it draws. One place writes the copy, and it knows what the copy holds.
- **Nothing is written before the start has looked for the copy of the last time.** The empty window of a start must not replace it. A copy that could not even be read is set aside before the first write.
- **Only what is so is said.** The status bar says when the copy was written ("Auto-saved 14:32", with the day when it was not today), or that the last try failed, until one succeeds; a failed write is tried again every 5 s. The unsaved marker stays beside it: the copy is no saving, and the project file is written only when the person saves.
- **The crash screen says what became of the work:** the time of the copy that holds everything up to the fault; or that writing it failed, why, and from when the last one is; or, on the web page, that nothing is kept. It saves the project as it is in memory through the app's one guarded save, on the web page as a download. "Reload" asks first when nothing holds the last changes.
- **A stored project that makes the window fail at every start can be left out.** While the window shows the project as the start restored it, the crash screen offers to start without it. The copy is set aside, never deleted, where an unreadable one goes, and the window goes on with a new project; "Save the set-aside auto-save as a file" gives it back.

## Consequences

- A power cut or a killed app takes at most the last five seconds, and what a full disk did not let the app write.
- The entry in the database has its time (`at`). One of an older build has none; it is written once more after the start.
- The leave question stands over a copy that holds everything: a computer that shuts down while it waits loses nothing. "Discard" puts the last saved version back, as before.
- The crash screen exists for faults the window can catch. A window that hangs while it opens a project, or whose process ends, shows none, and there is no way past the stored project then.
- The copy is one, the newest. Earlier versions of the project or of its file are not kept.
