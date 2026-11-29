# 0256. One mouse layout, without the middle button: a right drag orbits round what is under the pointer, ⇧ pans, the wheel zooms to the cursor

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/canvasInput.ts` (`cameraDragFor`, `RightPress`, `rightPress`, `installRightPress`), `components/CameraController.tsx` (`orbitPivot`, `orbitAround`, `panDepth`, `pan3d`, `dolly3dAt`), `components/UnifiedCanvas.tsx` (OrbitControls keep the target and the touch gestures only), `components/views3d/Board3D.tsx` (`onContextMenu`), `components/overlays/ShortcutsOverlay.tsx`, `components/onboarding/WelcomeDialog.tsx`
- **Guard:** `tests/unit/ui-canvasInput.test.mjs`, `tests/e2e/196-mouse-navigation.spec.ts`, `tests/e2e/12-camera-pan-zoom.spec.ts`, `tests/e2e/14-camera-with-selection.spec.ts`, `tests/e2e/15-camera-on-gizmo.spec.ts`, `tests/e2e/26-board-pointer.spec.ts`, `tests/e2e/33-trackpad-gestures.spec.ts`

## Context

The 3D view orbited with the middle button round a fixed target, which after a pan or a fit was rarely the thing being looked at. The right button panned at the target's depth, and the mouse wheel moved the camera towards the target, not towards the cursor. Many mice have no comfortable middle button and a trackpad has none, so navigation should not need it at all; modifiers do the rest, as is usual elsewhere. The ⌥-drag that a trackpad uses was switched off for the "Mouse" input device.

## Decision

One layout for every input device. No gesture needs the middle button.

| Press | 3D view | 2D views |
|---|---|---|
| Left | select, marquee, gizmos, move a part (unchanged) | same |
| Right drag | orbit round the part under the pointer where the drag starts | pan |
| ⇧ + right drag | pan | pan |
| Right click (does not move) | context menu of the part | same |
| ⌥ + left drag | orbit, as a right drag (a trackpad, a one-button mouse) | pan |
| ⇧⌥ + left drag | pan | pan |
| Middle drag | pan (a fallback; nothing needs it) | pan |
| Wheel | zoom towards the cursor | zoom towards the cursor |

- **Orbit round what is under the pointer.** The pivot is the point of the part under the pointer when the drag starts. Over empty space it is the middle of the parts in view; with none in view, the target. Camera and target turn together about the vertical through the pivot and about the camera's horizontal axis through it, so the pivot stays where it is on the screen. The view never tips over the top or the bottom. ⌥ + two-finger scroll orbits the same way, round the point under the pointer where the gesture starts.
- **A pan moves the target with the camera.** The part grabbed under the pointer follows it; over empty space a pan moves at the target's depth.
- **The wheel zooms towards the cursor in every view.** In 3D, camera and target scale about the part under the cursor, else about the point on the plane through the target. That point stays under the cursor and the view keeps its direction. One notch is 0.95 of the distance, as before. A pinch does the same continuously.
- **A right press opens the menu only when it does not move.** It may move up to 4 px, measured as the farthest it got from the press. Windows asks for the menu when the button is released, macOS and Linux when it is pressed. A menu asked for while the button is still down waits for the release, and none opens after a drag, also one that came back to where it started.
- **⌥ + left is a camera drag for every device.** Before, it drew a marquee with the "Mouse" device. Where it meets other uses: ⌥ while dragging a part in a 2D view still drags it without snapping, because the part takes the press before the camera does. In 3D a press on a gizmo handle still goes to the gizmo. ⌥ + 1–4 and ⌥ + G are keys, not drags. No other modifier was needed.
- **Fit view is F**, "Fit view" in the command palette, and every project load. No mouse gesture is given for it.
- **No setting for the layout.** The input device setting still decides only how a wheel event is read: a mouse notch or a trackpad gesture.
- OrbitControls stay for the target, the clamping of distance and angle, and the touch gestures. Every mouse gesture is taken by `CameraController`.

## Consequences

- Who orbited with the middle button now pans with it; who panned with a right drag now orbits. The shortcut overview (`?`), the settings' table, the welcome and [shortcuts](../user/shortcuts.md) say the new layout in the same words.
- The tests that pinned the old layout (middle orbits in 3D, the wheel dollies towards the target, the "Mouse" device's ⌥ marquee) were changed with this decision.
- Not built: a mark at the pivot while orbiting. Touch screens keep OrbitControls' own gestures (one finger orbits round the target).
