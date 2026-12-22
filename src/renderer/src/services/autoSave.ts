import { create } from 'zustand'
import type { Project } from '../types/furniture'
import type { FileRevision } from '../../../shared/projectFile'
import { useProjectStore } from '../store/useProjectStore'
import { useUIStore } from '../store/useUIStore'
import { releaseTime } from '../utils/releaseText'
import { backupAutoSave, saveProjectToDB, type LastCopy } from './storage'
import { IS_WEB_PAGE } from './webPage'

/*
 * When the project in the window is written into the app's own database (services/storage.ts), and what the window may
 * say about that copy (decision 0470). It is no part of a component: a drawing fault takes the window's components
 * away, and the copy must be written then too. The project file on disk is not touched here; only "Save" writes it.
 *
 *  - in a pause: QUIET_MS after the last change;
 *  - during steady work: at the latest LONGEST_WAIT_MS after the first change the copy does not hold;
 *  - at once: when the window is hidden or closed, when a drawing fault is caught (components/ErrorBoundary.tsx), and
 *    after every open and save (services/projectFile.ts).
 *
 * A project the window broke with may break it again at the next start. So the copy written then does not simply replace
 * the one before: that one, the last state the window could show, is kept beside it until the window has shown
 * something newer (LastCopy).
 *
 * On the web page nothing is stored (services/webPage.ts): this is never started there.
 */

/** A pause this long after the last change, and the copy is written: between two edits, where nobody waits */
export const QUIET_MS = 3000
/**
 * How old the copy may get during steady work: what a crash takes is one or two edits. Writing the example project
 * (182 parts, with its saved version beside it) keeps the window's thread busy for a few milliseconds, far less than a
 * frame may take, so a drag is not held up and needs no exception (decision 0470 has the numbers).
 */
export const LONGEST_WAIT_MS = 5000

/** What the copy holds: the project as it is, the version last saved, and the file that version is */
export interface Held { project: Project; saved: Project | null; file: FileRevision | null }

/** What is known of the copy in the app's database */
export interface CopyState {
  /** The start has looked for the copy of the last time. Before that nothing is written over it */
  ready: boolean
  /** When the copy was written (ISO); null: none is known */
  at: string | null
  /** The copy holds what the window holds now (or there is nothing to keep: a new project nobody changed) */
  current: boolean
  /** Why the last try to write it failed; null: it did not. The copy is then the one before, of `at` */
  failed: string | null
}

/** What the start found, when it hands the writing over (services/projectFile.ts restore) */
export interface Found {
  /** When the copy was written (ISO); null: there is none, or its build did not record it */
  at: string | null
  /** The window holds exactly what the copy holds, or both hold nothing yet: nothing to write until something changes */
  asStored: boolean
  /** A copy may lie in the database that could not be read: it is set aside before the first write */
  unread?: boolean
}

export interface AutoSaveDeps {
  held: () => Held
  /** Writes the copy, and does with the one before what `last` says; when (ISO), or null when nothing is stored here */
  write: (held: Held, last: LastCopy) => Promise<string | null>
  /** Moves a copy that could not be read out of the way */
  setAside: () => Promise<unknown>
}

export function createAutoSave({ held, write, setAside }: AutoSaveDeps) {
  const state = create<CopyState>(() => ({ ready: false, at: null, current: false, failed: null }))
  /** What the copy holds, as the window held it: an undo back to it needs no write */
  let copy: Held | null = null
  let unread = false
  /** The project the copy is of, also where the copy is to be written once more; and those the window broke with */
  let copied: Project | null = null
  const broke = new WeakSet<Project>()
  /** Since when a change waits to be written */
  let since: number | null = null
  let timer: ReturnType<typeof setTimeout> | null = null

  const isCurrent = (): boolean => {
    const now = held()
    return copy !== null && copy.project === now.project && copy.saved === now.saved && copy.file === now.file
  }
  const stop = (): void => {
    if (timer) clearTimeout(timer)
    timer = null
  }
  const writeIn = (ms: number): void => {
    stop()
    timer = setTimeout(() => void store(), Math.max(0, ms))
  }

  /** True when the copy holds what the window holds: nothing waits then, and a failure before it no longer matters */
  function settled(): boolean {
    if (!isCurrent()) return false
    stop()
    since = null
    state.setState({ current: true, failed: null })
    return true
  }

  /** The window's project changed: the pause begins anew, the longest wait does not */
  function changed(): void {
    if (!state.getState().ready || settled()) return
    if (state.getState().current) state.setState({ current: false })
    since ??= Date.now()
    writeIn(Math.min(QUIET_MS, since + LONGEST_WAIT_MS - Date.now()))
  }

  /** What becomes of the copy before, now that `project` is written over it */
  function lastFor(project: Project): LastCopy {
    if (project === copied) return 'leave'
    if (!broke.has(project)) return 'drop'
    return copied && broke.has(copied) ? 'leave' : 'keep'
  }

  /** Writes the copy now, unless it holds everything already. True when it holds what the window holds */
  async function store(): Promise<boolean> {
    if (!state.getState().ready) return false
    if (settled()) return true
    stop()
    since = null
    const now = held()
    try {
      if (unread) {
        await setAside()
        unread = false
      }
      const at = await write(now, lastFor(now.project))
      if (at === null) return false
      copy = now
      copied = now.project
      state.setState({ at, current: isCurrent(), failed: null })
      // the window changed while the copy was written, also by an undo back to what the copy before held
      if (!isCurrent() && !timer) changed()
    } catch (err) {
      if (settled()) return true
      if (state.getState().failed === null) console.error('Auto-save failed:', err)
      state.setState({ failed: err instanceof Error ? err.message : String(err) })
      // tried again also when nothing changes any more: a disk that was full may have room again
      if (!timer) writeIn(LONGEST_WAIT_MS)
      return false
    }
    return isCurrent()
  }

  /** The window broke with the project it holds: written at once, and the copy before it is kept beside */
  function fault(): Promise<boolean> {
    broke.add(held().project)
    return store()
  }

  /** The start has looked for the copy: from now on changes are written */
  function begin(found: Found): void {
    copy = found.asStored ? held() : null
    copied = held().project
    unread = found.unread === true
    state.setState({ ready: true, at: found.at, failed: null })
    changed()
  }

  return { state, changed, store, fault, begin }
}

/** The window's one auto-save */
export const autoSave = createAutoSave({
  held: () => {
    const { project, savedProject } = useProjectStore.getState()
    return { project, saved: savedProject, file: useUIStore.getState().projectFile }
  },
  write: ({ project, saved, file }, last) => saveProjectToDB(project, saved, file, last),
  setAside: backupAutoSave
})

/** Listens to the project and to the window. Called once, before the window is drawn (main.tsx) */
export function startAutoSave(): void {
  if (IS_WEB_PAGE) return
  useProjectStore.subscribe(autoSave.changed)
  // hidden first, then gone: a closed or reloaded window says at least one of the two
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void autoSave.store() })
  window.addEventListener('pagehide', () => void autoSave.store())
}

/** When the copy was written, for a person: the time of day, with the day when it was not today */
export function copyTime(at: string, lang: string, now = new Date()): string {
  const d = new Date(at)
  if (d.toDateString() !== now.toDateString()) return releaseTime(at, lang)
  return d.toLocaleTimeString(lang === 'de' ? 'de-DE' : 'en-GB', { hour: '2-digit', minute: '2-digit' })
}
