# 0372. Light from all round and one main light in a few named settings; the room is closed, matt surfaces, and a wall seen from behind is not drawn

- **Status:** Accepted, 2026-11-30
- **Code:** `utils/viewLook.ts` (`LIGHT_SETTINGS`), `components/views3d/realistic/lightRigs.ts` (`LIGHT_RIGS`), `components/views3d/realistic/environment.ts`, `components/views3d/realistic/RealisticScene.tsx` (`placeSun`, the contact darkening), `components/views3d/realistic/RealisticRoom.tsx`, `utils/roomDrawing.ts` (`roomDrawing`, `seenFromBehind`)
- **Guard:** `tests/unit/realistic-view.test.mjs`, `tests/e2e/307-realistic-room-and-picture.spec.ts`, `tests/e2e/309-realistic-pictures.spec.ts`

## Context

The working view is lit for reading: one ambient and two fixed lights, no shadow, no tone mapping. The room is drawn as see-through planes with their open values, to plan against ([decisions 0255](0255-walls-and-the-floor-are-drawn-by-their-plane-while-their-extent-is-open.md), [0289](0289-the-room-has-one-colour-and-the-assembly-workspace-shows-what-a-step-needs.md)). [Spec 12](../specs/12-realistic-view.md) asks for light and shadow a person can set without a list of renderer parameters, and for the room as a room.

## Decision

- **The light.** Light from all round — a sky above, a paler horizon, the floor's bounce from below, brightest where the main light stands —, and one main light that casts soft shadows. The darkening where parts meet and where the piece stands on the floor is worked out from the picture's depth (ambient occlusion), within about 170 mm.
- **Four settings, named as a person says them:** daylight from the left (the start), from the right, from the front, and evening light, warm and low. Left, right and front are the room's (x from left to right, z toward the front), not the camera's: turning the camera does not move the sun. What a setting means in numbers is one table (`LIGHT_RIGS`); the window offers the names only.
- **Colours stay the material's.** The picture is tone-mapped with the neutral curve (Khronos PBR Neutral), which keeps a material's colour where a film curve would wash it out.
- **The room as a room.** What is drawn of the room is what the working look draws of it (`utils/roomDrawing.ts`): an element whose box is known, and a wall or floor whose finished surface is known, past the model where an extent is open. Walls, ceilings and floors are closed, matt boxes, each in one colour. A skirting board, a socket and a switch are plain boxes, a valve is a round body along the way it faces, a pipe one along its length, a boxed-in run looks like the wall, and an opening is a plain panel in its wall's surface.
- **A room element names no colour of its own yet.** The file has no field for it, and the spec's owner allowed one new field, the look a material names. Every wall takes the look's wall colour, every floor its floor colour. Tiles and a colour per element wait for a field on the room element.
- **A wall, floor or ceiling seen from behind is not drawn** — the working look's rule (`seenFromBehind`), there a fade —, so the room never hides the piece it holds.
- **Walls and ceilings cast no shadow.** The main light is daylight through a window the model does not hold; a wall on its side would put the whole piece in the dark. They take the shadows of the parts. What is on a wall casts one.
- **Without a floor in the model the piece stands on a plain floor,** at the room's zero or under the lowest part, reaching into a haze of the backdrop's colour. With the room switched off (its light in the HUD) the piece stands on it alone.
- **An element with an open value is left out and counted:** one the working look draws as a flat marker or not at all. The strip over the view says how many; the room list says which.
- **The room is reference geometry here too:** never picked, never a part.
- **A see-through part casts no shadow** (a glass shelf would lie on the floor as a black slab).

## Consequences

- The same piece can be looked at in morning, afternoon and evening light with one choice, and the light does not turn with the camera.
- A room whose window is in the model as an opening is still lit as the setting says, not through that opening. Light that follows the room's openings is open.
- The wall colours are the look's, the same for every project; a person who wants the kitchen against a green wall cannot have it yet.
