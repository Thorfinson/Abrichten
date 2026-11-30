# 0373. A saved picture is exactly the chosen size, says that it is a view only and carries the draft mark; the look lowers its own quality and says so, and a picture is always drawn in full

- **Status:** Accepted, 2026-11-30
- **Code:** `components/views3d/realistic/picture.ts` (`makePicture`, `savePicture`), `components/views3d/realistic/pictureCaption.ts` (`pictureCaption`, `pictureFileName`, `captionBandPx`), `components/views3d/realistic/pngText.ts`, `components/views3d/realistic/RealisticScene.tsx` (the snapshot, the pace of the frames), `components/views3d/realistic/quality.ts` (`QUALITY_TIERS`, `nextTier`, `loweredOf`), `components/views3d/realistic/RealisticControls.tsx`, `services/exportFile.ts`, `src/main/index.ts` (`file:export`), `src/main/safeWrite.ts` (`safeWriteFile`), `utils/viewLook.ts` (`PICTURE_SIZES`)
- **Guard:** `tests/unit/realistic-view.test.mjs`, `tests/e2e/307-realistic-room-and-picture.spec.ts`, `tests/e2e/308-realistic-loads-when-chosen.spec.ts`

## Context

A realistic picture is shown to other people, away from the app. It looks finished, and it says nothing about whether the piece fits or holds: the app's first rule is never a false OK. And the look costs more to draw than the working view; on a machine without a graphics card it must not freeze the window.

## Decision

- **"Save picture"** writes a PNG of the realistic look as the camera sees it now, in one of five sizes (1920 × 1080, 2560 × 1440, 3840 × 2160, 2000 × 2000, 1280 × 720). The file is exactly the chosen size: the line under the picture is a band inside it (4.5 % of the height, at least 24 px), and the picture is drawn at the size above the band with the camera's own opening angle.
- **It says what it is.** In the band: the project's name, and "View only, nothing checked" / "Nur Ansicht, nichts geprüft". While the project is not released, the draft mark at the right, in the words and the colour of every workshop document (`utils/releaseText.ts` `releaseMarkOf`, [decision 0080](0080-outputs-are-a-draft-until-released.md)): "Draft – not released", or that the release no longer holds. Once released the line stays and the mark goes; a picture never says "released for cutting", it is no workshop document.
- **The words are also in the file** (iTXt chunks "Title" and "Description"), so a cropped band does not take them away from a script or a viewer's properties.
- **The file's name** is the project's name, the word "view" and, while not released, the word "draft", as the other outputs name theirs: `Musterküche_Ansicht_Entwurf.png`.
- **One export path.** The picture goes the way every export goes (`services/exportFile.ts`): the desktop app's save dialog and its safe write, which now take bytes as well as text; the web page hands it over as a download. A refused write is said as for every export.
- **The look lowers its own quality** when frames drawn one after the other take longer than 50 ms on average (fewer than 20 a second), in a fixed order: the shadows' detail first (4096, 2048, 1024 px), then the darkening where parts meet, then the resolution, last the shadows themselves. The slower the frames, the more steps at once; two frames in a row of 400 ms or more go straight to the least. The first two frames are left out (they compile and upload). It never rises again by itself, and the tier found is kept for the session.
- **It says so:** "Drawn more simply, so the view stays smooth on this machine: coarser shadows, …", in the strip over the view, with what is left out.
- **A saved picture is drawn in full** whatever the view's tier: it is one frame. A size beyond what the graphics memory holds gives no picture and a sentence, never a black sheet saved as one.

## Consequences

- A picture passed on carries its own caveat and its state, in the picture and in the file.
- On a machine that draws with software the view is plain (no shadows, a lower resolution) and says why; its saved pictures are complete and take a few seconds.
- The tests judge what is drawn, not how fast: they lower the tier through a hook as a slow machine would and compare pictures.
- `safeWriteFile` and the `file:export` call take text or bytes. Every other caller passes text as before.
- Open: a finer still, the same scene traced with more care over some seconds (spec 12, second stage); handing a picture to the assistant (spec 11).
