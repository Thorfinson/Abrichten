# 0111. A script may name the ids of what it creates and the time of its change; a new time alone is no change

- **Status:** Accepted, 2026-11-29
- **Code:** `store/idSource.ts` (`setIdSource`, `setClock`), `store/useProjectStore.ts` (`uid`, `now`), `scripts/edit-project.mjs` (`namedIds`, `checkNamedIds`)
- **Guard:** `tests/unit/project-file-edit-ids.test.mjs`

## Context

The store gives every new part, joint, assembly and step a random id, and stamps every change with the clock. A script that makes a part and joins it needed two requests (the second written after reading the id the first gave), and every rebuild of a file wrote different ids and times, so its hash changed although the model did not. Some store actions stamp a call that changes nothing (`setLaborDetails` with the same values), and a request whose actions undo each other still wrote the file with a new `updatedAt`.

## Decision

- **A request may name the id of a new thing**: in the object it gives (a part in `addBoard`, `addBoardsBatch`, `addAssemblyWithBoards`; a joint in `addJoint`; a cutout in a part's `cutouts`; a room element; a key dimension; a project material or hardware item), or on the action where the store makes the thing from a name (`"id"` for `addAssembly`, `addAssemblyWithBoards`, `addAssemblyStep`, `duplicateBoard`; `"ids"` for `duplicateBoards`).
- **A named id is checked before the action:** 1 to 64 letters, digits, `-` or `_`; used by nothing in the project (of any kind); not named twice. Otherwise the request is refused and the file stays as it is. Without a named id the store gives a random one, as in the window.
- **The store takes ids and the time from one source** (`store/idSource.ts`): random ids and the clock in the window; the ids a request names, for one action, and the request's `"at"` for the whole run. After each action the script checks that the store made the ids named.
- **A new time alone is no change.** An action whose result differs from before only in `updatedAt`, and actions that together change nothing, are refused as no-op; the file, its `updatedAt` too, stays byte-identical.

## Consequences

- One request can create parts, joints, cutouts, key dimensions and room elements that refer to each other.
- With every new id named and `"at"` given, the same request on the same file writes the same bytes, and its dry run names the hash the run writes.
- A request that named an `id` inside an `addBoard` object before this change had it ignored; now it is used (and checked).
- A part made and removed again is a change: its number is not given out again (`lastPartNo`).
