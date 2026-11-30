import type { Board, Material, MaterialCategory, SurfaceFinish, SurfaceFinishKind } from '../types/furniture'
import { boardFace, type BoardAxis } from './boardFace'
import { materials as builtIn } from '../data/materials'

/**
 * How a material looks in the realistic look of the 3D view (spec 12, decision 0371): the one table, and the rules
 * that turn a part's material, finish, grain direction and edge banding into the surfaces of its faces and edges.
 *
 * - **A look** says how a material takes light (rough or glossy, a metal or not, see-through) and names its pattern,
 *   which is made in code (components/views3d/realistic/patterns.ts), never loaded from a picture file. The colour is
 *   the material's own.
 * - **Every built-in material has a look** (MATERIAL_LOOKS, held by tests/unit/realistic-looks.test.mjs). A material
 *   of the project takes the look it names (Material.look), else the one of its category (CATEGORY_LOOKS). A material
 *   that names a look this build does not know, and a part whose material is not there, have none: they are drawn in
 *   neutral grey and the view names them. Never a guess.
 * - **The finish changes the surface** (finishOn): raw is matt, oil and wax deepen the colour and add a low sheen,
 *   lacquer is glossier, paint takes the part's colour and hides the grain, a film or a melamine face is smooth and
 *   even in the part's colour, a sealer leaves the look and takes some of the matt.
 * - **The pattern runs along the part's grain** (patternAxis); where the grain meets a face end on, that face shows end
 *   grain.
 * - **A banded edge shows its band**, the look of the part's face along the edge; an edge without a band shows what the
 *   board is made of inside (Look.core: the plies of a plywood, the fibre of an MDF); a material that is the same right
 *   through (solid wood, stone, metal, glass) shows itself.
 *
 * Nothing here draws: these are the rules, as plain data, for the scene and for the tests.
 */

/** The patterns the realistic look can make. `endGrain` is what a wood shows where the grain meets the face end on. */
export const PATTERNS = ['wood', 'endGrain', 'plies', 'fibre', 'chips', 'strands', 'plain', 'grains', 'speckle', 'veins', 'cleft', 'brushed'] as const
export type Pattern = (typeof PATTERNS)[number]

export interface Look {
  /** The pattern of its faces */
  pattern: Pattern
  /** How strongly the pattern shows, 0 (even) to 1 */
  figure: number
  /** How it takes light, as it comes (raw): 0 mirror-smooth to 1 matt */
  roughness: number
  /** 1: a metal */
  metalness: number
  /** Wood: the width of a growth ring, mm */
  ringMm?: number
  /** Wood: pores, rays or flecks as short dark dashes, 0 (none) to 1 */
  pores?: number
  /** Wood: knots per m² */
  knots?: number
  /** Wood: the width of the boards a panel is glued from, or of a veneer's leaves, mm; 0: one leaf (rotary-cut) */
  staveMm?: number
  /** A board with a core: what its cut edge shows where no band covers it, and that core's colour (missing: the
   *  material's colour, darker). Missing: the material is the same right through */
  core?: { pattern: Pattern; color?: string }
  /** Below 1: see-through (glass) */
  opacity?: number
}

export const LOOKS = {
  // solid wood: the species' figure; the colour is the material's
  beech: { pattern: 'wood', figure: 0.35, roughness: 0.78, metalness: 0, ringMm: 3.2, pores: 0.55, knots: 0, staveMm: 45 },
  oak: { pattern: 'wood', figure: 0.6, roughness: 0.8, metalness: 0, ringMm: 3.8, pores: 0.9, knots: 0, staveMm: 60 },
  spruce: { pattern: 'wood', figure: 0.7, roughness: 0.82, metalness: 0, ringMm: 4.5, pores: 0, knots: 5, staveMm: 96 },
  birch: { pattern: 'wood', figure: 0.25, roughness: 0.78, metalness: 0, ringMm: 3, pores: 0.2, knots: 0, staveMm: 48 },
  pine: { pattern: 'wood', figure: 0.75, roughness: 0.82, metalness: 0, ringMm: 5.5, pores: 0, knots: 8, staveMm: 96 },
  // boards: a face, and a core on the cut edge
  plywood: { pattern: 'wood', figure: 0.3, roughness: 0.75, metalness: 0, ringMm: 11, pores: 0.1, knots: 0, staveMm: 0, core: { pattern: 'plies' } },
  veneer: { pattern: 'wood', figure: 0.35, roughness: 0.72, metalness: 0, ringMm: 3.2, pores: 0.4, knots: 0, staveMm: 160, core: { pattern: 'plies' } },
  oakVeneer: { pattern: 'wood', figure: 0.6, roughness: 0.74, metalness: 0, ringMm: 3.8, pores: 0.9, knots: 0, staveMm: 160, core: { pattern: 'plies' } },
  mdf: { pattern: 'fibre', figure: 0.25, roughness: 0.85, metalness: 0, core: { pattern: 'fibre' } },
  chipboard: { pattern: 'chips', figure: 0.5, roughness: 0.9, metalness: 0, core: { pattern: 'chips' } },
  hardboard: { pattern: 'fibre', figure: 0.15, roughness: 0.6, metalness: 0, core: { pattern: 'fibre' } },
  osb: { pattern: 'strands', figure: 0.8, roughness: 0.85, metalness: 0, core: { pattern: 'chips' } },
  lacquered: { pattern: 'plain', figure: 0, roughness: 0.3, metalness: 0, core: { pattern: 'fibre', color: '#b99d78' } },
  laminate: { pattern: 'plain', figure: 0, roughness: 0.5, metalness: 0, core: { pattern: 'plain', color: '#3a2f2a' } },
  // glass, metal, stone: the same right through
  glass: { pattern: 'plain', figure: 0, roughness: 0.05, metalness: 0, opacity: 0.32 },
  aluminium: { pattern: 'brushed', figure: 0.3, roughness: 0.38, metalness: 1 },
  steel: { pattern: 'brushed', figure: 0.35, roughness: 0.42, metalness: 1 },
  stone: { pattern: 'grains', figure: 0.3, roughness: 0.6, metalness: 0 },
  slate: { pattern: 'cleft', figure: 0.5, roughness: 0.75, metalness: 0 },
  granite: { pattern: 'speckle', figure: 0.8, roughness: 0.28, metalness: 0 },
  marble: { pattern: 'veins', figure: 0.6, roughness: 0.22, metalness: 0 },
  ceramic: { pattern: 'grains', figure: 0.12, roughness: 0.45, metalness: 0 }
} as const satisfies Record<string, Look>

export type LookName = keyof typeof LOOKS
export const LOOK_NAMES = Object.keys(LOOKS) as LookName[]
export const isLookName = (v: unknown): v is LookName => typeof v === 'string' && Object.prototype.hasOwnProperty.call(LOOKS, v)

/** The look of each built-in material (data/materials.ts), by its id. A guard test names any that has none. */
export const MATERIAL_LOOKS: Readonly<Record<string, LookName>> = Object.freeze({
  buche: 'beech', eiche: 'oak', fichte: 'spruce', birke: 'birch', kiefer: 'pine',
  mdf: 'mdf', spanplatte: 'chipboard', hdf: 'hardboard', 'multiplex-birke': 'plywood', osb: 'osb',
  'eiche-furniert': 'oakVeneer', 'buche-furniert': 'veneer', 'mdf-lackiert': 'lacquered', 'hpl-kompakt': 'laminate',
  floatglas: 'glass', esg: 'glass',
  aluminium: 'aluminium', stahl: 'steel',
  schiefer: 'slate', granit: 'granite', marmor: 'marble', keramik: 'ceramic'
})

/**
 * The colour a built-in material is drawn in, where the colour the working view tells it apart by (data/materials.ts
 * `color`) is not the material's own: oak is not mustard, hardboard is dark, slate nearly black. Every other built-in
 * material, and every material of the project, is drawn in its own colour.
 */
export const MATERIAL_LOOK_COLORS: Readonly<Record<string, string>> = Object.freeze({
  eiche: '#bf9560', 'eiche-furniert': '#bf9560', birke: '#ecd9b8', hdf: '#8c6b4b', schiefer: '#4d535b'
})

/** The look of a material of the project that names none, by its category; a panel by whether it has a grain */
export const CATEGORY_LOOKS: Readonly<Record<MaterialCategory, (grain: boolean) => LookName>> = Object.freeze({
  solid_wood: () => 'beech',
  panel: (grain: boolean) => (grain ? 'veneer' : 'mdf'),
  stone: () => 'stone',
  glass: () => 'glass',
  metal: () => 'steel'
})

type LookSource = Pick<Material, 'id' | 'category' | 'grain'> & { look?: unknown }

/**
 * The look a material is drawn with, or null when it has none (drawn in neutral grey, named in the view): the one it
 * names, when this build knows it; without a name its own by id (a built-in material), else its category's. A name
 * this build does not know is no look — it is not replaced by a guess.
 */
export function lookNameOf(m: LookSource | undefined): LookName | null {
  if (!m) return null
  if (m.look !== undefined && m.look !== null && m.look !== '') return isLookName(m.look) ? m.look : null
  const own = MATERIAL_LOOKS[m.id]
  if (own) return own
  const byCategory = (CATEGORY_LOOKS as Record<string, ((grain: boolean) => LookName) | undefined>)[m.category]
  return byCategory ? byCategory(m.grain === true) : null
}

/** A look a material may name, from a file or the store: a non-empty single line (kept as written, also one this build
 *  does not know: a newer build's look survives, drawn grey here); anything else: none */
export function cleanLookName(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined
  const s = v.trim()
  // eslint-disable-next-line no-control-regex
  return s && s.length <= 40 && !/[\u0000-\u001f\u007f]/.test(s) ? s : undefined
}

/** The colour of what has no look */
export const NO_LOOK_COLOR = '#9a9a9a'

/** One surface as the scene draws it: a pattern in a colour, and how it takes light */
export interface Surface {
  /** The look it comes from; null: none (neutral grey) */
  look: LookName | null
  pattern: Pattern
  /** The colour the pattern is made in, '#rrggbb' */
  color: string
  /** What the finish does to that colour: a factor per channel (oil deepens it) */
  tint: readonly [number, number, number]
  figure: number
  roughness: number
  metalness: number
  /** A clear coat over it, 0 to 1 (lacquer) */
  coat: number
  /** Below 1: see-through */
  opacity: number
  ringMm: number
  pores: number
  knots: number
  staveMm: number
}

const NO_TINT = [1, 1, 1] as const

const surface = (look: LookName | null, l: Look, color: string): Surface => ({
  look, pattern: l.pattern, color, tint: NO_TINT, figure: l.figure, roughness: l.roughness, metalness: l.metalness, coat: 0,
  opacity: l.opacity ?? 1, ringMm: l.ringMm ?? 0, pores: l.pores ?? 0, knots: l.knots ?? 0, staveMm: l.staveMm ?? 0
})

/** What has no look: even, matt, neutral grey */
export const NO_LOOK_SURFACE: Surface = Object.freeze(surface(null, { pattern: 'plain', figure: 0, roughness: 0.8, metalness: 0 }, NO_LOOK_COLOR))

const HEX = /^#[0-9a-f]{6}$/i
const usableColor = (c: unknown, fallback: string): string => (typeof c === 'string' && HEX.test(c) ? c.toLowerCase() : fallback)

/** The colour a material's pattern is made in: its own; a built-in material's look colour where the table names one
 *  (the built-in material as it is: no look named, its colour unchanged) */
function lookColor(m: LookSource & Pick<Material, 'color'>): string {
  const own = MATERIAL_LOOK_COLORS[m.id]
  if (own && (m.look === undefined || m.look === null || m.look === '') && builtIn.find((b) => b.id === m.id)?.color === m.color) return own
  return usableColor(m.color, NO_LOOK_COLOR)
}

/** A colour '#rrggbb' as its three numbers, 0 to 255 */
export function rgbOf(hex: string): [number, number, number] {
  const n = Number(`0x${hex.slice(1)}`)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** A colour darker by a factor, as '#rrggbb' */
export function shade(hex: string, factor: number): string {
  const ch = (v: number): string => Math.max(0, Math.min(255, Math.round(v * factor))).toString(16).padStart(2, '0')
  return `#${rgbOf(hex).map(ch).join('')}`
}

/** Finishes that cover the material with a colour of their own: the part's colour, even, without the grain */
export const COVERING_FINISHES: ReadonlySet<SurfaceFinishKind> = new Set<SurfaceFinishKind>(['painted', 'filmFaced', 'melamine'])

/**
 * What a finish does to a surface (spec 12, part 2). `partColor`: the part's own colour (Board.color), which a paint,
 * a film or a melamine face takes. A finish never makes a surface rougher than the material is (polished stone stays
 * polished under a sealer). Without a finish, and raw: the material as it comes.
 */
export function finishOn(s: Surface, kind: SurfaceFinishKind | undefined, partColor: string): Surface {
  if (s.look === null) return s   // what has no look stays grey: a finish would dress it
  const sheen = (r: number): number => Math.min(s.roughness, r)
  switch (kind) {
    case 'oiled': return { ...s, tint: [0.86, 0.8, 0.7], roughness: sheen(0.55) }
    case 'waxed': return { ...s, tint: [0.93, 0.89, 0.82], roughness: sheen(0.5) }
    case 'lacquered': return { ...s, tint: [0.95, 0.92, 0.86], roughness: sheen(0.3), coat: 0.7 }
    case 'sealed': return { ...s, tint: [0.96, 0.95, 0.93], roughness: sheen(0.6) }
    case 'painted': return { ...s, pattern: 'plain', color: usableColor(partColor, s.color), figure: 0, roughness: 0.45, metalness: 0, opacity: 1 }
    case 'filmFaced': return { ...s, pattern: 'plain', color: usableColor(partColor, s.color), figure: 0, roughness: 0.35, metalness: 0, opacity: 1 }
    case 'melamine': return { ...s, pattern: 'plain', color: usableColor(partColor, s.color), figure: 0, roughness: 0.5, metalness: 0, opacity: 1 }
    default: return s
  }
}

type MaterialLook = (LookSource & Pick<Material, 'color'>) | undefined

/** A face of a part of this material with this finish */
export function faceSurface(material: MaterialLook, kind: SurfaceFinishKind | undefined, partColor: string): Surface {
  const name = lookNameOf(material)
  if (!name || !material) return NO_LOOK_SURFACE
  return finishOn(surface(name, LOOKS[name], lookColor(material)), kind, partColor)
}

/** The cut edge of a board with a core, as it is sawn: its core, matt. Null: the material is the same right through */
export function coreSurface(material: MaterialLook, sealed = false): Surface | null {
  const name = lookNameOf(material)
  if (!name || !material) return null
  const core = (LOOKS[name] as Look).core
  if (!core) return null
  const face = lookColor(material)
  // plies are made from the face veneer's colour; a fibre or chip core is the board's own colour, a little darker
  const color = core.color ?? (core.pattern === 'plies' ? face : shade(face, 0.86))
  const s = surface(name, { pattern: core.pattern, figure: 0.6, roughness: 0.88, metalness: 0 }, color)
  return sealed ? { ...s, tint: [0.9, 0.87, 0.82], roughness: 0.55 } : s
}

/** A part's own axis by the names its sizes have */
export type PartAxis = BoardAxis

type GrainPart = Pick<Board, 'width' | 'height' | 'depth' | 'grainDirection' | 'thicknessAxis'>

/**
 * The axis of the part a pattern with a direction runs along (wood grain, the brush of a metal): the part's grain
 * direction, when its material has a grain and the direction lies in its face; else the longer side of its face (how
 * a board is cut when nothing else is said). Turning the grain direction turns the pattern.
 */
export function patternAxis(b: GrainPart, material: Pick<Material, 'grain'> | undefined): PartAxis {
  const f = boardFace(b)
  if (material?.grain && b.grainDirection && b.grainDirection !== f.thicknessAxis && (b.grainDirection === f.uAxis || b.grainDirection === f.vAxis)) return b.grainDirection
  return f.v > f.u ? f.vAxis : f.uAxis
}

/** The places of a part that can differ: its two faces (as machining and finishes name them), its four outer edges
 *  (as edge banding names them), the rims of its cut-outs, and an appliance's front */
export const PART_PLACES = ['min', 'max', 'e1', 'e2', 'e3', 'e4', 'rim', 'front'] as const
export type PartPlace = (typeof PART_PLACES)[number]
export const EDGE_PLACES = ['e1', 'e2', 'e3', 'e4'] as const

/** One place of a part as the scene draws it: its surface, and the axis of the part its pattern runs along (`along`)
 *  or stands across (`across`: the plies of a core lie across the thickness) */
export interface PlaceLook {
  surface: Surface
  along?: PartAxis
  across?: PartAxis
}

/** The body of an appliance, and its front: dark glass, or steel when the appliance's material is a metal */
export const APPLIANCE_BODY: Surface = Object.freeze(surface('steel', { pattern: 'brushed', figure: 0.25, roughness: 0.5, metalness: 1 }, '#8e9196'))
export const APPLIANCE_GLASS: Surface = Object.freeze(surface('glass', { pattern: 'plain', figure: 0, roughness: 0.08, metalness: 0 }, '#15171a'))
export const APPLIANCE_STEEL: Surface = Object.freeze(surface('steel', { pattern: 'brushed', figure: 0.35, roughness: 0.34, metalness: 1 }, '#b4b7bb'))

type LookPart = GrainPart & Pick<Board, 'color' | 'edgeBanding' | 'role'>

/**
 * Every place of a part as the realistic look draws it. `finish`: the part's finish as the outputs read it (its own,
 * else its role's: utils/surfaceFinish finishOf).
 *  - An appliance is its box in steel with a dark glass front (a steel one when its material is a metal): no brand, no
 *    detail the model does not hold. One made of stone or ceramic (a sink, a basin) is no box with a front: it is
 *    drawn in its material, like any part (decision 0374).
 *  - The faces: the material's look under the face's finish, the pattern along the part's grain.
 *  - An outer edge with a band: the band, which looks as the face does, its pattern along the edge.
 *  - An outer edge without one and the rim of a cut-out: the core of a board that has one — painted over only where
 *    the finish covers and the edges are stated as sealed —, else the material itself, with end grain where the grain
 *    meets the edge.
 */
export function partLooks(b: LookPart, material: (MaterialLook & Pick<Material, 'grain' | 'category'>) | undefined, finish?: SurfaceFinish): Record<PartPlace, PlaceLook> {
  const f = boardFace(b)
  const along = patternAxis(b, material)
  if (b.role === 'appliance' && material?.category !== 'stone') {
    const body: PlaceLook = { surface: APPLIANCE_BODY, along }
    return { min: body, max: body, e1: body, e2: body, e3: body, e4: body, rim: body, front: { surface: material?.category === 'metal' ? APPLIANCE_STEEL : APPLIANCE_GLASS, along } }
  }
  const kindOf = (side: 'min' | 'max'): SurfaceFinishKind | undefined => finish?.faces?.[side] ?? finish?.kind
  const face = (side: 'min' | 'max'): PlaceLook => ({ surface: faceSurface(material, kindOf(side), b.color), along })
  const main = faceSurface(material, finish?.kind, b.color)
  const core = coreSurface(material, !!finish?.sealedEdges)
  const covered = !!finish && COVERING_FINISHES.has(finish.kind) && !!finish.sealedEdges
  /** an edge or rim without a band; `normal`: the axis it faces along, when it has one */
  const open = (normal?: PartAxis): PlaceLook => {
    if (core && !covered) return { surface: core, across: f.thicknessAxis }
    // the same right through: end grain where the grain meets this side
    const endOn = main.pattern === 'wood' && normal === along
    return { surface: endOn ? { ...main, pattern: 'endGrain' } : main, along }
  }
  const edge = (e: (typeof EDGE_PLACES)[number], run: PartAxis, normal: PartAxis): PlaceLook =>
    (b.edgeBanding?.[e] ? { surface: main, along: run } : open(normal))
  return {
    min: face('min'), max: face('max'),
    // E1 and E2 run along the face's first axis, E3 and E4 along its second (types EdgeBanding)
    e1: edge('e1', f.uAxis, f.vAxis), e2: edge('e2', f.uAxis, f.vAxis),
    e3: edge('e3', f.vAxis, f.uAxis), e4: edge('e4', f.vAxis, f.uAxis),
    rim: open(), front: face('max')
  }
}

/** What makes two surfaces the same pattern picture: everything the pattern is drawn from, not how it takes light */
export const patternKey = (s: Surface): string => [s.pattern, s.color, s.figure, s.ringMm, s.pores, s.knots, s.staveMm].join('|')

/** What makes two surfaces the same to draw */
export const surfaceKey = (s: Surface): string => [patternKey(s), s.tint.join(','), s.roughness, s.metalness, s.coat, s.opacity].join('|')

/** The materials of these parts that have no look, each once, in the order met: the view names them. `materialOf`:
 *  a part's material, undefined when it is not there (then the id stands for it) */
export function withoutLook<M extends LookSource & { name: string; nameEn?: string }>(parts: readonly Pick<Board, 'materialId' | 'role'>[], materialOf: (id: string) => M | undefined): { id: string; material?: M }[] {
  const out = new Map<string, { id: string; material?: M }>()
  for (const p of parts) {
    if (p.role === 'appliance' || out.has(p.materialId)) continue
    const m = materialOf(p.materialId)
    if (lookNameOf(m) === null) out.set(p.materialId, { id: p.materialId, material: m })
  }
  return [...out.values()]
}
