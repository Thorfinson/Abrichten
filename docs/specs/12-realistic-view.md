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

## Out of scope

- **Films, turntables, virtual reality.**
- **Decoration:** plants, dishes, people.
- **A material editor** beyond naming a look and a colour.
- **Photographic truth.** It is a good impression from the model, not a measured rendering of a real lamp in a real room.

## Open decisions

Each with the default this spec assumes until the owner says otherwise.

| Question | Default |
|---|---|
| Patterns made in code, or pictures of real wood and stone? | In code; pictures only if a set with a clear licence is chosen later |
| Where is the switch? | In the 3D view's own bar, beside the view tabs; no fifth view tab |
| Is the finer still part of the first version? | No, a second stage |
| Does the room need more than a colour per wall and floor (tiles, a pattern)? | A colour first; tiles where the room element names them, later |
| May a part or a material carry a new field for its look? | Only a material, and only the name of a look; a part's look follows from material, finish and grain |
