/*
 * Parts joined along their length into one section (decision 0305): two battens glued face to face, side by side or one
 * on the other, or two screwed side by side, bend as one. The statics computes every part alone on rigid supports
 * (decision 0166); a pair joined so is computed as one member instead: one finite-element model over the parts together,
 * each cell with the parts over it (services/static-fe StandingInput.parts, a plate over their outline for lying parts),
 * so the load is shared by stiffness and a glued pair one on the other is the deeper section it is. Each part is then
 * rated from its own cells of that model; lying parts side by side that are beams across sag as one there, the mean over
 * the section's width at each line along it (services/static-fe sectionSag, decision 0436).
 *
 * What makes one section, and why only this:
 *  - glued (with or without screws or nails), touching over the whole length of the shorter part: a glue line holds the
 *    parts together without slip, the assumption of glued laminated timber. Side by side or one on the other.
 *  - screwed or nailed only, side by side across the bending plane at the same height (two battens on edge beside each
 *    other, two lying battens beside each other): the parts bend about the same axis, so they need no shear transfer
 *    along the joint to act as their summed section; the fasteners only make them deflect together, at least one per
 *    COMPOSITE_FASTENER_SPACING_MM of their length.
 *  - not: screwed one on the other. Without glue the joint slips; its partial action (EN 1995-1-1 Annex B, the γ method)
 *    needs the fasteners' slip modulus and is not modelled. Each part is computed alone, the one above carrying what
 *    rests on it: the safe side.
 *  - both of one material with the grain the same way, rated by the finite-element model (no appliance, nothing turned
 *    at an angle, no shelf pins, runner, wall fixing or cutout, not standing on the floor, not a part that carries
 *    nothing), and lying the same way: standing parts with their thickness along the same axis, or lying parts at the
 *    same height.
 * The glue line's shear is in the model (it is the shear of the section there, rated against the timber's shear
 * strength); the strength of the screws or nails between the parts is not checked, as for every joint.
 */
import type { ContactSupport, Rect, StaticBox, StaticField, WorldAxis } from './static-fe'
import type { BoardStatic, StaticReaction } from './static-sim'
import { minBeamThickness, minPanelThickness, rateMember } from './static-calc'

/** Two parts are one section where they are joined over this share of the shorter one's length (and the smaller's face) */
export const COMPOSITE_COVER = 0.9
/** They touch: the statics' touch limit (services/static-sim CONTACT_LIMITS.touchMm) */
const TOUCH_MM = 0.5
/** A pair screwed or nailed side by side is one section with at least one fastener per this many mm of its length */
export const COMPOSITE_FASTENER_SPACING_MM = 300

/** What the rule reads of a part (services/static-sim Member) */
export interface SectionCandidate {
  index: number
  id: string
  box: StaticBox
  lying: boolean
  /** The world axis of its thickness */
  thickness: WorldAxis
  material: string
  grain: WorldAxis | undefined
  grainUse: string
  /** It can be a part of a section at all (see the head of this file) */
  free: boolean
}

/** A pair whose joints hold, with what they are: glued, and how many fasteners they have together */
export interface SectionLink { a: string; b: string; glued: boolean; fasteners: number }

/** How a pair is joined into one section, or null */
export type SectionJoin = 'glued' | 'screwed' | null

const lo = (b: StaticBox, k: WorldAxis): number => (k === 'x' ? b.x0 : k === 'y' ? b.y0 : b.z0)
const hi = (b: StaticBox, k: WorldAxis): number => (k === 'x' ? b.x1 : k === 'y' ? b.y1 : b.z1)
const ext = (b: StaticBox, k: WorldAxis): number => hi(b, k) - lo(b, k)
const shared = (p: StaticBox, q: StaticBox, k: WorldAxis): number => Math.min(hi(p, k), hi(q, k)) - Math.max(lo(p, k), lo(q, k))
/** Their faces meet across k: neither apart by more than the touch limit nor reaching into each other by more */
const meet = (p: StaticBox, q: StaticBox, k: WorldAxis): boolean => Math.abs(shared(p, q, k)) <= TOUCH_MM
/** The axis of a box's largest extent (x before z before y on a tie) */
const longest = (b: StaticBox): WorldAxis => (['x', 'z', 'y'] as const).reduce((best, k) => (ext(b, k) > ext(b, best) + 1e-9 ? k : best))

/** How two parts are joined into one section (the head of this file), or null */
export function sectionJoin(p: SectionCandidate, q: SectionCandidate, link: Pick<SectionLink, 'glued' | 'fasteners'>): SectionJoin {
  if (!p.free || !q.free || p.material !== q.material || p.grain !== q.grain || p.grainUse !== q.grainUse || p.lying !== q.lying) return null
  const P = p.box, Q = q.box
  const over = (k: WorldAxis): boolean => shared(P, Q, k) >= COMPOSITE_COVER * Math.min(ext(P, k), ext(Q, k))
  const screwed = (length: number): SectionJoin => (link.fasteners * COMPOSITE_FASTENER_SPACING_MM >= length ? 'screwed' : null)
  if (p.lying) {
    // lying beside each other at the same height, along their length
    if (Math.abs(P.y0 - Q.y0) > TOUCH_MM || Math.abs(P.y1 - Q.y1) > TOUCH_MM) return null
    for (const [across, along] of [['x', 'z'], ['z', 'x']] as const) {
      if (!meet(P, Q, across) || longest(P) !== along || longest(Q) !== along || !over(along)) continue
      return link.glued ? 'glued' : screwed(shared(P, Q, along))
    }
    return null
  }
  if (p.thickness !== q.thickness || p.thickness === 'y') return null
  const t = p.thickness, a: WorldAxis = t === 'x' ? 'z' : 'x'
  // beside each other across their thickness, over (nearly) all of the smaller face in the plane
  const face = (b: StaticBox): number => ext(b, a) * ext(b, 'y')
  if (meet(P, Q, t) && shared(P, Q, a) > 0 && shared(P, Q, 'y') > 0 && shared(P, Q, a) * shared(P, Q, 'y') >= COMPOSITE_COVER * Math.min(face(P), face(Q))) {
    return link.glued ? 'glued' : screwed(Math.max(shared(P, Q, a), shared(P, Q, 'y')))
  }
  // one on the other in their plane, along their length: glued only
  if (meet(P, Q, 'y') && longest(P) === a && longest(Q) === a && over(a) && over(t)) return link.glued ? 'glued' : null
  return null
}

/**
 * The sections of a model: the groups of parts joined into one, each with the part it is computed with first (the
 * longest, then the largest, then the smaller id), the others in the order of their ids. Groups of one are left out.
 */
export function sections(parts: SectionCandidate[], links: SectionLink[]): number[][] {
  const byId = new Map(parts.map((p) => [p.id, p]))
  // the groups by the smallest id in them, never by the place in the file
  const parent = new Map<string, string>()
  const find = (id: string): string => { let r = id; while (parent.get(r) !== r) r = parent.get(r)!; return r }
  for (const l of links) {
    const p = byId.get(l.a), q = byId.get(l.b)
    if (!p || !q || p === q || !sectionJoin(p, q, l)) continue
    for (const id of [p.id, q.id]) if (!parent.has(id)) parent.set(id, id)
    const rp = find(p.id), rq = find(q.id)
    if (rp !== rq) parent.set(rp < rq ? rq : rp, rp < rq ? rp : rq)
  }
  const groups = new Map<string, SectionCandidate[]>()
  for (const id of [...parent.keys()].sort()) groups.set(find(id), [...(groups.get(find(id)) ?? []), byId.get(id)!])
  const size = (p: SectionCandidate): [number, number] => [ext(p.box, longest(p.box)), ext(p.box, 'x') * ext(p.box, 'y') * ext(p.box, 'z')]
  return [...groups.keys()].sort().map((k) => {
    const g = groups.get(k)!
    const first = g.reduce((best, p) => {
      const [l, v] = size(p), [bl, bv] = size(best)
      return l > bl + 1e-9 || (Math.abs(l - bl) <= 1e-9 && v > bv + 1e-9) ? p : best
    })
    return [first, ...g.filter((p) => p !== first)].map((p) => p.index)
  })
}

/** What a section keeps on the part it is computed with (services/static-sim Member.section) */
export interface SectionOf {
  /** The parts, the one it is computed with first (members' indices) */
  parts: number[]
  shape: SectionShape
  /** What rests on the tops of its parts (a lying section: no payload there) */
  covers: Rect[]
  /** Per part (in the order of `parts`), the parts its own supports were on (ids): which reaction is whose */
  receivers: Set<string | null>[]
  /** The own loads of all its parts together (services/static-sim ownLoads), set once they are known */
  own?: SectionOwn
}

/** Own loads (services/static-sim OwnLoads) */
interface SectionOwn { selfN: number; payloadN: number; payloadKg: number; placed: { rect: Rect; F: number }[]; placedKg: number }

/** The own loads of the parts of a section together: their weights, payloads and placed loads */
export function sectionOwn<T extends SectionOwn>(owns: T[]): T {
  const sum = (k: 'selfN' | 'payloadN' | 'payloadKg' | 'placedKg'): number => owns.reduce((s, o) => s + o[k], 0)
  return { ...owns[0], selfN: sum('selfN'), payloadN: sum('payloadN'), payloadKg: sum('payloadKg'), placedKg: sum('placedKg'), placed: owns.flatMap((o) => o.placed) }
}

/** What binding reads and changes of a part (services/static-sim Member) */
export interface SectionMember {
  index: number
  raw: { id: string }
  box: StaticBox
  lying: boolean
  face: { thicknessAxis: 'width' | 'height' | 'depth' }
  material?: { id: string }
  grain: WorldAxis | undefined
  grainUse: string
  supports: (ContactSupport & { by: number; area: number })[]
  layers: { index: number; rect: Rect }[]
  /** Regions of the joints that brace it against buckling (services/static-sim Member.braces) */
  braces: StaticBox[]
  covers: Rect[]
  section?: SectionOf
  inSection?: number
}

/** Fasteners that join two parts along their length: screws, nails and dowels (a bracket joins them at one place) */
const ALONG: readonly string[] = ['wood_screw', 'confirmat', 'pocket_screw', 'nail', 'dowel_pin']
/** How many such fasteners an entry stands for (Fastener.quantity; one where it is not given) */
const quantityOf = (f: object): number => {
  const { type, quantity } = f as { type?: unknown; quantity?: unknown }
  if (typeof type === 'string' && !ALONG.includes(type)) return 0
  return typeof quantity === 'number' && quantity > 0 ? quantity : 1
}

const WORLD: Record<SectionMember['face']['thicknessAxis'], WorldAxis> = { width: 'x', height: 'y', depth: 'z' }

/** The sections of a model as planned (planSections): their parts, and what they were read from */
export interface SectionPlan {
  /** Per section the indices of its parts, the part it is computed with first (sections) */
  groups: number[][]
  candidates: SectionCandidate[]
  links: SectionLink[]
}

/**
 * The sections of a model (decision 0305), read once per run before who carries whom is decided, so that the parts of a
 * section stand and are held as one body (services/static-bodies, decision 0316) and are then bound as the same sections
 * (bindSections). `pairs`: the pairs whose joints hold, with whether one is glued (services/static-sim PairJoints);
 * `joints`: the joints, for their fasteners; `free`: a part may be in a section (see the head of this file).
 */
export function planSections(
  members: SectionMember[], pairs: Iterable<{ a: string; b: string; holds: boolean; glued: boolean }>,
  joints: { boardA: string; boardB: string; fasteners?: object[] }[], free: (index: number) => boolean
): SectionPlan {
  // a lying part that is a layer of the board under it bends with that board (static-fe layers), never in a section
  const layered = new Set(members.flatMap((m) => m.layers.map((l) => l.index)))
  const key = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`)
  const fasteners = new Map<string, number>()
  for (const j of joints) fasteners.set(key(j.boardA, j.boardB), (fasteners.get(key(j.boardA, j.boardB)) ?? 0) + (j.fasteners ?? []).reduce((s, f) => s + quantityOf(f), 0))
  const links = [...pairs].filter((p) => p.holds).map((p) => ({ a: p.a, b: p.b, glued: p.glued, fasteners: fasteners.get(key(p.a, p.b)) ?? 0 }))
  const candidates = members.map((m): SectionCandidate => ({
    index: m.index, id: m.raw.id, box: m.box, lying: m.lying, thickness: WORLD[m.face.thicknessAxis], material: m.material?.id ?? '',
    grain: m.grain, grainUse: m.grainUse, free: !layered.has(m.index) && free(m.index)
  }))
  return { groups: sections(candidates, links), candidates, links }
}

/**
 * Binds the sections of a model for one run of the statics (decision 0305): the part each is computed with takes the
 * supports and the layers of all its parts (those between them dropped: they are inside the section), and every other part
 * of it rests on that part alone, to hand on what reaches it. `plan`: the sections (planSections). Returns what undoes it,
 * so that what follows the run (what carries a part, its gaps, the stability) reads each part's own supports again.
 */
export function bindSections(members: SectionMember[], { groups, candidates, links }: SectionPlan): () => void {
  const saved: { m: SectionMember; supports: SectionMember['supports']; layers: SectionMember['layers']; braces: StaticBox[] }[] = []
  for (const g of groups) {
    const inside = new Set(g)
    const parts = g.map((i) => members[i])
    for (const m of parts) saved.push({ m, supports: m.supports, layers: m.layers, braces: m.braces })
    const first = parts[0]
    const receivers = parts.map((m) => new Set(m.supports.filter((s) => s.by >= 0).map((s) => members[s.by].raw.id)))
    const supports: SectionMember['supports'] = []
    for (const m of parts) for (const s of m.supports) {
      if (inside.has(s.by)) continue
      // a part of it hung by its joint on a part the section carries (a top screwed to the battens it rests on; services/
      // static-sim applyJoints judged the batten alone): the section holds that part there, as it holds the rest of it
      const x = s.by >= 0 ? members[s.by] : undefined
      if (x && s.kind === 'joint' && x.supports.some((t) => inside.has(t.by))) {
        if (!saved.some((v) => v.m === x)) saved.push({ m: x, supports: x.supports, layers: x.layers, braces: x.braces })
        x.supports = [...x.supports, { kind: 'joint', by: m.index, rect: s.rect, y0: s.y0, y1: s.y1, area: s.area }]
        continue
      }
      supports.push(s)
    }
    const layers = parts.flatMap((m) => m.layers)
    // what braces the section from outside: a joint between two of its parts braces nothing, they buckle together
    const within = (r: StaticBox, b: StaticBox): boolean => r.x0 >= b.x0 - TOUCH_MM && r.x1 <= b.x1 + TOUCH_MM && r.y0 >= b.y0 - TOUCH_MM && r.y1 <= b.y1 + TOUCH_MM && r.z0 >= b.z0 - TOUCH_MM && r.z1 <= b.z1 + TOUCH_MM
    const braces = parts.flatMap((m) => m.braces.filter((r) => parts.filter((q) => within(r, q.box)).length < 2))
    const shape = sectionShape(g.map((i) => candidates[i]))
    // screwed beside each other, they bend out of their plane each about its own middle (no shear along the joint): the
    // buckling of a standing section counts their thicknesses each cubed, glued it counts the whole thickness
    const byId = new Map(g.map((i) => [members[i].raw.id, candidates[i]]))
    const screwed = links.some((l) => byId.has(l.a) && byId.has(l.b) && sectionJoin(byId.get(l.a)!, byId.get(l.b)!, l) === 'screwed')
    if (shape.plane && screwed) shape.bucklingT = Math.cbrt(shape.plane.reduce((sum, p) => sum + p.t ** 3, 0))
    first.section = { parts: g, shape, covers: parts.flatMap((m) => m.covers), receivers }
    first.supports = supports
    first.layers = layers
    first.braces = braces
    for (const m of parts.slice(1)) {
      m.inSection = first.index
      m.supports = [{ kind: 'joint', by: first.index, rect: { x0: m.box.x0, x1: m.box.x1, z0: m.box.z0, z1: m.box.z1 }, y0: m.box.y0, y1: m.box.y1, area: 1 }]
      m.layers = []
    }
  }
  return () => {
    for (const { m, supports, layers, braces } of saved) { m.supports = supports; m.layers = layers; m.braces = braces; delete m.section; delete m.inSection }
  }
}

/** The shape of a section: the box around its parts; standing, each part in the plane with its thickness; lying, the holes */
export interface SectionShape {
  box: StaticBox
  /** Standing parts: each part's rectangle in the plane (along it, world height) with its thickness */
  plane?: { a0: number; a1: number; y0: number; y1: number; t: number }[]
  /** Standing parts screwed beside each other: the thickness their buckling out of the plane is computed with (static-fe StandingInput.bucklingT) */
  bucklingT?: number
  /** Lying parts: what of the box around them no part covers, as rectangles (cutouts of the plate over the box) */
  holes?: Rect[]
  /** Lying parts: the width of the narrowest across the section's length (static-fe LyingInput.partsAcross) */
  across?: number
}

/** The shape of the section of these parts (lying or standing as they are; see sectionJoin) */
export function sectionShape(parts: SectionCandidate[]): SectionShape {
  const box: StaticBox = {
    x0: Math.min(...parts.map((p) => p.box.x0)), y0: Math.min(...parts.map((p) => p.box.y0)), z0: Math.min(...parts.map((p) => p.box.z0)),
    x1: Math.max(...parts.map((p) => p.box.x1)), y1: Math.max(...parts.map((p) => p.box.y1)), z1: Math.max(...parts.map((p) => p.box.z1))
  }
  if (!parts[0].lying) {
    const a: WorldAxis = parts[0].thickness === 'x' ? 'z' : 'x'
    return { box, plane: parts.map((p) => ({ a0: lo(p.box, a), a1: hi(p.box, a), y0: p.box.y0, y1: p.box.y1, t: ext(p.box, parts[0].thickness) })) }
  }
  const xs = [...new Set(parts.flatMap((p) => [p.box.x0, p.box.x1]))].sort((p, q) => p - q)
  const zs = [...new Set(parts.flatMap((p) => [p.box.z0, p.box.z1]))].sort((p, q) => p - q)
  const holes: Rect[] = []
  for (let i = 0; i + 1 < xs.length; i++) for (let k = 0; k + 1 < zs.length; k++) {
    const x = (xs[i] + xs[i + 1]) / 2, z = (zs[k] + zs[k + 1]) / 2
    if (!parts.some((p) => x > p.box.x0 && x < p.box.x1 && z > p.box.z0 && z < p.box.z1)) holes.push({ x0: xs[i], x1: xs[i + 1], z0: zs[k], z1: zs[k + 1] })
  }
  const along = longest(box), side: WorldAxis = along === 'x' ? 'z' : 'x'
  return { box, holes, across: Math.min(...parts.map((p) => ext(p.box, side))) }
}

/** Grid lines within this of a part's edge belong to the part (static-fe merges feature lines closer than 1.5 mm) */
const EDGE_TOL = 1.6

/** The part of a section's field over one part's box: its grid lines and cells, with the values there */
export function partField(f: StaticField, box: StaticBox): StaticField {
  const [ka, kb] = f.axes
  const pick = (lines: number[], k: WorldAxis): number[] => lines.flatMap((v, i) => (v >= lo(box, k) - EDGE_TOL && v <= hi(box, k) + EDGE_TOL ? [i] : []))
  const ia = pick(f.a, ka), ib = pick(f.b, kb)
  const na = f.a.length, sa = ia.length, sb = ib.length
  const node = (i: number, j: number): number => ib[j] * na + ia[i]
  const take = <T extends Float32Array | Uint8Array>(arr: T, make: (n: number) => T): T => {
    const out = make(sa * sb)
    for (let j = 0; j < sb; j++) for (let i = 0; i < sa; i++) out[j * sa + i] = arr[node(i, j)]
    return out
  }
  const cells = new Uint8Array(Math.max(0, (sa - 1) * (sb - 1)))
  for (let j = 0; j + 1 < sb; j++) for (let i = 0; i + 1 < sa; i++) cells[j * (sa - 1) + i] = f.cells[ib[j] * (na - 1) + ia[i]]
  return {
    axes: f.axes, a: ia.map((i) => f.a[i]), b: ib.map((j) => f.b[j]), cells,
    u: take(f.u, (n) => new Float32Array(n)), sag: take(f.sag, (n) => new Float32Array(n)), w: take(f.w, (n) => new Float32Array(n)),
    ...(f.da ? { da: take(f.da, (n) => new Float32Array(n)) } : {}),
    held: take(f.held, (n) => new Uint8Array(n))
  }
}

/** The node of a field's largest value (the last of equal ones, as static-fe peakNode); -1 when all are 0 */
function peak(v: ArrayLike<number>): number {
  let max = 0
  for (let n = 0; n < v.length; n++) max = Math.max(max, v[n])
  if (!(max > 0)) return -1
  let at = -1
  for (let n = 0; n < v.length; n++) if (v[n] >= max * (1 - 1e-6)) at = n
  return at
}

/**
 * Hands each reaction of a section to the part it was a support of: the part that rested on or was joined to the part it
 * goes to and whose box holds the point it bears at; between several such parts it is shared equally, none: the first
 * part. `receivers`: per part, the parts (ids; null the floor) its own supports were on.
 */
export function partReactions(reactions: StaticReaction[], parts: { id: string; box: StaticBox; receivers: Set<string | null> }[]): Map<string, StaticReaction[]> {
  const out = new Map(parts.map((p) => [p.id, [] as StaticReaction[]]))
  const holds = (b: StaticBox, r: StaticReaction): boolean =>
    r.x >= b.x0 - EDGE_TOL && r.x <= b.x1 + EDGE_TOL && r.y >= b.y0 - EDGE_TOL && r.y <= b.y1 + EDGE_TOL && r.z >= b.z0 - EDGE_TOL && r.z <= b.z1 + EDGE_TOL
  for (const r of reactions) {
    const to = parts.filter((p) => p.receivers.has(r.to))
    const at = to.filter((p) => holds(p.box, r))
    const by = at.length ? at : to.length ? to.slice(0, 1) : parts.slice(0, 1)
    for (const p of by) out.get(p.id)!.push(by.length > 1 ? { ...r, F: r.F / by.length } : r)
  }
  return out
}

/**
 * One part's result from its section's (`whole`, computed over the section's box): its own cells, rated with the
 * section's deflection limits; its own weight and payload from `own` (the part's own result before, services/static-sim
 * baseResult); what it bears on from partReactions. `withIds`: the other parts of the section.
 */
export function partResult(whole: BoardStatic, own: BoardStatic, lying: boolean, reactions: StaticReaction[], withIds: string[]): BoardStatic {
  // a section without a rating (no state found, not checked): each part says so, with the section's reason
  if (whole.status !== 'ok' && whole.status !== 'warning' && whole.status !== 'critical') {
    return {
      ...own, status: whole.status, totalLoadN: whole.totalLoadN, reactions, section: withIds,
      ...(whole.unsupported ? { unsupported: whole.unsupported } : {}), ...(whole.notChecked ? { notChecked: whole.notChecked } : {}),
      ...(whole.freeTop ? { freeTop: whole.freeTop } : {})
    }
  }
  const field = partField(whole.field, own.box)
  const na = field.a.length
  const point = (n: number): { x: number; y: number; z: number } => {
    const pa = field.a[n % na], pb = field.b[Math.floor(n / na)]
    if (field.axes[1] === 'z') return { x: pa, y: own.box.y1, z: pb }
    const mid = (k: 'x' | 'z'): number => (k === 'x' ? (own.box.x0 + own.box.x1) / 2 : (own.box.z0 + own.box.z1) / 2)
    return field.axes[0] === 'x' ? { x: pa, y: pb, z: mid('z') } : { x: mid('x'), y: pb, z: pa }
  }
  const local = (n: number): { a: number; b: number } => {
    const start = (k: WorldAxis): number => lo(own.box, k)
    return { a: field.a[n % na] - start(field.axes[0]), b: field.b[Math.floor(n / na)] - start(field.axes[1]) }
  }
  const uNode = Math.max(0, peak(field.u)), sagNode = peak(field.sag)
  const uMax = field.u[uNode] ?? 0
  let sagMax = 0
  for (let n = 0; n < field.sag.length; n++) sagMax = Math.max(sagMax, field.sag[n])
  const limits = { warning: whole.deflectionLimit, critical: whole.deflectionCritical }
  // the worst sag over its own cells: w / ref = sag / critical (static-fe sagFrom), so ref = w · critical / sag
  const ratio = sagMax / limits.critical
  const w = sagNode >= 0 ? field.w[sagNode] : 0
  const ref = sagNode >= 0 && sagMax > 0 ? (w * limits.critical) / sagMax : 0
  const same = sagNode >= 0 && Math.abs(whole.deflectionMm - w) < 1e-9 && whole.allowableDeflectionMm > 0
  const deflectionMm = sagNode >= 0 ? w : 0
  const allowableMm = same ? whole.allowableDeflectionMm : ref / limits.warning
  const status = rateMember(uMax, ratio, own.gammaM, limits)
  const selfShare = whole.totalLoadN > 0 ? (own.ownKg * 9.81) / whole.totalLoadN : 0
  const minThicknessMm = status === 'ok' ? null : lying
    ? minBeamThickness(own.thicknessMm, uMax, own.gammaM, deflectionMm, allowableMm, selfShare)
    : minPanelThickness(own.thicknessMm, uMax, 0, own.gammaM, deflectionMm, allowableMm, selfShare)
  return {
    ...own,
    model: whole.model,
    status,
    deflectionLimit: whole.deflectionLimit, deflectionCritical: whole.deflectionCritical, deflectionCase: whole.deflectionCase, deflectionFrom: whole.deflectionFrom,
    totalLoadN: whole.totalLoadN,
    field, uMax, governing: whole.governing,
    maxAt: point(uNode), maxLocal: local(uNode),
    sagMax, sagAt: sagNode >= 0 ? point(sagNode) : own.sagAt,
    spanMm: same ? whole.spanMm : ref, cantilever: same ? whole.cantilever : false,
    deflectionMm, allowableDeflectionMm: allowableMm,
    minThicknessMm,
    reactions,
    ...(whole.pulls && whole.boardId === own.boardId ? { pulls: whole.pulls } : {}),
    ...(whole.freeTop ? { freeTop: whole.freeTop } : {}),
    section: withIds
  }
}
