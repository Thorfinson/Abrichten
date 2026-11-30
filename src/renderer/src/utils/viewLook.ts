import type { ViewMode } from '../types/measurement'

/**
 * The two looks of the 3D view (spec 12, decision 0369): "working" is the view the model is planned in, with its
 * colours, glow, labels, grid and gizmo; "realistic" draws the same parts with the same camera as they will look —
 * materials, light and shadow, the room as a room. A look is a setting of the window (store/useUIStore viewLook),
 * never saved in the project, and it is a look, never a check.
 *
 * Nothing here loads the realistic look: its code is a part of the build of its own, fetched when the look is first
 * chosen (components/views3d/RealisticLook.tsx).
 */
export const VIEW_LOOKS = ['working', 'realistic'] as const
export type ViewLook = (typeof VIEW_LOOKS)[number]
export const isViewLook = (v: unknown): v is ViewLook => VIEW_LOOKS.includes(v as ViewLook)

/**
 * The light of the realistic look, as a person says it: daylight from the left, from the right or from the front
 * (where the main light stands, in the room's axes: left is the low end of x, the front the high end of z), or evening
 * light, warm and low. No list of renderer parameters; what each means in numbers is the realistic look's own
 * (components/views3d/realistic/lightRigs.ts).
 */
export const LIGHT_SETTINGS = ['dayLeft', 'dayRight', 'dayFront', 'evening'] as const
export type LightSetting = (typeof LIGHT_SETTINGS)[number]
export const DEFAULT_LIGHT: LightSetting = 'dayLeft'
export const isLightSetting = (v: unknown): v is LightSetting => LIGHT_SETTINGS.includes(v as LightSetting)

interface ViewState {
  activeView: ViewMode
  viewLayout: 'single' | 'quad'
  workspace: string
}

/**
 * Where the realistic look is offered: in the 3D view shown alone, in the design and the manufacturing workspace.
 * Not in the four views (they are for working: three of them are drawings), and not in the assembly workspace, which
 * shows a step, where the realistic look shows the piece as built.
 */
export const realisticOffered = (s: ViewState): boolean => s.activeView === '3d' && s.viewLayout === 'single' && s.workspace !== 'assembly'

/** Whether the canvas draws the realistic look now: it is offered and chosen */
export const realisticShown = (s: ViewState & { viewLook: ViewLook }): boolean => s.viewLook === 'realistic' && realisticOffered(s)

/** The sizes "Save picture" offers, px: the picture with its line below is exactly this size */
export interface PictureSize { id: string; width: number; height: number }
export const PICTURE_SIZES: readonly PictureSize[] = Object.freeze([
  { id: 'hd', width: 1920, height: 1080 },
  { id: 'qhd', width: 2560, height: 1440 },
  { id: 'uhd', width: 3840, height: 2160 },
  { id: 'square', width: 2000, height: 2000 },
  { id: 'small', width: 1280, height: 720 }
])
export const DEFAULT_PICTURE_SIZE = PICTURE_SIZES[0]
