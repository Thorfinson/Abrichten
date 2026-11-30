# 12 — A realistic view of the piece

Source: the repository's owner · Depends on: nothing · Used by: [spec 11](11-assistant-and-bundle.md), which may hand the assistant a picture from it

## User story

As someone who plans a piece for a room I live in, I want to see it as it will look: the wood with its grain, the stone, the steel, light and shadow, standing in its room. Then I can judge the look before I build, and show it to someone else.

## Why

The 3D view is made for work. It shows every part in one flat colour, and it uses colour, glow and transparency to say what is selected, what a check found and what belongs to a step. That is right for planning and says little about how the piece will look. The model already knows most of what a realistic picture needs: each part's material, the direction of its grain, its surface finish, its banded edges, and the room's walls and floor.

## Today (checked against the code in this repository)

Paths are under `src/renderer/src/`.

- **One view, lit for reading.** `components/UnifiedCanvas.tsx:82-103`: the canvas is `flat` (no tone mapping), with one ambient light and two directional lights at fixed places. One light is marked to cast shadows, but shadows are not switched on for the canvas and no part casts or receives one.
- **A part is one colour.** `components/views3d/Board3D.tsx:561`: one standard material with the part's colour (`board.color`, from the material's single `color` in `data/materials.ts`), or the colour of its role on request ([decision 0208](../decisions-log/0208-the-model-may-be-coloured-by-role.md)). The same material carries the working states: the glow of a selected part, the dimming of other groups, the ghost under the statics overlay.
- **What the model knows and the view does not draw:**
  - the grain direction of a part (`Board.grainDirection`, `types/furniture.ts:223`) and whether a material has a grain (`grain` in `data/materials.ts`);
  - the surface finish (`Board.finish`, `:238`: raw, oiled, waxed, lacquered, painted, film-faced, melamine, sealed);
  - the edge banding (`Board.edgeBanding`, `:248`).
- **Fasteners are the one thing with a look:** a metal material (`components/views3d/FastenerBodies3D.tsx:26`).
- **The room is drawn as planes to plan against:** walls and floor as see-through surfaces with their open values (`components/views3d/RoomGeometry3D.tsx`), not as a room.
- **Pictures:** the README's picture is the working view, taken by a script (`scripts/screenshot.mjs`); the instruction's step pictures are line drawings (`utils/assemblySnapshots.ts`). There is no picture of the piece as it will look.

## The parts

### 1. A second look at the same model

- **A switch in the 3D view,** "Working" and "Realistic". It changes how the model is drawn and nothing else: the same parts, the same camera, no second copy of anything.
- **The realistic look shows the piece as built:** the parts that count, without selection glow, state colours, labels, grid or gizmo. The room's open-value labels and the lights of the checks are not part of it.
- **It is for looking.** Selecting and editing happen in the working look; a click on a part in the realistic look may select it and switch back.
- **It is a look, never a check.** Nothing in it says anything about whether the piece fits or holds, and the picture says so where it is saved (part 4).

### 2. Materials as they look

- **Every material has a look:** how it takes light (rough or glossy, metal or not) and its pattern.
  - Solid wood and veneer: the species' colour with a grain that runs along the part's grain direction.
  - Plywood: plies on its cut edges.
  - Board materials, stone, ceramics, steel, glass: each its own surface.
- **The patterns are made in code,** not loaded from picture files: the page stays one build that fetches nothing, there is no licence to clear, and the build stays small.
- **The finish changes the surface:** raw is matt, oiled and waxed deepen the colour and add a low sheen, lacquered is glossier, painted takes the paint's colour, film-faced and melamine are smooth and even.
- **A banded edge shows its banding;** an unbanded edge of a panel shows the panel's core.
- **Custom materials** get a look from their category and colour, and may name one.
- **A material without a look is drawn in neutral grey and named,** never dressed in a guess. A test holds that every built-in material has one.

### 3. Light, shadow and the room

- **Light from all round and one main light,** soft shadows, and the darkening where parts meet and where the piece stands on the floor.
- **A few settings a person understands:** daylight from a side, evening light, the direction of the main light. No list of renderer parameters.
- **The room as a room:** walls and floor drawn as closed surfaces where the model has them, plain and matt, with a wall's or floor's own colour where it names one. Sockets, valves and pipes are drawn as simple bodies. Where the model has no room, the piece stands on a plain floor.
- **Appliances** are drawn by their boxes with a dark glass or steel front. No brand, no detail the model does not hold.

### 4. A picture to keep

- **"Save picture"** writes a PNG of the current camera in a chosen size, with the project's name. The desktop app saves a file; the web page hands it over as a download.
- **It says what it is:** a line under the picture, "View only, nothing checked", and the draft mark while the project is not released.
- **A finer still** may come as a second stage: the same scene traced with more care over some seconds, in the browser. It is optional and never needed for the first stage.

### 5. It costs the working view nothing

- **The realistic look loads when it is first chosen,** as its own part of the build. Starting the app, opening a project and working in the working look are as fast as before; the test that guards against long tasks ([testing](../dev/testing.md)) stays green.
- **On a machine that cannot draw it smoothly** the look lowers its own quality (shadow detail first) and says so, instead of freezing the window.
- **On the web page it works the same,** with nothing fetched from elsewhere.

## Acceptance criteria

1. **Switch.** The 3D view has the two looks; switching keeps the camera and changes no byte of the project.
2. **Clean.** In the realistic look no selection glow, state colour, label, grid or gizmo is drawn, and only the parts that count are shown.
3. **Every material.** Each built-in material has a look; a test names any that has none. A custom material without one is grey and named in the view.
4. **Grain follows the part.** For a part with a grain direction the pattern runs along it; turning the direction turns the pattern.
5. **Finish and edges.** The same part drawn raw, oiled and painted gives three different surfaces; a banded edge differs from an unbanded one.
6. **Room.** With a room, its walls and floor are closed surfaces in the realistic look and stay the planning planes in the working look. Without one, the piece stands on a floor.
7. **Picture.** "Save picture" gives a PNG of the chosen size with the line that it is a view only, and the draft mark while the project is not released.
8. **Speed.** With the realistic look never chosen, its code is not loaded; the long-task test passes with it built.
9. **Web page.** The look works on the published page, which still requests nothing outside its own folder.
10. **Old files.** A project without any new field loads, saves and looks in the working look exactly as today.

## Built

The first stage is built: the second look, the materials, light, shadow and the room, the picture to keep, and that it costs the working view nothing. The finer traced still (part 4, a second stage by the owner's word) is not.

The look's own code is the folder `src/renderer/src/components/views3d/realistic/`, a part of the build of its own that `components/views3d/RealisticLook.tsx` fetches when the look is first chosen ([decision 0370](../decisions-log/0370-the-realistic-look-is-a-part-of-the-build-of-its-own-loaded-when-first-chosen.md)). The rules that are not drawing — the table of looks, what a finish does, which way a pattern runs, what an edge shows — are `utils/realisticLooks.ts`; where the look is offered and the light's names are `utils/viewLook.ts`. The working view's files got a switch and a branch: `components/UnifiedCanvas.tsx` draws the realistic scene in place of the working content, `components/layout/ViewTabs.tsx` mounts the switch.

| Criterion | Built | Test |
|---|---|---|
| 1. Switch: the two looks; switching keeps the camera and changes no byte of the project | yes: "Working / Realistic" in the view bar beside the view tabs, in the 3D view shown alone and not in the assembly workspace; a setting of the window (`store/useUIStore.ts` `viewLook`); the same canvas and camera, no undo step, the unsaved mark as it was ([decision 0369](../decisions-log/0369-the-3d-view-has-a-second-look-chosen-in-its-view-bar-that-holds-no-selection.md)) | `tests/e2e/306-realistic-look.spec.ts`, `tests/unit/realistic-view.test.mjs` |
| 2. Clean: no selection glow, state colour, label, grid or gizmo; only the parts that count | yes: the scene holds meshes and one light, nothing else; the parts that count without those the eye hides; choosing the look lets go of the selection, and a click on a part selects it and goes back to the working look | `tests/e2e/306-realistic-look.spec.ts` |
| 3. Every material: each built-in material has a look, a test names any that has none; a custom one without is grey and named | yes: one table (`LOOKS`, `MATERIAL_LOOKS`); a material of the project takes its category's look or the one it names; a name this build does not know, and a part whose material is missing, are neutral grey and named in the strip over the view ([decision 0371](../decisions-log/0371-every-material-has-a-look-in-one-table-and-a-material-may-name-one.md)) | `tests/unit/realistic-looks.test.mjs`, `tests/e2e/306-realistic-look.spec.ts` |
| 4. Grain follows the part; turning the direction turns the pattern | yes: the pattern's direction lies along `Board.grainDirection` (`patternAxis`), the shape's pattern coordinate along it (`partGeometry.ts`); solid wood shows end grain where the grain meets a side | `tests/unit/realistic-looks.test.mjs`, `tests/unit/realistic-view.test.mjs`, `tests/e2e/309-realistic-pictures.spec.ts` |
| 5. Finish and edges: raw, oiled and painted are three surfaces; a banded edge differs from an unbanded one | yes: `finishOn` for every finish the model knows, also per face; a banded edge shows its band, an open one and a cut-out's rim the board's core (plies, fibre, chips, a laminate's dark core) | `tests/unit/realistic-looks.test.mjs`, `tests/e2e/309-realistic-pictures.spec.ts` |
| 6. Room: closed surfaces in the realistic look, planning planes in the working look; without a room a floor | yes: walls, floors and ceilings as closed matt boxes, a wall seen from behind not drawn, fittings as simple bodies, an opening as a plain panel; a plain floor where the model has none ([decision 0372](../decisions-log/0372-light-from-all-round-and-one-main-light-in-a-few-named-settings-and-the-room-as-closed-surfaces.md)) | `tests/e2e/307-realistic-room-and-picture.spec.ts` |
| 7. Picture: a PNG of the chosen size with the line that it is a view only, and the draft mark while not released | yes: five sizes, the line inside the chosen size, the project's name, "View only, nothing checked", the draft mark in the words of the workshop documents; the same words in the file; the desktop app's export path and the web page's download ([decision 0373](../decisions-log/0373-a-saved-picture-says-that-it-is-a-view-only-and-the-look-lowers-its-own-quality-and-says-so.md)) | `tests/e2e/307-realistic-room-and-picture.spec.ts`, `tests/unit/realistic-view.test.mjs` |
| 8. Speed: never chosen, its code is not loaded; the long-task test passes with it built | yes: no part of the look is fetched or run before it is chosen; the start script holds none of it | `tests/e2e/308-realistic-loads-when-chosen.spec.ts`, `tests/unit/realistic-view.test.mjs`, `tests/e2e/200-no-long-tasks.spec.ts` |
| 9. Web page: it works there, and the page requests nothing outside its folder | yes | `tests/e2e/308-realistic-loads-when-chosen.spec.ts`, `tests/e2e/180-web-page.spec.ts` |
| 10. Old files: a project without any new field loads, saves and looks in the working look exactly as today | yes: the one new field is optional (`Material.look`); the working view after the realistic one is the same picture, pixel for pixel | `tests/e2e/306-realistic-look.spec.ts`, `tests/unit/realistic-looks.test.mjs`, `tests/unit/file-format-new-fields.test.mjs` |

Also built, from the parts: the light as four settings — daylight from the left, right and front, evening light — with soft shadows and the darkening where parts meet; appliances as their boxes in steel with a dark glass front; and the look lowering its own quality on a slow machine, the shadows' detail first, and saying so, while a saved picture is drawn in full.

**The one new field** is `Material.look`, the name of a look, as the owner allowed. It is in `KNOWN_FIELDS`, validated, in the load report's words and on the [file format page](../dev/file-format.md); the materials panel sets it.

**Not built:**

- **The finer still** (part 4): the same scene traced with more care. A second stage.
- **A colour of its own for a wall or a floor.** The room element has no field for it, and the one new field allowed went to the material. Every wall takes the look's wall colour, every floor its floor colour.
- **Fasteners, attached hardware and machining that does not go through** (handles, hinges, grooves, chamfers) are not drawn in the realistic look. Cut-outs are.
- **The look in the 3D quadrant of the four views,** a shortcut and a command of the palette for the switch.
- **Light through the room's openings.** The main light comes from where the setting says, not through a window the model holds as an opening.

## Out of scope

- **Films, turntables, virtual reality.**
- **Decoration:** plants, dishes, people.
- **A material editor** beyond naming a look and a colour.
- **Photographic truth.** It is a good impression from the model, not a measured rendering of a real lamp in a real room.

## Settled by the owner

The owner took each default below.

| Question | Settled |
|---|---|
| Patterns made in code, or pictures of real wood and stone? | In code; pictures only if a set with a clear licence is chosen later |
| Where is the switch? | In the 3D view's own bar, beside the view tabs; no fifth view tab |
| Is the finer still part of the first version? | No, a second stage |
| Does the room need more than a colour per wall and floor (tiles, a pattern)? | A colour first; tiles where the room element names them, later |
| May a part or a material carry a new field for its look? | Only a material, and only the name of a look; a part's look follows from material, finish and grain |

## Open decisions

What the spec left open and the build decided, each with the default taken and where it is recorded.

| Question | Default taken | Record |
|---|---|---|
| Where is the look offered? | In the 3D view shown alone, in the design and the manufacturing workspace; not over the four views, not in the assembly workspace | [0369](../decisions-log/0369-the-3d-view-has-a-second-look-chosen-in-its-view-bar-that-holds-no-selection.md) |
| What happens to the selection the look does not draw? | Choosing the look lets go of it; whatever selects a part goes back to the working look | [0369](../decisions-log/0369-the-3d-view-has-a-second-look-chosen-in-its-view-bar-that-holds-no-selection.md) |
| Does the eye hide a part in the realistic look? | Yes: the same parts as the working look shows | [0369](../decisions-log/0369-the-3d-view-has-a-second-look-chosen-in-its-view-bar-that-holds-no-selection.md) |
| Which colour does a material have? | Its own; five built-in materials whose working colour is a signal colour (both oaks, birch, hardboard, slate) have a look colour | [0371](../decisions-log/0371-every-material-has-a-look-in-one-table-and-a-material-may-name-one.md) |
| Which colour does paint have? | The part's colour (`Board.color`): the model has no other place for it. Without a covering finish the part's colour is not used | [0371](../decisions-log/0371-every-material-has-a-look-in-one-table-and-a-material-may-name-one.md) |
| Which way does the pattern run on a part without a grain direction? | Along the longer side of its face | [0371](../decisions-log/0371-every-material-has-a-look-in-one-table-and-a-material-may-name-one.md) |
| Is the edge of a painted board painted? | Only where the finish states its edges as sealed; else the core shows | [0371](../decisions-log/0371-every-material-has-a-look-in-one-table-and-a-material-may-name-one.md) |
| Are left and right of the light the room's or the camera's? | The room's | [0372](../decisions-log/0372-light-from-all-round-and-one-main-light-in-a-few-named-settings-and-the-room-as-closed-surfaces.md) |
| Do walls cast shadows? | No: the light is daylight through a window the model does not hold. They take the parts' shadows | [0372](../decisions-log/0372-light-from-all-round-and-one-main-light-in-a-few-named-settings-and-the-room-as-closed-surfaces.md) |
| Is a wall drawn when the camera stands behind it? | No, by the working look's rule | [0372](../decisions-log/0372-light-from-all-round-and-one-main-light-in-a-few-named-settings-and-the-room-as-closed-surfaces.md) |
| What of a room element with an open value? | Left out and counted; the view says how many | [0372](../decisions-log/0372-light-from-all-round-and-one-main-light-in-a-few-named-settings-and-the-room-as-closed-surfaces.md) |
| Is the line under the picture inside the chosen size? | Yes: the file is exactly the size chosen | [0373](../decisions-log/0373-a-saved-picture-says-that-it-is-a-view-only-and-the-look-lowers-its-own-quality-and-says-so.md) |
| What does a released project's picture say? | The line stays, the draft mark goes; never "released for cutting" | [0373](../decisions-log/0373-a-saved-picture-says-that-it-is-a-view-only-and-the-look-lowers-its-own-quality-and-says-so.md) |
| When is the quality lowered, and does it come back? | When frames take over 50 ms on average; never by itself, and a saved picture is always drawn in full | [0373](../decisions-log/0373-a-saved-picture-says-that-it-is-a-view-only-and-the-look-lowers-its-own-quality-and-says-so.md) |
