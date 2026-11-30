import { create } from 'zustand'
import type { FindingsNow } from '../utils/findingStates'
import type { AttachmentFile } from '../../../shared/bundle'
import type { DesignFile, DesignProblem } from './designModel'
import type { DesignFilter } from './designChecks'

/**
 * What the window holds of the design module (decision 0070): the entries file beside the project file the
 * window holds, as last read or written, and the entries panel. Apart from the project store: entries are not
 * part of the project, its undo history or its unsaved marker, and the app's core reads nothing here.
 *  - off: no project file held (a new project, the sample, the browser without the main process);
 *  - none: no entries file next to it — the module is off and nothing of it is shown;
 *  - loaded: read and usable;
 *  - invalid: read, but with problems: shown with them, never written;
 *  - unavailable: there, but cannot be read (said once in the panel and the light).
 */
export type DesignStatus = 'off' | 'none' | 'loaded' | 'invalid' | 'unavailable'

export interface DesignState {
  status: DesignStatus
  /** the entries file's name, for display (the main process keeps its path) */
  name: string | null
  /** sha256 of the file as last read or written; null when there is none */
  hash: string | null
  /** the project file it lies beside (FileRevision.target) */
  projectTarget: string | null
  design: DesignFile | null
  problems: DesignProblem[]
  unknown: string[]
  /** written by a newer build: shown, never written */
  newer: boolean
  /** why it cannot be read (status unavailable) */
  reason: string | null
  /**
   * The files in attachments/ beside the held project file (in the tab, on the web page), as last listed, each with the
   * hash of its bytes: what an entry's attachment is read against, and what a new one is written against (decision
   * 0355). Null: not listed (no project file held, or a bridge without attachments).
   */
  attachments: AttachmentFile[] | null
  showPanel: boolean
  filter: DesignFilter
  /** the entry the panel opened at */
  focus: string | null
  /**
   * The findings of the checks as the window has them now (utils/findingStates FindingsNow), handed over by the list of
   * findings (components/findings/designFindings): what an entry's pointer at a finding is read against, and what a new
   * one is written against. They name the version of the model they were worked out for; for another one they are not
   * read. Null: none handed over yet.
   */
  findings: FindingsNow | null
  setShowPanel: (show: boolean, focus?: string | null) => void
  setFilter: (filter: DesignFilter) => void
  setFindings: (findings: FindingsNow | null) => void
}

export const OFF: Pick<DesignState, 'status' | 'name' | 'hash' | 'projectTarget' | 'design' | 'problems' | 'unknown' | 'newer' | 'reason' | 'attachments'> = {
  status: 'off', name: null, hash: null, projectTarget: null, design: null, problems: [], unknown: [], newer: false, reason: null, attachments: null
}

export const useDesignStore = create<DesignState>()((set) => ({
  ...OFF,
  showPanel: false,
  filter: 'all',
  focus: null,
  findings: null,
  setShowPanel: (show, focus = null) => set({ showPanel: show, focus: show ? focus : null }),
  setFilter: (filter) => set({ filter }),
  setFindings: (findings) => set({ findings })
}))

/** The module shows itself: an entries file lies beside the project file (read, or with its problems) */
export const designShown = (s: Pick<DesignState, 'status'>): boolean => s.status === 'loaded' || s.status === 'invalid' || s.status === 'unavailable'

// Test/debug access, like __projectStore and __uiStore
declare global { interface Window { __designStore?: unknown } }
if (typeof window !== 'undefined') {
  window.__designStore = useDesignStore
}
