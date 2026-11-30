import type { Project } from '../types/furniture'
import type { Workspace } from './useUIStore'
import { keyCombo } from '../utils/shortcutKeys'

/**
 * The assembly workspace (Montage) reads the design and writes only the assembly plan:
 * the steps, their order, titles, notes and which part goes into which step. Everything
 * else — parts, joints, assemblies, parameters, materials, prices, hardware — belongs to
 * the design workspace (Entwurf). This is the one rule; the project store applies it to
 * every change (useProjectStore `set`), undo and redo apply it too (services/history.ts),
 * and the UI leaves out or greys what it would refuse (useDesignLocked).
 *
 * Besides the plan, the assembly workspace keeps what is about the file, not the design:
 * the project's name, display unit and language, the time of the last change, and the record
 * of the printed plan sets (planSets: printing a set is about the documents, decision 0103), and the notes on the
 * findings of the checks that an earlier version left in the file (findingNotes: taking one away changes no part and
 * no output, decisions 0211, 0234).
 * The manufacturing workspace is locked the same way (decision 0182): it reads the design and
 * its outputs, and releasing for cutting waits for the design workspace (decision 0081).
 */
const ASSEMBLY_FIELDS: ReadonlySet<string> = new Set<keyof Project>(['assemblySteps', 'updatedAt', 'name', 'displayUnit', 'language', 'planSets', 'findingNotes'])

/** True when `after` differs from `before` in anything the assembly workspace may not change. */
export function designChanged(before: Project, after: Project): boolean {
  if (before === after) return false
  const keys = new Set([...Object.keys(before), ...Object.keys(after)])
  for (const key of keys) {
    if (ASSEMBLY_FIELDS.has(key)) continue
    if ((before as unknown as Record<string, unknown>)[key] !== (after as unknown as Record<string, unknown>)[key]) return true
  }
  return false
}

/** What was refused: a change, an undo or a redo of the design in the assembly workspace, or a change that
 *  would put a part beyond the bounds a file may hold (`outOfRange`, store/useProjectStore `set`). This is
 *  the one channel by which the project store tells the user that it refused something (a toast, App.tsx). */
export type LockedKind = 'change' | 'undo' | 'redo' | 'outOfRange'

let lockedNow: () => boolean = () => false
let notice: (kind: LockedKind) => void = () => {}

/** The design is read-only now (the assembly workspace is shown). Its one source is the
 *  UI store's workspace, which registers itself here (store/useUIStore.ts). */
export const isDesignLocked = (): boolean => lockedNow()

export function setDesignLockSource(source: () => boolean): void {
  lockedNow = source
}

/** How the app tells the user that something belongs to the design (a toast; App.tsx). */
export function setDesignLockedNotice(fn: (kind: LockedKind) => void): void {
  notice = fn
}

export function tellDesignLocked(kind: LockedKind): void {
  notice(kind)
}

/**
 * The hint of a control the lock greys, naming the workspace shown ("In der Montage nur zum Lesen – …", "In der Fertigung
 * nur zum Lesen – …"): the manufacturing workspace reads the design as the assembly workspace does, and says so in its
 * own name (useDesignHint). `mac`: name ⌘ instead of Ctrl (default: the platform the page runs on).
 */
export function readOnlyHintText(t: (key: string, values: Record<string, string>) => string, workspace: Workspace, mac?: boolean): string {
  return t(workspace === 'manufacturing' ? 'designLock.readOnlyManufacturing' : 'designLock.readOnly', { key: keyCombo('1', ['cmd'], mac) })
}

/**
 * The sentence for a refusal, with the keys it names: one text per kind, so the window (App.tsx, a toast)
 * and a script (scripts/edit-project.mjs, its refusal) say the same. `mac`: name ⌘ instead of Ctrl
 * (default: the platform the page runs on).
 */
export function lockedNoticeText(t: (key: string, values: Record<string, string>) => string, kind: LockedKind, mac?: boolean): string {
  return t(`designLock.${kind}`, { key: keyCombo('1', ['cmd'], mac), undo: keyCombo('Z', ['cmd'], mac), redo: keyCombo('Z', ['cmd', 'shift'], mac) })
}
