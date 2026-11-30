import { create } from 'zustand'
import { nextRightPane, type RightPane } from './layoutRules'

/**
 * Which pane the right column shows in front (components/layout/RightColumn, decision 0287): the docked properties
 * card, the findings, the assistant. Kept apart from the column, so it survives the column moving between docked and
 * laid over the canvas.
 */
interface RightColumnState {
  /** The pane in front; null with nothing open */
  front: RightPane | null
  /** The panes open at the last change */
  open: RightPane[]
  /** The open panes changed, or a part was chosen anywhere but in the list of findings (`cardAsked`) */
  update: (open: RightPane[], cardAsked?: boolean) => void
  /** The person picks a pane's tab (or its light) */
  show: (pane: RightPane) => void
}

export const useRightColumn = create<RightColumnState>((set, get) => ({
  front: null,
  open: [],
  update: (open, cardAsked = false) => {
    const s = get()
    const front = nextRightPane(s.open, open, s.front, cardAsked)
    if (front !== s.front || open.join() !== s.open.join()) set({ front, open })
  },
  show: (pane) => { if (get().open.includes(pane) && get().front !== pane) set({ front: pane }) }
}))
