import type { Board, PlanSetChange, PlanSetLog, PlanSetPart, PlanSetRevision, Project, RecordedIn } from '../types/furniture'
import { activeAssemblies, countingJoints } from './activeParts'
import { partLabels, partLabelsIn, partTitle } from './partLabel'
import { clampCutouts } from './geometry'
import { roomPrint } from './planSetRoom'
import { cleanRecordedIn, isLang, recordedIn, recordedLang, withoutTranslations, type Texts } from './texts'
import { recordedText, saidText } from './saidText'

/**
 * The change list of the plan sets (decision 0103): every printed set is a revision with its date, the model's
 * fingerprint and what changed since the set before, from a compact print of each part that counts, kept with the
 * last printed set. One place for the fingerprint, the changes since the last set and the record of a new one.
 *
 * The record keeps each part's label and name as its fields hold them (a record, in the language the texts are written
 * in) and, with each change, the part's id: a revision line names a part that is still there by its label and name in
 * the line's language, and one that is gone as recorded (changeNames, decision 0428).
 */

/** FNV-1a, 32 bit, as 8 hex digits: a fingerprint, not a security hash. */
export function shortHash(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

const n = (v: number): string => String(Math.round(v * 10) / 10)

/** A part as a plan set records it: its label, size, place, turn, material, and a hash of everything else drawn. */
export function partPrint(board: Board, label: string): PlanSetPart {
  const { machining, edgeBanding, hardware, grainDirection, thicknessAxis, role, endCuts } = board
  return {
    l: label,
    s: `${n(board.width)}×${n(board.height)}×${n(board.depth)}`,
    p: `${n(board.position.x)},${n(board.position.y)},${n(board.position.z)}`,
    r: `${n(board.rotation.x)},${n(board.rotation.y)},${n(board.rotation.z)}`,
    m: board.materialId,
    // the ends sawn at an angle are drawn too (decision 0379); only when stated, so a part without them keeps its print
    o: shortHash(JSON.stringify([clampCutouts(board), machining ?? [], edgeBanding ?? {}, hardware ?? [], grainDirection ?? '', thicknessAxis ?? '', role ?? '', ...(endCuts?.length ? [endCuts] : [])]))
  }
}

/** The prints of every part that counts, by id, a hash of the joints and key dimensions that count, and a hash of the
 *  room as the sheets show it ('' without a room). The room is in no fingerprint of the model: it never counts. */
export function modelPrints(project: Pick<Project, 'assemblies' | 'keyDimensions'> & Partial<Pick<Project, 'room'>>): { parts: Record<string, PlanSetPart>; jointsHash: string; roomHash: string } {
  // text-ok: a record and a fingerprint, the labels as the fields' language makes them
  const labels = partLabels(project.assemblies)
  const parts: Record<string, PlanSetPart> = {}
  // text-ok: a record and a fingerprint, the name as its field holds it (decision 0419)
  for (const a of activeAssemblies(project)) for (const b of a.boards) parts[b.id] = partPrint(b, partTitle(labels.get(b.id), b.name))
  // the key dimensions without their texts in the other language (decision 0419)
  const jointsHash = shortHash(JSON.stringify([countingJoints(project.assemblies).map((j) => [j.id, j.type, j.boardA, j.boardB, j.fasteners]), withoutTranslations(project.keyDimensions ?? [])]))
  const room = roomPrint(project.room)
  return { parts, jointsHash, roomHash: room ? shortHash(room) : '' }
}

/** The model's fingerprint: one hash of every part's print and the joints, in id order. */
export function modelFingerprint(project: Pick<Project, 'assemblies' | 'keyDimensions'>): string {
  const { parts, jointsHash } = modelPrints(project)
  return shortHash(JSON.stringify([Object.keys(parts).sort().map((id) => [id, parts[id]]), jointsHash]))
}

const WHAT: { key: keyof PlanSetPart; what: NonNullable<PlanSetChange['what']>[number] }[] = [
  { key: 's', what: 'size' }, { key: 'p', what: 'position' }, { key: 'r', what: 'rotation' }, { key: 'm', what: 'material' }, { key: 'o', what: 'details' }
]

/** What changed from one record of the parts to the next: parts added, removed, changed (and in what), the joints, and
 *  the room the sheets show (only when the record before knows the room it saw). */
export function changesBetween(before: Pick<PlanSetLog, 'parts' | 'jointsHash' | 'roomHash' | 'textsIn'>, now: { parts: Record<string, PlanSetPart>; jointsHash: string; roomHash?: string; textsIn?: RecordedIn }): PlanSetChange[] {
  const out: PlanSetChange[] = []
  // the language each label is written in (E89): a part that is there by the record of now, one that is gone by the
  // record it was printed with; not said where the record does not know it (a set printed before it was kept)
  const langOf = (r: RecordedIn | undefined, id: string): Pick<PlanSetChange, 'lang'> => { const l = recordedLang(r, id); return l === undefined ? {} : { lang: l ?? '' } }
  for (const [id, p] of Object.entries(now.parts)) {
    const old = before.parts[id]
    if (!old) { out.push({ kind: 'added', label: p.l, id, ...langOf(now.textsIn, id) }); continue }
    const what = WHAT.filter((w) => old[w.key] !== p[w.key]).map((w) => w.what)
    if (what.length) out.push({ kind: 'changed', label: p.l, what, id, ...langOf(now.textsIn, id) })
  }
  for (const [id, p] of Object.entries(before.parts)) if (!now.parts[id]) out.push({ kind: 'removed', label: p.l, id, ...langOf(before.textsIn, id) })
  if (before.jointsHash !== now.jointsHash) out.push({ kind: 'joints', label: '' })
  if (before.roomHash !== undefined && now.roomHash !== undefined && before.roomHash !== now.roomHash) out.push({ kind: 'room', label: '' })
  return out
}

/** What changed since the last printed set; null when no set was printed yet. */
export function changesSinceLastSet(project: Pick<Project, 'assemblies' | 'keyDimensions' | 'planSets'> & Partial<Pick<Project, 'room'>>): PlanSetChange[] | null {
  const log = project.planSets
  if (!log || !log.revisions.length) return null
  return changesBetween(log, { ...modelPrints(project), textsIn: recordedIn(project) })
}

/** The most revisions the log keeps; the oldest go first. */
export const MAX_REVISIONS = 50

/** The log with a new revision for the set printed now (`date` ISO): numbered after the last, with what changed since it. */
export function withPrintedSet(project: Pick<Project, 'assemblies' | 'keyDimensions' | 'planSets'> & Partial<Pick<Project, 'room'>>, date: string): PlanSetLog {
  // the prints of now, and the language their labels are written in (E89): kept beside them, in no fingerprint
  const now = { ...modelPrints(project), textsIn: recordedIn(project) }
  const log = project.planSets
  const last = log?.revisions[log.revisions.length - 1]
  const revision: PlanSetRevision = {
    n: (last?.n ?? 0) + 1,
    date,
    fingerprint: modelFingerprint(project),
    changes: log && last ? changesBetween(log, now) : []
  }
  return { revisions: [...(log?.revisions ?? []), revision].slice(-MAX_REVISIONS), parts: now.parts, jointsHash: now.jointsHash, roomHash: now.roomHash, textsIn: now.textsIn }
}

// ── Words ─────────────────────────────────────────────────────────────────────

type T = (key: string, options?: Record<string, unknown>) => string

/** How a change names its part: by its label and name */
export type ChangeNames = (c: PlanSetChange) => string

/** As recorded: the label and name the change kept, in the language the texts were written in */
const RECORDED: ChangeNames = (c) => c.label

/**
 * How a change names its part in a language (decision 0428): a part still there by its label and name now, through the
 * resolver (`tx`: the window's, or a print's, which counts what it says); one that is gone, or a change recorded before
 * the part's id was kept, by the label and name recorded, with the tag of the language the texts are written in where
 * `tx` is in the other.
 */
export function changeNames(project: Pick<Project, 'assemblies'>, tx: Texts): ChangeNames {
  const labels = partLabelsIn(project.assemblies, tx)
  const boards = new Map<string, Board>(project.assemblies.flatMap((a) => a.boards.map((b) => [b.id, b] as const)))
  return (c) => {
    const b = c.id ? boards.get(c.id) : undefined
    // as recorded, in the language the change kept it in (E89): '' none stated then; missing, a change older than that
    return b ? partTitle(labels.get(b.id), saidText(tx, 'board', b, 'name')) : recordedText(tx, c.label, c.lang === undefined ? undefined : c.lang || null)
  }
}

/** "Regal 2 geändert (Maße, Lage)", "Regal 7 neu", "Regal 4 entfernt", "Verbindungen geändert". */
export function changeText(c: PlanSetChange, t: T, names: ChangeNames = RECORDED): string {
  if (c.kind === 'joints' || c.kind === 'room') return t(`planSet.change.${c.kind}`)
  const what = c.what?.map((w) => t(`planSet.what.${w}`)).join(', ')
  return t(`planSet.change.${c.kind}`, { part: names(c), what: what ?? '' })
}

/** The revision line of a sheet: "Rev. 3 · 29.11.2026 · Modell a1b2c3d4 · seit Rev. 2: …"; its parts named by `names` */
export function revisionLine(r: Pick<PlanSetRevision, 'n' | 'date' | 'fingerprint' | 'changes'>, t: T, lang: string, first: boolean, names: ChangeNames = RECORDED): string {
  const date = new Date(r.date)
  const day = Number.isNaN(date.getTime()) ? r.date : date.toLocaleDateString(lang === 'de' ? 'de-DE' : 'en-GB')
  const since = first ? t('planSet.firstSet') : r.changes.length ? t('planSet.since', { n: r.n - 1, changes: r.changes.map((c) => changeText(c, t, names)).join('; ') }) : t('planSet.unchanged', { n: r.n - 1 })
  return `${t('planSet.rev', { n: r.n })} · ${day} · ${t('planSet.fingerprint', { hash: r.fingerprint })} · ${since}`
}

// ── Reading a file ────────────────────────────────────────────────────────────

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStr = (v: unknown): v is string => typeof v === 'string'
const KINDS: PlanSetChange['kind'][] = ['added', 'removed', 'changed', 'joints', 'room']
const WHATS = WHAT.map((w) => w.what)

function validateChange(v: unknown): PlanSetChange[] {
  if (!isRecord(v) || !KINDS.includes(v.kind as PlanSetChange['kind']) || !isStr(v.label)) return []
  const what = Array.isArray(v.what) ? v.what.filter((w): w is NonNullable<PlanSetChange['what']>[number] => WHATS.includes(w as never)) : undefined
  const change = { ...v, kind: v.kind as PlanSetChange['kind'], label: v.label, ...(what?.length ? { what } : {}) } as PlanSetChange
  // the part's id (decision 0428): one that is no id is dropped (reported), and the change is named as recorded
  if (v.id !== undefined && !(isStr(v.id) && v.id)) delete change.id
  // the language of its label (E89): a language, or '' where none was stated; another value is dropped (reported)
  if (v.lang !== undefined && !(v.lang === '' || isLang(v.lang))) delete change.lang
  return [change]
}

function validateRevision(v: unknown): PlanSetRevision[] {
  if (!isRecord(v) || !Number.isInteger(v.n) || (v.n as number) < 1 || !isStr(v.date) || !isStr(v.fingerprint)) return []
  return [{ ...v, n: v.n as number, date: v.date, fingerprint: v.fingerprint, changes: Array.isArray(v.changes) ? v.changes.flatMap(validateChange) : [] }]
}

function validatePart(v: unknown): PlanSetPart | null {
  if (!isRecord(v) || !['l', 's', 'p', 'r', 'm', 'o'].every((k) => isStr(v[k]))) return null
  return v as unknown as PlanSetPart
}

/** The plan set log as loading reads it: revisions and part prints that are none dropped (reported). */
export function validatePlanSets(raw: unknown): PlanSetLog | undefined {
  if (!isRecord(raw)) return undefined
  const parts: Record<string, PlanSetPart> = {}
  if (isRecord(raw.parts)) for (const [id, p] of Object.entries(raw.parts)) { const ok = validatePart(p); if (ok) parts[id] = ok }
  const { roomHash, textsIn, ...rest } = raw
  const recorded = cleanRecordedIn(textsIn)
  return {
    ...rest,
    ...(recorded ? { textsIn: recorded } : {}),
    revisions: Array.isArray(raw.revisions) ? raw.revisions.flatMap(validateRevision) : [],
    parts,
    jointsHash: isStr(raw.jointsHash) ? raw.jointsHash : '',
    ...(isStr(roomHash) ? { roomHash } : {})
  }
}
