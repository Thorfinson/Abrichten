import { create } from 'zustand'

/**
 * Which modelling tool's dialog is open (decisions 0150–0158): a view state of the window, not saved, not in the
 * project. One at a time; the dialogs close themselves with Esc (components/modelling/ToolDialog). Kept apart from the
 * UI store so the tools add no flag to its list of panels.
 */
export type ModellingTool = 'hub' | 'plane' | 'split' | 'notch' | 'contacts' | 'sameMaterial' | 'variants' | 'replace'

export interface ReplaceRequest {
  kind: 'material' | 'hardware'
  id: string
  /** its name, as the panel shows it */
  name: string
}

interface ModellingState {
  tool: ModellingTool | null
  /** the item to replace before it is deleted (tool 'replace') */
  replace: ReplaceRequest | null
  open: (tool: ModellingTool) => void
  askReplace: (request: ReplaceRequest) => void
  close: () => void
}

export const useModellingStore = create<ModellingState>((set) => ({
  tool: null,
  replace: null,
  open: (tool) => set({ tool, replace: null }),
  askReplace: (request) => set({ tool: 'replace', replace: request }),
  close: () => set({ tool: null, replace: null })
}))

declare global { interface Window { __modellingStore?: unknown } }
if (typeof window !== 'undefined') window.__modellingStore = useModellingStore
