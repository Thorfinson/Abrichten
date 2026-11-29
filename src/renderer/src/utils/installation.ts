import { PART_FACES, type ApplianceInstallation, type Board, type PartFace, type Project, type SizeRange } from '../types/furniture'
import { activeAssemblies } from './activeParts'
import { boardBox, type SnapBox } from './snap'
import { cleanName } from './validateProject'

/**
 * An appliance's installation requirements checked against the furniture around it (decision 0137): the clear niche
 * between the nearest parts on each side, the free gaps it needs, the zones its connections need free, and a part to
 * fix it into on each fixing side. Only the parts that count are read; the room is not counted. A value the model does
 * not give (nothing beside the niche, a part turned at an angle) is "not known", never met. The one place these rules
 * live; the properties card and a script ask here.
 */

type Axis = 'x' | 'y' | 'z'
const AXES: Axis[] = ['x', 'y', 'z']
/** Closer than this (mm) counts as touching; a part must overlap by more across to be beside it */
const TOUCH_MM = 0.5
/** A part this close (mm) on a fixing side is one to fix into */
const FIX_GAP_MM = 2
const SIZE_AXIS: Record<'width' | 'height' | 'depth', Axis> = { width: 'x', height: 'y', depth: 'z' }

export type InstallState = 'ok' | 'out' | 'unknown'

/** `fromFloor`: the height is measured from the floor level y = 0 (decision 0040), nothing being below it in the model */
export interface NicheCheck { dim: 'width' | 'height' | 'depth'; range: SizeRange; value: number | null; state: InstallState; why?: 'nothingAbove' | 'nothingBeside' | 'nothingBehind'; fromFloor?: boolean }
export interface GapCheck { side: PartFace; need: number; gap: number | null; partId?: string; state: 'ok' | 'out' }
export interface ZoneCheck { name: string; parts: string[]; state: 'ok' | 'out' }
export interface FixingCheck { side: PartFace; partId?: string; state: 'ok' | 'out' }
export interface InstallationCheck {
  boardId: string
  source?: string
  niche: NicheCheck[]
  gaps: GapCheck[]
  connections: ZoneCheck[]
  fixings: FixingCheck[]
  /** the appliance is turned by other than 90° steps: nothing measured */
  turned?: boolean
}

const turnedOff90 = (b: Board): boolean => [b.rotation.x, b.rotation.y, b.rotation.z].some((a) => Math.abs(a % 90) > 1e-6)
const overlap = (a: SnapBox, b: SnapBox, k: Axis): number => Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k])
const across = (a: SnapBox, b: SnapBox, axis: Axis): boolean => AXES.filter((k) => k !== axis).every((k) => overlap(a, b, k) > TOUCH_MM)

/** The nearest part beside the box on one side (its face toward the box, and the part), among those that overlap it across */
function nearest(box: SnapBox, others: { id: string; box: SnapBox }[], side: PartFace): { at: number; id: string } | null {
  const axis = side[1] as Axis, plus = side[0] === '+'
  let best: { at: number; id: string } | null = null
  for (const o of others) {
    if (!across(box, o.box, axis)) continue
    if (plus ? o.box.min[axis] < box.max[axis] - TOUCH_MM : o.box.max[axis] > box.min[axis] + TOUCH_MM) continue
    const at = plus ? o.box.min[axis] : o.box.max[axis]
    if (!best || (plus ? at < best.at : at > best.at)) best = { at, id: o.id }
  }
  return best
}

const within = (v: number, r: SizeRange): boolean => (r.min === undefined || v >= r.min - 1e-6) && (r.max === undefined || v <= r.max + 1e-6)

/** The checks of one appliance against the parts around it */
export function installationCheck(board: Board, others: Board[]): InstallationCheck | null {
  const req = board.installation
  if (!req) return null
  const base = { boardId: board.id, ...(req.source ? { source: req.source } : {}) }
  if (turnedOff90(board)) return { ...base, niche: [], gaps: [], connections: [], fixings: [], turned: true }
  const box = boardBox(board)
  const parts = others.filter((o) => o.id !== board.id).map((o) => ({ id: o.id, box: boardBox(o), board: o }))
  // the niche: between the nearest parts on each side along the axis; depth from the part behind to the front faces of
  // the parts beside it
  const niche: NicheCheck[] = (['width', 'height', 'depth'] as const).flatMap((dim) => {
    const range = req.niche?.[dim]
    if (!range || (range.min === undefined && range.max === undefined)) return []
    const a = SIZE_AXIS[dim]
    let value: number | null = null, why: NicheCheck['why'], fromFloor = false
    if (dim === 'depth') {
      const back = nearest(box, parts, '-z')
      const sides = [nearest(box, parts, '-x'), nearest(box, parts, '+x')].flatMap((s) => (s ? [parts.find((p) => p.id === s.id)!.box.max.z] : []))
      if (!back) why = 'nothingBehind'
      else if (!sides.length) why = 'nothingBeside'
      else value = Math.max(...sides) - back.at
    } else {
      let lo = nearest(box, parts, `-${a}` as PartFace)
      const hi = nearest(box, parts, `+${a}` as PartFace)
      // standing on the floor with nothing under it: from the floor level (y = 0)
      if (dim === 'height' && !lo && box.min.y >= -TOUCH_MM) { lo = { at: 0, id: '' }; fromFloor = true }
      if (!lo || !hi) why = dim === 'height' ? 'nothingAbove' : 'nothingBeside'
      else value = hi.at - lo.at
    }
    const r = Math.round((value ?? 0) * 10) / 10
    return [{ dim, range, value: value === null ? null : r, state: value === null ? 'unknown' : within(r, range) ? 'ok' : 'out', ...(why ? { why } : {}), ...(fromFloor && value !== null ? { fromFloor } : {}) }]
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
    const hit = parts.filter((p) => AXES.every((k) => overlap(zone, p.box, k) > TOUCH_MM)).map((p) => p.id)
    return { name: c.name, parts: hit, state: hit.length ? 'out' : 'ok' }
  })
  // a fixing side: a part touching the appliance there, overlapping it across
  const fixings: FixingCheck[] = (req.fixings ?? []).map((f) => {
    const n = nearest(box, parts, f.side)
    const axis = f.side[1] as Axis
    const close = n && Math.abs(n.at - (f.side[0] === '+' ? box.max[axis] : box.min[axis])) <= FIX_GAP_MM
    return { side: f.side, ...(close ? { partId: n!.id, state: 'ok' as const } : { state: 'out' as const }) }
  })
  return { ...base, niche, gaps, connections, fixings }
}

/** Every appliance with installation requirements among the parts that count, checked against the others */
export function installationChecks(project: Pick<Project, 'assemblies'>): InstallationCheck[] {
  const boards = activeAssemblies(project).flatMap((a) => a.boards)
  return boards.flatMap((b) => { const c = installationCheck(b, boards); return c ? [c] : [] })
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
 * Installation requirements from a file or the store: a source one line; a niche range's limits 0 to 100 m; a gap a
 * side and a size; a connection zone a name and a box; a fixing a side. An entry that is not usable is dropped (loading
 * reports it); unknown fields stay. Nothing usable at all: undefined.
 */
export function cleanInstallation(v: unknown): ApplianceInstallation | undefined {
  if (!isRecord(v)) return undefined
  const { source, niche, gaps, connections, fixings, ...rest } = v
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
    ...rest, ...(src ? { source: src } : {}), ...(n ? { niche: n } : {}), ...(g?.length ? { gaps: g } : {}),
    ...(c?.length ? { connections: c } : {}), ...(f?.length ? { fixings: f } : {})
  }
  return Object.keys(out).length ? out : undefined
}
