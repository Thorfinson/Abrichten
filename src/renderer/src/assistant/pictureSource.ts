import type { Camera, Scene, WebGLRenderer } from 'three'
import type { ViewMode } from '../types/measurement'

/*
 * The canvases a picture of the model can be taken from (spec 11 part 4, decision 0360): each canvas of the window
 * says here what it draws with — its renderer, its scene, the camera it shows now — when it draws (UnifiedCanvas
 * CameraSync), and takes itself away when it goes. The one function that makes a picture (./picture.ts) reads this
 * and nothing of the window's components. This file holds types and a small list; it loads nothing.
 */

export interface PictureSource {
  /** The view this canvas is bound to (a quadrant of the four views); null: the one canvas, which shows the view chosen */
  view: ViewMode | null
  gl: WebGLRenderer
  scene: Scene
  /** The camera the canvas shows now */
  camera: Camera
}

const sources = new Map<ViewMode | 'one', PictureSource>()

/** A canvas says what it draws with now; the same canvas again replaces what it said before */
export function setPictureSource(source: PictureSource): void {
  sources.set(source.view ?? 'one', source)
}

/** A canvas goes: nothing is drawn from it any more */
export function dropPictureSource(view: ViewMode | null, gl?: WebGLRenderer): void {
  const key = view ?? 'one'
  if (!gl || sources.get(key)?.gl === gl) sources.delete(key)
}

/** The canvas that shows `view`: its own quadrant, else the one canvas; undefined: no canvas is there */
export function pictureSourceFor(view: ViewMode): PictureSource | undefined {
  return sources.get(view) ?? sources.get('one')
}
