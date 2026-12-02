import type { Project, Translations } from '../types/furniture'
import type { TextOwner } from '../utils/texts'
import type { Workspace } from './useUIStore'
import { keyCombo } from '../utils/shortcutKeys'
import type { EndCutProblem } from '../utils/endCuts'

/**
 * The assembly workspace (Montage) reads the design and writes only the assembly plan:
 * the steps, their order, titles, notes and which part goes into which step, and whether that
 * order is a suggestion or confirmed (assemblyOrderState, decision 0338). Everything
 * else — parts, joints, assemblies, parameters, materials, prices, hardware — belongs to
 * the design workspace (Entwurf). This is the one rule; the project store applies it to
 * every change (useProjectStore `set`), undo and redo apply it too (services/history.ts),
 * and the UI leaves out or greys what it would refuse (useDesignLocked). Each reads the
 * workspace shown from the one source below and asks this file what that workspace may change.
 *
 * Besides the plan, the assembly workspace keeps what is about the file, not the design:
 * the project's name, display unit and language, the language its texts are written in (textLanguage, decision 0422),
 * the time of the last change, and the record
 * of the printed plan sets (planSets: printing a set is about the documents, decision 0103), and the notes on the
 * findings of the checks that an earlier version left in the file (findingNotes: taking one away changes no part and
 * no output, decisions 0211, 0234).
 * A translation follows the lock of its text (decision 0422): it stands in the object that holds the text, so a step's
 * title in the other language changes where the step does, a part's name where the part does; of the project's own
 * texts only the name's translation changes beside the plan (projectTextsMayChange).
 * The manufacturing workspace is locked the same way (decision 0182): it reads the design and
 * its outputs, and releasing for cutting waits for the design workspace (decision 0081). It may change one thing more,
 * the workshop settings (sheet, kerf, rotation, grain; bar length, kerf, trim): they are set where the sheets are cut,
 * and a release still holds them, so a change there makes the outputs a draft again (decision 0320).
 */
const ASSEMBLY_FIELDS: ReadonlySet<string> = new Set<keyof Project>(['assemblySteps', 'assemblyOrderState', 'updatedAt', 'name', 'displayUnit', 'language', 'textLanguage', 'planSets', 'findingNotes'])
const MANUFACTURING_FIELDS: ReadonlySet<string> = new Set<string>([...ASSEMBLY_FIELDS, 'workshopSettings' satisfies keyof Project])

/** What each workspace but the design workspace may change; the design workspace changes everything */
const MAY_CHANGE: Record<Exclude<Workspace, 'design'>, ReadonlySet<string>> = { assembly: ASSEMBLY_FIELDS, manufacturing: MANUFACTURING_FIELDS }

/** The fields `workspace` may change; null: all of them. A workspace this file does not know is held to what the
 *  assembly workspace may change, never more. */
function fieldsOf(workspace: Workspace): ReadonlySet<string> | null {
  if (workspace === 'design') return null
  return MAY_CHANGE[workspace] ?? ASSEMBLY_FIELDS
}

/** True when `after` differs from `before` in anything `workspace` may not change (by default the workspace shown). */
export function refusesChange(before: Project, after: Project, workspace: Workspace = lockedNow()): boolean {
  if (before === after) return false
  const fields = fieldsOf(workspace)
  if (!fields) return false
  const keys = new Set([...Object.keys(before), ...Object.keys(after)])
  for (const key of keys) {
    if (fields.has(key)) continue
    if (key === 'translations' && projectTextsMayChange(before.translations, after.translations, fields)) continue
    if ((before as unknown as Record<string, unknown>)[key] !== (after as unknown as Record<string, unknown>)[key]) return true
  }
  return false
}

/** The first field a text's path names: "name", "roleFinishes" of "roleFinishes.worktop.note" */
const fieldOfPath = (path: string): string => path.split(/[.[]/)[0]

/**
 * Whether the project's own translations changed only where the workspace may change their texts (a translation follows
 * the lock of its text, decision 0422): the project's name, not the note of a role's finish or a grade's source. Its own
 * language and anything else of the field count as the design.
 */
function projectTextsMayChange(before: Translations | undefined, after: Translations | undefined, fields: ReadonlySet<string>): boolean {
  if (before === after) return true
  const b = (before ?? {}) as Record<string, unknown>, a = (after ?? {}) as Record<string, unknown>
  for (const key of new Set([...Object.keys(b), ...Object.keys(a)])) {
    if (b[key] === a[key]) continue
    if (key !== 'de' && key !== 'en') return false
    const was = (b[key] ?? {}) as Record<string, unknown>, now = (a[key] ?? {}) as Record<string, unknown>
    for (const path of new Set([...Object.keys(was), ...Object.keys(now)])) {
      if (was[path] !== now[path] && !fields.has(fieldOfPath(path))) return false
    }
  }
  return true
}

/** Where a text of each kind of object stands in the project: the field the lock reads for it */
const TEXT_HOME: Readonly<Record<Exclude<TextOwner, 'project' | 'entry' | 'bundle'>, keyof Project>> = {
  assembly: 'assemblies', board: 'assemblies', joint: 'assemblies', step: 'assemblySteps', roomElement: 'room', keyDimension: 'keyDimensions', hardware: 'customHardware'
}

/**
 * A text of a project's object, in either language, is read only in `workspace`: its translation follows the lock of
 * the text (decision 0422) — a part's name in the design workspace, a step's title in the assembly workspace too, the
 * project's name everywhere. The window greys a text's field and its other language by this; the store refuses by
 * refusesChange, which holds the same. The entries file's texts are the design module's (not this lock's).
 */
export function textLockedIn(workspace: Workspace, kind: TextOwner, path: string): boolean {
  const fields = fieldsOf(workspace)
  if (!fields || kind === 'entry' || kind === 'bundle') return false
  return !fields.has(kind === 'project' ? fieldOfPath(path) : TEXT_HOME[kind])
}

/** A text is read only in the workspace shown (textLockedIn) */
export const isTextLocked = (kind: TextOwner, path: string): boolean => textLockedIn(lockedNow(), kind, path)

/** True when `after` differs from `before` in anything the assembly workspace may not change: a change of the design. */
export function designChanged(before: Project, after: Project): boolean {
  return refusesChange(before, after, 'assembly')
}

/** The design is read only in `workspace`; with `field`: that field of the project is (the UI greys its controls by
 *  this, useDesignLocked, and the store refuses its change by refusesChange — the same sets). */
export function lockedIn(workspace: Workspace, field?: keyof Project): boolean {
  const fields = fieldsOf(workspace)
  return fields !== null && (field === undefined || !fields.has(field))
}

/** What was refused: a change, an undo or a redo of the design in the assembly workspace, a change that
 *  would put a part beyond the bounds a file may hold (`outOfRange`, store/useProjectStore `set`), or an end cut
 *  that does not read or does not fit its part (`endCuts.…` with the rule that refuses it, utils/endCuts, decision
 *  0379). This is the one channel by which the project store tells the user that it refused something (a toast, App.tsx). */
export type LockedKind = 'change' | 'undo' | 'redo' | 'outOfRange' | `endCuts.${EndCutProblem}`

let lockedNow: () => Workspace = () => 'design'
let notice: (kind: LockedKind) => void = () => {}

/** The design is read-only now (a workspace but the design workspace is shown); with `field`: that field of the project
 *  is. Its one source is the UI store's workspace, which registers itself here (store/useUIStore.ts); a script names
 *  its own (scripts/edit-project.mjs). */
export const isDesignLocked = (field?: keyof Project): boolean => lockedIn(lockedNow(), field)

/** Where the lock reads the workspace shown */
export function setDesignLockSource(source: () => Workspace): void {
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
 * Runs `fn` and hands what the store refuses meanwhile to `take` instead of the window's notice: for a run whose
 * refusals are its result (the actions of a script or of a proposal, store/projectActions.ts runActions), never a toast.
 */
export function withLockedNotices<T>(take: (kind: LockedKind) => void, fn: () => T): T {
  const before = notice
  notice = take
  try {
    return fn()
  } finally {
    notice = before
  }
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
  // an end cut that was refused: the rule in the words every output says it with (endCut.problem)
  if (kind.startsWith('endCuts.')) return t('endCut.refused', { why: t(`endCut.problem.${kind.slice('endCuts.'.length)}`, {}) })
  return t(`designLock.${kind}`, { key: keyCombo('1', ['cmd'], mac), undo: keyCombo('Z', ['cmd'], mac), redo: keyCombo('Z', ['cmd', 'shift'], mac) })
}
