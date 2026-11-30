import { RIGHT_COLUMN_PX } from '../layout/layoutRules'

/*
 * How the manufacturing workspace shares its main area between the docked output and the model (decision 0328) — pure
 * rules, free of React, so a unit test can import them (tests/unit/output-dock.test.mjs).
 *
 * The main area is what lies right of the workspace's column. With an output open it holds the output's pane, a divider
 * one can drag, and the model; with none, the model alone, as in the design workspace.
 */

/** The model keeps at least this width (px) beside a docked output, while it is shown. A case of its own beside the
 *  560 px of decision 0287 (layoutRules MIN_CANVAS_PX), which holds while no output is docked: here the output is what
 *  is read, and the model is the smaller, linked view. */
export const MIN_MODEL_PX = 360
/** The docked output keeps at least this width (px) — unless the model's minimum leaves it less: the model's wins */
export const MIN_OUTPUT_PX = 420
/** The divider between the output and the model (px) */
export const OUTPUT_DIVIDER_PX = 6
/** In a window narrower than this (px) the model starts hidden, until the person shows it */
export const MODEL_STARTS_HIDDEN_BELOW_PX = 1280

/** Whether the model is shown beside a docked output: the person's choice once made, else by the window's width */
export function modelShownIn(windowWidth: number, choice: boolean | null): boolean {
  return choice ?? windowWidth >= MODEL_STARTS_HIDDEN_BELOW_PX
}

/** The widest the output's pane may be beside the shown model in an area this wide (px): the model keeps its minimum */
export const maxOutputWidth = (area: number): number => Math.max(0, area - OUTPUT_DIVIDER_PX - MIN_MODEL_PX)
/** The narrowest: its own minimum, or what the model's minimum leaves when that is less */
export const minOutputWidth = (area: number): number => Math.min(MIN_OUTPUT_PX, maxOutputWidth(area))

/**
 * The width of the output's pane (px) beside the shown model, for a main area `area` px wide and the remembered share:
 * the share of the area, at least the pane's minimum, and never so wide that the model has less than its own.
 */
export function outputWidth(area: number, share: number): number {
  return Math.round(Math.min(Math.max(share * area, minOutputWidth(area)), maxOutputWidth(area)))
}

/** The share a pane `width` px wide has of an area `area` px wide, within the same bounds (what a drag of the divider gives) */
export function outputShareAt(width: number, area: number): number | null {
  if (!(area > 0)) return null
  const bounded = Math.min(Math.max(width, minOutputWidth(area)), maxOutputWidth(area))
  const share = bounded / area
  return share > 0 && share < 1 ? share : null
}

/**
 * The same bounds as CSS, for the pane's style: its width follows the area without a measurement, so a window resize
 * needs no render. `width`, `minWidth` and `maxWidth` of the pane inside the area.
 */
export function outputWidthStyle(share: number): { width: string; minWidth: string; maxWidth: string } {
  const max = `calc(100% - ${OUTPUT_DIVIDER_PX + MIN_MODEL_PX}px)`
  return { width: `${Math.round(share * 10000) / 100}%`, minWidth: `min(${MIN_OUTPUT_PX}px, ${max})`, maxWidth: max }
}

/**
 * How the right column (the findings) sits while an output is docked. `space` is the width the output, the model and
 * the column share. With the model shown the column docks while the output and the model keep their minimums beside
 * it, else it lies over the model's right edge, as decision 0287 lays it over the canvas. With the model hidden there
 * is no canvas to lie over: it docks beside the output, which gives way.
 */
export function rightColumnBesideOutput(space: number, modelShown: boolean): 'docked' | 'overlay' {
  if (!modelShown) return 'docked'
  return space - RIGHT_COLUMN_PX >= MIN_OUTPUT_PX + OUTPUT_DIVIDER_PX + MIN_MODEL_PX ? 'docked' : 'overlay'
}
