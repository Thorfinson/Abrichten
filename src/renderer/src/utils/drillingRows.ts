import { create } from 'zustand'
import { numberFieldValue } from './units'
import { DEFAULT_ROWS, type RowSettings, type RowsMode } from './drillings'

/**
 * The settings of the 32 mm rows (where they go, pitch, distances, hole size) and whether hardware bores are
 * drilled, as the drilling panel shows them. One store, so the drilling list, the shop drawings and the DXF —
 * from the cutting list or the shop drawings — drill the same rows (utils/drillings collectDrillings). For this
 * session; they are no part of the project file. The fields keep their text as typed: an empty one is no
 * number, and no rows are drilled from it (never a silent 0).
 */
export interface RowFields {
  mode: RowsMode
  spacing: string
  startOffset: string
  sideInset: string
  diameter: string
  depth: string
  minHeight: string
  fromHardware: boolean | null
}

const text = (n: number | null): string => (n === null ? '' : String(n))
const START: RowFields = {
  mode: DEFAULT_ROWS.mode, spacing: text(DEFAULT_ROWS.spacing), startOffset: text(DEFAULT_ROWS.startOffset), sideInset: text(DEFAULT_ROWS.sideInset),
  diameter: text(DEFAULT_ROWS.diameter), depth: text(DEFAULT_ROWS.depth), minHeight: text(DEFAULT_ROWS.minHeight), fromHardware: DEFAULT_ROWS.fromHardware
}

export const useRowFields = create<RowFields & { set: (patch: Partial<RowFields>) => void }>((set) => ({ ...START, set: (patch) => set(patch) }))

/** The settings as numbers (an empty field: null). */
export function rowSettings(f: RowFields): RowSettings {
  return {
    mode: f.mode, fromHardware: f.fromHardware,
    spacing: numberFieldValue(f.spacing), startOffset: numberFieldValue(f.startOffset), sideInset: numberFieldValue(f.sideInset),
    diameter: numberFieldValue(f.diameter), depth: numberFieldValue(f.depth), minHeight: numberFieldValue(f.minHeight)
  }
}

/** The settings now, for an export outside React. */
export const currentRowSettings = (): RowSettings => rowSettings(useRowFields.getState())
