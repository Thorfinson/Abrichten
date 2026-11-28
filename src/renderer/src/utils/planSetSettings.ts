import { create } from 'zustand'
import type { PlanSheetSpec } from './planSet'

/**
 * The sections a plan set draws besides its three views, as the plan set panel has them: one store, so the plan set
 * print and the workshop binder draw the same sheets. For this session; they are no part of the project file.
 */
export const usePlanSetSections = create<{ sections: PlanSheetSpec[]; set: (sections: PlanSheetSpec[]) => void }>((set) => ({
  sections: [],
  set: (sections) => set({ sections })
}))

/** The sections now, for a print outside React. */
export const currentSections = (): PlanSheetSpec[] => usePlanSetSections.getState().sections
