import { PART_FACES, type Board, type KeyDimension, type KeyDimensionEnd, type PartFace, type Project } from '../types/furniture'
import type { Lang } from '../types/furniture'
import { cleanName, MAX_MM } from './validateProject'
import { cleanTranslations, type Texts } from './texts'
import { saidText } from './saidText'
import { assemblyCounts } from './activeParts'
import { boardBox } from './snap'
import { squareToRoom, toFace } from './machiningFace'
import { boardFace } from './boardFace'
import { faceDrawing } from './faceDrawing'
import type { RoomAxis } from './cutoutPlace'
import { limitState, limitsText, toleranceLimits, type Limits } from './limits'
import { nicheKeyDimensions, nicheName, type NicheDim } from './installation'

/**
 * Key dimensions (stage 1 of "key dimensions and tolerances", decision 0102): a dimension between a face of one part
 * and a face of another, with a target, limits, its source, the part that takes up a deviation and the assembly step
 * at which it is checked. One place for what such a dimension measures in the model and whether it holds: the 3D
 * view, the key dimension panel, the shop drawings, the assembly step and the workshop binder read it here. It is an
 * annotation: nothing here changes a part.
 */

/** The room axis a face lies across, and the side of the part it is on. */
export const faceAxis = (f: PartFace): RoomAxis => f[1] as RoomAxis
export const faceSide = (f: PartFace): 1 | -1 => (f[0] === '+' ? 1 : -1)

/** Where a part's face lies on its room axis, mm; null when the part is turned at an angle (no face lies across a
 *  room axis then). */
export function faceAt(board: Board, face: PartFace): number | null {
  if (!squareToRoom(board)) return null
  const box = boardBox(board)
  const k = faceAxis(face)
  return faceSide(face) > 0 ? box.max[k] : box.min[k]
}

/** ok: within its limits; out: outside them; mark: not final, to be marked on the workpiece (the model's value is
 *  provisional, never ok); unknown: it cannot be checked, with the reason. */
export type KeyDimState = 'ok' | 'out' | 'mark' | 'unknown'
export type KeyDimUnknown =
  | 'partMissing'   // a part it names is not in the project
  | 'notCounting'   // a part it names is in an assembly that does not count (the tick)
  | 'turned'        // a part is turned at an angle: its faces lie across no room axis
  | 'axes'          // the two faces lie across different axes: no distance between them
  | 'noLimits'      // its limits are not given: the value is shown, not judged
  | 'nicheOpen'     // a niche size (decision 0222): no part on one side of the niche, so nothing to measure between

export interface KeyDimCheck {
  dim: KeyDimension
  /** Its number in the project's list, 1, 2 … ("K1") */
  n: number
  state: KeyDimState
  /** The distance between the two faces in the model, mm; null when it cannot be measured */
  actual: number | null
  /** actual − target, mm */
  deviation: number | null
  reason?: KeyDimUnknown
  /** The axis it runs along, and where the two faces lie on it */
  axis?: RoomAxis
  at?: [number, number]
  /** Not one of the project's stated key dimensions, but a niche size an appliance states in its installation
   *  requirements (decision 0222, utils/installation nicheKeyDimensions): derived, edited on the appliance */
  from?: { boardId: string; dim: NicheDim }
}

const EPS = 1e-6
const round = (v: number): number => Math.round(v * 1000) / 1000

/** What a key dimension measures in the model and whether it holds. `boards`: every part by id; `counts`: the
 *  ids of the parts that count. */
export function keyDimensionCheck(dim: KeyDimension, n: number, boards: Map<string, Board>, counts: Set<string>): KeyDimCheck {
  const base = { dim, n, actual: null, deviation: null }
  const a = boards.get(dim.a.boardId), b = boards.get(dim.b.boardId)
  if (!a || !b) return { ...base, state: 'unknown', reason: 'partMissing' }
  if (!counts.has(a.id) || !counts.has(b.id)) return { ...base, state: 'unknown', reason: 'notCounting' }
  const axis = faceAxis(dim.a.face)
  if (faceAxis(dim.b.face) !== axis) return { ...base, state: 'unknown', reason: 'axes' }
  const pa = faceAt(a, dim.a.face), pb = faceAt(b, dim.b.face)
  if (pa === null || pb === null) return { ...base, state: 'unknown', reason: 'turned', axis }
  const actual = round(Math.abs(pb - pa))
  const deviation = round(actual - dim.target)
  const measured = { dim, n, actual, deviation, axis, at: [pa, pb] as [number, number] }
  if (dim.mark) return { ...measured, state: 'mark' }
  // judged by the one limits rule (utils/limits), as an appliance's niche is
  const limits = toleranceLimits(dim)
  if (!limits) return { ...measured, state: 'unknown', reason: 'noLimits' }
  return { ...measured, state: limitState(actual, limits) === 'ok' ? 'ok' : 'out' }
}

/**
 * Every key dimension of the project, checked against the model, numbered as listed; after them the niche sizes the
 * appliances that count state in their installation requirements (decision 0222), each a key dimension of its own
 * (`from`), numbered on.
 */
export function keyDimensionChecks(project: Pick<Project, 'assemblies' | 'keyDimensions'> & Partial<Pick<Project, 'assemblySteps' | 'textLanguage'>>): KeyDimCheck[] {
  const boards = new Map(project.assemblies.flatMap((a) => a.boards).map((b) => [b.id, b]))
  const counts = new Set(project.assemblies.filter(assemblyCounts).flatMap((a) => a.boards.map((b) => b.id)))
  const stated = (project.keyDimensions ?? []).map((d, i) => keyDimensionCheck(d, i + 1, boards, counts))
  return [...stated, ...nicheKeyDimensions(project, stated.length + 1)]
}

/** Whether a key dimension names a part, at either end or as the part that takes up a deviation. */
export const namesPart = (c: Pick<KeyDimCheck, 'dim'>, boardId: string): boolean =>
  c.dim.a.boardId === boardId || c.dim.b.boardId === boardId || c.dim.compensatedBy === boardId

/** The key dimensions that name a part, at either end or as the part that takes up a deviation. */
export function keyDimensionsOf(checks: KeyDimCheck[], boardId: string): KeyDimCheck[] {
  return checks.filter((c) => namesPart(c, boardId))
}

/** The key dimensions checked at an assembly step. */
export function keyDimensionsAtStep(checks: KeyDimCheck[], stepId: string): KeyDimCheck[] {
  return checks.filter((c) => c.dim.checkStepId === stepId)
}

/**
 * Where a key dimension lies on a part's drawing (utils/faceDrawing, sheet coordinates from the top left), when its
 * axis runs along the part's face: its two ends, on a line through the part's middle. Null when the axis is the
 * part's thickness, the part is turned at an angle, or an end lies off the part.
 */
export function keyDimensionOnDrawing(board: Board, check: KeyDimCheck): { x1: number; y1: number; x2: number; y2: number } | null {
  if (!check.axis || !check.at || !squareToRoom(board)) return null
  const box = boardBox(board)
  const thick = boardFace(board)
  const centre = { x: (box.min.x + box.max.x) / 2, y: (box.min.y + box.max.y) / 2, z: (box.min.z + box.max.z) / 2 }
  const ends = check.at.map((v) => {
    const p = { ...centre, [check.axis!]: v }
    return toFace(board, p)
  })
  // along the thickness: nothing to draw on the face
  if (ends.every((e) => Math.abs(e.u - ends[0].u) < EPS && Math.abs(e.v - ends[0].v) < EPS)) return null
  const inside = (e: { u: number; v: number }): boolean => e.u >= -0.5 && e.u <= thick.u + 0.5 && e.v >= -0.5 && e.v <= thick.v + 0.5
  if (!ends.every(inside)) return null
  const d = faceDrawing(board)
  const [p, q] = ends.map((e) => d.rect(e.u, e.v, 0, 0))
  return { x1: p.x, y1: p.y, x2: q.x, y2: q.y }
}

// ── Words ─────────────────────────────────────────────────────────────────────

type T = (key: string, options?: Record<string, unknown>) => string

/** A number of mm as the workshop reads it: up to one decimal, the language's comma. */
export function mmText(v: number, lang: string): string {
  const r = Math.round(v * 10) / 10
  return (Object.is(r, -0) ? 0 : r).toLocaleString(lang === 'de' ? 'de-DE' : 'en-US', { maximumFractionDigits: 1, useGrouping: false })
}

/**
 * The language a key dimension is named in, and how its texts are read: a resolver of the project's texts (the window's,
 * hooks/useTexts; a print's, utils/textMarks printTextsOf), or only a language — then a stated key dimension's name and
 * source are as the file holds them (a caller not converted to the resolver yet, spec 13).
 */
export type KeyDimWords = Texts | string

const langOf = (by: KeyDimWords): string => (typeof by === 'string' ? by : by.lang)

/**
 * A key dimension's name in a language (the window's, or a print's): a stated one by the name the project gives it, in
 * that language through the resolver, as a sentence says a text (utils/saidText: with its tag and "†" where it stands
 * so; a print's said as the print does and counted; spec 13, decisions 0434, 0435), a niche size an appliance states by
 * the app's word in that language, never in the project's (decision 0421) — its `dim.name` is a placeholder, never run
 * through the resolver. The one place a key dimension is named: every line, list and answer asks here.
 */
export function keyDimName(c: { dim: Pick<KeyDimension, 'name' | 'translations'>; from?: { dim: NicheDim } }, by: KeyDimWords): string {
  if (c.from) return nicheName(c.from.dim, langOf(by))
  // text-ok: a caller that gives only a language reads the name as the file holds it (to be converted by its part)
  return typeof by === 'string' ? c.dim.name : saidText(by, 'keyDimension', c.dim, 'name')
}

/** Where a key dimension comes from, in a language as keyDimName says its name ('' for none): a niche size's is its
 *  appliance's source, whose translations it carries (utils/installation nicheKeyDimensions) */
export function keyDimSource(c: { dim: Pick<KeyDimension, 'source' | 'translations'> }, by: KeyDimWords): string {
  // text-ok: a caller that gives only a language reads the source as the file holds it (to be converted by its part)
  return typeof by === 'string' ? c.dim.source ?? '' : saidText(by, 'keyDimension', c.dim, 'source')
}

/** "712 +0,5 / −0", the toleranced value; "712 (Grenzen fehlen)" without limits. */
export function toleranceText(dim: Pick<KeyDimension, 'target' | 'minus' | 'plus' | 'limit'> & { range?: Limits }, t: T, lang: string): string {
  // a niche size states a range, which may be open on one side: "560–568", "≥ 550"
  if (dim.range) return limitsText(dim.range, (v) => mmText(v, lang))
  // a limit on one side only (decision 0225): "≥ 3", "≤ 600"
  if (dim.limit) return limitsText(toleranceLimits(dim)!, (v) => mmText(v, lang))
  if (dim.minus === undefined || dim.plus === undefined) return `${mmText(dim.target, lang)} (${t('keyDims.noLimitsShort')})`
  return `${mmText(dim.target, lang)} +${mmText(dim.plus, lang)} / −${mmText(dim.minus, lang)}`
}

/** "Regal 2 Oberseite": a part's label (utils/partLabel) and the face, named in the room. */
export function endText(end: KeyDimensionEnd, t: T, label: (id: string) => string): string {
  return `${label(end.boardId)} ${t(`keyDims.face.${end.face}`)}`
}

/** The state in words: "✓ 712,0 im Modell", "✗ 715,0 im Modell (+3)", "anzeichnen: 712,0 im Modell", "nicht geprüft: …". */
export function stateText(c: KeyDimCheck, t: T, lang: string): string {
  const actual = c.actual === null ? '' : mmText(c.actual, lang)
  const dev = c.deviation === null ? '' : `${c.deviation > 0 ? '+' : c.deviation < 0 ? '−' : '±'}${mmText(Math.abs(c.deviation), lang)}`
  if (c.state === 'ok') return t('keyDims.state.ok', { actual })
  if (c.state === 'out') return t('keyDims.state.out', { actual, dev })
  if (c.state === 'mark') return t('keyDims.state.mark', { actual })
  return `${t('keyDims.state.unknown')}: ${t(`keyDims.reason.${c.reason}`, { actual })}`
}

/** One line for lists and drawings: "K1 Lichte Höhe: 712 +0,5 / −0 · Regal 2 Oberseite – Regal 3 Unterseite · ✓ 712 im Modell".
 *  `by`: the resolver of the language it is said in (keyDimName), or only the language. */
export function keyDimensionLine(c: KeyDimCheck, t: T, by: KeyDimWords, label: (id: string) => string): string {
  const lang = langOf(by)
  const parts = [
    `K${c.n} ${keyDimName(c, by)}: ${toleranceText(c.dim, t, lang)}`,
    `${endText(c.dim.a, t, label)} – ${endText(c.dim.b, t, label)}`,
    stateText(c, t, lang)
  ]
  if (c.from) parts.push(t('keyDims.fromAppliance', { part: label(c.from.boardId) }))
  const source = keyDimSource(c, by)
  if (source) parts.push(t('keyDims.sourceShort', { source }))
  if (c.dim.compensatedBy) parts.push(t('keyDims.compensatedShort', { part: label(c.dim.compensatedBy) }))
  return parts.join(' · ')
}

// ── Reading a file ────────────────────────────────────────────────────────────

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const mm = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= MAX_MM ? v : undefined)
const id = (v: unknown): string | undefined => (typeof v === 'string' && v !== '' ? v : undefined)

function validateEnd(v: unknown): KeyDimensionEnd | null {
  if (!isRecord(v) || !id(v.boardId) || !PART_FACES.includes(v.face as PartFace)) return null
  return { ...v, boardId: v.boardId as string, face: v.face as PartFace }
}

/**
 * One key dimension as a file or a script gives it, or null when it is none: both ends a part's id and a face, a
 * target of 0 up to MAX_MM. Limits that are not such a number are dropped (the check then says they are not given), as
 * is a `limit` that is neither 'atLeast' nor 'atMost' (the dimension is then judged on both sides);
 * texts are one line; unknown fields stay. A part or step it names that is not there is kept: the check says so.
 */
export function validateKeyDimension(raw: unknown, textLanguage?: Lang): KeyDimension | null {
  if (!isRecord(raw)) return null
  const a = validateEnd(raw.a), b = validateEnd(raw.b), target = mm(raw.target)
  if (!a || !b || target === undefined) return null
  const { minus: _m, plus: _p, source: _s, compensatedBy: _c, checkStepId: _st, mark: _mk, limit: _l, translations, ...rest } = raw
  const source = typeof raw.source === 'string' ? cleanName(raw.source, '') : ''
  const minus = mm(raw.minus), plus = mm(raw.plus)
  const dim: KeyDimension = {
    ...rest,
    id: id(raw.id) ?? crypto.randomUUID(),
    name: cleanName(raw.name, 'Maß'),
    a, b, target,
    ...(minus !== undefined && { minus }),
    ...(plus !== undefined && { plus }),
    ...((raw.limit === 'atLeast' || raw.limit === 'atMost') && { limit: raw.limit }),
    ...(source && { source }),
    ...(id(raw.compensatedBy) && { compensatedBy: raw.compensatedBy as string }),
    ...(id(raw.checkStepId) && { checkStepId: raw.checkStepId as string }),
    ...(typeof raw.mark === 'boolean' && { mark: raw.mark })
  }
  // its translations, read as a file's are, with the project's text language where it is known (utils/texts), last
  const texts = translations === undefined ? undefined : cleanTranslations(translations, 'keyDimension', dim, textLanguage).translations
  return texts ? { ...dim, translations: texts } : dim
}

/** The project's key dimensions as loading reads them: entries that are none dropped, a repeated id renewed. */
export function validateKeyDimensions(raw: unknown): KeyDimension[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const seen = new Set<string>()
  return raw.flatMap((r): KeyDimension[] => {
    const d = validateKeyDimension(r)
    if (!d) return []
    const unique = seen.has(d.id) ? { ...d, id: crypto.randomUUID() } : d
    seen.add(unique.id)
    return [unique]
  })
}
