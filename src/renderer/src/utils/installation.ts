import { PART_FACES, type ApplianceInstallation, type Board, type Joint, type KeyDimension, type KeyDimensionEnd, type Lang, type PartFace, type Project, type SizeRange, type Translations } from '../types/furniture'
import { TEXT_LANGS, baseOf, isLang, type TextHolder } from './texts'
import { activeAssemblies, countingJoints } from './activeParts'
import { computeJointPosition } from './geometry'
import { boardBox, type SnapBox } from './snap'
import { cleanName } from './validateProject'
import { partFront } from './partFront'
import { insideCutout } from './cutoutPlace'
import { limitExcess, limitState, type Limits } from './limits'
import type { KeyDimCheck } from './keyDims'
// the app's words, read without the i18n runtime (a script names a niche size too): the language files, one place
import de from '../i18n/de.json' with { type: 'json' }
import en from '../i18n/en.json' with { type: 'json' }
import { uiLang } from './localName'

/**
 * An appliance's installation requirements checked against the furniture around it (decision 0137): the clear niche
 * between the nearest parts on each side, the free gaps it needs, the zones its connections need free, and a part to
 * fix it into on each fixing side. Only the parts that count are read; the room is not counted. A value the model does
 * not give (nothing beside the niche, a part turned at an angle) is "not known", never met. The one place these rules
 * live; the properties card and a script ask here.
 *
 * Since decision 0222: the niche's width and depth follow the appliance's front (Board.front, utils/partFront) — the
 * width across it, the depth from the part behind it to the front faces of the parts beside it — so an appliance that
 * faces +x or −x states them as its manual does; a part with a cut-out over a connection zone frees the zone there; and
 * each niche size is a key dimension the appliance states (nicheKeyDimensions), judged by the one limits rule
 * (utils/limits) and shown wherever key dimensions are: 3D, the shop drawings, the step that installs the appliance.
 *
 * Since decision 0300: the parts beside the niche on a side are all that stand there within NICHE_SIDE_MM of the nearest,
 * not the first one found; of several parts in one plane the one that overlaps the appliance most is named, and on a
 * fixing side one it is joined to, so the order of the parts in the file decides nothing.
 */

type Axis = 'x' | 'y' | 'z'
const AXES: Axis[] = ['x', 'y', 'z']
/** Closer than this (mm) counts as touching; a part must overlap by more across to be beside it */
const TOUCH_MM = 0.5
/** A part this close (mm) on a fixing side is one to fix into */
const FIX_GAP_MM = 2
/**
 * A part on a side of the niche whose face toward the appliance lies at most this much (mm) behind the nearest one there
 * still frames the niche, and its front counts for the niche's depth (decision 0300): a rail or a plinth standing a few
 * millimetres proud of a bay's posts at the floor; less than the thickness of a carcass side or a post
 */
const NICHE_SIDE_MM = 10
export type NicheDim = 'width' | 'height' | 'depth'
export const NICHE_DIMS: readonly NicheDim[] = ['width', 'height', 'depth']

/**
 * The room axes of an appliance's niche by where its front faces (decision 0222): the width across the front, the
 * depth along it, and the side of the appliance its back is on. '+z' (missing) is the reading before: width x, depth z,
 * the back at −z.
 */
export function nicheAxes(front: Board['front']): { width: Axis; depth: Axis; back: PartFace; frontSign: 1 | -1 } {
  const f = front ?? '+z'
  const depth = f[1] as Axis, frontSign = f[0] === '+' ? 1 : -1
  return { width: depth === 'z' ? 'x' : 'z', depth, back: `${frontSign > 0 ? '-' : '+'}${depth}` as PartFace, frontSign }
}

export type InstallState = 'ok' | 'out' | 'unknown'

/**
 * `fromFloor`: the height is measured from the floor level y = 0 (decision 0040), nothing being below it in the model.
 * `axis`: the room axis it is measured along. `ends`: the two faces it is measured between, as a key dimension names
 * them (the appliance's own bottom for a height from the floor); missing while it cannot be measured.
 */
export interface NicheCheck {
  dim: NicheDim; range: SizeRange; value: number | null; state: InstallState; why?: 'nothingAbove' | 'nothingBeside' | 'nothingBehind'; fromFloor?: boolean
  axis: Axis; ends?: { a: KeyDimensionEnd; b: KeyDimensionEnd; at: [number, number] }
}
export interface GapCheck { side: PartFace; need: number; gap: number | null; partId?: string; state: 'ok' | 'out' }
/** `parts`: the parts that reach into the zone with material; `freedBy`: those that lie over it with a cut-out there */
export interface ZoneCheck { name: string; parts: string[]; freedBy?: string[]; state: 'ok' | 'out' }
/** `jointId`: the joint of the model that fixes the appliance to that part (decision 0229); missing with a part there:
 *  the fixing the manual asks for is in no list yet (`joints` not handed over: not looked for) */
export interface FixingCheck { side: PartFace; partId?: string; jointId?: string; state: 'ok' | 'out' }
export interface InstallationCheck {
  boardId: string
  source?: string
  niche: NicheCheck[]
  gaps: GapCheck[]
  connections: ZoneCheck[]
  fixings: FixingCheck[]
  /** the appliance is turned by other than 90° steps: nothing measured */
  turned?: boolean
  /** the requirements are estimated: the assistant filled them in and no person has confirmed them (decision 0364) */
  estimated?: true
}

const turnedOff90 = (b: Board): boolean => [b.rotation.x, b.rotation.y, b.rotation.z].some((a) => Math.abs(a % 90) > 1e-6)
const overlap = (a: SnapBox, b: SnapBox, k: Axis): number => Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k])
const across = (a: SnapBox, b: SnapBox, axis: Axis): boolean => AXES.filter((k) => k !== axis).every((k) => overlap(a, b, k) > TOUCH_MM)

/**
 * The parts beside the box on one side, among those that overlap it across (each with its face toward the box): the
 * nearest, and those whose face lies at most `band` mm further off. Nearest first; of several in one plane the one that
 * overlaps the box most (the part that forms most of that side), then by id — so the order of the parts in the file
 * decides nothing (decision 0300)
 */
function besideOn(box: SnapBox, others: { id: string; box: SnapBox }[], side: PartFace, band: number): { at: number; id: string; area: number }[] {
  const axis = side[1] as Axis, plus = side[0] === '+'
  const found: { at: number; id: string; off: number; area: number }[] = []
  for (const o of others) {
    if (!across(box, o.box, axis)) continue
    if (plus ? o.box.min[axis] < box.max[axis] - TOUCH_MM : o.box.max[axis] > box.min[axis] + TOUCH_MM) continue
    const at = plus ? o.box.min[axis] : o.box.max[axis]
    const area = AXES.filter((k) => k !== axis).reduce((a, k) => a * overlap(box, o.box, k), 1)
    // how far off, on a grid of a millionth of a millimetre: parts in one plane are as near as each other
    found.push({ at, id: o.id, off: Math.round((plus ? at : -at) * 1e6), area })
  }
  if (!found.length) return []
  const near = Math.min(...found.map((f) => f.off))
  return found.filter((f) => f.off <= near + band * 1e6).sort((p, q) => p.off - q.off || q.area - p.area || (p.id < q.id ? -1 : p.id > q.id ? 1 : 0))
    .map(({ at, id, area }) => ({ at, id, area }))
}

/** The nearest part beside the box on one side (its face toward the box, and the part); of several in one plane the one
 *  that overlaps it most (besideOn) */
function nearest(box: SnapBox, others: { id: string; box: SnapBox }[], side: PartFace): { at: number; id: string } | null {
  const n = besideOn(box, others, side, 0)[0]
  return n ? { at: n.at, id: n.id } : null
}

/** The checks of one appliance against the parts around it; `joints`: the joints that count, to say which fixing side
 *  has its joint */
export function installationCheck(board: Board, others: Board[], joints: readonly Joint[] = []): InstallationCheck | null {
  const req = board.installation
  if (!req) return null
  // the source as the file holds it, for the record; a view says it in a language from the part ('installation.source'
  // of `boardId`, through the resolver). text-ok: a record of the check
  const base = { boardId: board.id, ...(req.source ? { source: req.source } : {}), ...(req.status === 'estimated' ? { estimated: true as const } : {}) }
  if (turnedOff90(board)) return { ...base, niche: [], gaps: [], connections: [], fixings: [], turned: true }
  const box = boardBox(board)
  const parts = others.filter((o) => o.id !== board.id).map((o) => ({ id: o.id, box: boardBox(o), board: o }))
  // the niche: between the nearest parts on each side along the axis; its width across the appliance's front, its depth
  // from the part behind it to the front faces of the parts beside it (nicheAxes)
  const axes = nicheAxes(partFront(board))
  const face = (sign: '+' | '-', k: Axis): PartFace => `${sign}${k}` as PartFace
  const niche: NicheCheck[] = NICHE_DIMS.flatMap((dim) => {
    const range = req.niche?.[dim]
    if (!range || (range.min === undefined && range.max === undefined)) return []
    const a: Axis = dim === 'height' ? 'y' : axes[dim]
    let value: number | null = null, why: NicheCheck['why'], fromFloor = false, ends: NicheCheck['ends']
    if (dim === 'depth') {
      const back = nearest(box, parts, axes.back)
      // the parts that frame it at the sides (decision 0300): on each side the nearest and those up to NICHE_SIDE_MM
      // behind it (a bay's posts behind a rail that stands proud at the floor), and of each the face toward the room
      // (the front): the niche ends at the frontmost; of several in one plane, the one that overlaps it most, then by id
      const beside = [...besideOn(box, parts, face('-', axes.width), NICHE_SIDE_MM), ...besideOn(box, parts, face('+', axes.width), NICHE_SIDE_MM)].flatMap((n) => {
        const p = parts.find((x) => x.id === n.id)
        return p ? [{ id: p.id, area: n.area, at: axes.frontSign > 0 ? p.box.max[a] : p.box.min[a] }] : []
      }).sort((p, q) => q.area - p.area || (p.id < q.id ? -1 : p.id > q.id ? 1 : 0))
      if (!back) why = 'nothingBehind'
      else if (!beside.length) why = 'nothingBeside'
      else {
        const front = beside.reduce((best, x) => (axes.frontSign * (x.at - best.at) > 1e-9 ? x : best))
        value = axes.frontSign * (front.at - back.at)
        // the back part's face toward the room, the side part's front face
        const toRoom = face(axes.frontSign > 0 ? '+' : '-', a)
        ends = { a: { boardId: back.id, face: toRoom }, b: { boardId: front.id, face: toRoom }, at: [back.at, front.at] }
      }
    } else {
      let lo = nearest(box, parts, face('-', a))
      const hi = nearest(box, parts, face('+', a))
      // standing on the floor with nothing under it: from the floor level (y = 0)
      if (dim === 'height' && !lo && box.min.y >= -TOUCH_MM) { lo = { at: 0, id: '' }; fromFloor = true }
      if (!lo || !hi) why = dim === 'height' ? 'nothingAbove' : 'nothingBeside'
      else {
        value = hi.at - lo.at
        // from the floor: no part to name, so the appliance's own bottom, which stands on it
        ends = { a: fromFloor ? { boardId: board.id, face: '-y' } : { boardId: lo.id, face: face('+', a) }, b: { boardId: hi.id, face: face('-', a) }, at: [lo.at, hi.at] }
      }
    }
    const r = Math.round((value ?? 0) * 10) / 10
    return [{
      dim, range, value: value === null ? null : r, state: limitState(value === null ? null : r, range), axis: a,
      ...(why ? { why } : {}), ...(fromFloor && value !== null ? { fromFloor } : {}), ...(ends ? { ends } : {})
    }]
  })
  // a free gap on a side: up to the nearest part there (nothing there: free in the model)
  const gaps: GapCheck[] = (req.gaps ?? []).map((g) => {
    const n = nearest(box, parts, g.side)
    const axis = g.side[1] as Axis
    const gap = n ? Math.round(Math.abs(n.at - (g.side[0] === '+' ? box.max[axis] : box.min[axis])) * 10) / 10 : null
    return { side: g.side, need: g.mm, gap, ...(n ? { partId: n.id } : {}), state: gap === null || gap >= g.mm - 1e-6 ? 'ok' : 'out' }
  })
  // a connection zone: no part may reach into it
  const connections: ZoneCheck[] = (req.connections ?? []).map((c) => {
    const zone: SnapBox = {
      min: { x: box.min.x + c.x, y: box.min.y + c.y, z: box.min.z + c.z },
      max: { x: box.min.x + c.x + c.width, y: box.min.y + c.y + c.height, z: box.min.z + c.z + c.depth }
    }
    const reach = parts.filter((p) => AXES.every((k) => overlap(zone, p.box, k) > TOUCH_MM))
    // a part with a cut-out over the zone frees it there (decision 0222): where the zone crosses the part, it lies in the
    // part's cut-outs (utils/cutoutPlace insideCutout: a round hole as its circle, cut-outs side by side as one opening)
    const freed = (p: (typeof parts)[number]): boolean => insideCutout(p.board, {
      minX: Math.max(zone.min.x, p.box.min.x), maxX: Math.min(zone.max.x, p.box.max.x),
      minY: Math.max(zone.min.y, p.box.min.y), maxY: Math.min(zone.max.y, p.box.max.y),
      minZ: Math.max(zone.min.z, p.box.min.z), maxZ: Math.min(zone.max.z, p.box.max.z)
    })
    const freedBy = reach.filter(freed).map((p) => p.id)
    const hit = reach.filter((p) => !freedBy.includes(p.id)).map((p) => p.id)
    // the zone's name as the file holds it, for the record; a view says it in a language from the part
    // ('installation.connections[i].name', i its place in `connections`). text-ok: a record of the check
    return { name: c.name, parts: hit, ...(freedBy.length ? { freedBy } : {}), state: hit.length ? 'out' : 'ok' }
  })
  // a fixing side: a part touching the appliance there, overlapping it across
  const fixings: FixingCheck[] = (req.fixings ?? []).map((f) => {
    const axis = f.side[1] as Axis
    const face = f.side[0] === '+' ? box.max[axis] : box.min[axis]
    // the parts close enough to fix into; of several, one the appliance is joined to (decision 0300), else the nearest
    const close = besideOn(box, parts, f.side, FIX_GAP_MM).filter((n) => Math.abs(n.at - face) <= FIX_GAP_MM)
    const jointTo = (id: string): Joint | undefined => joints.find((j) => (j.boardA === board.id && j.boardB === id) || (j.boardB === board.id && j.boardA === id))
    const n = close.find((c) => jointTo(c.id)) ?? close[0]
    if (!n) return { side: f.side, state: 'out' as const }
    const joint = jointTo(n.id)
    return { side: f.side, partId: n.id, ...(joint ? { jointId: joint.id } : {}), state: 'ok' as const }
  })
  return { ...base, niche, gaps, connections, fixings }
}

/** Every appliance with installation requirements among the parts that count, checked against the others */
export function installationChecks(project: Pick<Project, 'assemblies'>): InstallationCheck[] {
  const boards = activeAssemblies(project).flatMap((a) => a.boards)
  const joints = countingJoints(project.assemblies)
  return boards.flatMap((b) => { const c = installationCheck(b, boards, joints); return c ? [c] : [] })
}

/** A fixing side with a part to fix into and no joint to it: the fixing is in no list yet */
export const unjoinedFixings = (c: InstallationCheck): FixingCheck[] => c.fixings.filter((f) => f.partId && !f.jointId)

/**
 * The translations a text copied into a new object carries along (spec 13): the records of the text at `from` in the
 * owner it is copied from, under `to`, and the language that owner's fields are written in — a copy's text is in its
 * original's language, whatever the window writes in. Nothing where the project states no language for its texts.
 */
export function carriedText(owner: TextHolder, from: string, to: string, textLanguage: Lang | undefined): Translations | undefined {
  const base = baseOf(owner, textLanguage)
  if (!base) return undefined
  const records = Object.fromEntries(TEXT_LANGS.flatMap((l) => {
    const r = owner.translations?.[l]?.[from]
    return l !== base && r ? [[l, { [to]: r }]] : []
  }))
  return { base, ...records }
}

/**
 * The joints an appliance's fixing sides ask for and the model does not have (decision 0229): per fixing side with a
 * part to fix into and no joint to it, a screwed joint from the appliance to that part, placed where they meet, with
 * the fixing's note (else the source of the requirements), in both languages as the part has it (carriedText). It
 * names no screws and no direction: the manual's screws are entered at the joint, and until then the drilling list and
 * the statics say that it has none — nothing is invented. One joint per part, also when two fixing sides meet the same
 * part. For the store's `addJoints`.
 */
export function fixingJoints(project: Pick<Project, 'assemblies'> & Partial<Pick<Project, 'textLanguage'>>, boardId: string): Omit<Joint, 'id'>[] {
  const boards = activeAssemblies(project).flatMap((a) => a.boards)
  const board = boards.find((b) => b.id === boardId)
  const check = board && installationCheck(board, boards, countingJoints(project.assemblies))
  if (!board || !check) return []
  const tl = isLang(project.textLanguage) ? project.textLanguage : undefined
  const seen = new Set<string>()
  return unjoinedFixings(check).flatMap((f): Omit<Joint, 'id'>[] => {
    const part = boards.find((b) => b.id === f.partId)
    if (!part || seen.has(part.id)) return []
    seen.add(part.id)
    const i = board.installation?.fixings?.findIndex((x) => x.side === f.side) ?? -1
    // text-ok: the text copied into the joint's note as the file holds it, its translations carried with it
    const fixing = i >= 0 ? board.installation?.fixings?.[i]?.note : undefined
    // text-ok: as above
    const note = fixing ?? board.installation?.source
    const translations = note ? carriedText(board, fixing !== undefined ? `installation.fixings[${i}].note` : 'installation.source', 'note', tl) : undefined
    return [{ type: 'screw', boardA: board.id, boardB: part.id, position: computeJointPosition(board, part), fasteners: [], ...(note ? { note } : {}), ...(translations ? { translations } : {}) }]
  })
}

/** The names of the derived key dimensions: words of the app, not of the project, so they follow the language the
 *  window or a print is in, never the project's (decision 0421). They stand beside the stated ones, whose names are
 *  the project's own words. */
// the names of the niche sizes are words of the app: in the language files (keyDims.niche), as every word of the window
// (decisions 0299, 0421; E59)
const NICHE_NAMES: Record<'de' | 'en', Record<NicheDim, string>> = { de: de.keyDims.niche, en: en.keyDims.niche }

/** A niche size's name in a language (the window's, or a print's): utils/keyDims keyDimName asks here */
export const nicheName = (dim: NicheDim, lang: string | undefined): string => NICHE_NAMES[uiLang(lang)][dim]

/** The id of the key dimension an appliance's niche size is (never stored: derived on every read) */
export const nicheDimensionId = (boardId: string, dim: NicheDim): string => `niche:${boardId}:${dim}`

/**
 * Each niche size of each appliance as a key dimension (decision 0222): the same limits, the same judgement, between the
 * faces the niche is measured between, with the manual as its source and the step that installs the appliance as the
 * step it is checked at. Derived, never stored: the limits have one place, the appliance. `first`: the number of the
 * first one, after the project's stated key dimensions. A size that cannot be measured is "not checked", with why.
 * Its name is no text of the project: whoever names one asks utils/keyDims keyDimName in its own language (decision
 * 0421); `dim.name` holds the German name, as the app's words do where no language is asked for. Its source is the
 * appliance's, with that source's translations (carriedText): keyDimSource says it in a language as a stated one's.
 */
export function nicheKeyDimensions(project: Pick<Project, 'assemblies'> & Partial<Pick<Project, 'assemblySteps' | 'textLanguage'>>, first = 1): KeyDimCheck[] {
  const stepOf = (boardId: string): string | undefined => project.assemblySteps?.find((s) => s.boardIds.includes(boardId))?.id
  const boards = new Map(project.assemblies.flatMap((a) => a.boards).map((b) => [b.id, b]))
  const tl = isLang(project.textLanguage) ? project.textLanguage : undefined
  let n = first
  return installationChecks(project).flatMap((c) => c.niche.map((x): KeyDimCheck => {
    const self: KeyDimensionEnd[] = [{ boardId: c.boardId, face: `-${x.axis}` as PartFace }, { boardId: c.boardId, face: `+${x.axis}` as PartFace }]
    const step = stepOf(c.boardId)
    const owner = boards.get(c.boardId)
    const translations = c.source && owner ? carriedText(owner, 'installation.source', 'source', tl) : undefined
    const dim: KeyDimension & { range: Limits } = {
      id: nicheDimensionId(c.boardId, x.dim), name: nicheName(x.dim, 'de'), a: x.ends?.a ?? self[0], b: x.ends?.b ?? self[1],
      target: x.range.min ?? x.range.max ?? 0, range: x.range,
      ...(c.source ? { source: c.source } : {}), ...(step ? { checkStepId: step } : {}), ...(translations ? { translations } : {})
    }
    const from = { boardId: c.boardId, dim: x.dim }
    if (x.value === null || !x.ends) return { dim, n: n++, state: 'unknown', actual: null, deviation: null, reason: 'nicheOpen', axis: x.axis, from }
    return { dim, n: n++, state: x.state, actual: x.value, deviation: Math.round(limitExcess(x.value, x.range) * 1000) / 1000, axis: x.axis, at: x.ends.at, from }
  }))
}

/** What asks for a look (out), and what is not known */
export function installationCounts(c: InstallationCheck): { out: number; unknown: number } {
  const all = [...c.niche, ...c.gaps, ...c.connections, ...c.fixings]
  return { out: all.filter((x) => x.state === 'out').length, unknown: c.niche.filter((x) => x.state === 'unknown').length + (c.turned ? 1 : 0) }
}

// ── reading ───────────────────────────────────────────────────────────────────

const MAX = 100_000
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isFace = (v: unknown): v is PartFace => PART_FACES.includes(v as PartFace)
const reach = (v: unknown): v is number => isNum(v) && v >= 0 && v <= MAX
const size = (v: unknown): v is number => isNum(v) && v > 0 && v <= MAX
const place = (v: unknown): v is number => isNum(v) && Math.abs(v) <= MAX

/**
 * Installation requirements from a file or the store: a source one line; a status "estimated" or none (decision 0364;
 * a status without a requirement is nothing); a niche range's limits 0 to 100 m; a gap a
 * side and a size; a connection zone a name and a box; a fixing a side. An entry that is not usable is dropped (loading
 * reports it); unknown fields stay. Nothing usable at all: undefined.
 */
export function cleanInstallation(v: unknown): ApplianceInstallation | undefined {
  if (!isRecord(v)) return undefined
  const { source, status, niche, gaps, connections, fixings, ...rest } = v
  const src = cleanName(source, '')
  const range = (r: unknown): SizeRange | undefined => {
    if (!isRecord(r)) return undefined
    const { min, max, ...more } = r
    const out = { ...more, ...(reach(min) ? { min } : {}), ...(reach(max) ? { max } : {}) }
    return Object.keys(out).length ? out : undefined
  }
  const n = isRecord(niche) ? (() => {
    const { width, height, depth, ...more } = niche
    const out = { ...more, ...(range(width) ? { width: range(width) } : {}), ...(range(height) ? { height: range(height) } : {}), ...(range(depth) ? { depth: range(depth) } : {}) }
    return Object.keys(out).length ? out : undefined
  })() : undefined
  const g = Array.isArray(gaps) ? gaps.flatMap((x) => {
    if (!isRecord(x) || !isFace(x.side) || !reach(x.mm)) return []
    const { note, ...more } = x
    const words = cleanName(note, '')
    return [{ ...more, side: x.side, mm: x.mm, ...(words ? { note: words } : {}) }]
  }) : undefined
  const c = Array.isArray(connections) ? connections.flatMap((x) => {
    if (!isRecord(x) || !place(x.x) || !place(x.y) || !place(x.z) || !size(x.width) || !size(x.height) || !size(x.depth)) return []
    return [{ ...x, name: cleanName(x.name, '?'), x: x.x, y: x.y, z: x.z, width: x.width, height: x.height, depth: x.depth }]
  }) : undefined
  const f = Array.isArray(fixings) ? fixings.flatMap((x) => {
    if (!isRecord(x) || !isFace(x.side)) return []
    const { note, ...more } = x
    const words = cleanName(note, '')
    return [{ ...more, side: x.side, ...(words ? { note: words } : {}) }]
  }) : undefined
  const out: ApplianceInstallation = {
    ...rest, ...(src ? { source: src } : {}), ...(status === 'estimated' ? { status: 'estimated' as const } : {}), ...(n ? { niche: n } : {}), ...(g?.length ? { gaps: g } : {}),
    ...(c?.length ? { connections: c } : {}), ...(f?.length ? { fixings: f } : {})
  }
  // estimated says how requirements are known: without one there is nothing it could be said of
  if (out.status && !out.niche && !out.gaps && !out.connections && !out.fixings) delete out.status
  return Object.keys(out).length ? out : undefined
}
