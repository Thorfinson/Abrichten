import type {
  Assembly, AssemblyStep, Board, BoardRole, CustomHardwareItem, FastenerType, HeadType, Joint, JointType, Lang, Project, TextDoor, TranslatedText, Translations
} from '../types/furniture'
import { baseOf, isLang, otherLang, shownText, textHash, textsOf, textState, withAppText, type Texts } from './texts'
import { saidText } from './saidText'
import { hardwareById } from '../data/hardware'
import { simulateStatics, type StaticSimulation } from '../services/static-sim'
import type { StaticStatus } from '../services/static-calc'
import { activeAssemblies, activeJoints, staticInputs } from './activeParts'
import { assemblyPath, treeOrder } from './assemblyTree'
import { boardFace } from './boardFace'
import { cuttingDims } from './cuttingDims'
import { fastenerPath } from './fastenerPath'
import { worldAligned } from './projection'
import { reachBlocks, type ToolBlock } from './toolPath'
import { insertionOf, WAY_IN_ORDER, type PartInsertion } from './insertionWays'
import { sharedName } from './nameWords'
import { partLabels, partLabelsIn, partTitle } from './partLabel'
import { builtAsOne, partsAfterTheirLoad, restingOn, restingOnMissing } from './restingOn'
import type { TipDirection } from './stability'
import { onePartOf, withinOnePart } from './supplyUnits'

/**
 * Assembly instruction (Montage): ordered steps, each installing some boards.
 * Only the boards are stored per step; everything else is derived here, so it
 * can never go stale — a joint belongs to the step in which the second of its
 * two boards is installed (that is when it can be made), and the fasteners of a
 * step are those of its joints. Two exceptions (decision 0472): a joint within a
 * piece that an earlier step glues (gluedAt) is made there, and one between two
 * plates that are one part to order is made in no step (utils/supplyUnits
 * withinOnePart). Like every list, only visible assemblies count.
 */

const NO_STEPS = new Map<string, number>()
const indexCache = new WeakMap<AssemblyStep[], Map<string, number>>()

/** Step index of every planned board (a board counts in its first step); cached per steps array. */
export function stepIndexOf(steps: AssemblyStep[] | undefined): Map<string, number> {
  if (!steps || steps.length === 0) return NO_STEPS
  let index = indexCache.get(steps)
  if (!index) {
    index = new Map()
    steps.forEach((s, i) => { for (const id of s.boardIds) if (!index!.has(id)) index!.set(id, i) })
    indexCache.set(steps, index)
  }
  return index
}

/** How a board shows in the step view: as usual (no steps), installed earlier, installed now, not yet, or — in the view,
 *  while the shown step holds no part — not planned yet, shown faint to be picked (E30). */
export type StepState = 'normal' | 'earlier' | 'current' | 'hidden' | 'unplanned'

/** What the parts of a step are read from: the parts, the steps, and how the materials are bought, which says what is one
 *  part to order (utils/supplyUnits onePartOf) */
type Stepped = Pick<Project, 'assemblies' | 'assemblySteps'> & Partial<Pick<Project, 'customMaterials' | 'materialStock'>>

/** Step `current` holds no part (a board counts in its first step): a new, empty step */
export function stepIsEmpty(steps: AssemblyStep[] | undefined, current: number): boolean {
  const step = steps?.[current]
  if (!step) return false
  const at = stepIndexOf(steps)
  return step.boardIds.every((id) => at.get(id) !== current)
}

/**
 * The pieces made at step `current` (decision 0466): a step built on the bench that installs no part is where what is
 * glued along its length (utils/restingOn builtAsOne) and goes in whole at a later step is glued before. With several
 * such steps a piece is made in the last one before it goes in. In the order the pieces are needed, the largest part of
 * each first; the plates of one bought profile (utils/supplyUnits onePartOf) are no glued piece. Empty for every other step.
 */
export function gluedAt(project: Stepped, current: number): string[][] {
  const steps = project.assemblySteps
  const makes = (i: number): boolean => steps?.[i]?.bench === true && stepIsEmpty(steps, i)
  if (!steps || !makes(current)) return []
  const next = steps.findIndex((_, i) => i > current && makes(i))
  const at = stepIndexOf(steps)
  const boards = new Map(activeAssemblies(project).flatMap((a) => a.boards).map((b) => [b.id, b]))
  const one = onePartOf(project)
  const size = (id: string): number => { const b = boards.get(id)!; return b.width * b.height * b.depth }
  return builtAsOne({ assemblies: project.assemblies })
    .filter((ids) => {
      const goesIn = at.get(ids[0])
      return goesIn !== undefined && goesIn > current && (next < 0 || goesIn < next) && ids.every((id) => at.get(id) === goesIn)
        && new Set(ids.map((id) => one.get(id) ?? id)).size > 1
    })
    .map((ids) => [...ids].sort((a, b) => size(b) - size(a)))
    .sort((p, q) => at.get(p[0])! - at.get(q[0])!)
}

/**
 * The state of a board while step `current` is shown (current < 0: no step view). A piece glued at the step (gluedAt) is
 * its own, though it goes in later. Unplanned boards are hidden — except in
 * the view (`view`: the 3D boards and what picks them) while the shown step holds no part yet: then they show faint,
 * 'unplanned', so they can be picked and put into it (E30: an empty first step left nothing to pick). The pictures of the
 * instruction never show them.
 */
export function boardStepState(project: Stepped, current: number, boardId: string, view = false): StepState {
  const steps = project.assemblySteps
  if (!steps || steps.length === 0 || current < 0) return 'normal'
  const i = stepIndexOf(steps).get(boardId)
  if (i === undefined) return view && stepIsEmpty(steps, current) ? 'unplanned' : 'hidden'
  if (i > current) return gluedAt(project, current).some((ids) => ids.includes(boardId)) ? 'current' : 'hidden'
  return i === current ? 'current' : 'earlier'
}

/**
 * The boards the step view hides while step `current` is shown (current < 0: no step
 * view, nothing hidden): parts of later steps, but not the pieces glued at this one (gluedAt), and parts in no step. One rule for
 * everything that shows or picks parts in the assembly workspace — the 3D boards
 * (boardStepState), the layers drawn over them, ⌘A and the marquee.
 */
export function stepHiddenIds(project: Stepped, current: number): Set<string> {
  const hidden = new Set<string>()
  const steps = project.assemblySteps
  if (!steps || steps.length === 0 || current < 0) return hidden
  const at = stepIndexOf(steps)
  // while the shown step holds no part, the parts in no step can be seen and picked (E30, boardStepState)
  const pickUnplanned = stepIsEmpty(steps, current)
  const glued = new Set(gluedAt(project, current).flat())
  for (const a of project.assemblies) {
    for (const b of a.boards) {
      const i = at.get(b.id)
      if ((i === undefined && !pickUnplanned) || (i !== undefined && i > current && !glued.has(b.id))) hidden.add(b.id)
    }
  }
  return hidden
}

/**
 * Steps checked against the project's boards: unknown ids go, and a board stays only
 * in the first step that lists it. The same array when nothing had to change.
 */
export function cleanSteps(steps: AssemblyStep[], boardIds: ReadonlySet<string>): AssemblyStep[] {
  const seen = new Set<string>()
  let changed = false
  const out = steps.map((s) => {
    const ids = s.boardIds.filter((id) => {
      const ok = boardIds.has(id) && !seen.has(id)
      seen.add(id)
      return ok
    })
    if (ids.length === s.boardIds.length) return s
    changed = true
    return { ...s, boardIds: ids }
  })
  return changed ? out : steps
}

// ── Editing the steps: split, merge, keep the ids others name ───────────────────

/**
 * The step `stepId` split in two: `boardIds` (those of them in the step) go into a new step `added` right after it,
 * the rest stays, each in its order. Unchanged (the same array) when none or all of the step's parts would move. The
 * step that stays keeps its title, note and their translations; both are built on the bench where the step was; the new one takes `added`'s title and translations
 * (splitTitle: in both languages where the step's title is).
 */
export function splitStep(steps: AssemblyStep[], stepId: string, boardIds: string[], added: { id: string; title: string; translations?: Translations }): AssemblyStep[] {
  const i = steps.findIndex((s) => s.id === stepId)
  if (i < 0) return steps
  const move = new Set(boardIds.filter((id) => steps[i].boardIds.includes(id)))
  if (move.size === 0 || move.size === steps[i].boardIds.length) return steps
  const stay: AssemblyStep = { ...steps[i], boardIds: steps[i].boardIds.filter((id) => !move.has(id)) }
  const next: AssemblyStep = { id: added.id, title: added.title, boardIds: steps[i].boardIds.filter((id) => move.has(id)), ...(steps[i].bench ? { bench: true as const } : {}), ...(added.translations ? { translations: added.translations } : {}) }
  return [...steps.slice(0, i), stay, next, ...steps.slice(i + 1)]
}

// ── A step's texts through the step tools, in both languages (spec 13, decision 0435) ───────────────────────────

/** Which side of a text a change left older: its field's language, the other one, both, or none */
type OlderSides = { field: boolean; other: boolean }

/** The record of the other language of a text made from pieces, by which side is older (utils/texts relation): in step;
 *  the other side older (`of` matches no field); the field older (`ahead`); both (`of` matches none, `ahead`) */
function madeRecord(field: string, other: string, older: OlderSides, unread: TranslatedText['unread']): TranslatedText {
  const of = !field ? '' : older.other ? '' : textHash(field)
  return {
    ...(other === field && !older.field && !older.other ? { same: true as const } : { text: other }), of,
    ...(older.field && field ? { ahead: true as const } : {}), ...(unread ? { unread } : {})
  }
}

/** Which side of a step's text is older, by its state (utils/texts textState), as languages */
function olderLangs(s: AssemblyStep, path: 'title' | 'note', textLanguage: Lang): Set<Lang> {
  const base = baseOf(s, textLanguage) ?? textLanguage
  const state = textState('step', s, path, textLanguage)
  if (state === 'translationOlder') return new Set([otherLang(base)])
  if (state === 'originalOlder') return new Set([base])
  if (state === 'bothChanged') return new Set([base, otherLang(base)])
  return new Set()
}

/** Translations with the record of one text in a language set, or taken away (null); an empty language goes */
function withTextRecord(t: Translations | undefined, lang: Lang, path: string, record: TranslatedText | null): Translations | undefined {
  const { [path]: _old, ...rest } = t?.[lang] ?? {}
  const block = record ? { ...rest, [path]: record } : rest
  const { [lang]: _lang, ...others } = t ?? {}
  const out: Translations = Object.keys(block).length ? { ...others, [lang]: block } : others
  return Object.keys(out).length ? out : undefined
}

/**
 * The note of two steps merged (mergeWithNext), in both languages: in each language the notes of both as they stand
 * there, one after the other. The merged step's fields are the first step's language: its note there is the field, the
 * other language's is its translation. They say the same where both notes did in both languages; a note that has no
 * text in a language, or whose text there was the older side, leaves that side of the merged note the older one (a
 * person sees "older" and looks), and what a script or the assistant wrote and no person read stays so marked. A project
 * that states no language joins the fields as before.
 */
function mergedNote(a: AssemblyStep, b: AssemblyStep, textLanguage: Lang | undefined): { note?: string; translations?: Translations } {
  const join = (xs: (string | undefined)[]): string => xs.filter((n): n is string => !!n?.trim()).join('\n')
  const base = baseOf(a, textLanguage)
  // text-ok: no language is stated: the fields joined as written, as the step tool always did
  if (!base || !textLanguage) return { note: join([a.note, b.note]) || undefined, translations: a.translations }
  const other = otherLang(base)
  // what stands of a step's note in a language where it has a text of its own there
  const own = (s: AssemblyStep, l: Lang): ReturnType<typeof shownText> | null => {
    const x = shownText('step', s, 'note', l, textLanguage)
    return x.own && x.text.trim() ? x : null
  }
  const parts = [a, b].filter((s) => own(s, base) || own(s, other))
  const field = join(parts.map((s) => own(s, base)?.text))
  const there = join(parts.map((s) => own(s, other)?.text))
  if (!there) return { ...(field ? { note: field } : {}), translations: withTextRecord(a.translations, other, 'note', null) }
  const older: OlderSides = {
    field: parts.some((s) => !own(s, base) || olderLangs(s, 'note', textLanguage).has(base)),
    other: parts.some((s) => !own(s, other) || olderLangs(s, 'note', textLanguage).has(other))
  }
  const unread = parts.map((s) => own(s, other)?.unread).find((u) => u)
  return { ...(field ? { note: field } : {}), translations: withTextRecord(a.translations, other, 'note', madeRecord(field, there, older, unread)) }
}

/**
 * The step `stepId` and the one after it as one step: the parts of both in order, the first one's title, both notes —
 * in both languages (mergedNote), the first one's title with its translation. It keeps the first one's id, or the
 * second one's when only that is named elsewhere (`named`: the step ids a key dimension checks at, utils/keyDims), so
 * the dimension stays at the step. Built on the bench only where both are. Unchanged when there is no next step. `textLanguage`: the project's.
 */
export function mergeWithNext(steps: AssemblyStep[], stepId: string, named: ReadonlySet<string> = new Set(), textLanguage?: Lang): AssemblyStep[] {
  const i = steps.findIndex((s) => s.id === stepId)
  if (i < 0 || i + 1 >= steps.length) return steps
  const [a, b] = [steps[i], steps[i + 1]]
  const { note, translations } = mergedNote(a, b, textLanguage)
  // text-ok: the fields left out of the copy (mergedNote gives the merged note in both languages)
  const { note: _note, translations: _t, bench: _bench, ...rest } = a
  const merged: AssemblyStep = {
    ...rest,
    id: named.has(b.id) && !named.has(a.id) ? b.id : a.id,
    boardIds: [...a.boardIds, ...b.boardIds.filter((id) => !a.boardIds.includes(id))],
    ...(a.bench && b.bench ? { bench: true as const } : {}),
    ...(note ? { note } : {}),
    ...(translations ? { translations } : {})
  }
  return [...steps.slice(0, i), merged, ...steps.slice(i + 2)]
}

/**
 * The title of the step a split makes (splitStep), in the app's words `say(lang, title)` ("{{title}} (2)") around the
 * step's title, in both languages where the step's title is: in the language the step's fields are in its field, in
 * the other its translation, standing to each other as the step's title did (in step, one side older, not read by a
 * person). A title with no text of its own in the other language gets none there. The new step's fields are in the
 * step's language, and it says so where the window writes in the other (store/textActions madeIn would take the
 * window's). No language stated: the window's words around the title, as before.
 */
export function splitTitle(step: AssemblyStep, say: (lang: Lang, title: string) => string, textLanguage: Lang | undefined, writing: Lang): Pick<AssemblyStep, 'title' | 'translations'> {
  const base = baseOf(step, textLanguage)
  // text-ok: no language is stated: the title as written, in the words of the language the window writes in
  if (!base || !textLanguage) return { title: say(writing, step.title) }
  const other = otherLang(base)
  const field = say(base, shownText('step', step, 'title', base, textLanguage).text)
  const there = shownText('step', step, 'title', other, textLanguage)
  const older = olderLangs(step, 'title', textLanguage)
  const record = there.own && there.text ? madeRecord(field, say(other, there.text), { field: older.has(base), other: older.has(other) }, there.unread) : null
  const translations: Translations = {
    ...(base !== textLanguage || writing !== textLanguage ? { base } : {}),
    ...(record ? { [other]: { title: record } } : {})
  }
  return { title: field, ...(Object.keys(translations).length ? { translations } : {}) }
}

/**
 * New steps for old ones (a suggestion, "suggest from here"), with the ids others name kept where they can be: a named
 * step id (`named`, utils/keyDims checkStepId) that is gone goes to the new step that installs most of that step's
 * parts, if one does and it takes no named id already. What cannot be kept is left out, and the checks say the step
 * is missing.
 */
export function carryStepIds(before: AssemblyStep[], after: AssemblyStep[], named: ReadonlySet<string>): AssemblyStep[] {
  const present = new Set(after.map((s) => s.id))
  const taken = new Set(after.filter((s) => named.has(s.id)).map((s) => s.id))
  const out = after.map((s) => ({ ...s }))
  const fresh = new Set(after.filter((s) => !before.some((o) => o.id === s.id)).map((s) => s.id))
  for (const old of before) {
    if (!named.has(old.id) || present.has(old.id)) continue
    const parts = new Set(old.boardIds)
    let best: AssemblyStep | null = null, most = 0
    for (const s of out) {
      if (!fresh.has(s.id) || taken.has(s.id)) continue
      const n = s.boardIds.filter((id) => parts.has(id)).length
      if (n > most) { best = s; most = n }
    }
    if (!best) continue
    fresh.delete(best.id)
    best.id = old.id
    taken.add(old.id)
  }
  return out
}

export interface PlacedBoard {
  board: Board
  assemblyId: string
}

export interface PlannedStep {
  step: AssemblyStep
  index: number
  /** Boards of the step in visible assemblies, in the step's order */
  boards: PlacedBoard[]
  /** The pieces glued at this step for later ones (gluedAt): none but at a bench step without boards */
  glued: PlacedBoard[][]
  /** Joints made in this step: the later of their two boards is installed here, or both are in a piece glued here (`glued`) */
  joints: Joint[]
}

export interface AssemblyPlan {
  steps: PlannedStep[]
  /** Boards in visible assemblies that are in no step */
  unplanned: PlacedBoard[]
  /** Joints with a board that is in no step */
  unplannedJoints: Joint[]
  /** The plates that are one part, each with its main plate (utils/supplyUnits onePartOf) */
  oneParts: ReadonlyMap<string, string>
}

/** The parts a step is about: those it installs, or those it glues for later steps */
export const partsAtStep = (s: PlannedStep): PlacedBoard[] => (s.boards.length ? s.boards : s.glued.flat())

/** The steps with what each one installs and joins (visible assemblies only). */
export function planAssembly(project: Project): AssemblyPlan {
  const steps = project.assemblySteps ?? []
  const placed = new Map<string, PlacedBoard>()
  for (const a of treeOrder(activeAssemblies(project))) for (const b of a.boards) placed.set(b.id, { board: b, assemblyId: a.id })
  const index = stepIndexOf(steps)
  const planned: PlannedStep[] = steps.map((step, i) => ({
    step,
    index: i,
    boards: step.boardIds.flatMap((id) => {
      const p = placed.get(id)
      return p && index.get(id) === i ? [p] : []
    }),
    glued: gluedAt(project, i).map((ids) => ids.map((id) => placed.get(id)!)),
    joints: []
  }))
  // the piece a part is glued into at an earlier step than its own, and that step
  const glued = new Map(planned.flatMap((s) => s.glued.flatMap((piece) => piece.map((p) => [p.board.id, { piece, step: s.index }] as const))))
  const oneParts = onePartOf(project)
  const unplannedJoints: Joint[] = []
  for (const { joint } of activeJoints(project)) {
    if (withinOnePart(joint, oneParts)) continue
    const ahead = glued.get(joint.boardA)
    if (ahead && ahead.piece === glued.get(joint.boardB)?.piece) { planned[ahead.step].joints.push(joint); continue }
    const a = index.get(joint.boardA)
    const b = index.get(joint.boardB)
    if (a === undefined || b === undefined) unplannedJoints.push(joint)
    else planned[Math.max(a, b)].joints.push(joint)
  }
  return {
    steps: planned,
    unplanned: [...placed.values()].filter((p) => !index.has(p.board.id)),
    unplannedJoints,
    oneParts
  }
}

/** `note`: the joints' note as the file holds it — the line's group key, the same in both languages (a list is the same
 *  list in both, decision 0431); `noteOf`: the first joint of the line, whose note the line shows in a language
 *  (lineNote, or `tx.shown('joint', noteOf, 'note')` with its marks) */
export type FastenerLine =
  | { kind: 'fastener'; type: FastenerType; diameter: number; length: number; headType: HeadType; qty: number; note?: string; noteOf?: Joint }
  /** A joint without fasteners (glued, a groove …), counted by joint type */
  | { kind: 'joint'; jointType: JointType; qty: number; note?: string; noteOf?: Joint }

/**
 * Fasteners of the joints, summed by type, size and head — per joint note too with
 * `withNotes` ("26 × wood screw 4 × 40, pre-drilled"). Joints without fasteners
 * count by joint type. Sorted: fasteners by type and size, then the joints. Grouped and sorted by the notes as the file
 * holds them, so the lines are the same in both languages; each says its note in a language through lineNote.
 */
export function fastenerLines(joints: Joint[], withNotes = true): FastenerLine[] {
  const lines = new Map<string, FastenerLine>()
  for (const j of joints) {
    // text-ok: the group key, the note as the file holds it; the line says it in a language (lineNote, noteOf)
    const note = (withNotes && j.note?.trim()) || undefined
    const noteOf = note ? { noteOf: j } : {}
    const fasteners = j.fasteners.filter((f) => f.quantity > 0)
    if (fasteners.length === 0) {
      const key = `j|${j.type}|${note ?? ''}`
      const prev = lines.get(key)
      lines.set(key, prev ? { ...prev, qty: prev.qty + 1 } : { kind: 'joint', jointType: j.type, qty: 1, note, ...noteOf })
      continue
    }
    for (const f of fasteners) {
      const key = `f|${f.type}|${f.diameter}|${f.length}|${f.headType}|${note ?? ''}`
      const prev = lines.get(key)
      lines.set(key, prev
        ? { ...prev, qty: prev.qty + f.quantity }
        : { kind: 'fastener', type: f.type, diameter: f.diameter, length: f.length, headType: f.headType, qty: f.quantity, note, ...noteOf })
    }
  }
  const rank = (l: FastenerLine): string => l.kind === 'fastener'
    ? `0|${l.type}|${String(l.diameter).padStart(8, '0')}|${String(l.length).padStart(8, '0')}|${l.headType}|${l.note ?? ''}`
    : `1|${l.jointType}|${l.note ?? ''}`
  return [...lines.values()].sort((a, b) => rank(a).localeCompare(rank(b)))
}

/**
 * A fastener line's note in the language of `tx` (fastenerLines): its first joint's note as running text says it — in
 * the window with its tag where it stands in the other language, on paper as the print says it (utils/textMarks
 * printTextsOf, counted for its head line). Undefined for a line without a note.
 */
export function lineNote(l: Pick<FastenerLine, 'note' | 'noteOf'>, tx: Texts): string | undefined {
  if (!l.noteOf) return undefined
  return saidText(tx, 'joint', l.noteOf, 'note').trim() || undefined
}

export interface PartLine {
  name: string
  materialId: string
  role?: BoardRole
  /** Cut size: longer face side, shorter face side, thickness (utils/cuttingDims) */
  length: number
  width: number
  thickness: number
  qty: number
  boardIds: string[]
}

/**
 * Boards summed by name, material, role and cut size, in first-seen order. Grouped by the names as the file holds them,
 * so the lines are the same in both languages; a line's `name` is its first part's in the language of `tx` as running
 * text says it (a print's: with its tag and "†", counted), else as the file holds it.
 */
export function partLines(boards: Board[], tx?: Texts): PartLine[] {
  const lines = new Map<string, PartLine>()
  for (const b of boards) {
    const d = cuttingDims(b)
    // part-name-ok: the name is the grouping key; the print puts the labels in front (joinLabels)
    const key = `${b.name}|${b.materialId}|${b.role ?? ''}|${d.length}|${d.width}|${d.thickness}` // text-ok: the group key, the same list in both languages
    const prev = lines.get(key)
    if (prev) { prev.qty++; prev.boardIds.push(b.id); continue }
    // part-name-ok: as above; text-ok: in the language of `tx` where a caller gives one, else as the file holds it
    const name = tx ? saidText(tx, 'board', b, 'name') : b.name
    lines.set(key, { name, materialId: b.materialId, role: b.role, length: d.length, width: d.width, thickness: d.thickness, qty: 1, boardIds: [b.id] })
  }
  return [...lines.values()]
}

// the assemblies in tree order: a rule of the assembly tree (utils/assemblyTree), handed on for those who read it here
export { treeOrder }

/**
 * What a suggested step is about; the caller turns it into a title in the UI language. substructureOf: the substructure
 * of one assembly; substructureBay: one bay of a large substructure (with `bay`, from 1).
 */
export type SuggestedStepKind =
  | 'back' | 'substructure' | 'substructureOf' | 'substructureBay' | 'carcass' | 'endPanels' | 'worktop' | 'appliance' | 'drawer' | 'fronts' | 'plinth' | 'other'

/** A substructure of more parts than this, in one assembly, is suggested bay by bay (substructureBays) */
export const SPLIT_SUBSTRUCTURE_PARTS = 6
/** Posts whose middles lie this close along the frame make one frame line (a front and a back post), mm */
export const FRAME_LINE_MM = 50

/**
 * A large substructure split into bays, the way a frame goes up: the posts (standing parts) are grouped into frame
 * lines along the frame's longer horizontal axis; the first bay is the first two frame lines with what lies between
 * them, every further bay the next frame line with what lies between it and the one before. A rail or batten goes into
 * the bay where its far end lies, so it is put in once every post it spans stands. Fewer than three frame lines: one
 * step. Returns the parts per bay, in order.
 */
export function substructureBays(boards: Board[]): string[][] {
  const box = boards.map((b) => ({ b, w: worldAligned(b) }))
  const span = (k: 'x' | 'z'): number => Math.max(...box.map(({ w }) => (k === 'x' ? w.position.x + w.width : w.position.z + w.depth))) -
    Math.min(...box.map(({ w }) => (k === 'x' ? w.position.x : w.position.z)))
  const axis: 'x' | 'z' = span('x') >= span('z') ? 'x' : 'z'
  const lo = (w: Board): number => (axis === 'x' ? w.position.x : w.position.z)
  const hi = (w: Board): number => lo(w) + (axis === 'x' ? w.width : w.depth)
  const posts = box.filter(({ w }) => w.height >= Math.max(w.width, w.depth))
  // frame lines: posts whose middles lie within FRAME_LINE_MM of the line's first post
  const lines: { at: number; ids: string[] }[] = []
  for (const { b, w } of [...posts].sort((p, q) => (lo(p.w) + hi(p.w)) - (lo(q.w) + hi(q.w)) || (p.b.id < q.b.id ? -1 : 1))) {
    const mid = (lo(w) + hi(w)) / 2
    const last = lines[lines.length - 1]
    if (last && mid - last.at <= FRAME_LINE_MM) last.ids.push(b.id)
    else lines.push({ at: mid, ids: [b.id] })
  }
  if (boards.length <= SPLIT_SUBSTRUCTURE_PARTS || lines.length < 3) return [boards.map((b) => b.id)]
  const bays: string[][] = lines.slice(1).map((l, k) => (k === 0 ? [...lines[0].ids, ...l.ids] : [...l.ids]))
  const postIds = new Set(posts.map(({ b }) => b.id))
  for (const { b, w } of box) {
    if (postIds.has(b.id)) continue
    // the bay its far end lies in: the first frame line at or beyond it closes that bay
    const end = hi(w) - FRAME_LINE_MM
    const k = lines.findIndex((l, i) => i > 0 && l.at >= end)
    bays[k < 0 ? bays.length - 1 : k - 1].push(b.id)
  }
  return bays
}

// ── The suggested order: bottom-up, from the support graph ──────────────────────

/**
 * What carries what in the finished piece (the support graph): per part the parts it needs installed to rest on or
 * hang from. That is geometry and joints, not strength (decision 0336): the supports the statics finds for a part —
 * what it lies or stands on, an end that a joint holds, a joint to a part nearer the floor — whatever each of them
 * carries, and whether the part can be rated or not (supportStatics). Where it is fastened to some of them (a joint
 * that counts), those fastened ones, since a contact beside them only shares the load. A part without any support (a
 * front on hinges the statics reads no joint from) hangs on the parts it is joined to. The floor and a wall are no
 * part: what stands on the floor or hangs on a wall needs nothing before it. Parts that go in as one piece — glued along
 * their length (utils/restingOn builtAsOne), or one drawer box (decision 0437) — each need the others.
 */
export interface SupportGraph {
  /** Per part that counts: the parts it needs installed to rest on or hang from (never itself) */
  carriers: Map<string, Set<string>>
}

/** The finished piece as the build states compare with it: every part that counts, empty, no contact reports */
export function finishedStatics(project: Project): StaticSimulation {
  const { boards, options } = staticInputs(project)
  return simulateStatics(boards, { ...options, payloadKg: 0, contacts: false })
}

/**
 * What stands so far: the statics of the parts `ids` and the joints between them, empty, as it is while it is built.
 * The one run a build state compares with the finished piece (utils/buildStates buildState) and the suggested order
 * asks whether a partial piece tips (suggestSteps).
 */
export function builtStatics(project: Project, ids: ReadonlySet<string>): StaticSimulation {
  const { boards, options } = staticInputs(project)
  const joints = options.joints.filter((j) => ids.has(j.boardA) && ids.has(j.boardB))
  // what carries what is all that is asked, so no contact reports
  return simulateStatics(boards.filter((b) => ids.has(b.id)), { ...options, joints, payloadKg: 0, contacts: false })
}

/**
 * What of the parts standing so far does not stand on its own (decision 0093), from the statics of the parts installed
 * (`now`, builtStatics) against the finished piece (`finished`, finishedStatics): parts without support now that the
 * finished piece carries, parts whose load does not reach the floor now though it does there, and pieces that tip on
 * their own. The one reading of "needs a temporary support": a build state is this (utils/buildStates buildState), and
 * the suggested order measures its variants by it (suggestOrder).
 */
export interface StandingNeeds {
  needSupport: { id: string; now: StaticStatus; final: StaticStatus }[]
  pathBroken: string[]
  tips: { ids: string[]; dirs: TipDirection[] }[]
  /**
   * The parts put in last that rest on a part not installed yet (utils/restingOn, decision 0339), each with those
   * parts, and — where the plan's other steps are known (utils/buildStates) — the step that installs the last of them:
   * they are laid on something that is not there. The statics may find them carried all the same — a board that lies
   * on its rails stands without the batten under its middle — but what stands so is not the piece as planned, so the
   * step that puts them in does not read "stands on its own". Empty when `laid` is not given.
   */
  restsOnMissing: { id: string; on: string[]; until?: number }[]
}

/** Whether anything of what stands needs a temporary support or a prop, or was laid on a part that is not there yet */
export const needsSupport = (n: StandingNeeds): boolean => n.needSupport.length > 0 || n.pathBroken.length > 0 || n.tips.length > 0 || n.restsOnMissing.length > 0

export function standingNeeds(
  now: StaticSimulation, finished: StaticSimulation, installed: readonly string[],
  /** The parts put in last, of this model: asked whether they rest on a part that is not installed */
  laid?: { project: Pick<Project, 'assemblies' | 'customHardware'>; placed: readonly string[] }
): StandingNeeds {
  const needSupport = installed.flatMap((id) => {
    const n = now.results.get(id)?.status, f = finished.results.get(id)?.status
    return n === 'unsupported' && f !== undefined && f !== 'unsupported' ? [{ id, now: n, final: f }] : []
  })
  const pathBroken = installed.filter((id) => now.results.get(id)?.loadPath && !finished.results.get(id)?.loadPath && now.results.get(id)?.status !== 'unsupported')
  const tips = now.stability.pieces.filter((p) => p.alone === 'tips')
    .map((p) => ({ ids: p.ids, dirs: p.directions.filter((d) => d.alone === 'tips').map((d) => d.dir) }))
  return { needSupport, pathBroken, tips, restsOnMissing: laid ? restingOnMissing(laid.project, new Set(installed), laid.placed) : [] }
}

/** A material no catalogue has and no project can name (an id the app gives or takes holds no space and no bracket):
 *  a part of it is not rated (supportStatics) */
const NOT_RATED = '(not rated)'

/**
 * The supports of every part of the finished piece as geometry and joints give them: the statics (the one place that
 * finds them, services/static-sim) run with no part rated. A part that is not rated does not bend: it hands what it
 * carries to every one of its supports, so its reactions name exactly the parts it stands on or hangs from, and none
 * drops out because a stiffer neighbour takes the load. Every part gets the same stand-in weight, so a part of
 * unknown weight has its supports too. Only who hands load to whom is read from this run, never a number: it rates
 * nothing and says nothing about how much a part carries (that is finishedStatics). It costs no finite-element
 * solution. The run says so (supportsOnly): elsewhere a part that does not bend shares its load by statics.
 */
export function supportStatics(project: Project): StaticSimulation {
  const { boards, options } = staticInputs(project)
  return simulateStatics(boards.map((b) => ({ ...b, materialId: NOT_RATED, weightKg: 1 })), { ...options, payloadKg: 0, contacts: false, supportsOnly: true })
}

/** The support graph of the finished piece; `supports`: its supports, when already read (supportStatics) */
export function supportGraph(project: Project, supports: StaticSimulation = supportStatics(project)): SupportGraph {
  const statics = new Map<string, Set<string>>()
  const joined = new Map<string, Set<string>>()
  const link = (m: Map<string, Set<string>>, a: string, b: string): void => { if (a !== b) m.set(a, (m.get(a) ?? new Set()).add(b)) }
  const boards = new Map(activeAssemblies(project).flatMap((a) => a.boards).map((b) => [b.id, b]))
  for (const { joint } of activeJoints(project)) {
    link(joined, joint.boardA, joint.boardB); link(joined, joint.boardB, joint.boardA)
    // a joint whose fasteners go through a third part joins each of its parts to the one between, as the statics reads it
    // (utils/fastenerPath, decision 0123): a rail screwed through a sheet into a post waits for the sheet
    const a = boards.get(joint.boardA), b = boards.get(joint.boardB)
    const via = a && b ? fastenerPath(a, b, [...boards.values()])?.via.id : undefined
    if (via) for (const id of [joint.boardA, joint.boardB]) { link(joined, id, via); link(joined, via, id) }
  }
  const ids = activeAssemblies(project).flatMap((a) => a.boards.map((b) => b.id))
  const free = new Set<string>()
  for (const id of ids) {
    const r = supports.results.get(id)
    const on = new Set<string>()
    for (const x of r?.reactions ?? []) if (x.to !== null && x.to !== id) on.add(x.to)
    statics.set(id, on)
    // nothing holds it: no support at all (a part on the floor or on a wall has one, and hands nothing to a part)
    if (!on.size && (!r || r.unsupported === 'nothing')) free.add(id)
  }
  const carriers = new Map<string, Set<string>>()
  for (const id of ids) {
    const on = statics.get(id)!
    // fastened to some of what carries it: those hold it, a contact beside them only shares the load (a top screwed to
    // its sides that also rests on the back panel's edge goes in with the sides, not after the back panel)
    const fastened = [...on].filter((c) => joined.get(id)?.has(c))
    const need = new Set(fastened.length ? fastened : on)
    // nothing carries it: it hangs on what it is joined to, unless that one hangs on it (two parts held only by each
    // other: neither needs the other first)
    if (free.has(id)) for (const c of joined.get(id) ?? []) if (!statics.get(c)?.has(id) && !free.has(c)) need.add(c)
    carriers.set(id, need)
  }
  // a part is never installed after a part that rests on it (decision 0339): what a part lies or stands on from above,
  // or is fastened down onto, is there before it — also a contact the rule above left out, and also where the statics
  // has the lower part hang on the upper one (a batten screwed under a board that lies on other supports too): the
  // board is laid on the batten, so the batten does not wait for the board. A part below that nothing else holds is
  // not rested on (utils/restingOn): it stays what the statics has it, hanging on the part above
  for (const [upper, lowers] of restingOn(project)) {
    for (const lower of lowers) {
      if (!carriers.has(upper) || !carriers.has(lower)) continue
      carriers.get(upper)!.add(lower)
      carriers.get(lower)!.delete(upper)
    }
  }
  // the parts built as one piece (two battens glued along their length) go in together: each waits for the others,
  // as the parts of a loop of carriers do (carrierLoops)
  for (const piece of builtAsOne(project)) {
    for (const a of piece) for (const b of piece) if (a !== b && carriers.has(a) && carriers.has(b)) carriers.get(a)!.add(b)
  }
  // so do the parts of a drawer box (decision 0437): put together on the bench and hung on its runners as one. They are
  // the parts the statics binds to one runner pair (services/static-sim bindRunners, RunnerStatic.parts); each hangs
  // there on the side of its own runner, so a box side would otherwise go in alone as soon as the carcass side beside it is in
  for (const r of supports.results.values()) {
    const box = r.runner?.parts ?? []
    for (const a of box) for (const b of box) if (a !== b && carriers.has(a) && carriers.has(b)) carriers.get(a)!.add(b)
  }
  return { carriers }
}

/** What the suggestion keeps and what it reads (suggestSteps) */
export interface SuggestOptions {
  /** The first `keep` steps stay as they are; the parts in them count as installed ("suggest from here") */
  keep?: number
  /** The fasteners of the finished piece with the parts in their tool's path, when already computed (utils/toolPath
   *  reachBlocks); an empty list: the order is suggested without looking at the reach */
  blocks?: ToolBlock[]
  /** false: the order is suggested without asking whether each part can still be put in (decision 0214) */
  insertion?: boolean
  /** false: the order is suggested without asking what stands after a step — no part is held back so that nothing tips,
   *  and the steps that need a temporary support do not count in the choice (no run of the statics per step) */
  tipping?: boolean
}

/** How often the suggestion asks the insertion check again after putting parts before what closes their way */
export const INSERTION_ROUNDS = 4

/** What comes before what while an order is worked out: what carries a part, and what a part waits for */
function beforeGraph(carriers: Map<string, Set<string>>, base: Map<string, number>, wait?: Map<string, Set<string>>): {
  edge: (from: string, to: string) => void
  /** `to` must come after `from` */
  reaches: (from: string, to: string) => boolean
} {
  const after = new Map<string, Set<string>>()
  const edge = (from: string, to: string): void => { after.set(from, (after.get(from) ?? new Set()).add(to)) }
  for (const [id, on] of carriers) for (const c of on) if (base.has(c) && base.has(id)) edge(c, id)
  for (const [id, first] of wait ?? []) for (const f of first) edge(f, id)
  const reaches = (from: string, to: string): boolean => {
    const seen = new Set([from]), queue = [from]
    while (queue.length) {
      for (const n of after.get(queue.pop()!) ?? []) {
        if (n === to) return true
        if (!seen.has(n)) { seen.add(n); queue.push(n) }
      }
    }
    return false
  }
  return { edge, reaches }
}

/** Whether the part `waiting` may be made to wait for the part `first` (reachOrder, insertionOrder) */
export type MayWait = (waiting: string, first: string) => boolean

/**
 * The parts that carry each other in a loop (`carriers`, among `ids`): per such part, the parts of its loop, itself
 * included. No order can put one of them in before another without a temporary support, so they go in together. A
 * part in no loop has no entry.
 */
export function carrierLoops(carriers: Map<string, Set<string>>, ids: ReadonlySet<string>): Map<string, string[]> {
  // strongly connected parts, by Tarjan's algorithm without recursion (a chain of carriers can be long)
  const index = new Map<string, number>(), low = new Map<string, number>(), onStack = new Set<string>()
  const stack: string[] = [], out = new Map<string, string[]>()
  const next = (id: string): string[] => [...(carriers.get(id) ?? [])].filter((c) => ids.has(c))
  let n = 0
  for (const root of ids) {
    if (index.has(root)) continue
    const work: { id: string; on: string[]; i: number }[] = [{ id: root, on: next(root), i: 0 }]
    index.set(root, n); low.set(root, n++); stack.push(root); onStack.add(root)
    while (work.length) {
      const top = work[work.length - 1]
      if (top.i < top.on.length) {
        const c = top.on[top.i++]
        if (!index.has(c)) {
          index.set(c, n); low.set(c, n++); stack.push(c); onStack.add(c)
          work.push({ id: c, on: next(c), i: 0 })
        } else if (onStack.has(c)) low.set(top.id, Math.min(low.get(top.id)!, index.get(c)!))
        continue
      }
      work.pop()
      const parent = work[work.length - 1]
      if (parent) low.set(parent.id, Math.min(low.get(parent.id)!, low.get(top.id)!))
      if (low.get(top.id) !== index.get(top.id)) continue
      const loop: string[] = []
      for (let id = stack.pop()!; ; id = stack.pop()!) { onStack.delete(id); loop.push(id); if (id === top.id) break }
      if (loop.length > 1) for (const id of loop) out.set(id, loop)
    }
  }
  return out
}

/**
 * Which of the reach conditions an order can keep (decision 0210). A part in the tool's path of a fastener closes the
 * access once it is in, so it must go in after the joint is made: after both of the joint's parts, in a later step.
 * That is a wish, not a must: what carries what comes first (`carriers`). The conditions the order without them
 * (`base`: the step of each part) keeps anyway are taken first; then each one it breaks, earliest step first, as long
 * as it closes no loop with what carries what and with the conditions taken before — a part that must go in before
 * what it would wait for (it carries one of the two parts), or two parts in each other's way, cannot be put right by
 * any order, and the reach check goes on saying so. `mayWait`: whether a part may be made to wait for another at all
 * (the suggestion asks it for the orders in which no wish sends a part behind a later kind of work). Returns, per
 * part, the parts that must be in a step before it.
 */
export function reachOrder(
  blocks: ToolBlock[], carriers: Map<string, Set<string>>, base: Map<string, number>, mayWait: MayWait = () => true
): Map<string, Set<string>> {
  // from a part to the parts that come after it: what it carries, and what waits for it
  const { edge, reaches } = beforeGraph(carriers, base)
  // one condition per part in the way and joint; a part already installed (not in `base`) waits for nothing, and
  // nothing waits for it
  const wishes = new Map<string, { blocker: string; first: string[]; made: number }>()
  for (const b of blocks) {
    if (!base.has(b.blockerId)) continue
    const first = [b.boardA, b.boardB].filter((id) => base.has(id))
    if (!first.length) continue
    wishes.set(`${b.blockerId}|${b.jointId}`, { blocker: b.blockerId, first, made: Math.max(...first.map((id) => base.get(id)!)) })
  }
  const kept = (w: { blocker: string; made: number }): boolean => base.get(w.blocker)! > w.made
  const list = [...wishes.values()].sort((x, y) => Number(kept(y)) - Number(kept(x)) || x.made - y.made || base.get(x.blocker)! - base.get(y.blocker)!)
  const wait = new Map<string, Set<string>>()
  for (const w of list) {
    if (w.first.some((id) => id === w.blocker || reaches(w.blocker, id) || !mayWait(w.blocker, id))) continue
    for (const id of w.first) { edge(id, w.blocker); wait.set(w.blocker, (wait.get(w.blocker) ?? new Set()).add(id)) }
  }
  return wait
}

/**
 * Which parts an order can still put in (decision 0214). A part that cannot be put in at its step (`stuck`: blocked on
 * every way by parts of earlier steps, utils/insertionWays) goes in before the parts in one of its ways: those then
 * wait for it. The way is one whose every part can wait — it is being ordered (in `base`) and need not come before the
 * part (it does not carry it, and the part does not wait for it: `carriers`, `wait`) —, the one with the fewest parts
 * in it, then the one that closes last, then from above before the front, the left, the right, the back. A part none
 * of whose ways can be opened stays, and the insertion check goes on saying so. `mayWait`: whether a part may be made
 * to wait for another at all (as for reachOrder). Returns `wait` with what was added (per part, the parts that must be
 * in a step before it), or null when nothing could be.
 */
export function insertionOrder(
  stuck: readonly PartInsertion[], carriers: Map<string, Set<string>>, base: Map<string, number>, wait: Map<string, Set<string>> = new Map(),
  mayWait: MayWait = () => true
): Map<string, Set<string>> | null {
  const { edge, reaches } = beforeGraph(carriers, base, wait)
  const out = new Map([...wait].map(([id, first]) => [id, new Set(first)]))
  let added = false
  for (const p of [...stuck].sort((x, y) => x.step - y.step || (x.id < y.id ? -1 : 1))) {
    if (p.state !== 'blocked' || !base.has(p.id)) continue
    const open = WAY_IN_ORDER.map((way, i) => ({ i, by: p.ways[way].by }))
      .filter(({ by }) => by.length > 0 && by.every((b) => b.id !== p.id && base.has(b.id) && !reaches(b.id, p.id) && mayWait(b.id, p.id)))
      .sort((x, y) => x.by.length - y.by.length || Math.min(...y.by.map((b) => b.step)) - Math.min(...x.by.map((b) => b.step)) || x.i - y.i)
    if (!open.length) continue
    for (const b of open[0].by) { edge(p.id, b.id); out.set(b.id, (out.get(b.id) ?? new Set<string>()).add(p.id)) }
    added = true
  }
  return added ? out : null
}

/**
 * Which wishes of the reach are given up for a part that cannot be put in (decision 0337): a part shut out means taking
 * the piece apart again, a fastener out of reach does not. For each part of `stuck` (blocked on every way), the way is
 * one whose every part could wait for it if no tool were waited for — it is being ordered (in `base`) and does not
 * carry the part (`carriers`) —, the one with the fewest parts in it, then from above before the front, the left, the
 * right, the back. Given up are the wishes (`reach`: per part, the parts it waits for, reachOrder) that lie on a way
 * from one of those parts to the stuck part: with them gone, the parts in its way can wait for it (insertionOrder).
 * Returns the wishes that are left, or null when none was given up.
 */
export function easeReach(
  stuck: readonly PartInsertion[], carriers: Map<string, Set<string>>, base: Map<string, number>, reach: Map<string, Set<string>>
): Map<string, Set<string>> | null {
  const must = beforeGraph(carriers, base)
  const out = new Map([...reach].map(([id, first]): [string, Set<string>] => [id, new Set(first)]))
  let any = false
  for (const p of [...stuck].sort((x, y) => x.step - y.step || (x.id < y.id ? -1 : 1))) {
    if (p.state !== 'blocked' || !base.has(p.id)) continue
    const ways = WAY_IN_ORDER.map((way, i) => ({ i, by: p.ways[way].by }))
      .filter(({ by }) => by.length > 0 && by.every((b) => b.id !== p.id && base.has(b.id) && !must.reaches(b.id, p.id)))
      .sort((x, y) => x.by.length - y.by.length || x.i - y.i)
    if (!ways.length) continue
    const now = beforeGraph(carriers, base, out)
    for (const [waiting, first] of out) {
      if (waiting !== p.id && !now.reaches(waiting, p.id)) continue
      for (const f of [...first]) if (ways[0].by.some((b) => b.id === f || now.reaches(b.id, f))) { first.delete(f); any = true }
    }
  }
  if (any) for (const [id, first] of out) if (!first.size) out.delete(id)
  return any ? out : null
}

/**
 * How a step joins its parts, for its title (decision 0214): by the fasteners of the joints made in it, and by their
 * type where that says how (glued, a groove, a bed, laid in loose).
 */
export const JOININGS = ['glue', 'screw', 'nail', 'dowel', 'biscuit', 'cam', 'bracket', 'groove', 'bed', 'layIn'] as const
export type Joining = (typeof JOININGS)[number]

const FASTENER_JOINING: Record<FastenerType, Joining> = {
  wood_screw: 'screw', confirmat: 'screw', pocket_screw: 'screw', nail: 'nail', dowel_pin: 'dowel', biscuit: 'biscuit',
  cam_lock: 'cam', angle_bracket: 'bracket', joist_hanger: 'bracket', flat_connector: 'bracket'
}
const TYPE_JOINING: Partial<Record<JointType, Joining>> = {
  glued: 'glue', screw: 'screw', pocket_screw: 'screw', dowel: 'dowel', biscuit: 'biscuit', dado: 'groove', rabbet: 'groove', bed: 'bed', loose: 'layIn'
}

/** How these joints are made: each way once, the one most joints use first (then in the order of JOININGS) */
export function joiningOf(joints: readonly Joint[]): Joining[] {
  const count = new Map<Joining, number>()
  for (const j of joints) {
    const ways = new Set<Joining>(j.fasteners.filter((f) => f.quantity > 0).flatMap((f) => (FASTENER_JOINING[f.type] ? [FASTENER_JOINING[f.type]] : [])))
    const byType = TYPE_JOINING[j.type]
    if (byType) ways.add(byType)
    for (const w of ways) count.set(w, (count.get(w) ?? 0) + 1)
  }
  return JOININGS.filter((w) => count.has(w)).sort((x, y) => count.get(y)! - count.get(x)! || JOININGS.indexOf(x) - JOININGS.indexOf(y))
}

/**
 * A first order of steps, the way a piece goes up: bottom-up along the support graph (supportGraph) — a step
 * installs only parts whose every carrier is installed before or with it, so what stands on the floor goes first
 * (the plinth or levelling base, then the frame bay by bay), then what rests on or hangs from what is already there.
 * The parts are grouped by their roles, the kinds of work in this order: plinth, substructure, back panels, the
 * carcass of each assembly (in tree order) — without a substructure the carcasses before the back panels, which are
 * fixed to them —, then end panels and covers, worktop, appliances, drawer boxes, fronts, and parts without a role,
 * one step per assembly. A visible part facing forward (thin along the depth) counts as a front, any other as an end
 * panel or cover. The substructure is one step while it is small and in one assembly; else one step per assembly, and
 * a large one bay by bay (substructureBays). A group whose parts cannot all go in yet is split: what can go in now,
 * the rest when its carriers are there.
 *
 * A kind of work is kept together (decision 0336): while a group of the kind in hand can go in, it does; only when
 * that kind is done, or waits for a part of another kind, the order goes to the earliest kind that has a part that
 * can go in. So it comes back to an earlier kind only for a part that could not go in before — a plinth cover that
 * hangs on the frame, a batten that lies on a carcass — and never in the middle of another kind. Parts that carry
 * each other in a loop (carrierLoops) go in together, in the step of the first of their groups that is at its turn,
 * whatever their roles, so nothing is installed before what carries it. Empty steps are left out. `keep`: the steps
 * before are kept, their parts count as installed.
 *
 * The reach of the tool is read too (decision 0210): a part that lies in the tool's path of a fastener (utils/toolPath
 * reachBlocks, the geometry of the reach check) goes in a step after the joint is made, where an order can do that
 * without installing a part before what carries it (reachOrder). A group is then split the same way: what can go in
 * now, the rest once the fasteners it would close are driven. What no order can put right stays for the reach check.
 *
 * So is the insertion check (decision 0214). A part that could not be put in at its step any more (utils/insertionWays,
 * the geometry of the insertion check) goes in before the parts that close one of its ways (insertionOrder); the order
 * is asked again, at most INSERTION_ROUNDS times, and a change is taken when fewer parts are left that cannot be put
 * in — also where it puts fasteners out of reach, which weigh less (decision 0378). A part that is still shut out
 * gives up the wishes of the reach that keep it behind what closes its way (easeReach).
 *
 * The suggestion is measured by the app's own checks before it is given (decision 0337). A wish of the reach can send a
 * part behind a later kind of work, so two orders are worked out: with the wishes that keep every part within its kind
 * of work, and with all of them. Each is counted as the checks of its steps count it, and the better one is taken
 * (betterVariant): fewer parts that cannot be put in, then fewer fasteners out of reach, then fewer steps that need a
 * temporary support, then fewer changes of the kind of work. Where a step of an order ends with a piece that tips
 * (standingNeeds, the build state's reading), the same order is tried with the parts that tip held back until a part
 * joined to them, which may steady them, is in — one after which the piece stands goes first —, and is measured like
 * the others. None of this changes what carries what, and what no order can put right stays reported at its step.
 *
 * `title` gets, as its fourth argument, how the step joins its parts (joiningOf: the joints made in it), most used
 * first: a title may say "screw" or "glue" beside what the step installs.
 *
 * The order is worked out by suggestOrder, which needs no words and no new ids: the window runs it in the background
 * (services/checkJobs) and names the steps here (stepsOfOrder), a script runs it all at once.
 */
export function suggestSteps(
  project: Project,
  title: StepTitle,
  newId: () => string = () => crypto.randomUUID(),
  options: SuggestOptions = {}
): AssemblyStep[] {
  const kept = (project.assemblySteps ?? []).slice(0, Math.max(0, options.keep ?? 0))
  return [...kept, ...stepsOfOrder(suggestOrder(project, options), title, newId)]
}

/** The title of a suggested step: what it installs (its kind, the assembly's path, the bay), how it joins it, and —
 *  for a step of a group that comes in parts — which of the group's parts it installs (SuggestedDraft.which) */
export type StepTitle = (kind: SuggestedStepKind, assemblyPath?: string, bay?: number, joining?: Joining[], which?: string) => string

/** The kinds whose title names an assembly: what tells a step apart follows its path, not a colon */
const TITLED_BY_PATH: ReadonlySet<SuggestedStepKind> = new Set<SuggestedStepKind>(['substructureOf', 'substructureBay', 'carcass', 'other'])

/**
 * The title of a suggested step in the app's words (`t`: montage.s_*, montage.titleWhich*, montage.titleJoined), for
 * the window and for a script alike: what the step installs — "Korpus: Musterregal" —, which of it where its group
 * comes in parts — "Korpus: Musterregal › K3 Boden", "Sockel: Musterregal › Rahmen" —, and how it joins it where its
 * joints say (at most two ways, the one most joints use first) — "… – verschrauben". The kind and the path lead, so
 * steps that follow each other and share them read as one run in the step list.
 */
export function stepTitleWith(t: (key: string, values?: Record<string, unknown>) => string): StepTitle {
  return (kind, path, bay, joining = [], which) => {
    const base = t(`montage.s_${kind}`, { path, bay })
    const what = which ? t(TITLED_BY_PATH.has(kind) ? 'montage.titleWhichIn' : 'montage.titleWhich', { what: base, which }) : base
    return joining.length ? t('montage.titleJoined', { what, how: joining.slice(0, 2).map((j) => t(`montage.join.${j}`)).join(t('montage.joinAnd')) }) : what
  }
}

/** One step of a suggested order, before it is named (suggestOrder) */
export interface SuggestedDraft {
  kind: SuggestedStepKind
  path?: string
  bay?: number
  /** How it joins its parts (joiningOf) */
  joining: Joining[]
  /** A step of a group that comes in parts: what tells it apart from the group's other steps — the assembly its parts
   *  are of, else its part (label and name) when it has one, else what the names of its parts share. Missing: the group
   *  comes in one step, or nothing tells this one apart (then its title is counted, stepsOfOrder) */
  which?: string
  boardIds: string[]
  /** What `path` and `which` name, so the step is named in each language from the texts as they stand there
   *  (stepsOfOrderIn): the assembly of `path`, and the assembly or the parts `which` says */
  of?: { path?: string; which?: WhichOf }
}

/** What tells a step of a group apart (SuggestedDraft.which): an assembly by its path, or parts — one by its label and
 *  name, several by what their names share */
export type WhichOf = { assembly: string } | { parts: string[] }

/**
 * The steps of a suggested order, named and given ids (`title` then `newId` for each, in order). A title that another
 * step before it has already is counted — "Sockel (2)" —: a counter only where nothing tells two steps apart.
 */
export function stepsOfOrder(order: readonly SuggestedDraft[], title: StepTitle, newId: () => string): AssemblyStep[] {
  const given = new Map<string, number>()
  return order.map((d) => {
    const name = title(d.kind, d.path, d.bay, d.joining, d.which)
    const n = (given.get(name) ?? 0) + 1
    given.set(name, n)
    return { id: newId(), title: n > 1 ? `${name} (${n})` : name, boardIds: d.boardIds }
  })
}

/**
 * The steps of a suggested order, named in both languages at once (decision 0427): each title in the app's words of each
 * language (`say(lang)`, stepTitleWith) around the texts it names as they stand in that language — the assembly's path,
 * a part's label and name, what the names of parts share (SuggestedDraft.of) —, written as the app's own: the field in
 * the project's text language, the other language beside it in step (utils/texts withAppText). A name a door wrote in a
 * language and no person read leaves the title's mark so. A text with none in a language stands there as the other
 * language has it, as in a part's label. A title another step before it has in the field's language is counted in both
 * — "Sockel (2)" / "Plinth (2)". A project that states no language for its texts: one title in `writing`, the window's
 * language, from the texts as the file holds them — as stepsOfOrder names them.
 */
export function stepsOfOrderIn(
  order: readonly SuggestedDraft[], project: Pick<Project, 'assemblies' | 'textLanguage'>,
  say: (lang: Lang) => (key: string, values?: Record<string, unknown>) => string, newId: () => string, writing: Lang
): AssemblyStep[] {
  const tl = isLang(project.textLanguage) ? project.textLanguage : undefined
  if (!tl) return stepsOfOrder(order, stepTitleWith(say(writing)), newId)
  const boards = new Map(project.assemblies.flatMap((a) => a.boards.map((b) => [b.id, b] as const)))
  const inLang = (lang: Lang) => {
    const tx = textsOf(project, lang)
    const labels = partLabelsIn(project.assemblies, tx)
    const title = stepTitleWith(say(lang))
    return (d: SuggestedDraft): { text: string; unread?: TextDoor } => {
      let unread: TextDoor | undefined
      const text = (kind: 'assembly' | 'board', owner: Assembly | Board): string => {
        const s = tx.shown(kind, owner, 'name')
        unread ??= s.unread
        return s.text
      }
      const path = (id: string): string => assemblyPath(project.assemblies, id, (a) => text('assembly', a))
      const which = (w: WhichOf): string => {
        if ('assembly' in w) return path(w.assembly)
        const parts = w.parts.flatMap((id) => (boards.has(id) ? [boards.get(id)!] : []))
        // text-ok: a part's label in the language asked for (partLabelsIn) with its name there, as a title says it
        if (parts.length === 1) return partTitle(labels.get(parts[0].id), text('board', parts[0]))
        return sharedName(parts.map((b) => text('board', b)))
      }
      const said = title(d.kind, d.of?.path !== undefined ? path(d.of.path) : d.path, d.bay, d.joining, d.of?.which ? which(d.of.which) || d.which : d.which)
      return { text: said, ...(unread ? { unread } : {}) }
    }
  }
  const named = { de: inLang('de'), en: inLang('en') }
  const given = new Map<string, number>()
  return order.map((d) => {
    const words = { de: named.de(d), en: named.en(d) }
    const n = (given.get(words[tl].text) ?? 0) + 1
    given.set(words[tl].text, n)
    const counted = (w: { text: string; unread?: TextDoor }) => (n > 1 ? { ...w, text: `${w.text} (${n})` } : w)
    return withAppText('step', { id: newId(), title: '', boardIds: d.boardIds }, 'title', { de: counted(words.de), en: counted(words.en) }, tl, writing)
  })
}

/**
 * One order the suggestion worked out, in the numbers it is chosen by (decision 0337): the app's own checks of the
 * steps it suggests, counted so that neither a finer nor a coarser cut of the same order changes them.
 */
export interface SuggestedVariant {
  /** The wishes of the reach it keeps: those that leave every part within its kind of work, or all of them */
  wishes: 'kind' | 'all'
  /** Parts that would make what stands tip are held back until a part that may steady them is in */
  held: boolean
  order: SuggestedDraft[]
  /** Parts that cannot be put in at their step (utils/insertionWays: blocked on every way) */
  shutOut: number
  /** Parts installed after a part that rests on them (utils/restingOn, decision 0339); none unless a kept step has one */
  afterLoad: number
  /** Steps after which something needs a temporary support (standingNeeds); missing: not asked (SuggestOptions.tipping false) */
  withSupport?: number
  /** How many times the kind of work changes from one step to the next */
  kindChanges: number
  /** Fasteners (pieces) the tool cannot reach at their step, or whose reach is left to the order within their step */
  reach: number
  /** The one the suggestion takes */
  chosen: boolean
}

/**
 * Whether the order `x` is the better one of two (decisions 0337, 0339), by what a builder meets along it: fewer parts
 * that cannot be put in (a part shut out means taking the piece apart again) and fewer parts installed after a part
 * that rests on them (nobody builds it so) — the two worst, counted together; then fewer fasteners out of reach or left
 * to the order within a step; then fewer steps that need a temporary support (a support is a prop); then fewer changes
 * of the kind of work. Equal: no.
 */
export function betterVariant(x: Pick<SuggestedVariant, 'shutOut' | 'withSupport' | 'kindChanges' | 'reach'> & Partial<Pick<SuggestedVariant, 'afterLoad'>>, y: typeof x): boolean {
  return (x.shutOut + (x.afterLoad ?? 0) - y.shutOut - (y.afterLoad ?? 0) || x.reach - y.reach || (x.withSupport ?? 0) - (y.withSupport ?? 0) || x.kindChanges - y.kindChanges) < 0
}

/** The suggested order after the first `keep` steps (suggestSteps), as drafts: what each step installs, unnamed */
export function suggestOrder(project: Project, options: SuggestOptions = {}): SuggestedDraft[] {
  return suggestChosen(project, options).order
}

/** The suggested order with the numbers it was chosen by (the window says them after applying it, services/checkJobs) */
export function suggestChosen(project: Project, options: SuggestOptions = {}): SuggestedVariant {
  return orderVariants(project, options, false).find((v) => v.chosen)!
}

/** Every order the suggestion works out for `project`, each with its numbers, the chosen one marked: for a script and the tests */
export function suggestVariants(project: Project, options: SuggestOptions = {}): SuggestedVariant[] {
  return orderVariants(project, options, true)
}

/** A group of parts of one kind of work that the suggestion puts in together where it can (roleGroups); `at` the
 *  assembly its `path` names */
interface Group { kind: SuggestedStepKind; ids: string[]; path?: string; at?: string; bay?: number }

/** The parts not `placed` yet, grouped by their roles, the groups in the order of the roles (see suggestSteps) */
function roleGroups(project: Project, assemblies: Assembly[], placed: ReadonlySet<string>): Group[] {
  const single = new Map<SuggestedStepKind, string[]>()
  const perAssembly = { carcass: new Map<string, string[]>(), other: new Map<string, string[]>(), substructure: new Map<string, Board[]>() }
  const add = (map: Map<string, string[]>, key: string, id: string): void => { map.set(key, [...(map.get(key) ?? []), id]) }
  for (const a of assemblies) {
    for (const b of a.boards) {
      if (placed.has(b.id)) continue
      const kind = kindOf(b)
      if (kind === 'carcass' || kind === 'other') add(perAssembly[kind], a.id, b.id)
      else if (kind === 'substructure') perAssembly.substructure.set(a.id, [...(perAssembly.substructure.get(a.id) ?? []), b])
      else add(single as Map<string, string[]>, kind, b.id)
    }
  }
  const singles = (kinds: SuggestedStepKind[]): Group[] => kinds.flatMap((k) => (single.get(k)?.length ? [{ kind: k, ids: single.get(k)! }] : []))
  const grouped = (kind: 'carcass' | 'other'): Group[] => [...perAssembly[kind]].map(([id, ids]) => ({ kind, ids, path: assemblyPath(project.assemblies, id), at: id }))
  // the substructure: one group while it is small and in one assembly; else per assembly, a large one bay by bay
  const frames = [...perAssembly.substructure].map(([id, boards]) => ({ path: assemblyPath(project.assemblies, id), at: id, bays: substructureBays(boards) }))
  const substructure: Group[] = frames.length === 1 && frames[0].bays.length === 1
    ? [{ kind: 'substructure', ids: frames[0].bays[0] }]
    : frames.flatMap((f): Group[] => (f.bays.length === 1 ? [{ kind: 'substructureOf', ids: f.bays[0], path: f.path, at: f.at }] : f.bays.map((ids, k) => ({ kind: 'substructureBay', ids, path: f.path, at: f.at, bay: k + 1 }))))
  // a frame construction: a substructure anywhere in the piece (also in the kept steps)
  const frame = assemblies.some((a) => a.boards.some((b) => kindOf(b) === 'substructure'))
  return [
    ...singles(['plinth']),
    ...(frame ? [...substructure, ...singles(['back']), ...grouped('carcass')] : [...grouped('carcass'), ...singles(['back'])]),
    ...singles(['endPanels', 'worktop', 'appliance', 'drawer', 'fronts']),
    ...grouped('other')
  ]
}

/**
 * The plain order of the part roles: one step per group of parts, in the order of the roles, whatever carries what and
 * whatever lies in the way. It is what the suggestion gave before it read anything (before decision 0140), and what the
 * suggested order is held against: it never needs more temporary supports and never shuts out more parts than this.
 */
export function plainRoleOrder(project: Project): SuggestedDraft[] {
  return roleGroups(project, treeOrder(activeAssemblies(project)), new Set()).map((g) => ({
    kind: g.kind, ...(g.path !== undefined ? { path: g.path } : {}), ...(g.bay !== undefined ? { bay: g.bay } : {}), joining: [], boardIds: g.ids,
    ...(g.at !== undefined ? { of: { path: g.at } } : {})
  }))
}

/** The orders of suggestOrder; `every`: all of them with their numbers, also those the choice would not have to ask */
function orderVariants(project: Project, { keep = 0, blocks, insertion = true, tipping = true }: SuggestOptions, every: boolean): SuggestedVariant[] {
  const kept = (project.assemblySteps ?? []).slice(0, Math.max(0, keep))
  const placed = new Set(kept.flatMap((s) => s.boardIds))
  const assemblies = treeOrder(activeAssemblies(project))
  const groups = roleGroups(project, assemblies, placed)

  const { carriers } = supportGraph(project)
  const counted = new Set(carriers.keys())
  const listed = groups.flatMap((g) => g.ids)
  // parts that carry each other in a loop go in together, of whatever group they are: a group takes them with it
  const loopOf = carrierLoops(carriers, new Set(listed))
  const boardOf = new Map(assemblies.flatMap((a) => a.boards.map((b): [string, Board] => [b.id, b])))
  const joined = new Map<string, Set<string>>()
  for (const { joint } of activeJoints(project)) {
    joined.set(joint.boardA, (joined.get(joint.boardA) ?? new Set()).add(joint.boardB))
    joined.set(joint.boardB, (joined.get(joint.boardB) ?? new Set()).add(joint.boardA))
  }
  interface Draft { group: Group; ids: string[] }
  // what stands once a set of parts is installed, as the build state of a step says it (standingNeeds): the pieces that
  // tip, and whether anything needs a temporary support. One run of the statics per set, kept while this order is
  // worked out; the finished piece once, when the first set is asked
  let finished: StaticSimulation | undefined
  const stands = new Map<string, { tips: string[][]; support: boolean }>()
  const standing = (now: ReadonlySet<string>): { tips: string[][]; support: boolean } => {
    const ids = [...now].sort()
    const key = ids.join('|')
    let s = stands.get(key)
    if (!s) {
      finished ??= finishedStatics(project)
      const needs = standingNeeds(builtStatics(project, now), finished, ids)
      s = { tips: needs.tips.map((t) => t.ids), support: needsSupport(needs) }
      stands.set(key, s)
    }
    return s
  }
  /**
   * The order along what carries what. `wait`: per part, the parts that must be in a step before it (reachOrder,
   * insertionOrder). `hold`: a part that would make what stands tip is held back while a part it is joined to, which
   * may steady it, can still come before it (decision 0214: one after which the piece stands goes first).
   */
  const order = (wait: Map<string, Set<string>>, hold = false): Draft[] => {
    const inPlace = new Set(placed)
    const left = new Set(listed)
    // held back so that what stands does not tip: per part, the parts of which one must be in first; and the parts
    // that are not held back again, because nothing else could go in
    const held = new Map<string, Set<string>>()
    const letGo = new Set<string>()
    const { reaches } = hold ? beforeGraph(carriers, new Map(listed.map((id): [string, number] => [id, 0])), wait) : { reaches: () => false }
    const waited = (id: string): boolean => [...(wait.get(id) ?? [])].every((w) => inPlace.has(w)) && (!held.has(id) || [...held.get(id)!].some((n) => inPlace.has(n)))
    // the largest part of `ids` that can go in now, with the parts that carry them in a loop: every carrier installed,
    // or in it (parts that carry each other go together), and what it waits for installed in a step before
    const canGo = (ids: Iterable<string>): string[] => {
      const asked = new Set<string>()
      for (const id of ids) for (const m of loopOf.get(id) ?? [id]) if (left.has(m)) asked.add(m)
      let now = [...asked].filter(waited)
      for (let changed = true; changed; ) {
        const set = new Set(now)
        const next = now.filter((id) => [...(carriers.get(id) ?? [])].every((c) => inPlace.has(c) || set.has(c) || !counted.has(c)))
        changed = next.length !== now.length
        now = next
      }
      return now
    }
    // would these parts make what stands tip? Then those of them in a piece that tips are held back, where a part
    // joined to that piece is still to come and need not come after them: it may be what keeps the piece from tipping
    const holdBack = (ids: string[]): boolean => {
      const added = new Set(ids)
      let any = false
      for (const piece of standing(new Set([...inPlace, ...ids])).tips) {
        const mine = piece.filter((id) => added.has(id) && !letGo.has(id))
        if (!mine.length) continue
        const inPiece = new Set(piece)
        const steadying = new Set<string>()
        for (const id of piece) for (const n of joined.get(id) ?? []) if (left.has(n) && !added.has(n) && !inPiece.has(n) && !mine.some((m) => reaches(m, n))) steadying.add(n)
        if (!steadying.size) continue
        for (const id of mine) held.set(id, steadying)
        any = true
      }
      return any
    }
    const out: Draft[] = []
    const emit = (g: Group, ids: string[]): void => {
      const idSet = new Set(ids)
      // in the order the parts are listed (assembly tree, then the assembly's own order)
      const ordered = listed.filter((id) => idSet.has(id))
      for (const id of ordered) { inPlace.add(id); left.delete(id) }
      out.push({ group: g, ids: ordered })
    }
    // the kind of work in hand: that of the step before
    let inHand: WorkKind | undefined
    while (left.size) {
      const ready = groups.filter((g) => canGo(g.ids).length > 0)
      if (ready.length) {
        // a kind of work is kept together (decision 0336): while a group of the kind in hand can go in, it does, and an
        // earlier kind whose parts have become free waits until this one is done or blocked. Then the first group in the
        // order of the roles: the earliest kind that still has a part that can go in, so what was left behind because
        // its carrier came late is finished before the work goes on
        const pick = ready.find((g) => workKind(g.kind) === inHand) ?? ready[0]
        const ids = canGo(pick.ids)
        if (hold && holdBack(ids)) continue
        emit(pick, ids)
        inHand = workKind(pick.kind)
        continue
      }
      // only parts held back are left to go in: they go in as they are, and the build state of their step names the support
      if (held.size) {
        for (const id of held.keys()) letGo.add(id)
        held.clear()
        continue
      }
      // carriers that wait on each other across groups: the first group takes every part it needs with it — of the
      // parts that can go in together now, where there are any (those wait for nothing that is not in yet)
      const together = new Set(canGo(left))
      const from = together.size ? together : left
      const g = groups.find((x) => x.ids.some((id) => from.has(id)))!
      const need = new Set(g.ids.filter((id) => from.has(id)))
      const queue = [...need]
      while (queue.length) for (const c of carriers.get(queue.pop()!) ?? []) if (left.has(c) && !need.has(c)) { need.add(c); queue.push(c) }
      emit(g, [...need])
      inHand = workKind(g.kind)
    }
    return out
  }
  const stepsOf = (ds: Draft[]): Map<string, number> => new Map(ds.flatMap((d, i) => d.ids.map((id): [string, number] => [id, i])))
  const inWay = blocks ?? reachBlocks(project)
  // the parts that cannot be put in at their step with an order: the insertion check, asked for the kept steps and it
  const partsAt = (ids: readonly string[], step: number): { board: Board; step: number }[] => ids.flatMap((id) => (boardOf.has(id) ? [{ board: boardOf.get(id)!, step }] : []))
  const keptAt = stepIndexOf(kept)
  const keptParts = [...keptAt].flatMap(([id, i]) => partsAt([id], i))
  const stuck = (ds: Draft[]): PartInsertion[] =>
    insertionOf([...keptParts, ...ds.flatMap((d, i) => partsAt(d.ids, kept.length + i))]).filter((p) => p.state === 'blocked' && !placed.has(p.id))

  // ── The variants, and the one the checks of the steps like best (decision 0337) ──
  // A part in the path of a tool waits for the joint (reachOrder). Such a wish can send a part behind a later kind of
  // work, and the order then comes back for it. So two orders are worked out: with the wishes that keep every part
  // within its kind of work, and with all of them. A part that could not be put in any more goes in before what
  // closes its way in both (insertionOrder): an order that shuts a part out cannot be built.
  const rank = new Map(assemblies.flatMap((a) => a.boards.map((b): [string, number] => [b.id, groups.findIndex((g) => workKind(g.kind) === kindOf(b))])))
  const withinKind: MayWait = (waiting, first) => (rank.get(first) ?? -1) <= (rank.get(waiting) ?? -1)
  const base = order(new Map())
  // the order with these wishes of the reach, and with the parts it would shut out put in before what closes their way
  const settled = (reach: Map<string, Set<string>>): { drafts: Draft[]; wait: Map<string, Set<string>> } => {
    let drafts = reach.size ? order(reach) : base, wait = reach
    if (insertion) {
      for (let round = 0; round < INSERTION_ROUNDS; round++) {
        const before = stuck(drafts)
        if (!before.length) break
        const more = insertionOrder(before, carriers, stepsOf(drafts), wait)
        if (!more) break
        const next = order(more)
        // taken when fewer parts are left that cannot be put in — whatever it does to the fasteners out of reach: a
        // part shut out means taking the piece apart again, a fastener out of reach does not, and the orders are
        // chosen by that weight (betterVariant, decision 0378). Holding a fastener against a part here threw away
        // the order that shuts nothing out as soon as it closed one fastener more
        if (stuck(next).length >= before.length) break
        drafts = next
        wait = more
      }
    }
    return { drafts, wait }
  }
  const variant = (mayWait: MayWait): { drafts: Draft[]; wait: Map<string, Set<string>> } => {
    let reach = inWay.length ? reachOrder(inWay, carriers, stepsOf(base), mayWait) : new Map<string, Set<string>>()
    let now = settled(reach)
    // taken only when fewer parts are shut out then
    for (let round = 0; insertion && round < INSERTION_ROUNDS; round++) {
      const still = stuck(now.drafts)
      // a part that still cannot be put in gives up the wishes of the reach that keep it behind what closes its way
      const less = still.length ? easeReach(still, carriers, stepsOf(now.drafts), reach) : null
      if (!less) break
      const next = settled(less)
      if (stuck(next.drafts).length >= still.length) break
      reach = less
      now = next
    }
    return now
  }
  // an order in the numbers a plan is measured by (measureOf), for the steps it suggests. What costs no run of the
  // statics: the parts that cannot be put in, the changes of kind, and the fasteners a tool cannot reach or whose
  // reach is left to the order within their step …
  const marks = (ds: Draft[]): Pick<SuggestedVariant, 'shutOut' | 'afterLoad' | 'kindChanges' | 'reach'> => {
    const at = new Map([...keptAt, ...ds.flatMap((d, i) => d.ids.map((id): [string, number] => [id, kept.length + i]))])
    // a part installed after a part that rests on it: what carries what forbids it among the steps suggested, so only a
    // kept step can leave one (decision 0339)
    const late = new Set<string>()
    for (const [upper, lowers] of restingOn(project)) {
      const u = at.get(upper)
      if (u !== undefined) for (const lower of lowers) if ((at.get(lower) ?? -1) > u && (at.get(lower) ?? -1) >= kept.length) late.add(lower)
    }
    let reach = 0
    for (const b of inWay) {
      const a = at.get(b.boardA), c = at.get(b.boardB), k = at.get(b.blockerId)
      if (a === undefined || c === undefined || k === undefined) continue
      if (Math.max(a, c) >= kept.length && k <= Math.max(a, c)) reach += b.count
    }
    const kinds = ds.map((d) => stepWorkKind(d.ids.flatMap((id) => (boardOf.has(id) ? [boardOf.get(id)!] : []))))
    return { shutOut: insertion ? stuck(ds).length : 0, afterLoad: late.size, kindChanges: kinds.filter((k, i) => i > 0 && k !== kinds[i - 1]).length, reach }
  }
  // … and what costs one run per step: the steps after which something needs a temporary support
  const supports = (ds: Draft[]): number => {
    const now = new Set(placed)
    // … or whose parts are laid on a part that is not in yet (only a kept step can leave one, decision 0339)
    return ds.filter((d) => { for (const id of d.ids) now.add(id); return standing(now).support || restingOnMissing(project, now, d.ids).length > 0 }).length
  }
  const sameSteps = (x: Draft[], y: Draft[]): boolean => x.length === y.length && x.every((d, i) => d.group === y[i].group && d.ids.join('|') === y[i].ids.join('|'))
  // how each step joins its parts: a joint is made in the step that installs the later of its two parts (planAssembly)
  const named = (ds: Draft[]): SuggestedDraft[] => {
    const at = stepsOf(ds)
    const made = ds.map((): Joint[] => [])
    for (const { joint } of activeJoints(project)) {
      const a = placed.has(joint.boardA) ? -1 : at.get(joint.boardA), b = placed.has(joint.boardB) ? -1 : at.get(joint.boardB)
      if (a !== undefined && b !== undefined && Math.max(a, b) >= 0) made[Math.max(a, b)].push(joint)
    }
    // a group that comes in parts (it waited for a carrier, for a fastener to be driven, for a part to be put in) says
    // which of its parts each step installs (decision 0337). The words are worked out without a language (in the
    // background): the parts by their names as the file holds them, and what they name (`of`), so that the window names
    // the step in both languages from the texts as they stand in each (stepsOfOrderIn, decision 0427)
    // text-ok: the labels of the words in the fields' language; stepsOfOrderIn names the step in each language by `of`
    const labels = partLabels(project.assemblies)
    const homeOf = new Map(assemblies.flatMap((a) => a.boards.map((b): [string, string] => [b.id, a.id])))
    const parentOf = new Map(project.assemblies.map((a): [string, string | undefined] => [a.id, a.parentId]))
    // the assembly that holds all of these parts, the innermost one, or '' where there is none
    const commonAssembly = (ids: readonly string[]): string => {
      const chains = ids.flatMap((id) => {
        const chain: string[] = []
        for (let a = homeOf.get(id); a !== undefined && !chain.includes(a); a = parentOf.get(a)) chain.unshift(a)
        return chain.length ? [chain] : []
      })
      if (!chains.length) return ''
      let k = 0
      while (chains.every((c) => k < c.length && c[k] === chains[0][k])) k++
      return k ? chains[0][k - 1] : ''
    }
    // one part: its label and name; several: what their names share, the whole name or its first words — a size in
    // a name is one word, shared whole or not at all (utils/nameWords)
    const partsOf = (ids: readonly string[]): Board[] => ids.flatMap((id) => (boardOf.has(id) ? [boardOf.get(id)!] : []))
    const partsName = (boards: readonly Board[]): string => {
      // text-ok: the words in the fields' language (stepsOfOrderIn names them in each language)
      if (boards.length === 1) return partTitle(labels.get(boards[0].id), boards[0].name)
      // part-name-ok: what several parts share is said without their labels, which differ; text-ok: as above
      return sharedName(boards.map((b) => b.name))
    }
    const stepsOfGroup = new Map<Group, number[]>()
    ds.forEach((d, i) => stepsOfGroup.set(d.group, [...(stepsOfGroup.get(d.group) ?? []), i]))
    const which = new Map<number, { words: string; of: WhichOf }>()
    for (const [g, its] of stepsOfGroup) {
      if (its.length < 2) continue
      const homes = its.map((i) => commonAssembly(ds[i].ids))
      const paths = homes.map((id) => (id ? assemblyPath(project.assemblies, id) : ''))
      its.forEach((i, k) => {
        // the assembly, where the group's own title names none and no other step of the group is of the same one
        const byAssembly = g.path === undefined && paths[k] !== '' && paths.indexOf(paths[k]) === paths.lastIndexOf(paths[k])
        const parts = partsOf(ds[i].ids)
        const w = byAssembly ? paths[k] : partsName(parts)
        if (w) which.set(i, { words: w, of: byAssembly ? { assembly: homes[k] } : { parts: parts.map((b) => b.id) } })
      })
    }
    return ds.map((d, i) => {
      const w = which.get(i)
      const of = { ...(d.group.at !== undefined ? { path: d.group.at } : {}), ...(w ? { which: w.of } : {}) }
      return {
        kind: d.group.kind, ...(d.group.path !== undefined ? { path: d.group.path } : {}), ...(d.group.bay !== undefined ? { bay: d.group.bay } : {}),
        joining: joiningOf(made[i]), ...(w ? { which: w.words } : {}), boardIds: d.ids, ...(Object.keys(of).length ? { of } : {})
      }
    })
  }

  // the two orders, each once, the one that keeps every part within its kind first
  const found: { wishes: 'kind' | 'all'; drafts: Draft[]; wait: Map<string, Set<string>>; shutOut: number; afterLoad: number; kindChanges: number; reach: number }[] = []
  for (const wishes of ['kind', 'all'] as const) {
    const v = variant(wishes === 'kind' ? withinKind : () => true)
    if (!found.some((x) => sameSteps(x.drafts, v.drafts))) found.push({ wishes, ...v, ...marks(v.drafts) })
  }
  const out: (SuggestedVariant & { drafts: Draft[] })[] = []
  const ask = (wishes: 'kind' | 'all', held: boolean, ds: Draft[]): SuggestedVariant => {
    const v = { wishes, held, order: [], drafts: ds, ...marks(ds), ...(tipping ? { withSupport: supports(ds) } : {}), chosen: false }
    out.push(v)
    return v
  }
  // the parts shut out and the fasteners out of reach come first and cost no run of the statics: only the orders that
  // are the best by them are asked what stands along them (one run per step)
  const worst = (v: { shutOut: number; afterLoad: number }): number => v.shutOut + v.afterLoad
  const least = found.reduce((b, v) => (worst(v) - worst(b) || v.reach - b.reach) < 0 ? v : b)
  for (const v of found) {
    if (!every && (worst(v) !== worst(least) || v.reach !== least.reach)) continue
    if (!tipping) { ask(v.wishes, false, v.drafts); continue }
    // the order with the parts held back that would make what stands tip: where none would, the order as it was
    const steady = order(v.wait, true)
    if (sameSteps(steady, v.drafts)) { ask(v.wishes, false, v.drafts); continue }
    const held = ask(v.wishes, true, steady)
    // the order as it was ends a step with a piece that tips (that is why a part was held back), so it needs a support
    // there: it is asked only where it may still be the better one
    if (every || worst(held) > worst(v) || held.reach > v.reach || held.withSupport! > 0) ask(v.wishes, false, v.drafts)
  }
  const chosen = out.reduce((b, x) => (betterVariant(x, b) ? x : b))
  return out.map(({ drafts, ...v }) => ({ ...v, order: named(drafts), chosen: drafts === chosen.drafts }))
}

function kindOf(b: Board): WorkKind {
  switch (b.role) {
    case 'back': case 'substructure': case 'carcass': case 'worktop': case 'appliance': case 'drawer': case 'plinth':
      return b.role
    case 'visible':
      return boardFace(worldAligned(b)).thicknessAxis === 'depth' ? 'fronts' : 'endPanels'
    default:
      return 'other'
  }
}

// ── A plan measured by the app's own checks ─────────────────────────────────────

/**
 * The kinds of work a plan goes through, in the order of the part roles: what a step of the suggested order is about
 * (SuggestedStepKind), the substructure as one kind however it is split into assemblies and bays.
 */
export const WORK_KINDS = ['plinth', 'substructure', 'back', 'carcass', 'endPanels', 'worktop', 'appliance', 'drawer', 'fronts', 'other'] as const
export type WorkKind = (typeof WORK_KINDS)[number]

/** The kind of work a suggested step is about: the substructure of an assembly or of a bay is the substructure */
export const workKind = (kind: SuggestedStepKind): WorkKind => (kind === 'substructureOf' || kind === 'substructureBay' ? 'substructure' : kind)

/** The kind of work a part belongs to, by its role (a visible part facing forward is a front, any other an end panel or cover) */
export const workKindOf = (b: Board): WorkKind => kindOf(b)

/** The kind of work of a step: the kind most of its parts have, of several the one that comes first in WORK_KINDS; none without a part */
export function stepWorkKind(boards: readonly Board[]): WorkKind | undefined {
  const count = new Map<WorkKind, number>()
  for (const b of boards) count.set(kindOf(b), (count.get(kindOf(b)) ?? 0) + 1)
  return WORK_KINDS.reduce<WorkKind | undefined>((best, k) => (count.has(k) && (best === undefined || count.get(k)! > count.get(best)!) ? k : best), undefined)
}

/** What the checks of the steps say about a plan, as far as a plan is measured by it (utils/findings StepResults fits) */
export interface PlanChecks {
  states: readonly { temporarySupport: boolean }[]
  reach: readonly { step: number; sameStep: boolean; count: number }[]
  insertion: readonly { step: number; state: 'free' | 'blocked' | 'unknown' }[]
}

/**
 * A plan in numbers, by the checks the app already has: what a builder meets along it. A step is counted as the step
 * list marks it (utils/assemblyLevels stepMarksOf), so the numbers are those of the overview.
 */
export interface PlanMeasure {
  steps: number
  /** How many times the kind of work changes from one step to the next (steps without a part are passed over) */
  kindChanges: number
  /** Steps after which something needs a temporary support or a prop (utils/buildStates BuildState.temporarySupport) */
  withSupport: number
  /** Steps with a fastener the tool cannot reach any more: a part of an earlier step lies in its path (utils/drillingReach) */
  outOfReach: number
  /** Steps with a part that cannot be put in any more: blocked on every way (utils/insertionPaths) */
  cannotPutIn: number
  /** Steps with a part whose way in is not known, and none that is blocked: never counted as free */
  wayUnknown: number
  /**
   * The same checks counted so that a finer or a coarser cut of the steps does not change them, which is what the
   * suggested order is chosen by (betterVariant): the parts that cannot be put in, the fasteners (pieces) the tool cannot
   * reach, and the fasteners whose reach is left to the order within their step (a part of the same step lies in the
   * path: not known, never counted as reached)
   */
  partsShutOut: number
  /** Parts installed after a part that rests on them (utils/restingOn partsAfterTheirLoad, decision 0339): nobody
   *  builds it so, and until their step what rests on them has nothing to lie on there */
  partsAfterTheirLoad: number
  fastenersOutOfReach: number
  fastenersLeftToStep: number
}

/** The plan of `project` measured by the results of its checks (`checks`: every step's build state, the reach and the insertion check) */
export function measureOf(project: Project, checks: PlanChecks): PlanMeasure {
  const plan = planAssembly(project)
  const kinds = plan.steps.flatMap((s) => { const k = stepWorkKind(s.boards.map((p) => p.board)); return k ? [k] : [] })
  const blocked = new Set(checks.insertion.filter((p) => p.state === 'blocked').map((p) => p.step))
  return {
    steps: plan.steps.length,
    kindChanges: kinds.filter((k, i) => i > 0 && k !== kinds[i - 1]).length,
    withSupport: checks.states.filter((s) => s.temporarySupport).length,
    outOfReach: new Set(checks.reach.filter((r) => !r.sameStep).map((r) => r.step)).size,
    cannotPutIn: blocked.size,
    wayUnknown: new Set(checks.insertion.filter((p) => p.state === 'unknown' && !blocked.has(p.step)).map((p) => p.step)).size,
    partsShutOut: checks.insertion.filter((p) => p.state === 'blocked').length,
    partsAfterTheirLoad: partsAfterTheirLoad(project, project.assemblySteps).length,
    fastenersOutOfReach: checks.reach.reduce((n, r) => n + (r.sameStep ? 0 : r.count), 0),
    fastenersLeftToStep: checks.reach.reduce((n, r) => n + (r.sameStep ? r.count : 0), 0)
  }
}

// ── Hardware of a step (spec 04) ──────────────────────────────────────────────

/** One hardware item of a step (or of the whole plan): how many, its article number, and what is bought with it */
export interface HardwareLine {
  hardwareId: string
  name: string
  nameEn: string
  articleNo?: string
  qty: number
  /** Neither the project's nor the catalogue's (deleted, an older file): listed under its id */
  missing: boolean
  /** Per accessory: pieces for this many items (quantity per piece × qty), not rounded. `name` as the item holds it;
   *  an item of the project's own (`own`) says it in a language through accessoryName */
  accessories: { name: string; articleNo?: string; qty: number }[]
  /** The project's own item (its accessories' names are texts of the project, in two languages) */
  own?: CustomHardwareItem
}

/** The name of accessory `i` of a hardware line in the language of `tx`: an item of the project's own says it as running
 *  text does (a print: with its tag and "†", counted), a catalogue item's is the catalogue's */
export function accessoryName(l: Pick<HardwareLine, 'accessories' | 'own'>, i: number, tx: Texts): string {
  const a = l.accessories[i]
  if (!a) return ''
  return l.own ? saidText(tx, 'hardware', l.own, `accessories[${i}].name`) || a.name : a.name
}

/**
 * The hardware on these boards, summed per item (the project's own item first, data/hardware hardwareById), with
 * its accessories: what the step that installs the boards fits, a drawer's runner with its couplings. An unknown
 * item stays a line under its id, marked missing. Sorted by name.
 */
export function hardwareLines(boards: Board[], customHardware?: CustomHardwareItem[]): HardwareLine[] {
  const lines = new Map<string, HardwareLine>()
  for (const b of boards) {
    for (const h of b.hardware ?? []) {
      if (!(h.quantity > 0)) continue
      const item = hardwareById(h.hardwareId, customHardware)
      const line = lines.get(h.hardwareId) ?? {
        hardwareId: h.hardwareId, name: item?.name ?? h.hardwareId, nameEn: item?.nameEn ?? h.hardwareId,
        ...(item?.articleNo ? { articleNo: item.articleNo } : {}), qty: 0, missing: !item, accessories: []
      }
      line.qty += h.quantity
      lines.set(h.hardwareId, line)
    }
  }
  for (const line of lines.values()) {
    const item = hardwareById(line.hardwareId, customHardware)
    // text-ok: an accessory's name as the item holds it; a view says it in a language (accessoryName, `own`)
    line.accessories = (item?.accessories ?? []).map((a) => ({ name: a.name, ...(a.articleNo ? { articleNo: a.articleNo } : {}), qty: Math.round(a.quantity * line.qty * 1000) / 1000 }))
    // the project's own item (data/hardware hardwareById finds it first): its accessories' names are texts of the project
    const own = item && customHardware?.includes(item as CustomHardwareItem) ? item as CustomHardwareItem : undefined
    if (own) line.own = own
  }
  return [...lines.values()].sort((x, y) => x.name.localeCompare(y.name) || x.hardwareId.localeCompare(y.hardwareId))
}
