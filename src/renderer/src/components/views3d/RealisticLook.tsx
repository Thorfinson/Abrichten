import { useEffect, useState, type ComponentType } from 'react'
import i18n from '../../i18n'
import { useUIStore } from '../../store/useUIStore'
import type { ViewMode } from '../../types/measurement'
import { realisticShown, type PictureSize } from '../../utils/viewLook'

/**
 * The door to the realistic look of the 3D view (spec 12, decision 0369). The look's own code — its scene, its
 * materials, its light, the picture — is a part of the build of its own (the folder `realistic/`), and this is the one
 * place that asks for it: when the look is first chosen, never at the start. With the look never chosen, nothing of it
 * is loaded, and the working view costs what it cost before (held by tests/e2e/308-realistic-loads-when-chosen.spec.ts).
 *
 * The canvas asks `useRealisticLook(view)` and draws what it gets in place of the working content; while the code is
 * on its way it gets nothing and goes on drawing the working look, so the view is never empty.
 */
export interface RealisticLookParts {
  /** Inside the canvas: the scene, in place of the working content */
  Scene: ComponentType
  /** Over the canvas: the light, "Save picture", and what the look says about itself */
  Controls: ComponentType
}

let loaded: RealisticLookParts | null = null
let loading: Promise<RealisticLookParts> | null = null

function load(): Promise<RealisticLookParts> {
  loading ??= Promise.all([import('./realistic/RealisticScene'), import('./realistic/RealisticControls')])
    .then(([scene, controls]) => (loaded = { Scene: scene.default, Controls: controls.default }))
  return loading
}

/** The realistic look for a canvas that shows `view`, once it is chosen there and its code is loaded; else null */
export function useRealisticLook(view: ViewMode): RealisticLookParts | null {
  const shown = useUIStore((s) => realisticShown({ activeView: view, viewLayout: s.viewLayout, workspace: s.workspace, viewLook: s.viewLook }))
  const [, setLoaded] = useState(0)
  useEffect(() => {
    if (!shown || loaded) return
    let alive = true
    load().then(
      () => { if (alive) setLoaded((n) => n + 1) },
      (err: unknown) => {
        // the part of the build is not there (a broken install): say so and stay in the working look
        loading = null
        const ui = useUIStore.getState()
        ui.setViewLook('working')
        ui.setExportStatus(i18n.t('look.failed', { reason: err instanceof Error ? err.message : String(err) }))
      }
    )
    return () => { alive = false }
  }, [shown])
  return shown ? loaded : null
}

/**
 * A still of the realistic look as the camera sees it now, with the line under it that says what it is: the bytes of
 * a PNG of exactly `size`. Only where the look is loaded and its scene is drawn (it throws otherwise): for the
 * assistant, which may be handed the realistic still on request (spec 11 part 4, assistant/picture.ts). The same
 * picture "Save picture" makes, asked for through this door like everything of the look.
 */
export async function realisticStill(size: PictureSize): Promise<Uint8Array> {
  if (!loaded) throw new Error('look')
  return (await import('./realistic/picture')).makePicture(size).then((made) => made.bytes)
}
