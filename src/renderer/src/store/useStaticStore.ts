import { useMemo } from 'react'
import { create } from 'zustand'
import type { Assembly, CustomHardwareItem, Material } from '../types/furniture'
import { simulateStatics, type StaticSimulation } from '../services/static-sim'
import { useProjectStore } from './useProjectStore'
import { designLockedIn, useUIStore } from './useUIStore'
import { staticInputs } from '../utils/activeParts'
import { gradedMaterials } from '../utils/materialGrades'
import type { OutsideLoad } from '../utils/stability'

/** Exaggeration of the deformation drawn when it is shown. */
export const DEFORMATION_SCALE = 20
/** Load placed by a click in the "Last setzen" mode, kg (default of its field). */
export const DEFAULT_PLACE_KG = 10

/** What the heat map shows: stress / strength, or deflection against span/200. */
export type StaticResultType = 'stress' | 'deflection'
/** Colour range of the heat map, see `scaleMode` */
export type StaticScaleMode = 'model' | 'board' | 'absolute'

/** Highest field value of the rated boards (stress or sag share), the top of the 'model' colour range. */
export function modelFieldMax(sim: StaticSimulation, type: StaticResultType): number {
  let max = 0
  for (const r of sim.results.values()) {
    if (r.status === 'unsupported' || r.status === 'notChecked') continue
    const values = type === 'stress' ? r.field.u : r.field.sag
    for (let i = 0; i < values.length; i++) if (values[i] > max) max = values[i]
  }
  return max
}

interface StaticState {
  /** Draw the heat map displaced by the deflection × DEFORMATION_SCALE */
  showDeformation: boolean
  toggleDeformation: () => void
  resultType: StaticResultType
  setResultType: (t: StaticResultType) => void
  /** Contour lines at 25 / 50 / 75 / 100 % (of the colour scale) */
  showContours: boolean
  toggleContours: () => void
  /** Colour range: 'absolute' = 0 … 100 % (100 % = breaks), the default, so red always means what the legend
   *  says; 'model' = 0 … the highest value in the whole model (FEA style: hot spots show at any load level,
   *  but the most used board is red even at 3 %), 'board' = 0 … each board's own maximum */
  scaleMode: StaticScaleMode
  setScaleMode: (mode: StaticScaleMode) => void
  /** "Last setzen": a click on the top of a lying board places a load there */
  placingLoad: boolean
  setPlacingLoad: (on: boolean) => void
  placeKg: number
  setPlaceKg: (kg: number) => void
}

export const useStaticStore = create<StaticState>((set) => ({
  showDeformation: false,
  toggleDeformation: () => set((s) => ({ showDeformation: !s.showDeformation })),
  resultType: 'stress',
  setResultType: (resultType) => set({ resultType }),
  showContours: true,
  toggleContours: () => set((s) => ({ showContours: !s.showContours })),
  scaleMode: 'absolute',
  setScaleMode: (scaleMode) => set({ scaleMode }),
  placingLoad: false,
  setPlacingLoad: (placingLoad) => set({ placingLoad }),
  placeKg: DEFAULT_PLACE_KG,
  setPlaceKg: (placeKg) => set({ placeKg: Math.max(0, placeKg) })
}))

// One simulation shared by the heat map, its legend, the summary and the HUD light: it reruns only when
// the boards, the payload, the outside load of the stability check or the custom materials / hardware change. Inside, every
// board's finite-element solution is cached on its inputs (services/static-sim.ts), so a
// change re-solves only the boards it reaches.
let cache: {
  assemblies: Assembly[]; payloadKg: number; customMaterials?: Material[]; customHardware?: CustomHardwareItem[]
  hardwareBridges?: Record<string, [number, number]>; outsideLoad?: OutsideLoad; result: StaticSimulation
} | null = null

/**
 * The load simulation of the visible assemblies, memoised on its inputs. `outsideLoad`: someone leaning on the piece, for the
 * stability check (store/useUIStore staticOutsideLoad); missing: utils/stability DEFAULT_OUTSIDE_LOAD.
 */
export function staticSimulation(
  assemblies: Assembly[], payloadKg: number, customMaterials?: Material[], customHardware?: CustomHardwareItem[],
  hardwareBridges?: Record<string, [number, number]>, outsideLoad?: OutsideLoad
): StaticSimulation {
  if (cache && cache.assemblies === assemblies && cache.payloadKg === payloadKg &&
    cache.customMaterials === customMaterials && cache.customHardware === customHardware && cache.hardwareBridges === hardwareBridges &&
    cache.outsideLoad === outsideLoad) {
    return cache.result
  }
  // the one reading of what the statics see, shared with the AI context and outside scripts (utils/activeParts staticInputs)
  const { boards, options } = staticInputs({ assemblies, customMaterials, customHardware, hardwareBridges })
  const result = simulateStatics(boards, { payloadKg, ...options, ...(outsideLoad ? { outsideLoad } : {}) })
  cache = { assemblies, payloadKg, customMaterials, customHardware, hardwareBridges, outsideLoad, result }
  return result
}

/** React hook: the current load simulation. */
export function useStaticSimulation(): StaticSimulation {
  const assemblies = useProjectStore((s) => s.project.assemblies)
  // graded materials as their grade says (utils/materialGrades, decision 0154): the same list for the same project data
  const customMaterials = useProjectStore((s) => gradedMaterials(s.project))
  const customHardware = useProjectStore((s) => s.project.customHardware)
  const hardwareBridges = useProjectStore((s) => s.project.hardwareBridges)
  const payloadKg = useUIStore((s) => s.staticLoadKg)
  const outsideLoad = useUIStore((s) => s.staticOutsideLoad)
  return useMemo(() => staticSimulation(assemblies, payloadKg, customMaterials, customHardware, hardwareBridges, outsideLoad),
    [assemblies, payloadKg, customMaterials, customHardware, hardwareBridges, outsideLoad])
}

// Test/debug access, like __projectStore and __uiStore; __staticSimulation is the last run
// Placing a load changes the design: the assembly workspace switches it off
useUIStore.subscribe((s, prev) => {
  if (designLockedIn(s) && !designLockedIn(prev)) useStaticStore.getState().setPlacingLoad(false)
})

declare global { interface Window { __staticStore?: unknown; __staticSimulation?: () => StaticSimulation | null } }
if (typeof window !== 'undefined') {
  window.__staticStore = useStaticStore
  window.__staticSimulation = () => cache?.result ?? null
}
