import { COMPENSATION_KINDS, type Board, type Compensation, type CompensationKind, type Project } from '../types/furniture'
import { cleanName } from './validateProject'
import { keyDimensionChecks, type KeyDimCheck } from './keyDims'
import { stepIndexOf } from './assemblySteps'
import { assemblyCounts } from './activeParts'
import type { RoomAxis } from './cutoutPlace'
import type { Texts } from './texts'
import { saidText } from './saidText'

/**
 * Levelling and compensation as a concept (decision 0153): a part — a shim, an adjustable foot, a levelling strip — is
 * marked as taking up a stated tolerance along a room axis (Board.compensation). A key dimension names the part that takes
 * up its deviation (KeyDimension.compensatedBy); here is said whether that part is marked so, along the dimension's axis,
 * and whether the model's deviation lies within its range. The assembly check says where compensation is planned: the
 * compensating parts a step installs, with what they take up. An annotation: nothing here changes a part, and a key
 * dimension stays "out" when the model is out — the range says only that the part can take it up when it is fitted.
 */

/** The most a part may be said to take up, mm */
export const MAX_COMPENSATION_MM = 1000
const AXES: readonly RoomAxis[] = ['x', 'y', 'z']
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const range = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= MAX_COMPENSATION_MM ? v : undefined)

/**
 * A compensation from a file or the store: a known kind and axis (else dropped), each range 0 to MAX_COMPENSATION_MM
 * (else that value is dropped), at least one of them above 0 (else the whole is dropped: it takes up nothing), a note of
 * one line. Unknown fields stay.
 */
export function cleanCompensation(v: unknown): Compensation | undefined {
  if (!isRecord(v)) return undefined
  if (!COMPENSATION_KINDS.includes(v.kind as CompensationKind) || !AXES.includes(v.axis as RoomAxis)) return undefined
  const { kind, axis, minusMm, plusMm, note, ...rest } = v
  const minus = range(minusMm), plus = range(plusMm)
  if (!(minus && minus > 0) && !(plus && plus > 0)) return undefined
  const words = cleanName(note, '')
  return { ...rest, kind: kind as CompensationKind, axis: axis as RoomAxis,
    ...(minus !== undefined ? { minusMm: minus } : {}), ...(plus !== undefined ? { plusMm: plus } : {}), ...(words ? { note: words } : {}) }
}

/** What a key dimension's compensating part says about it */
export type CompensationState =
  | 'missing'     // the part it names is not in the project
  | 'notCounting' // the part is in an assembly that does not count
  | 'notMarked'   // the part is not marked as taking up a tolerance
  | 'otherAxis'   // it takes up a tolerance along another axis than the dimension runs
  | 'within'      // the model's deviation lies within what it can take up
  | 'beyond'      // the model's deviation is larger than it can take up
  | 'planned'     // it can take up a deviation along the dimension; the model gives none to check (ok, to mark, not measured)

export interface CompensationNote {
  check: KeyDimCheck
  partId: string
  state: CompensationState
  compensation?: Compensation
  /** The compensating part, where the project has it: what holds its note in both languages */
  board?: Board
}

/** Whether a deviation (model − target, mm) lies within what the part can give: less by minusMm, more by plusMm. A
 *  dimension too large asks the part to give less, one too small to give more (the part in the chain between the faces). */
export function takesUp(c: Compensation, deviation: number): boolean {
  return deviation > 0 ? deviation <= (c.minusMm ?? 0) + 1e-6 : -deviation <= (c.plusMm ?? 0) + 1e-6
}

/** Per key dimension that names a compensating part: what that part says about it (CompensationState). */
export function compensationNotes(project: Pick<Project, 'assemblies' | 'keyDimensions'>, checks: KeyDimCheck[] = keyDimensionChecks(project)): CompensationNote[] {
  const boards = new Map(project.assemblies.flatMap((a) => a.boards).map((b) => [b.id, b]))
  const counts = new Set(project.assemblies.filter(assemblyCounts).flatMap((a) => a.boards.map((b) => b.id)))
  return checks.flatMap((check): CompensationNote[] => {
    const id = check.dim.compensatedBy
    if (!id) return []
    const part = boards.get(id)
    if (!part) return [{ check, partId: id, state: 'missing' }]
    if (!counts.has(id)) return [{ check, partId: id, state: 'notCounting', board: part }]
    const c = part.compensation
    if (!c) return [{ check, partId: id, state: 'notMarked', board: part }]
    const axis = check.axis ?? (check.dim.a.face[1] as RoomAxis)
    if (c.axis !== axis) return [{ check, partId: id, state: 'otherAxis', compensation: c, board: part }]
    if (check.state === 'out' && check.deviation !== null) return [{ check, partId: id, state: takesUp(c, check.deviation) ? 'within' : 'beyond', compensation: c, board: part }]
    return [{ check, partId: id, state: 'planned', compensation: c, board: part }]
  })
}

/** A warning: compensation named but not there, along another axis, or too small for the deviation */
export const isCompensationWarning = (n: CompensationNote): boolean => n.state !== 'within' && n.state !== 'planned'

/** The compensating parts that count, each with the key dimensions that name it */
export function compensatingParts(project: Pick<Project, 'assemblies' | 'keyDimensions'>, notes: CompensationNote[] = compensationNotes(project)): { board: Board; notes: CompensationNote[] }[] {
  return project.assemblies.filter(assemblyCounts).flatMap((a) => a.boards.filter((b) => b.compensation))
    .map((board) => ({ board, notes: notes.filter((n) => n.partId === board.id) }))
}

/**
 * Where compensation is planned at an assembly step (`stepId`): the compensating parts the step installs, with the key
 * dimensions that name them, and the notes of the key dimensions checked at this step whose compensating part is
 * missing, not marked, along another axis or too small.
 */
export function compensationAtStep(project: Pick<Project, 'assemblies' | 'keyDimensions' | 'assemblySteps'>, stepId: string): { parts: { board: Board; notes: CompensationNote[] }[]; warnings: CompensationNote[] } {
  const steps = project.assemblySteps ?? []
  const step = steps.find((s) => s.id === stepId)
  if (!step) return { parts: [], warnings: [] }
  const index = stepIndexOf(steps)
  const notes = compensationNotes(project)
  const parts = compensatingParts(project, notes).filter((p) => index.get(p.board.id) === steps.indexOf(step))
  const shown = new Set(parts.flatMap((p) => p.notes))
  const warnings = notes.filter((n) => isCompensationWarning(n) && !shown.has(n) && n.check.dim.checkStepId === stepId)
  return { parts, warnings: [...parts.flatMap((p) => p.notes.filter(isCompensationWarning)), ...warnings] }
}

type T = (key: string, values?: Record<string, unknown>) => string
const mm = (v: number | undefined, lang: string): string => (v ?? 0).toLocaleString(lang, { maximumFractionDigits: 1 })

/**
 * A key dimension's name inside a sentence (spec 13): a stated one's in the resolver's language, with its tag where it
 * stands in the other (utils/saidText); a niche size an appliance states (`from`, utils/installation) by the app's word
 * it was made with. Without a resolver, as the file holds it: for a caller whose area of spec 13 is not converted yet.
 */
export function keyDimensionName(c: Pick<KeyDimCheck, 'dim' | 'from'>, tx?: Texts): string {
  // text-ok: a niche size's name is the app's word, no text a person wrote; without a resolver the name as the file holds it
  if (c.from || !tx) return c.dim.name
  return saidText(tx, 'keyDimension', c.dim, 'name')
}

/**
 * "Stellfuß, Höhe −10 / +15 mm (Stellfuß 100–125)"; a side it does not give is left out ("+15 mm"). The note is a text
 * of the part (`from`): said in the resolver's language (utils/saidText); without `from`, as the file holds it.
 */
export function compensationText(c: Compensation, t: T, lang: string, from?: { tx: Texts; board: Board }): string {
  const range = [c.minusMm ? `−${mm(c.minusMm, lang)}` : '', c.plusMm ? `+${mm(c.plusMm, lang)}` : ''].filter(Boolean).join(' / ')
  // text-ok: without the part and a resolver (a caller whose area of spec 13 is not converted yet), the note as the file holds it
  const note = from ? saidText(from.tx, 'board', from.board, 'compensation.note') : c.note
  return t('modelling.comp.text', { kind: t(`modelling.comp.kind.${c.kind}`), axis: t(`modelling.comp.axis.${c.axis}`), range }) + (note ? ` (${note})` : '')
}

/** One note in words, naming the part by `label`, the key dimension and the part's note in the resolver's language (`tx`) */
export function compensationNoteText(n: CompensationNote, t: T, lang: string, label: (id: string) => string, tx?: Texts): string {
  return t(`modelling.comp.state.${n.state}`, {
    k: `K${n.check.n}`, name: keyDimensionName(n.check, tx), part: label(n.partId),
    deviation: n.check.deviation === null ? '' : `${n.check.deviation > 0 ? '+' : ''}${mm(n.check.deviation, lang)}`,
    range: n.compensation ? compensationText(n.compensation, t, lang, tx && n.board ? { tx, board: n.board } : undefined) : ''
  })
}
