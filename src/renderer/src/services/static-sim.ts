import type { Board, BoardRole, CustomHardwareItem, DeflectionCase, Fastener, GrainDirection, Joint, JointType, Material, PlacedLoad, WallFixing } from '../types/furniture'
import { getMaterialById, permanentMaterial, missingValues, GAMMA_M, type StaticValue } from '../data/materials'
import { grainUse, type GrainUse } from '../utils/grainUse'
import { bridgesOf, carriesHardware, hasShelfPins, hardwareById, readByStatics, shelfPinCount, type AnyHardwareItem } from '../data/hardware'
import { worldAligned, dimDirection } from '../utils/projection'
import { pullOutAxis } from '../utils/pullOut'
import { boardFace, type BoardFace } from '../utils/boardFace'
import { clampCutouts } from '../utils/geometry'
import { isBuilt, jointGroove } from '../utils/machining'
import { pieceStability, type OutsideLoad, type StabilityInput, type StabilityResult } from '../utils/stability'
import { fastenerPath, pathReached, passesThrough } from '../utils/fastenerPath'
import { fastenerReaches } from '../utils/drillings'
import { GRAVITY, DEFLECTION_LIMITS, STONE_DEFLECTION_LIMITS, deflectionLimitsOf, isDeflectionLimit, rateMember, minBeamThickness, minPanelThickness, type DeflectionLimits, type StaticStatus } from './static-calc'
import {
  solveLying, solveStanding, layerField, plateRigidity, plateRigidityEitherWay, restingField, clearContactMemo, SHELF_PIN_INSET_MM, BEARING_SPREAD_MM,
  type ContactSupport, type EnteringLoad, type FeOutcome, type Rect, type StaticBox, type StaticField, type WorldAxis
} from './static-fe'
import { bindSections, partReactions, partResult, planSections, sectionOwn, type SectionOf } from './static-composite'
import { bodiesOf, type Bodies } from './static-bodies'
import { bearingResult, bearingStrength, beddedOn, coveredArea, flattenLayers, stoneCarriers, stoneTop } from './static-layers'
import { turnedGap } from '../utils/orientedBox'
import { onRealPart, realContacts } from './static-turned'
import { bracketOf, bracketResult, type Bracket } from './static-bracket'

export type { StaticBox, StaticField } from './static-fe'

/*
 * Load simulation of the whole model: every board's loads are followed down to the
 * floor, and each board is solved as a 2D finite-element model on the way
 * (services/static-fe.ts).
 *
 * Model and assumptions
 *  - Boards are taken as their world-aligned box (exact for 90° rotations, the bounding
 *    box otherwise). Cutouts and placed loads lie in the board's own face and count
 *    while that face is horizontal and turned by multiples of 90°.
 *  - Lying board (thickness vertical): a Kirchhoff plate over its face. Standing board
 *    (thickness horizontal: side panel, back, post, a rail on edge): plane stress in
 *    its vertical plane; a panel whose height is its largest dimension is also checked
 *    for Euler buckling.
 *  - Supports: the floor (bottom at y ≤ 0.5), a board whose top touches this board's
 *    bottom (within 0.5 mm, footprints overlapping; up to 5 mm when the gap is explained,
 *    see Gaps) over the contact area, and for
 *    horizontal members a board touching one of its end faces (a shelf between side
 *    panels, in a dado, a rail between posts) along the contact length, but only where
 *    something holds that end (as a structural engineer and a
 *    cabinetmaker treat it): a fastened joint of the pair, shelf pins on a lying board in a
 *    standing one (hardware category shelfPins: it rests on two pins per end contact), or the board
 *    reaching into the other (groove, dado, more than GROOVE_MM). An end face that only
 *    touches holds nothing up; it is no support and is reported with what would make it
 *    one (BoardStatic.unproven). Every support only pushes; a board that would lift off a
 *    support leaves it.
 *  - Gaps: air of 0.5 mm or more between two boards
 *    is no support and no connection unless something explains it: a glued joint between
 *    them (glue bed, up to 5 mm) or hardware on one of them that bridges that width
 *    (HardwareItem.bridgesMm, a side-mounted drawer runner). An explained gap is shown
 *    with its width (BoardStatic.gaps); anything else is air (BoardStatic.air), and the
 *    board is solved without it, so it may end up without support or overloaded. A screw
 *    or any other joint across air is reported (jointAir).
 *  - Joints (Assembly.joints) connect boards over their contact region and carry the
 *    load between them, replacing their contact (applyJoints): what stands on something
 *    stands and is braced by its joints, what does not stand hangs on its joints. They
 *    push like contacts and pull only where a board would otherwise come off
 *    (static-fe JointMode); every joint braces a standing panel against buckling. A butt
 *    or mitre joint without fasteners (Joint.fasteners) is no connection: it only presses
 *    across its seam, so the boards keep their contact rules (fastenedJoint).
 *  - Loads in N: self-weight ρ·V·g (or Board.weightKg), the payload (Board.loadKg, else the global kg per
 *    shelf on lying boards whose top is free) over the free top, loads placed on the
 *    face (Board.loads), and the reactions of boards resting on it at their real
 *    footprint. Load givers are processed before receivers (see processingOrder).
 *  - A lying board resting on another over most of its area is a layer (stone on a
 *    carrier board): both bend together, sharing the moment by stiffness (LAYER_COVERAGE).
 *  - Every load is permanent (EN 1995-1-1, service class 1): the FE models use the material
 *    under permanent load (data/materials.ts permanentMaterial), so 100 % means it breaks
 *    in the long run and the deflection is the final one, creep included.
 *  - Not modelled: joint and fastener strength, wall anchors, boards held only by a side
 *    face, shear deformation of thick plates, out-of-plane loads on standing boards,
 *    dynamic loads.
 */

/** A pull in a joint from this much (kg) is shown (BoardStatic.pulls); below it is float noise of the split. */
const PULL_SHOWN_KG = 0.1
/** Up to this height a board stands on the floor. */
const FLOOR_Y_MM = 0.5
/** Gap (or overlap) up to which two faces are taken as a contact: they touch up to GAP_SHOWN_MM, beyond it only an explained gap (glue bed) carries */
const CONTACT_MM = 5
/** Air up to this between two boards is rounding: they touch. More must be explained (glue, hardware) to carry */
const GAP_SHOWN_MM = 0.5
/** A glued joint fills a gap up to this: the glue bed (a thick adhesive bed under a stone top: about 3 mm) */
const GLUE_BED_MM = 5
/** Float noise in sums of positions (720.3 + 18.4 …): differences below this are equal at the limits above */
const GAP_EPS_MM = 1e-6
/** Air between two boards beyond rounding (more than GAP_SHOWN_MM) */
const isAir = (gap: number): boolean => gap > GAP_SHOWN_MM + GAP_EPS_MM
/**
 * How far the check looks for an end that reaches into another board without a groove the outputs know (no dado or
 * rabbet joint of the pair with a depth): such an end holds nothing and is reported ('overlap'). Where the pair has a
 * dado or rabbet joint, the end may reach in as deep as the joint's groove (utils/machining jointGroove): one groove
 * depth for the 3D view, the cut list, the DXF and the statics (decision 0090).
 */
const MAX_PENETRATION_MM = 25
/** A dado or rabbet whose groove (utils/machining jointGroove) is deeper than this holds the end without fasteners */
const GROOVE_MM = 1
/** Overlaps below this are rounding noise. */
const MIN_OVERLAP_MM = 0.5

/**
 * The contact limits of the statics in one place (decision 0160). They answer "does this carry?", which is not the
 * collision check's question ("would the workshop cut this part too big?", utils/collision TOUCH_MM, 0.01 mm): a drawn
 * overlap of 0.3 mm is a collision to fix and, in the statics, still a contact. Where both must agree they do, and a test
 * holds it (tests/unit/contact-limits.test.mjs): an end the collision check reports reaching into another part holds
 * nothing in the statics unless the groove of a dado or rabbet joint excuses it there; a groove the statics holds by is
 * excused by the collision check; one the collision check cannot place holds nothing. The drilling list and the path of a
 * fastener through a third part touch by touchMm too.
 *  touchMm     air up to this is rounding: the parts touch
 *  explainedMm air beyond touchMm carries only when glue, a bed or hardware explains it, up to this; a part may sink this
 *              far into the part below and still rest on it
 *  grooveMm    a dado or rabbet without fasteners holds where its groove is deeper than this
 *  lookInMm    how far the check looks for an end that reaches into another part without a groove joint (to report it)
 *  runnerMm    the most a runner without a gap range is bound across
 *  floorMm     up to this height a part stands on the floor
 */
export const CONTACT_LIMITS = {
  touchMm: GAP_SHOWN_MM, explainedMm: CONTACT_MM, grooveMm: GROOVE_MM, lookInMm: MAX_PENETRATION_MM, runnerMm: 30, floorMm: FLOOR_Y_MM
} as const
/** A top covered this much by boards resting on it gets no payload of its own. */
const COVERED_TOP = 0.5
/** The supports must spread over this share of the length, else the board rests on one narrow point. */
const MIN_SUPPORT_BASE = 0.1
/** A lying board with both plan sides shorter than this many thicknesses is a block, not a plate (or a beam). */
const MIN_SLENDERNESS = 2
/**
 * A lying board resting on another over this share of its area is a layer (stone on a
 * carrier board, a liner on a shelf): both bend together, sharing the moment by stiffness.
 */
const LAYER_COVERAGE = 0.8
/** Thinner boards (back panels) do not hold the ends of others. */
const MIN_END_SUPPORT_THICKNESS_MM = 10
/** Metal or glass thicker than this is no sheet: whether it is solid, hollow or an appliance its size does not say (bulkOf) */
const BODY_MIN_THICKNESS_MM = 30
/** Typical appliance mass per bounding volume (oven ≈ 60 kg in 0.3 m³): a 600 × 850 × 600 oven of solid steel would be 2.4 t */
const BODY_DENSITY = 200
/** From this share of what it would weigh solid, an entered weight says that thick metal or glass is solid */
const SOLID_SHARE = 0.5

const ownWeight = (b: Pick<Board, 'weightKg'>): number | undefined => (typeof b.weightKg === 'number' && b.weightKg >= 0 ? b.weightKg : undefined)

/**
 * What a part of metal or glass over BODY_MIN_THICKNESS_MM thick is to the statics (decision 0471); every other part is a
 * part, computed as it is drawn, an appliance's thin sheets too:
 *  part       solid, and computed: its entered weight says so (from SOLID_SHARE of what it weighs solid)
 *  appliance  a placeholder for an appliance, by its part role only: it carries what is on it and hands its load on, and is
 *             not computed itself
 *  unclear    anything else: solid, hollow (a tube) or an appliance, which its size does not say, however large it is (a box
 *             as large as an oven may be a steel beam). It is not checked, never "ok", and its weight is not known
 * Before, all of them were taken for appliances: a solid steel bar 40 mm thick read "ok" under any load, at a fortieth of
 * its weight.
 */
export type Bulk = 'part' | 'appliance' | 'unclear'
export function bulkOf(b: Board, material: Material | undefined): Bulk {
  const smallest = Math.min(b.width, b.height, b.depth)
  if (!(material?.category === 'metal' || material?.category === 'glass') || smallest <= BODY_MIN_THICKNESS_MM) return 'part'
  if (b.role === 'appliance') return 'appliance'
  const own = ownWeight(b)
  return own !== undefined && own >= SOLID_SHARE * solidWeightKg(b, material) ? 'part' : 'unclear'
}
/** What a part weighs of its material all through, kg: what the user enters for thick metal that is solid (bulkOf) */
export const solidWeightKg = (b: Board, material: Material | undefined): number => boardVolumeM3(b) * (material?.density ?? 0)
/**
 * Whether a part's own weight is known: entered, or from its material's density, or an appliance's; never that of thick
 * metal or glass that may be solid or hollow (bulkOf 'unclear'), which boardWeightKg only guesses. The one answer for all who
 * say a weight or decide by it: the statics, a step's crew (utils/buildStates), the totals (weightOfParts).
 */
export function weightIsKnown(b: Board, material: Material | undefined): boolean {
  if (ownWeight(b) !== undefined) return true
  const bulk = bulkOf(b, material)
  return bulk === 'appliance' || (bulk === 'part' && !!material && Number.isFinite(material.density) && material.density > 0)
}

/**
 * A board's volume in m³ as it is built: its face less the cutouts (through the thickness, a round hole as a
 * circle; utils/geometry clampCutouts), times its thickness. Cutouts sit on the board's face (utils/boardFace),
 * so this holds however the board is turned. The one rule for the weight shown and the weight computed.
 */
export function boardVolumeM3(b: Board): number {
  const face = boardFace(b)
  const cut = clampCutouts(b).reduce((s, c) => s + (c.shape === 'circle' ? Math.PI * (c.width / 2) ** 2 : c.width * c.depth), 0)
  return (Math.max(0, face.u * face.v - cut) * face.thickness) / 1e9
}

/**
 * A board's weight in kg as the simulation takes it: its own weightKg (an appliance from
 * its datasheet), else its volume (boardVolumeM3) × density; thick metal or glass nothing says is solid at BODY_DENSITY,
 * what an appliance of its size weighs (bulkOf).
 */
export function boardWeightKg(b: Board, material: Material | undefined): number {
  return ownWeight(b) ?? (bulkOf(b, material) !== 'part' ? boardVolumeM3(b) * BODY_DENSITY : solidWeightKg(b, material))
}

/** What parts weigh together, kg, and how many of them have no known weight (weightIsKnown): those are not in the sum */
export function weightOfParts(boards: readonly Board[], materialOf: (b: Board) => Material | undefined): { kg: number; unknown: number } {
  let kg = 0, unknown = 0
  for (const b of boards) {
    const material = materialOf(b)
    if (weightIsKnown(b, material)) kg += boardWeightKg(b, material)
    else unknown++
  }
  return { kg, unknown }
}

/**
 * Part roles that hold nothing of their own (Board.role): a rail, batten or frame, a plinth, a back, a front or
 * filler, an appliance placeholder. They get no payload per shelf; their own Payload field (Board.loadKg) still
 * applies. Parts without a role get it as before, as do shelves, bottoms, tops (carcass), drawer bottoms and worktops.
 */
const NO_PAYLOAD_ROLES: readonly BoardRole[] = ['substructure', 'plinth', 'back', 'visible', 'appliance']

/**
 * Whether the global payload per shelf goes on this part when it lies with a free top (and has no Payload of its
 * own): by its part role, never by its name; never on an appliance placeholder (a hob carries no shelf load), nor on thick
 * metal that may be one (bulkOf).
 */
export function takesPayload(b: Board, material: Material | undefined): boolean {
  return !(b.role && NO_PAYLOAD_ROLES.includes(b.role)) && bulkOf(b, material) === 'part' && !b.carriesNothing
}

/** Turned by other than multiples of 90°: the simulation takes its world-aligned bounding box (utils/projection worldAligned). */
export function turnedOffGrid(b: Board): boolean {
  const { x, y, z } = b.rotation
  if (!x && !y && !z) return false
  const aligned = (d: { x: number; y: number; z: number }): boolean => [d.x, d.y, d.z].every((v) => v === 0 || Math.abs(v) === 1)
  return !(['width', 'height', 'depth'] as const).every((dim) => aligned(dimDirection(b, dim)))
}
/**
 * Finite-element solutions kept across runs (one board changing re-solves only what it
 * touches): several 100-board projects; the least recently used go first.
 */
const MAX_CACHED = 600

type HAxis = 'x' | 'z'

/** Support.by of a wall fixing (WallFixing, decision 0091): the wall carries it, as the floor (-1) does */
const WALL = -2

/** Wall fixings that carry the part's weight (a hanger, an anchor); an anti-tip fixing only holds it against tipping */
export const carriesWeight = (f: Pick<WallFixing, 'kind'>): boolean => f.kind === 'hanger' || f.kind === 'anchor'

interface Support extends ContactSupport {
  /** Supporting member, -1 for the floor, WALL for a wall fixing */
  by: number
  /** Contact area, for sharing a rigid board's load (mm²) */
  area: number
  /** Air between the two boards that this support is counted across (mm); missing: they touch */
  gap?: number
  /** What explains the gap (always set with gap) */
  because?: GapReason
  /** A runner pair carries the board here (bindRunners, decision 0121): the runner's hardware id */
  runner?: string
  /** A joint to a part that lies on this one: here it hangs on what lies on it (applyJoints, decision 0315) */
  lyingOn?: true
  /** A joint to a part that rests on this one and does not stand without it: no support of this part's own (decision 0315) */
  needsIt?: true
}

/** What explains a gap between two boards, so a support or joint counts across it. */
type GapReason = { because: 'glued' } | { because: 'bed' } | { because: 'hardware'; hardwareId: string }

/** Air no support or joint counts across, kept per member (BoardStatic.air) */
interface Air {
  by: number
  kind: 'below' | 'end' | 'joint'
  mm: number
  jointType?: JointType
  /** End play of a shelf on pins that no range explains: the pins carry it once their play is entered */
  pins?: true
  at: { x: number; y: number; z: number }
}

interface Member {
  index: number
  raw: Board
  /** World-aligned copy */
  board: Board
  box: StaticBox
  material: Material | undefined
  /** The material under permanent load (strength × k_mod, stiffness ÷ (1 + k_def)): what the FE models use */
  longTerm: Material | undefined
  /** The height is the largest dimension (post, side panel, back, door) */
  vertical: boolean
  /** Thickness (smallest dimension) of the world-aligned board and its axis */
  face: BoardFace
  /** Thickness vertical: shelf, top, bottom (a plate); otherwise standing (plane stress) */
  lying: boolean
  /** A part to compute, an appliance placeholder, or thick metal of which neither is known (bulkOf) */
  bulk: Bulk
  /** It is not computed as a solid part (bulk 'appliance' or 'unclear'): it does not bend and hands on what it carries */
  body: boolean
  /** Shelf pins attached: rests on pins at its end contacts */
  pins: boolean
  /** How many shelf pins it has in all, and what one carries (kg, the catalogue's; missing: not known) */
  pinCount: number
  pinCapacityKg?: number
  grain: WorldAxis | undefined
  /** How the check uses its grain direction (utils/grainUse): missing or thickness, it is computed both ways */
  grainUse: GrainUse
  supports: Support[]
  received: EnteringLoad[]
  /** Parts of this board's top that other boards rest on */
  covers: Rect[]
  /** Contact regions of every joint of this board, either direction */
  joints: StaticBox[]
  /** Regions of the joints that brace it against buckling: those to a board that is not in its own plane (bracesAcross) */
  braces: StaticBox[]
  /** The parts a joint that holds ties it to, and between which heights (either direction; applyJoints) */
  ties: { by: number; y0: number; y1: number }[]
  /** A standing part whose top nothing holds sideways: from where up it is free (freeTopOf) */
  freeTop?: FreeTop
  /** Lying boards resting on this one over most of their area: they bend together */
  layers: { index: number; rect: Rect }[]
  /** Contacts and joints across air nothing explains: not counted, reported */
  air: Air[]
  /** Its cutouts as world boxes through the thickness (cutoutBoxes) */
  cuts: StaticBox[]
  /** Its wall fixings that carry its weight (a hanger, an anchor: carriesWeight); an anti-tip fixing is no support */
  carry: WallFixing[]
  /**
   * End contacts nothing holds (no joint, pins, groove), and butt joints without fasteners elsewhere: no support,
   * reported (BoardStatic.unproven). axis: the end's axis; null for a butt joint that is no end contact.
   */
  unproven: { by: number; kind: UnprovenKind; axis: HAxis | null; at: { x: number; y: number; z: number } }[]
  /** A runner on this board: the drawer it carries and what it is bound to (bindRunners, decision 0121) */
  runner?: RunnerPair
  /** The parts under it that carry nothing (Board.carriesNothing, decision 0220): it lies on them, they are no support */
  idleUnder: { by: number; at: { x: number; y: number; z: number } }[]
  /**
   * Parts joined along their length into one section (services/static-composite, decision 0305), during a run: on the
   * part it is computed with, the section; on each other part of it, that part's index (it hands on what reaches it)
   */
  section?: SectionOf
  inSection?: number
  /** A stone top rests on it, or on what rests on it down to a part that stands upright (services/static-layers stoneCarriers, decision 0308) */
  underStone?: true
  /** A block fixed to the side of another part: carried in shear by its joint (services/static-bracket, decision 0313) */
  bracket?: Bracket
  /** The run reads only who hands load to whom (SimulationOptions.supportsOnly): if it does not bend, every support by contact area */
  byContact?: true
  /**
   * It has a support of its own at one place only and for the rest hangs on the parts lying on it (heldByItsLoad, decision
   * 0315): those parts, and its own supports (members' indices)
   */
  onItsLoad?: { on: number[]; own: number[] }
}

/** A runner pair as bound in the model (bindRunners): the board it is on, the drawer it carries, the parts it is mounted on */
interface RunnerPair {
  hardwareId: string
  item: AnyHardwareItem | undefined
  quantity: number
  /** The parts of the drawer box (members' indices): the board with the runner and its box parts */
  unit: number[]
  state: RunnerStatic['state']
  axis?: HAxis
  /** Per side across the travel, low then high: the parts it is mounted on (indices) and the gap to them (mm) */
  sides: [number[], number[]]
  gaps: [number | null, number | null]
  /** The gap range it bridges (data/hardware bridgesOf: its own, the project's for a catalogue item); missing: not given */
  range?: [number, number]
  /** Its box rule's deduction per side (DrawerBoxRules.sideDeductionMm), the gap where it gives no range */
  deduction?: number
}

/** A force handed down to a supporting board (world point of its centre, N); to null: the floor, or the wall when `wall` */
export interface StaticReaction { x: number; y: number; z: number; F: number; to: string | null; wall?: true; /** handed through a runner pair (decision 0121) */ runner?: true }

/**
 * A support counted across a gap that something explains: a glued joint (the glue bed, up
 * to 5 mm) or hardware on one of the boards that bridges this width (a drawer runner).
 * Shown with its width, no warning (BoardStatic.gaps).
 */
export interface SupportGap {
  /** The board it rests on or is joined to; null for the floor */
  by: string | null
  kind: 'below' | 'end' | 'joint' | 'floor'
  /** Width of the gap (mm) */
  mm: number
  /** What explains it */
  because: 'glued' | 'bed' | 'hardware'
  /** The hardware that bridges it (because: 'hardware') */
  hardwareId?: string
  /** Where (world mm), for the 3D label */
  at: { x: number; y: number; z: number }
}

/**
 * Air between two boards that nothing explains (no glue, no hardware bridging it): it is
 * no support and no connection, the board is solved without it (BoardStatic.air). A joint
 * across air (jointType set) is a mistake to report: "Schraube über 3 mm Luft".
 */
export interface SupportAir {
  /** The board across the air */
  by: string
  kind: 'below' | 'end' | 'joint'
  /** Width of the air (mm, rounded to 0.1) */
  mm: number
  /** The joint that claims to connect across it (kind 'joint') */
  jointType?: JointType
  /** A shelf on pins whose end play no range explains: the pins carry it once their play is entered (Bridges gap) */
  pins?: true
  /** Where (world mm), for the 3D label */
  at: { x: number; y: number; z: number }
}

/**
 * A connection that would make an end contact a support: an angle bracket, a screw or dowels through the
 * other board into this one's end, shelf pins, a groove (dado), a cleat under the end. The dimensions tell
 * whether each fits (UnprovenSupport.remedies).
 */
export type ConnectionRemedy = 'bracket' | 'screw' | 'dowel' | 'pins' | 'dado' | 'cleat'
/**
 * What a contact report recommends (StaticContact.remedies): a connection; for a load path that a connection
 * does not mend, a board below ('below', the room for it is not checked); for a part that moves, its fitting
 * and never a fastener into the fixed part: check the runner ('runner'), the hinge ('hinge'), or enter one
 * ('fitting', none is in the model).
 */
export type SupportRemedy = ConnectionRemedy | 'below' | 'runner' | 'hinge' | 'fitting'

/**
 * What a contact that is no proven support means, from
 * the model data only (StaticContact.why):
 *  unproven  Tragfähigkeit nicht nachgewiesen: a board needs the contact, and with a connection there it is carried
 *  harmless  unkritischer Kontakt: the boards are carried without it, their load path does not depend on it
 *  movable   bewusst lösbar oder beweglich: one side moves (runner, hinge, handle, drawer box, shelf pins); no fastener
 *  problem   tatsächliches statisches Problem: a board needs the contact, and even with a connection it stays critical or unsupported
 *  unknown   the model does not tell: a part is not checked (its material is missing); whether two moving parts are one unit;
 *            a joint inside a moving part (a drawer box and its front) whose part is carried only by its fitting,
 *            which the statics do not count as a support
 * Carried means: rated ok or warning and its load reaches the floor (not through a board that is not carried).
 */
export type ContactClass = 'unproven' | 'harmless' | 'movable' | 'problem' | 'unknown'
/** What tells that a part moves: its hardware (slides, hinges, handles, shelf pins) or its role (a drawer box) */
export type MovesBy = 'slides' | 'hinges' | 'handles' | 'pins' | 'drawer'

/**
 * One contact that is no proven support, with both its boards: one report per contact, not
 * one per side. a is the board that needs it, if one does.
 */
export interface StaticContact {
  /** Stable key of the report: both ids (sorted) and its kind; the same in the window, the AI context and a script */
  key: string
  a: string
  b: string
  /** What the contact is: an end face that only touches, or the joint drawn there that does not hold (UnprovenKind) */
  kind: UnprovenKind
  class: ContactClass
  /** Why, from the model data */
  why:
    | { code: 'carried' }
    | { code: 'elsewhere'; board: string }
    | { code: 'joinHelps' | 'stillFails' | 'noScrew'; board: string; without: StaticStatus; with: StaticStatus }
    | { code: 'moves'; board: string; by: MovesBy }
    | { code: 'loose' | 'bed'; board: string }
    | { code: 'handleOnly'; board: string }
    | { code: 'bothMove' }
    | { code: 'unitUnknown' }
    | { code: 'notChecked'; board: string }
    | { code: 'grainUnknown'; board: string }
    | { code: 'onFitting'; board: string; by: MovesBy }
  /** What to do, best first; empty when nothing is needed (harmless) or the model does not tell (unknown) */
  remedies: { remedy: SupportRemedy; fits: boolean; inUse: boolean }[]
  /** Where (world mm), for the 3D label */
  at: { x: number; y: number; z: number }
}

/**
 * What a contact that holds nothing is (UnprovenSupport.kind, StaticContact.kind):
 *  end        an end face only touches, no joint is drawn
 *  butt       a butt or mitre joint without fasteners: it only presses across its seam
 *  screwless  a screw or pocket-screw joint with no screw entered: which screw, and whether there is one, is not known
 *  dado       a dado or rabbet joint where the board does not reach into the other: no groove holds it (its depth is not known)
 *  grooveFault  a dado or rabbet joint whose groove the outputs cannot cut as drawn (through its host or outside it; the
 *             host is boardA, utils/machining jointGroove): no groove holds it
 *  overlap    the end reaches into the other board, but no dado or rabbet joint gives a groove there: the outputs cut
 *             none, so it holds nothing (decision 0090)
 *  bed        laid on an elastic or removable bed (cork, silicone): it presses, it does not hold an end
 *  loose      laid in loose on purpose (a shelf, a pane): it presses, it does not hold an end
 *  face       a part nothing holds touches another face to face or at an edge, and no joint is drawn between them (an end
 *             panel hung on a post by a fitting the model does not have as a joint, a cladding with no joint to its posts)
 *  tooShort   a joint whose screws or nails are all too short to reach from the part they go in through into the other, as
 *             the drilling list finds them (decision 0406): it holds nothing
 *  edgeOnly   a joint between two parts that touch along an edge line or at a corner only: no fastener or glue goes between
 *             them (decision 0406), it holds nothing
 * A pair with several joints is one contact; the first kind in the order loose, bed, edgeOnly, tooShort, screwless, dado,
 * grooveFault, butt names it.
 */
export type UnprovenKind = 'end' | 'butt' | 'screwless' | 'dado' | 'grooveFault' | 'overlap' | 'bed' | 'loose' | 'face' | 'tooShort' | 'edgeOnly'

/**
 * Support not proven: this board's end face touches another board, but
 * nothing holds it there. An end face only presses against the face it meets; it does not
 * carry the board's weight down into it. So it is no support, and the board is solved
 * without it. kind 'end': no joint between them; 'butt': a butt (or mitre) joint without
 * fasteners is drawn, which presses only across its seam; also where it is no end contact (a front that would
 * hang on a side panel by it).
 */
export interface UnprovenSupport {
  /** The board the end face touches */
  by: string
  kind: UnprovenKind
  /**
   * What would make it a support. The ones the dimensions allow (fits) come first, among
   * them first those already used on one of the two boards (inUse: the same fastener or
   * joint type, shelf pins in the model). fits false: the app cannot tell, to be checked.
   * The app changes nothing itself.
   */
  remedies: { remedy: ConnectionRemedy; fits: boolean; inUse: boolean }[]
  /** Where (world mm), for the 3D label */
  at: { x: number; y: number; z: number }
  /** What the contact means (its StaticContact, filled in by simulateStatics) */
  class?: ContactClass
}

export interface BoardStatic {
  boardId: string
  /**
   * An appliance placeholder (bulkOf, decision 0471; before it, decision 0411): it is not rated itself and has no colour,
   * its status 'ok' says only that its supports hold it; its row says so and where its weight goes. Missing: any other part.
   */
  appliance?: true
  /**
   * The parts under it that carry nothing (Board.carriesNothing, decision 0220): it lies on them, and none is counted as
   * a support. Missing: none. Words: utils/carriesNothing.
   */
  onIdle?: { by: string; at: { x: number; y: number; z: number } }[]
  /** 'vertical': the height is the largest dimension (as before) */
  kind: 'horizontal' | 'vertical'
  /** plate: lying board; plane: standing board; none: not bent (on the floor, a block) */
  model: 'plate' | 'plane' | 'none'
  status: StaticStatus
  /** Missing when the board's material is not in the project or the catalogue (status notChecked) */
  material: Material | null
  gammaM: number
  /**
   * Why it is not checked (status notChecked): its material is missing, or values the check needs are not given; or
   * its material differs along and across the grain, it has no usable grain direction (none, or one along its
   * thickness: utils/grainUse), and computed with its grain one way and the other it gets two ratings (`ways`: the
   * part's own dimension the grain runs along, its length, and the rating then). Its numbers are those of the worse way.
   * 'loop': it carries and is carried in a loop of parts, and the two orders the loop is broken in give it two ratings
   * (`ways`, the worse first; decision 0311): neither is its rating. Its numbers are those of the worse.
   * 'onItsLoad': it has a support of its own at one place only (`own`: the parts that hold it there) and hangs for the
   * rest on the parts lying on it (`on`); whether it carries them or hangs on them is not computed (decision 0315). Its
   * numbers are those of hanging on them.
   * 'thickMetal': metal or glass over 30 mm thick, of which nothing says whether it is solid, hollow or an appliance
   * (bulkOf 'unclear', decision 0471): what it carries goes on to its supports; `solidKg` is what it weighs if it is solid.
   * 'freeTop': a standing part whose top nothing in the model holds sideways (`freeTop` below, decision 0471): as a free post
   * it buckles or breaks, with its top held it does not. Its numbers are those of the free post.
   */
  notChecked?: { reason: 'material'; materialId: string } | { reason: 'materialValues'; missing: StaticValue[] }
    | { reason: 'grain'; grain: 'missing' | 'thickness'; ways: GrainWay[] }
    | { reason: 'bearing'; pressure: number }
    | { reason: 'turned' }
    | { reason: 'loop'; ways: LoopWay[] }
    | { reason: 'onItsLoad'; on: string[]; own: string[] }
    | { reason: 'thickMetal'; solidKg: number }
    | { reason: 'freeTop'; uFree: number; uHeld: number }
  /**
   * A standing part whose top nothing in the model holds sideways (freeTopOf, decision 0471): it is computed as a free post,
   * buckling over `lengthMm` (twice its free height, more where it is not held from its foot up), and `uHeld` is what it
   * would be used to with its top held. Missing: its top is held, or the free post is no worse
   */
  freeTop?: { lengthMm: number; uHeld: number }
  box: StaticBox
  /** Everything the board carries, its own weight included (N) */
  totalLoadN: number
  /** Payload put directly on this board (kg): its own or the global one */
  payloadKg: number
  /** Its own weight as computed (kg; 0 when not known) */
  ownKg: number
  /** Loads placed on the board (kg) */
  placedKg: number
  /** Utilisation and deflection over the board (FE grid) */
  field: StaticField
  uMax: number
  /** What governs uMax: the stress, or Euler buckling of a standing panel */
  governing: 'stress' | 'buckling'
  /** Where uMax occurs: world point (top face of a lying board, mid-thickness of a standing one) */
  maxAt: { x: number; y: number; z: number }
  /** …in mm from the box's min corner along field.axes */
  maxLocal: { a: number; b: number }
  /** Largest deflection against span/200 (1 = critical) and where it is */
  sagMax: number
  sagAt: { x: number; y: number; z: number }
  /** Its deflection limit as a span divisor for a warning: 300, for stone and what carries stone 720 (critical 200 / 480), or
   *  what the part names (decision 0163) */
  deflectionLimit: number
  /** …and for critical */
  deflectionCritical: number
  /** Which limit: a case (static-calc DEFLECTION_CASES) or the part's own span divisor ('own'), and where it comes from: the
   *  default, stone (the part is stone or carries it), or the part's own Board.deflectionLimit */
  deflectionCase: DeflectionCase | 'own'
  deflectionFrom: 'default' | 'stone' | 'part'
  /** Free span (between supports, or a cantilever's length) where the deflection is worst; 0 if none */
  spanMm: number
  cantilever: boolean
  deflectionMm: number
  allowableDeflectionMm: number
  thicknessMm: number
  /** Advised thickness (mm) for a warning or critical board; null when it passes, Infinity when thicker does not help */
  minThicknessMm: number | null
  /** Forces this board hands to its supports: downward positive; a joint that pulls hands a negative one */
  reactions: StaticReaction[]
  /**
   * Pull its joints carry (kg): the tension in the screws of a screwed overhang, per board it pulls on (to; null:
   * the floor); of a board held by a couple in its joints, the pull half of that couple, also where the pushing half sits
   * in the same board (decision 0405). Its strength is not checked; missing when none.
   */
  pulls?: { to: string | null; kg: number; wall?: true }[]
  /** A shelf on catalogue pins: the most loaded pin and what one carries (kg); over it the board is critical */
  pinLoad?: { kg: number; capacityKg: number }
  /**
   * A part held by its wall fixings (WallFixing, decision 0091): the load they carry (kg), how many there are, and what
   * they hold together when every one gives its capacity (missing: not known, and the part is unsure 'wand'). Over it the
   * part is critical. The wall itself (plugs, its material) is not checked.
   */
  wallLoad?: { kg: number; quantity: number; capacityKg?: number }
  /** A runner on this part: the drawer it carries, the parts it is mounted on, and its load against its capacity (decision 0121) */
  runner?: RunnerStatic
  /**
   * What carries it, and how that is known (decision 0162): one entry per part (or the floor, a wall) it hands load to,
   * with how it holds there and the proof status of that support's capacity. Missing when it hands nothing on.
   */
  carriedBy?: CarriedBy[]
  /**
   * Its load does not reach the floor (shown apart from its own rating, which can be ok): it ends in these boards,
   * which have no support or no way on down. `chain`: the parts its load goes through to the first of them, that one
   * last (the shortest way; decision 0164), and `why` that part's own reason: why it has no adequate support
   * (BoardStatic.unsupported), or 'noWay' (it has a support, but nothing on from it reaches the floor). Missing when the
   * load path reaches the floor.
   */
  loadPath?: { endsIn: string[]; chain: string[]; why: UnsupportedWhy | 'noWay' }
  /**
   * Why it has no adequate support (status unsupported; decision 0164): nothing holds it ('nothing'), the centre of its
   * load lies beside its supports ('offCentre'), they cover less than a tenth of its length ('narrow'), or no state is
   * found in which its supports only push ('noState'); or it is a standing part whose foot joint goes across air while
   * nothing else holds its foot ('footInAir', decision 0198): only its other joints hold it
   */
  unsupported?: UnsupportedWhy
  /**
   * The other parts it is computed with as one section, joined along its length (services/static-composite, decision
   * 0305): its numbers are those of its own cells of that section, which shares the load by stiffness. Missing: alone.
   */
  section?: string[]
  /**
   * It lies on the parts below over its whole face (services/static-layers, decision 0306): pressed, not bent. The highest
   * pressure on its face (N/mm²), the long-term compressive strength it is held against (missing: not given, the part is
   * not checked), and the parts it lies on. Missing: it is not bedded.
   */
  bearing?: { pressure: number; strength?: number; on: string[] }
  /**
   * A standing part presses it across its plane where it lies (decision 0412): the part that presses most (`by`), its
   * pressure over its contact (N/mm²; timber across its grain over the contact and up to 30 mm on each side along its
   * grain) and the long-term compressive strength across its plane it is held against (missing: not given, the part is
   * unsure 'druck'). Set where that bearing governs its utilisation, or where it is not known. Missing: none.
   */
  pressed?: { by: string; pressure: number; strength?: number }
  /**
   * It is a block fixed to the side of another part (services/static-bracket, decision 0313): carried in shear by its joint
   * to `to`, not bent as a cantilever, and rated by its shear and the bearing on it. What that joint has to hold: `kg` on
   * `screws` screws, acting `leverMm` off the face; their strength is not checked (unsure 'konsole'). `momentTaken`: the
   * moment of that is in the calculation of the part it is fixed to (else that part is unsure 'konsolmoment').
   */
  bracket?: { to: string; kg: number; screws: number; leverMm: number; momentTaken: boolean }
  /** Supports counted across a gap that something explains; missing when none */
  gaps?: SupportGap[]
  /** Contacts and joints across air that do not count; missing when none */
  air?: SupportAir[]
  /** End contacts that are no support because nothing holds them, with what would; missing when none */
  unproven?: UnprovenSupport[]
  /**
   * A part nothing holds that carries fittings the statics reads no connection from (hinges, cam connectors, the
   * project's own fittings of another kind: a push-on fitting, say): their hardware ids. The connection they make is to
   * be drawn as a joint with its fastener; missing when none.
   */
  fittingsNotRead?: string[]
  /**
   * Why this board's numbers cannot be trusted; missing when nothing is known against them.
   * 'kreis': boards that carry each other in a loop; a load that had to go to a board already
   * computed was not counted (kg), so this board or the other is rated without it.
   * role 'gab': this board handed kg to withId, not counted there; 'fehlt': kg from withId are missing here.
   * 'folge': this board carries load from boards (count, the first is withId) that miss kg from loops together.
   * 'wahl': the result depends on which board of a loop is computed first; computed the other way
   * round it carries kg more or less and reaches uOther (a post can flip between ok and critical).
   */
  unsure?: StaticUnsure[]
}

/**
 * A runner pair on a part (BoardStatic.runner, decision 0121). It binds the drawer box (the part with the runner and the
 * parts of the box) to the parts beside it across its travel, on both sides, across the gap the runner bridges, and
 * carries the box there.
 *  carried  bound on both sides: the box hangs on it; kg is what reaches it, against what it carries (capacityKg:
 *           quantity × the item's load capacity; missing: not given, the part is unsure 'schiene')
 *  noSide   on one side or both no part stands beside the box within the gap (sides: null there): it carries nothing
 *  noAxis   the part carrying it is turned so that its travel is not level along x or z: it carries nothing
 */
export interface RunnerStatic {
  hardwareId: string
  state: 'carried' | 'noSide' | 'noAxis'
  /** The room axis it runs along */
  axis?: 'x' | 'z'
  /** The parts it is mounted on, on the low side and the high side across the travel (null: none found) */
  sides?: [string[] | null, string[] | null]
  /** The gap to them (mm, to 0.1), and the range the runner bridges (missing: not given; then its box rule's deduction per
   *  side, `deductionMm`, decides; without either the part is unsure 'spalt') */
  gapsMm?: [number | null, number | null]
  bridgesMm?: [number, number]
  deductionMm?: number
  /** The parts of the drawer box it carries */
  parts: string[]
  /** What reaches it (kg), how many it is (sets as counted on the part), and what they carry together */
  kg?: number
  quantity: number
  capacityKg?: number
}

/**
 * How the capacity of a support is known (CarriedBy.proof, decision 0162):
 *  proven    compared with a capacity entered for it (catalogue shelf pins, a runner pair, wall fixings) and within it
 *  exceeded  compared, and over it (the part is critical)
 *  assumed   counted as carrying without a capacity to compare: the floor taken as rigid, a resting contact (the pressure
 *            across it is not checked), a joint (its strength is not checked)
 *  unknown   a fitting whose capacity is what carries, and none is entered (the project's own shelf pins, a runner pair or a
 *            wall fixing without one)
 */
export type ProofStatus = 'proven' | 'exceeded' | 'assumed' | 'unknown'
/** One support of a part (BoardStatic.carriedBy) */
export interface CarriedBy {
  /** The part it hands load to; null: the floor, or the wall where `wall` */
  to: string | null
  wall?: true
  /** How it holds there: stands on the floor, rests on it, its end held, a joint, a groove alone, shelf pins, a runner pair, wall fixings */
  by: 'floor' | 'rests' | 'end' | 'joint' | 'groove' | 'pins' | 'runner' | 'wall'
  /** What it hands there, kg: net, what presses less what pulls there (a pull elsewhere is in BoardStatic.pulls) */
  kg: number
  /**
   * Held there by a couple (decision 0405): the pull half of it, kg, which the joint holds besides what it carries (`kg`:
   * the pressing half is `kg` + this). Missing: none
   */
  couple?: number
  proof: ProofStatus
  /** What the proof rests on: a capacity compared, the floor taken as rigid, the bearing not checked, the joint's strength not checked, no capacity entered */
  basis: 'capacity' | 'rigid' | 'bearing' | 'joint' | 'noCapacity'
  /** Compared (proof proven or exceeded): what is compared (the most loaded pin, the pair, the fixings together) and what it holds, kg */
  comparedKg?: number
  capacityKg?: number
  /** A runner pair (by 'runner'): the hardware item that carries, as on the part that has it (BoardStatic.runner) */
  hardwareId?: string
}

/**
 * One of the two ratings of a part that carries and is carried in a loop (BoardStatic.notChecked, reason loop; decision
 * 0311): its rating, its utilisation and what it carries with the loop broken one way, the worse first
 */
export interface LoopWay { status: StaticStatus; uMax: number; loadKg: number }

/** Why a part has no adequate support (BoardStatic.unsupported) */
export type UnsupportedWhy = 'nothing' | 'offCentre' | 'narrow' | 'noState' | 'footInAir'

/** One way a part without a usable grain direction was computed (BoardStatic.notChecked, reason grain) */
export interface GrainWay {
  /** The part's own dimension the grain was taken along */
  along: GrainDirection
  /** The part's size that way, mm */
  mm: number
  status: StaticStatus
}

/**
 * Why a board's numbers cannot be trusted (BoardStatic.unsure); words in services/contactText unsureText.
 *  kreis, wahl, folge  see BoardStatic.unsure
 *  schief  rests on or is held by withId, which is turned by other than 90° (decision 0309): that contact is where withId's
 *           bounding box is, which is larger than withId
 *  gewicht  carries (directly or through others) a part whose own weight is not known (withId the first, count how many)
 *  bett     rests on withId on an elastic or removable bed (JointType bed): computed as on rigid supports
 *  kippen   on its contacts alone it would tip or lift: computed as held at its base by the carcass, which is not modelled
 *  eingespannt  held only as a cantilever by its joints to withId (count boards): the moment in the fasteners is not checked
 *  einspannung  withId is clamped to it as a cantilever: that moment is not in this board's calculation
 *  wand     held by its wall fixings, whose capacity is not given (count: how many; kg what they carry): not checked
 *  zug      its joint to withId would have to pull, but nothing holds withId down (it would lift): computed with that
 *           joint pressing only (decision 0122)
 *  schiene  carries a drawer on its runner pair (kg what reaches it), whose load capacity is not given: not checked (decision 0121)
 *  spalt    its runner pair is bound across a gap (kg: the larger, mm) the runner gives no range for: whether it bridges it is not checked
 *  konsole  it is a block fixed to the side of withId and carried in shear by that joint (decision 0313): kg on count screws,
 *           acting leverMm off the face; the fasteners' strength is not checked
 *  konsolmoment  withId is fixed to it as a block, and it lies or stands across the block's plane: the moment the block
 *           brings is not in this part's calculation
 *  verloren its own solution hands on kg less than it carries (balanceShare): what carries it is rated without that, and the
 *           load balance counts it as not reaching the floor
 *  teilung  it does not bend and rests on count parts, more than statics fixes (decision 0411): computed on equal springs, it
 *           hands withId kg, and withId could take up to maxKg
 *  anteil   it carries kg of withId, a part that does not bend whose supports are more than statics fixes: up to maxKg could
 *           come here
 *  druck    withId, standing on it, presses it across its plane with `pressure` (N/mm², kg in all; count parts stand on it),
 *           and its material gives no compressive strength there: the bearing is not checked (decision 0412)
 */
export type UnsureReason = 'kreis' | 'wahl' | 'folge' | 'schief' | 'gewicht' | 'bett' | 'kippen' | 'eingespannt' | 'einspannung' | 'wand' | 'zug' | 'schiene' | 'spalt' | 'konsole' | 'konsolmoment' | 'verloren' | 'teilung' | 'anteil' | 'druck'
export interface StaticUnsure { reason: UnsureReason; withId: string; kg: number; role?: 'gab' | 'fehlt'; uOther?: number; count?: number; leverMm?: number; maxKg?: number; pressure?: number }

/**
 * Where every newton put into the structure ends up (self-check):
 * inN = floorN + wallN + droppedN + stuckN, within rounding. droppedN > 0 means loops lost load: the result is unsure.
 */
export interface StaticBalance {
  /** Own weight, payload and placed loads of all boards */
  inN: number
  /** Handed to the floor */
  floorN: number
  /** Handed to walls through wall fixings (WallFixing, decision 0091) */
  wallN: number
  /** Lost in loops: handed to a board that was already computed */
  droppedN: number
  /** Stays in boards without a support to the floor (unsupported, not checked without supports) */
  stuckN: number
  /** Boards whose own weight is not known (material or its density missing, no weight entered): not in inN */
  unknownWeight: number
}

export interface StaticSimulation {
  results: Map<string, BoardStatic>
  critical: number
  warning: number
  unsupported: number
  durationMs: number
  /** Boards solved in this run (the others came from the cache) */
  solved: number
  /** Where the load ends up; the self-check of the whole run */
  balance: StaticBalance
  /** Boards with a reason to doubt their numbers (see BoardStatic.unsure) */
  unsureCount: number
  /** Boards whose load does not reach the floor, whatever their own rating (BoardStatic.loadPath) */
  pathBroken: number
  /** Board ids that several boards share: the results are keyed by id, so only one of them is computed (sorted) */
  duplicateIds: string[]
  /** Contacts that are no proven support, one per pair of boards (StaticContact) */
  contacts: StaticContact[]
  /** Reports (contacts) by what they mean */
  contactCounts: Record<ContactClass, number>
  /** Reports: contacts that are no proven support (contacts.length) */
  unprovenCount: number
  /** Whether each free-standing piece tips, with and without the outside load (utils/stability, decision 0092) */
  stability: StabilityResult
}

export interface SimulationOptions {
  /** Global payload per shelf (kg) for boards without their own loadKg */
  payloadKg: number
  customMaterials?: Material[]
  /**
   * Joints between the boards (Assembly.joints of the visible assemblies): connections; a glued one explains
   * a gap up to the glue bed. A butt or mitre joint counts only with fasteners (fastenedJoint).
   */
  joints?: (Pick<Joint, 'boardA' | 'boardB'> & { type?: JointType; fasteners?: (Pick<Fastener, 'type'> & Partial<Pick<Fastener, 'length' | 'diameter' | 'quantity' | 'fastenFrom'>>)[]; position?: Joint['position']; fastenFrom?: Joint['fastenFrom'] })[]
  /** Project hardware, to recognise custom shelf pins and the gaps hardware bridges */
  customHardware?: CustomHardwareItem[]
  /** The gaps catalogue hardware bridges in this project (Project.hardwareBridges) */
  hardwareBridges?: Record<string, [number, number]>
  /** The assembly each board is stored in, to tell a drawer's own front from a neighbour's; missing: not known */
  assemblyOf?: Record<string, string>
  /** The outside load of the stability check (a person leaning on the piece); missing: utils/stability DEFAULT_OUTSIDE_LOAD */
  outsideLoad?: OutsideLoad
  /** false: no contact reports (the runs that classify them are left out, StaticSimulation.contacts is empty); the build
   *  states (utils/buildStates) need only what carries what */
  contacts?: boolean
  /**
   * true: the run reads only who hands load to whom, never a number (utils/assemblySteps supportStatics): a part that does
   * not bend hands what it carries to every one of its supports by contact area, so none drops out, and is not asked
   * whether they hold it. Every other run shares it by statics (decision 0411).
   */
  supportsOnly?: boolean
}

const lo = (r: Rect | StaticBox, a: HAxis): number => (a === 'x' ? r.x0 : r.z0)
const hi = (r: Rect | StaticBox, a: HAxis): number => (a === 'x' ? r.x1 : r.z1)
const other = (a: HAxis): HAxis => (a === 'x' ? 'z' : 'x')
const overlap = (a0: number, a1: number, b0: number, b1: number): number => Math.min(a1, b1) - Math.max(a0, b0)
const footprint = (b: StaticBox): Rect => ({ x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1 })
const rectArea = (r: Rect): number => (r.x1 - r.x0) * (r.z1 - r.z0)
const make = (a: HAxis, a0: number, a1: number, o0: number, o1: number): Rect =>
  (a === 'x' ? { x0: a0, x1: a1, z0: o0, z1: o1 } : { x0: o0, x1: o1, z0: a0, z1: a1 })
const WORLD_AXIS: Record<'width' | 'height' | 'depth', WorldAxis> = { width: 'x', height: 'y', depth: 'z' }

// ── Face coordinates (cutouts, placed loads) ──────────────────────────────

/**
 * Maps a point of the board's own face (x along its width, z along its depth, from its
 * min corner, as cutouts and placed loads are given) to world x/z. Null while the face
 * is not horizontal and turned by a multiple of 90°: then face rectangles have no
 * rectangle in the world-aligned box.
 */
export function faceToWorld(raw: Board): ((x: number, z: number) => { x: number; z: number }) | null {
  const { x, y, z } = raw.rotation
  const cx = raw.position.x + raw.width / 2, cz = raw.position.z + raw.depth / 2
  if (!x && !y && !z) return (px, pz) => ({ x: raw.position.x + px, z: raw.position.z + pz })
  const dW = dimDirection(raw, 'width'), dD = dimDirection(raw, 'depth'), dH = dimDirection(raw, 'height')
  const axisAligned = (d: { x: number; y: number; z: number }): boolean => [d.x, d.y, d.z].every((v) => v === 0 || Math.abs(v) === 1)
  if (Math.abs(dH.y) !== 1 || !axisAligned(dW) || !axisAligned(dD)) return null
  return (px, pz) => ({
    x: cx + (px - raw.width / 2) * dW.x + (pz - raw.depth / 2) * dD.x,
    z: cz + (px - raw.width / 2) * dW.z + (pz - raw.depth / 2) * dD.z
  })
}

/** The inverse of faceToWorld: a world point on the board's top face in face coordinates. */
export function worldToFace(raw: Board, p: { x: number; z: number }): { x: number; z: number } | null {
  if (!faceToWorld(raw)) return null
  const cx = raw.position.x + raw.width / 2, cz = raw.position.z + raw.depth / 2
  const dW = dimDirection(raw, 'width'), dD = dimDirection(raw, 'depth')
  return {
    x: (p.x - cx) * dW.x + (p.z - cz) * dW.z + raw.width / 2,
    z: (p.x - cx) * dD.x + (p.z - cz) * dD.z + raw.depth / 2
  }
}

function faceRect(map: (x: number, z: number) => { x: number; z: number }, x: number, z: number, w: number, d: number): Rect {
  const a = map(x, z), b = map(x + w, z + d)
  return { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), z0: Math.min(a.z, b.z), z1: Math.max(a.z, b.z) }
}

/** Clips a rect to the box's footprint; null when nothing is left. */
function clip(r: Rect, b: StaticBox): Rect | null {
  const out = { x0: Math.max(r.x0, b.x0), x1: Math.min(r.x1, b.x1), z0: Math.max(r.z0, b.z0), z1: Math.min(r.z1, b.z1) }
  return out.x1 >= out.x0 && out.z1 >= out.z0 ? out : null
}

function buildMember(raw: Board, index: number, options: SimulationOptions): Member {
  const board = worldAligned(raw)
  const { x, y, z } = board.position
  const material = getMaterialById(board.materialId, options.customMaterials)
  // The mechanics follow the part's shape: its smallest size is the plate's thickness, whichever dimension the sheet
  // thickness is for the workshop (Board.thicknessAxis, decision 0028). A named axis must not take a shelf's payload
  // away or turn a lying board into a standing one. Its cutouts and weight keep the named face, where the holes are
  // (cutoutBoxes, boardVolumeM3).
  const face = boardFace({ width: board.width, height: board.height, depth: board.depth })
  return {
    index, raw, board,
    box: { x0: x, y0: y, z0: z, x1: x + board.width, y1: y + board.height, z1: z + board.depth },
    material,
    longTerm: material && permanentMaterial(material),
    vertical: board.height >= Math.max(board.width, board.depth),
    face,
    lying: face.thicknessAxis === 'height' && board.height < Math.max(board.width, board.depth),
    bulk: bulkOf(raw, material),
    body: bulkOf(raw, material) !== 'part',
    pins: hasShelfPins(raw, options.customHardware),
    ...shelfPinData(raw, options.customHardware),
    grain: board.grainDirection ? WORLD_AXIS[board.grainDirection] : undefined,
    // the world-aligned board: its smallest size is the thickness the plate or plane model bends about
    grainUse: grainUse(board, material),
    supports: [],
    received: [],
    covers: [],
    layers: [],
    joints: [],
    braces: [],
    ties: [],
    air: [],
    unproven: [],
    idleUnder: [],
    cuts: cutoutBoxes(raw),
    carry: (raw.wallFixings ?? []).filter(carriesWeight),
    ...(options.supportsOnly ? { byContact: true as const } : {})
  }
}

/**
 * Each cutout of a board as the world box of its hole through the thickness (utils/geometry clampCutouts; a round
 * hole as its square). Cutouts sit on the board's face (utils/boardFace), so this holds however the board was
 * modelled: lying, standing, or standing and laid flat. Exact for turns in 90° steps; none for other turns (the
 * board is then computed as its bounding box anyway, unsure 'schief').
 */
export function cutoutBoxes(raw: Board): StaticBox[] {
  if (turnedOffGrid(raw)) return []
  const face = boardFace(raw)
  const size = { width: raw.width, height: raw.height, depth: raw.depth }
  const c = { x: raw.position.x + raw.width / 2, y: raw.position.y + raw.height / 2, z: raw.position.z + raw.depth / 2 }
  const dir = { u: dimDirection(raw, face.uAxis), v: dimDirection(raw, face.vAxis), t: dimDirection(raw, face.thicknessAxis) }
  return clampCutouts(raw).map((cut) => {
    const xs: number[] = [], ys: number[] = [], zs: number[] = []
    for (const su of [cut.x, cut.x + cut.width]) for (const sv of [cut.z, cut.z + cut.depth]) for (const st of [0, face.thickness]) {
      const du = su - size[face.uAxis] / 2, dv = sv - size[face.vAxis] / 2, dt = st - size[face.thicknessAxis] / 2
      xs.push(c.x + du * dir.u.x + dv * dir.v.x + dt * dir.t.x)
      ys.push(c.y + du * dir.u.y + dv * dir.v.y + dt * dir.t.y)
      zs.push(c.z + du * dir.u.z + dv * dir.v.z + dt * dir.t.z)
    }
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), z0: Math.min(...zs), z1: Math.max(...zs) }
  })
}

/**
 * A board touching an end face of horizontal member `b` along x or z and overlapping it
 * vertically and across: it holds that end. It may reach into `b` (groove, dado). The
 * broad faces of a panel standing on edge are no ends, and a horizontal board met with
 * its own end face is a continuation (a worktop seam), not a support.
 */
function endContact(b: StaticBox, s: StaticBox, sVertical: boolean, ends: readonly HAxis[], into = MAX_PENETRATION_MM): { rect: Rect; area: number; axis: HAxis; gap: number } | null {
  const reach = CONTACT_MM + GAP_EPS_MM
  const oy = overlap(b.y0, b.y1, s.y0, s.y1)
  if (oy <= MIN_OVERLAP_MM) return null
  for (const a of ends) {
    const o = other(a)
    const across = overlap(lo(b, o), hi(b, o), lo(s, o), hi(s, o))
    if (across <= MIN_OVERLAP_MM) continue
    if (!sVertical && hi(s, a) - lo(s, a) >= hi(s, o) - lo(s, o)) continue
    const pen = Math.min(into, 0.25 * (hi(b, a) - lo(b, a)))
    let at: number | null = null
    if (lo(s, a) >= hi(b, a) - pen && lo(s, a) <= hi(b, a) + reach && hi(s, a) > hi(b, a) + MIN_OVERLAP_MM) at = hi(b, a)
    else if (hi(s, a) <= lo(b, a) + pen && hi(s, a) >= lo(b, a) - reach && lo(s, a) < lo(b, a) - MIN_OVERLAP_MM) at = lo(b, a)
    if (at === null) continue
    const gap = at === hi(b, a) ? lo(s, a) - hi(b, a) : lo(b, a) - hi(s, a)
    return { rect: make(a, at, at, Math.max(lo(b, o), lo(s, o)), Math.min(hi(b, o), hi(s, o))), area: oy * across, axis: a, gap }
  }
  return null
}

/**
 * A notch at the top of standing board s (a cutout reaching its top edge) that board box b lies in: b's bottom within
 * the touching limit of the notch's bottom and b's footprint over the notch. The support is that overlap, at b's
 * bottom. Null when there is none.
 */
function notchUnder(b: StaticBox, s: Member): { rect: Rect } | null {
  for (const n of s.cuts) {
    if (n.y1 < s.box.y1 - GAP_SHOWN_MM) continue   // not open at the top: a hole, no notch
    const gap = b.y0 - n.y0
    if (Math.abs(gap) > GAP_SHOWN_MM + GAP_EPS_MM) continue
    const rect = { x0: Math.max(b.x0, n.x0, s.box.x0), x1: Math.min(b.x1, n.x1, s.box.x1), z0: Math.max(b.z0, n.z0, s.box.z0), z1: Math.min(b.z1, n.z1, s.box.z1) }
    if (rect.x1 - rect.x0 > MIN_OVERLAP_MM && rect.z1 - rect.z0 > MIN_OVERLAP_MM) return { rect }
  }
  return null
}

/**
 * Shelf pins along an end contact: two per end, 37 mm in from the front and back edges
 * of the shelf (the front row of the 32 mm system; the rear pin mirrors it), at a
 * quarter of the depth on boards too shallow for that; kept within the contact.
 */
function pinPositions(m: Member, rect: Rect, axis: HAxis): { x: number; z: number }[] {
  const o = other(axis)
  const e0 = lo(m.box, o), e1 = hi(m.box, o)
  const inset = e1 - e0 >= 2 * SHELF_PIN_INSET_MM + 20 ? SHELF_PIN_INSET_MM : 0.25 * (e1 - e0)
  const clampTo = (p: number): number => Math.min(hi(rect, o), Math.max(lo(rect, o), p))
  const at = lo(rect, axis)
  // the pins entered, half at each end (two per end with four; one with two, so it tips; up to four), spread
  // evenly between the front and back pin
  const perEnd = Math.min(MAX_PINS_PER_END, Math.max(1, Math.floor(m.pinCount / 2)))
  const ps = perEnd === 1 ? [clampTo((e0 + e1) / 2)]
    : Array.from({ length: perEnd }, (_, k) => clampTo(e0 + inset + (k * (e1 - e0 - 2 * inset)) / (perEnd - 1)))
  const unique = ps.filter((p, k) => k === 0 || p - ps[k - 1] >= 1)
  return unique.map((p) => (axis === 'x' ? { x: at, z: p } : { x: p, z: at }))
}

/** More shelf pins than this at one end are spread as this many (no shelf rests on more) */
const MAX_PINS_PER_END = 4

/** The shelf pins on a board (data/hardware shelfPinCount): how many in all, and what one carries */
function shelfPinData(b: Board, customHardware?: CustomHardwareItem[]): { pinCount: number; pinCapacityKg?: number } {
  const { count, capacityKg } = shelfPinCount(b, customHardware)
  return { pinCount: count, ...(capacityKg !== undefined ? { pinCapacityKg: capacityKg } : {}) }
}

/**
 * What explains air of `gap` mm between two members, or null: then it is no support
 * (gapExplainer). `floor`: the same for air below a member standing on the floor.
 */
interface Explain {
  /** `kind`: the contact the gap is in; `axis`: the direction across the gap (y for one below the board) */
  (a: Member, b: Member, gap: number, kind: 'below' | 'end' | 'joint', axis: 'x' | 'y' | 'z'): GapReason | null
  floor: (m: Member, gap: number) => GapReason | null
}

/**
 * Support relations, built once for all members. A gap nothing explains is air (Member.air), no support.
 * An end contact counts only where something holds it (a pair whose joints hold, PairJoints.holds; see the head of
 * this file); otherwise it is reported (Member.unproven) with what the pair's joints are (PairJoints.notHolding).
 */
function findSupports(members: Member[], explain: Explain, joints: Map<string, PairJoints>): void {
  for (const m of members) {
    const b = m.box
    // on the floor; or up to CONTACT_MM above it across a gap that hardware on the board bridges (levelling shims)
    const floorWhy = b.y0 > FLOOR_Y_MM + GAP_EPS_MM && b.y0 <= CONTACT_MM + GAP_EPS_MM ? explain.floor(m, b.y0) : null
    if (b.y0 <= FLOOR_Y_MM + GAP_EPS_MM || floorWhy) {
      m.supports.push({ kind: 'floor', by: -1, rect: footprint(b), area: rectArea(footprint(b)), y0: b.y0, y1: b.y0, ...(floorWhy ? { gap: b.y0, because: floorWhy } : {}) })
      continue
    }
    // fixed to a wall with what carries it (a hanger, an anchor): held there like a joint, over its whole face toward the
    // wall (held at the fixing, bearing against the wall below it). A part on the floor stands on the floor; its wall
    // fixings count only against tipping (utils/stability). The room is never read: the fixing's side says where the wall is
    for (const side of [...new Set(m.carry.map((f) => f.side ?? 'back'))].sort()) m.supports.push(wallSupport(b, side))
    const ends = endsOf(m)
    for (const s of members) {
      if (s === m) continue
      // a part turned at an angle touches another only where its real box does (decision 0309); beyond the touch limit only
      // a glue line or a bed explains the gap, up to theirs
      const real = turnedGap(m.raw, s.raw), bridged = joints.get(idPair(m.raw.id, s.raw.id))
      if (real > GAP_SHOWN_MM + GAP_EPS_MM && !(real <= CONTACT_MM + GAP_EPS_MM && (bridged?.glued || bridged?.bed))) continue
      const sb = s.box
      const ox = overlap(b.x0, b.x1, sb.x0, sb.x1)
      const oz = overlap(b.z0, b.z1, sb.z0, sb.z1)
      // a part that carries nothing (Board.carriesNothing, decision 0220) is no support, below or at an end: what lies on
      // it is noted and said, and must be carried by something else
      if (s.raw.carriesNothing) {
        if (Math.abs(b.y0 - sb.y1) <= CONTACT_MM + GAP_EPS_MM && sb.y0 < b.y0 && ox > MIN_OVERLAP_MM && oz > MIN_OVERLAP_MM) {
          m.idleUnder.push({ by: s.index, at: { x: (Math.max(b.x0, sb.x0) + Math.min(b.x1, sb.x1)) / 2, y: b.y0, z: (Math.max(b.z0, sb.z0) + Math.min(b.z1, sb.z1)) / 2 } })
        }
        continue
      }
      // near enough to rest on it: within CONTACT_MM either way. A hardware range does not
      // reach further: it has no direction, and a runner's 12.7 mm beside a drawer side must
      // not make it rest on what is 12.7 mm below (that gap counts through the runner's joint)
      // a notch at the top of a standing board (a rail laid into side panels): the rail rests on the notch's bottom
      const notch = s.vertical || !s.lying ? notchUnder(b, s) : null
      if (notch) {
        s.covers.push(notch.rect)
        m.supports.push({ kind: 'below', by: s.index, rect: notch.rect, area: rectArea(notch.rect), y0: b.y0, y1: b.y0 })
        continue
      }
      const gap = b.y0 - sb.y1
      if (Math.abs(gap) <= CONTACT_MM + GAP_EPS_MM && sb.y0 < b.y0 && ox > MIN_OVERLAP_MM && oz > MIN_OVERLAP_MM) {
        const rect = { x0: Math.max(b.x0, sb.x0), x1: Math.min(b.x1, sb.x1), z0: Math.max(b.z0, sb.z0), z1: Math.min(b.z1, sb.z1) }
        const why = isAir(gap) ? explain(m, s, gap, 'below', 'y') : null
        if (isAir(gap) && !why) {
          s.covers.push(rect)   // covered either way: nothing is put there
          m.air.push({ by: s.index, kind: 'below', mm: gap, at: { x: (rect.x0 + rect.x1) / 2, y: b.y0 - gap / 2, z: (rect.z0 + rect.z1) / 2 } })
          continue
        }
        s.covers.push(rect)
        m.supports.push({ kind: 'below', by: s.index, rect, area: ox * oz, y0: b.y0, y1: b.y0, ...(why ? { gap, because: why } : {}) })
        if (m.lying && s.lying && ox * oz >= LAYER_COVERAGE * rectArea(footprint(b))) s.layers.push({ index: m.index, rect })
        continue
      }
      if (m.vertical || s.face.thickness < MIN_END_SUPPORT_THICKNESS_MM) continue
      const key = idPair(m.raw.id, s.raw.id)
      const pair = joints.get(key)
      // into the groove of the pair's dado or rabbet as deep as the groove is (utils/machining jointGroove); else the
      // check looks MAX_PENETRATION_MM in, to report an end that reaches in without a groove
      const end = endContact(b, sb, s.vertical, ends, Math.max(MAX_PENETRATION_MM, (pair?.grooveMm ?? 0) + GAP_SHOWN_MM))
      if (!end) continue
      const y0 = Math.max(b.y0, sb.y0), y1 = Math.min(b.y1, sb.y1)
      const why = isAir(end.gap) ? explain(m, s, end.gap, 'end', end.axis) : null
      if (isAir(end.gap) && !why) {
        if (end.gap <= CONTACT_MM + GAP_EPS_MM) m.air.push({ by: s.index, kind: 'end', mm: end.gap, ...(m.lying && m.pins && s.vertical ? { pins: true as const } : {}), at: { x: (end.rect.x0 + end.rect.x1) / 2, y: (y0 + y1) / 2, z: (end.rect.z0 + end.rect.z1) / 2 } })
        continue
      }
      // held: a joint that holds (applyJoints replaces this contact by it; a dado or rabbet by its groove), or shelf pins.
      // Shelf pins sit in a standing board (a side panel), not in the end of another shelf. What explains a gap only lets
      // the contact count across it; it holds no end (decision 0407): a bed only presses (decision 0021), and pins entered
      // on the side panel instead of on the shelf are no pins of the shelf. An end that reaches into the other board
      // without a groove the outputs know holds nothing: the workshop cuts no groove there ('overlap', decision 0090)
      const onPins = m.lying && m.pins && s.vertical
      if (!pair?.holds && !onPins) {
        const kind: UnprovenKind = pair?.notHolding ?? (-end.gap > GROOVE_MM ? 'overlap' : 'end')
        m.unproven.push({ by: s.index, kind, axis: end.axis, at: { x: (end.rect.x0 + end.rect.x1) / 2, y: (y0 + y1) / 2, z: (end.rect.z0 + end.rect.z1) / 2 } })
        continue
      }
      const pins = onPins ? pinPositions(m, end.rect, end.axis) : undefined
      m.supports.push({ kind: 'end', by: s.index, rect: end.rect, area: end.area, y0, y1, pins, ...(why ? { gap: end.gap, because: why } : {}) })
    }
  }
}

/** A part's ends: the horizontal axes along its face (both for a lying board, the length of a rail on edge) */
function endsOf(m: Member): HAxis[] {
  return (['x', 'z'] as const).filter((a) => (a === 'x' ? 'width' : 'depth') !== m.face.thicknessAxis)
}

/** The support a wall fixing gives (by WALL): the part's face toward the wall on `side`, over its height. */
function wallSupport(b: StaticBox, side: NonNullable<WallFixing['side']>): Support {
  const rect = side === 'back' ? { x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z0 }
    : side === 'front' ? { x0: b.x0, x1: b.x1, z0: b.z1, z1: b.z1 }
      : side === 'left' ? { x0: b.x0, x1: b.x0, z0: b.z0, z1: b.z1 } : { x0: b.x1, x1: b.x1, z0: b.z0, z1: b.z1 }
  const along = side === 'back' || side === 'front' ? b.x1 - b.x0 : b.z1 - b.z0
  return { kind: 'joint', by: WALL, wall: true, rect, y0: b.y0, y1: b.y1, area: Math.max(1, along) * Math.max(1, b.y1 - b.y0) }
}

/**
 * Where two boxes touch or overlap: per axis the overlap, or the middle of a gap of at
 * most `gap`. Null when they are apart, or touch only at an edge point.
 */
function contactRegion(a: StaticBox, b: StaticBox, gap: number): StaticBox | null {
  const out: number[] = []
  let flat = 0
  for (const [lo0, hi0, lo1, hi1] of [[a.x0, a.x1, b.x0, b.x1], [a.y0, a.y1, b.y0, b.y1], [a.z0, a.z1, b.z0, b.z1]]) {
    const l = Math.max(lo0, lo1), h = Math.min(hi0, hi1)
    if (h < l - gap) return null
    if (h - l <= MIN_OVERLAP_MM) { flat++; out.push((l + h) / 2, (l + h) / 2) } else out.push(l, h)
  }
  if (flat > 2) return null
  return { x0: out[0], x1: out[1], y0: out[2], y1: out[3], z0: out[4], z1: out[5] }
}

/**
 * Joints (Assembly.joints) are connections: each holds its two boards together over their
 * contact region, pushing and pulling. Which one carries the other follows what stands
 * on what:
 *  - A board stands when it rests on the floor, or by its resting and end contacts
 *    (findSupports) on standing boards, steadily (standsOn). Its joints with the boards
 *    it rests on become two-way connections; its other joints only brace it. So a
 *    cladding standing on the floor and the frame standing beside it brace each other
 *    but carry nothing for each other, and a shelf screwed between two side panels
 *    rests on them as on its ends, now also held down.
 *  - A board that does not stand hangs on its joints: on the standing boards it is
 *    joined to, else on those hanging nearer to them (counted in joints), also where it
 *    hangs below them (tension). Two boards equally far from the standing ones brace each
 *    other but carry nothing for each other (a hanging cladding and a batten both nailed
 *    to the same posts). So the joints form no cycle.
 * A joint replaces the contact of its pair; boards without joints keep the contact rules.
 * Every joint braces both boards (bucklingGap).
 */
/** A contact region across air moved onto `held`'s face toward `carrier`, on each axis where they are apart. */
function onFace(region: StaticBox, held: StaticBox, carrier: StaticBox): StaticBox {
  const r = { ...region }
  for (const [k0, k1] of [['x0', 'x1'], ['y0', 'y1'], ['z0', 'z1']] as const) {
    if (carrier[k0] >= held[k1]) { r[k0] = held[k1]; r[k1] = held[k1] }
    else if (carrier[k1] <= held[k0]) { r[k0] = held[k0]; r[k1] = held[k0] }
  }
  return r
}

/** The middle between two boxes' centres (where to label air between boards that do not face each other). */
function centreBetween(a: StaticBox, b: StaticBox): { x: number; y: number; z: number } {
  return { x: (a.x0 + a.x1 + b.x0 + b.x1) / 4, y: (a.y0 + a.y1 + b.y0 + b.y1) / 4, z: (a.z0 + a.z1 + b.z0 + b.z1) / 4 }
}

/** The axis along which two boxes are furthest apart (the direction across the air between them). */
function separationAxis(a: StaticBox, b: StaticBox): 'x' | 'y' | 'z' {
  const d = { x: Math.max(b.x0 - a.x1, a.x0 - b.x1), y: Math.max(b.y0 - a.y1, a.y0 - b.y1), z: Math.max(b.z0 - a.z1, a.z0 - b.z1) }
  return d.y >= d.x && d.y >= d.z ? 'y' : d.x >= d.z ? 'x' : 'z'
}

/** Air between two boxes (mm): the largest separation along an axis; 0 when they touch or overlap. */
function separation(a: StaticBox, b: StaticBox): number {
  return Math.max(0, b.x0 - a.x1, a.x0 - b.x1, b.y0 - a.y1, a.y0 - b.y1, b.z0 - a.z1, a.z0 - b.z1)
}

function applyJoints(members: Member[], joints: Map<string, PairJoints>, explain: Explain, sections: number[][]): void {
  const n = members.length
  const index = new Map(members.map((m) => [m.raw.id, m.index]))
  const pairs = new Map<string, { a: number; b: number; region: StaticBox; gap: number; why: GapReason | null }>()
  // every pair with a joint that claims to connect, once, in the order of its ids (several joints of one pair are
  // one connection); only those whose joints hold become one
  for (const [key, j] of [...joints].sort((p, q) => byKey(p, q, (x) => x[0]))) {
    if (!j.claims) continue
    const a = index.get(j.a), b = index.get(j.b)
    if (a === undefined || b === undefined || a === b) continue
    // the joint replaces the contact of its pair: so does its verdict on the air between them
    members[a].air = members[a].air.filter((x) => x.by !== b)
    members[b].air = members[b].air.filter((x) => x.by !== a)
    // a joint holds across air only where something explains it (glue bed, hardware); a
    // screw or any other joint across air is reported and does not connect
    // between a part turned at an angle and another, the gap between their real boxes (decision 0309)
    const gap = Math.max(separation(members[a].box, members[b].box), turnedGap(members[a].raw, members[b].raw))
    const why = isAir(gap) ? explain(members[a], members[b], gap, 'joint', separationAxis(members[a].box, members[b].box)) : null
    const region = contactRegion(members[a].box, members[b].box, Math.max(gap, GAP_SHOWN_MM) + 0.01)
    if (isAir(gap) && !why) {
      const at = region
        ? { x: (region.x0 + region.x1) / 2, y: (region.y0 + region.y1) / 2, z: (region.z0 + region.z1) / 2 }
        : centreBetween(members[a].box, members[b].box)
      const air = { kind: 'joint' as const, mm: gap, jointType: j.type, at }
      members[a].air.push({ ...air, by: b })
      members[b].air.push({ ...air, by: a })
      continue
    }
    if (!region || !j.holds) continue
    // the pair is stored by id, not by the order the two boards were clicked (swapping A and B
    // of one joint must not change the results of other boards)
    const [lo, hi] = members[a].raw.id < members[b].raw.id ? [a, b] : [b, a]
    pairs.set(key, { a: lo, b: hi, region, gap, why })
    members[a].joints.push(region)
    members[b].joints.push(region)
    members[a].ties.push({ by: b, y0: region.y0, y1: region.y1 })
    members[b].ties.push({ by: a, y0: region.y0, y1: region.y1 })
    // a part that carries nothing braces nothing (decision 0410): it holds no other part sideways against buckling
    if (!members[b].raw.carriesNothing && bracesAcross(members[a], members[b], j)) members[a].braces.push(region)
    if (!members[a].raw.carriesNothing && bracesAcross(members[b], members[a], j)) members[b].braces.push(region)
  }
  if (pairs.size === 0) return

  const jointSupport = (by: number, region: StaticBox): Support => {
    const ext = [region.x1 - region.x0, region.y1 - region.y0, region.z1 - region.z0].sort((p, q) => q - p)
    return {
      kind: 'joint', by,
      rect: { x0: region.x0, x1: region.x1, z0: region.z0, z1: region.z1 },
      y0: region.y0, y1: region.y1,
      area: Math.max(1, ext[0]) * Math.max(1, ext[1])
    }
  }
  // The contacts as they were found, before joints replace them
  const found = members.map((m) => m.supports.slice())
  /** The contacts of x on y, where y does not rest on x as well */
  const restsOn = (x: number, y: number): Support[] => (found[y].some((s) => s.by === x) ? [] : found[x].filter((s) => s.by === y))
  // the joint regions of each part, to the part it is joined to (a pair whose joints hold)
  const jointsOf: { to: number; region: StaticBox }[][] = members.map(() => [])
  // an end that meets a part too thin to hold an end by contact (a 6 mm sheet between a rail's end and a post, screwed
  // through both): with a joint of the pair it rests there for who carries whom (carriesEnd), as on a thicker part
  const thinEnds: Support[][] = members.map(() => [])
  for (const { a, b, region, why } of pairs.values()) {
    jointsOf[a].push({ to: b, region }); jointsOf[b].push({ to: a, region })
    for (const [x, y] of [[a, b], [b, a]]) {
      const m = members[x], s = members[y]
      if (m.vertical || s.face.thickness >= MIN_END_SUPPORT_THICKNESS_MM || found[x].some((f) => f.by === y) || found[y].some((f) => f.by === x)) continue
      const end = endContact(m.box, s.box, s.vertical, endsOf(m))
      if (!end || (isAir(end.gap) && !why)) continue
      thinEnds[x].push({ kind: 'end', by: y, rect: end.rect, area: end.area, y0: Math.max(m.box.y0, s.box.y0), y1: Math.min(m.box.y1, s.box.y1) })
    }
  }
  /**
   * What stands, how far each part is from it, and who carries whom by more than that distance, for the bodies `body`
   * (services/static-bodies): every part alone, or the parts of one section as one body.
   */
  const judge = (body: Bodies<Member, Support>, held = true) => {
    // Standing boards: on the floor, or steadily on standing boards by their contacts. A
    // standing panel whose centre is not over its contacts (a side panel on a rail at its
    // front edge) stands, but not steadily: its joints with steady standing boards carry it
    const standing = new Uint8Array(n), steady = new Uint8Array(n)
    for (const m of members) if (m.supports.some((s) => s.kind === 'floor' || s.by === WALL)) { standing[m.index] = 1; steady[m.index] = 1 }
    // in rounds: a board sees only what stood after the previous round, never a neighbour that happened to come
    // earlier in the file within the same round
    for (let changed = true; changed;) {
      changed = false
      const now: { i: number; steady: boolean }[] = []
      for (const m of members) {
        if (standing[m.index]) continue
        const on = body.supports(m.index).filter((s) => s.by >= 0 && standing[s.by])
        if (!on.length || !standsOn(body.as(m.index), on)) continue
        now.push({ i: m.index, steady: steadyInPlane(body.as(m.index), on) })
      }
      for (const x of now) { standing[x.i] = 1; steady[x.i] = x.steady ? 1 : 0; changed = true }
    }
    // Distance from the standing boards: a joint is one step, resting steadily on boards none
    // (0-1 BFS). A board that would tip on its contacts (a drawer bottom touching a rail with
    // its front edge) gets its place from its joints; the contacts still push.
    const steps: { to: number; w: number }[][] = members.map(() => [])
    for (const m of members) {
      const resting = body.supports(m.index).filter((s) => s.by >= 0)
      if (resting.length && standsOn(body.as(m.index), resting)) for (const s of resting) steps[s.by].push({ to: m.index, w: 0 })
    }
    // a part that carries nothing gives no other part its place (decision 0220); the parts of one body are equally far
    for (const { a, b } of pairs.values()) {
      const w = body.same(a, b) ? 0 : 1
      if (!members[a].raw.carriesNothing) steps[a].push({ to: b, w })
      if (!members[b].raw.carriesNothing) steps[b].push({ to: a, w })
    }
    /** The distances from the standing boards over `steps`, leaving out the boards `skip` */
    const walk = (skip?: Set<number>): number[] => {
      const d = members.map((m) => (standing[m.index] && !skip?.has(m.index) ? 0 : Infinity))
      const deque: number[] = members.filter((m) => d[m.index] === 0).map((m) => m.index)
      for (let head = 0; head < deque.length; head++) {
        const i = deque[head]
        for (const { to, w } of steps[i]) {
          if (!skip?.has(to) && d[i] + w < d[to]) { d[to] = d[i] + w; deque.push(to) }
        }
      }
      return d
    }
    const dist = walk()
    // a part held at its side by a part that would tip alone, while it stands steadily on what is under it without that
    // part: it carries the other, not the other it (decision 0310)
    const carriesBeside = (x: number, y: number): boolean => {
      if (!standing[x] || !standing[y] || !steady[x] || steady[y]) return false
      const at = found[x].filter((s) => s.by === y)
      if (!at.length || at.some((s) => s.kind !== 'end') || found[y].some((s) => s.by === x)) return false
      const on = body.supports(x).filter((s) => s.by >= 0 && !body.same(s.by, y) && standing[s.by])
      return on.length > 0 && standsOn(body.as(x), on) && steadyInPlane(body.as(x), on)
    }
    // A part that counts as farther from what stands than the part lying on it still carries that part, where that part
    // does not stand without it and it has a way of its own to what stands (decision 0312, S41): a block screwed to a post
    // carries the rail that lies on it and is screwed to it, and does not hang on the rail. A way of its own goes through
    // its joints, not through a part that rests on it and needs it to stand (`needing`). A part held only by what rests
    // on it (a batten screwed under a top, a post with air under its foot) has no such way and hangs, as before; so does a
    // part under one that stands without it, and two parts that meet end to side at one level are decided by their distance
    const needing: number[][] = members.map(() => [])
    for (const x of members) {
      const resting = body.supports(x.index).filter((s) => s.by >= 0)
      if (!resting.length || !standsOn(body.as(x.index), resting)) continue
      for (const y of new Set(found[x.index].filter((s) => s.by >= 0).map((s) => s.by))) {
        const rest = resting.filter((s) => !body.same(s.by, y))
        if (restsOn(x.index, y).length && !(rest.length > 0 && standsOn(body.as(x.index), rest))) needing[y].push(...body.parts(x.index))
      }
    }
    // the walks with parts left out, once each (the same parts left out give the same distances)
    const walks = new Map<string, number[]>()
    const walkWithout = (skip: number[]): number[] => {
      const key = [...new Set(skip)].sort((p, q) => p - q).join(',')
      let d = walks.get(key)
      if (!d) { d = walk(new Set(skip)); walks.set(key, d) }
      return d
    }
    /** The parts outside y's body that rest on it, from above or with an end (found, or a joined end on a thin part) */
    const tops = new Map<number, number[]>()
    const onTop = (y: number): number[] => {
      let t = tops.get(y)
      if (!t) {
        t = members.flatMap((p) => !body.same(p.index, y)
          && (found[p.index].some((s) => s.by >= 0 && body.same(s.by, y)) || thinEnds[p.index].some((s) => body.same(s.by, y))) ? [p.index] : [])
        tops.set(y, t)
      }
      return t
    }
    /**
     * y has a way of its own to what stands that goes neither through x nor through a part resting on y that needs it
     * (decision 0312); `strict`: nor through any part resting on y (decision 0404: a part does not stand by hanging on what
     * lies on it)
     */
    const wayOwn = (y: number, x: number, strict = false): boolean =>
      Number.isFinite(walkWithout([...body.parts(x), ...body.parts(y).flatMap((k) => needing[k]), ...(strict ? onTop(y) : [])])[y])
    /**
     * y is held without x: by what it rests on and the parts it is joined to, other than x and the parts resting on y, each
     * of which has a way to what stands that goes through none of these; steadily (it stands on them), or along its length
     * (heldAlong). A rail screwed between two posts is held without the batten whose end meets its side; a batten held at
     * one corner only is not, so it carries no end at its other corner (decision 0404)
     */
    const heldWithout = (y: number, x: number): boolean => {
      const out = new Set([...body.parts(x), ...onTop(y)])
      const free = walkWithout([...body.parts(y), ...out])
      const holds = (p: number): boolean => p < 0 || (!out.has(p) && !body.same(p, y) && Number.isFinite(free[p]))
      const on = body.supports(y).filter((s) => holds(s.by))
      if (on.some((s) => s.by < 0)) return true
      const me = body.as(y)
      if (on.length && standsOn(me, on)) return true
      const joined = body.parts(y).flatMap((k) => jointsOf[k]).filter((j) => !body.same(j.to, y) && holds(j.to)).map((j) => jointSupport(j.to, j.region))
      return joined.length > 0 && heldAlong(me, [...on, ...joined])
    }
    // A part that counts as farther from what stands than the part lying on it carries that part where it has a way of its
    // own to what stands, and either that part does not stand without it (decision 0312) or it is held without that part
    // (decision 0404): a post standing on a block screwed to a rail carries the board that lies on it and is screwed down
    // into it, though the board also lies on rails and counts as nearer
    const carriesAbove = (x: number, y: number): boolean => {
      const at = restsOn(x, y)
      if (!at.length || at.some((s) => s.kind !== 'below') || !(dist[y] > dist[x])) return false
      return needing[y].includes(x) ? wayOwn(y, x) : held && wayOwn(y, x, true) && heldWithout(y, x)
    }
    /** What x rests on as its body: its contacts as found, and its joined ends on parts too thin to hold an end alone */
    const restsWith = (x: number): Support[] => [
      ...body.supports(x).filter((s) => s.by >= 0),
      ...body.parts(x).flatMap((k) => thinEnds[k]).filter((s) => !body.same(s.by, x))
    ]
    // A part whose end rests on a part it is joined to, and that does not stand without it, is carried there where that part
    // has a way of its own to what stands and is held without it (decision 0404): the end of a batten screwed to the side
    // of a rail between two posts, the end of a rail screwed through a sheet into a post. The nearer one does not decide
    // it. Two battens that meet at a corner, the one held at its other corner only, are still decided by their distance:
    // the one held at one corner is not held without the other, and does not carry its end
    const carriesEnd = (x: number, y: number): boolean => {
      if (!held) return false
      const resting = restsWith(x)
      const at = resting.filter((s) => body.same(s.by, y))
      if (!at.length || at.some((s) => s.kind !== 'end') || found[y].some((s) => body.same(s.by, x))) return false
      const me = body.as(x)
      if (!standsOn(me, resting)) return false
      const rest = resting.filter((s) => !body.same(s.by, y))
      if (rest.length && standsOn(me, rest)) return false
      return wayOwn(y, x, true) && heldWithout(y, x)
    }
    return { standing, steady, dist, needing, carriesBeside, carriesAbove, carriesEnd }
  }
  // The parts of one section stand and are held as one body (decision 0316): on the contacts of all of them, in the box
  // around them. Two battens glued along their length, one held at one end and the other at the other end, stand
  // together, though neither stands alone, and carry what lies on them. Standing together only adds: a part that carries
  // a part of a section resting on it when each is judged alone (`alone`) still carries it, though the section as a whole
  // is nearer to what stands (a seat block under the lower of two battens, the upper of which lies on posts)
  const { standing, steady, dist, needing, carriesBeside, carriesAbove, carriesEnd } = judge(bodiesOf<Support, Member>(members, sections))
  // each part alone adds only what decision 0312 gives: held without a part (decision 0404) is asked of the body, as a part
  // of a section is held along its length by the other parts of it, which need not be held themselves
  const alone = sections.length ? judge(bodiesOf<Support, Member>(members, []), false) : null
  /** y carries x, which rests on it from above or with its end (decisions 0312, 0404), judged as bodies or each part alone */
  const carriesResting = (x: number, y: number): boolean =>
    carriesAbove(x, y) || carriesEnd(x, y) || !!alone?.carriesAbove(x, y) || !!alone?.carriesEnd(x, y)
  for (const { a, b, region, gap, why } of pairs.values()) {
    // the contact of the pair, if any: who rests on whom
    const aOnB = members[a].supports.some((s) => s.by === b), bOnA = members[b].supports.some((s) => s.by === a)
    members[a].supports = members[a].supports.filter((s) => s.by !== b)
    members[b].supports = members[b].supports.filter((s) => s.by !== a)
    let carrier = -1, held = -1
    if (carriesBeside(a, b)) { carrier = a; held = b }
    else if (carriesBeside(b, a)) { carrier = b; held = a }
    else if (carriesResting(a, b)) { carrier = b; held = a }
    else if (carriesResting(b, a)) { carrier = a; held = b }
    else if (aOnB && (dist[b] <= dist[a] || (alone && alone.dist[b] <= alone.dist[a]))) { carrier = b; held = a }
    else if (bOnA && (dist[a] <= dist[b] || (alone && alone.dist[a] <= alone.dist[b]))) { carrier = a; held = b }
    else if (standing[a] && standing[b] && steady[a] !== steady[b]) [carrier, held] = steady[a] ? [a, b] : [b, a]
    else if (dist[a] !== dist[b] && !(standing[a] && standing[b])) {
      ;[carrier, held] = dist[a] < dist[b] ? [a, b] : [b, a]
    }
    if (carrier < 0 || members[carrier].raw.carriesNothing || members[held].supports.some((s) => s.kind === 'floor' || s.by === WALL)) continue
    // a joint across an explained gap (glue bed, drawer runner) carries; its width is shown.
    // It acts on the held board's own face, not in the middle of the air (the solver looks
    // for supports at the board)
    const at = why ? onFace(region, members[held].box, members[carrier].box) : region
    // where the carrier is a part that lay on the held one, the held one hangs on what lies on it; a carrier that rests on
    // the held one and does not stand without it is no support of the held one's own (decision 0315)
    const lyingOn = found[carrier].some((s) => s.by === held && s.kind === 'below'), needsIt = needing[held].includes(carrier)
    members[held].supports.push({ ...jointSupport(carrier, at), ...(why ? { gap, because: why } : {}), ...(lyingOn ? { lyingOn: true as const } : {}), ...(needsIt ? { needsIt: true as const } : {}) })
  }
}

/**
 * The supports `on` hold board m steadily under its own weight: its centre lies within
 * their extent (both ways for a lying board, along its plane for a rail on edge), which
 * is not one narrow point. A standing panel stands on any support (it is not checked for
 * tipping in its plane, the carcass holds it: see steadyInPlane).
 */
function standsOn(m: Member, on: Support[]): boolean {
  if (m.vertical) return true
  return steadyInPlane(m, on)
}

/** Board m's centre lies over the supports `on` (both ways when lying, along its plane when standing). */
function steadyInPlane(m: Member, on: Support[]): boolean {
  const axes: HAxis[] = m.lying ? ['x', 'z'] : [m.face.thicknessAxis === 'width' ? 'z' : 'x']
  return holdsAt(m, on, [{ rect: footprint(m.box), F: 1 }], axes)
}

/**
 * The supports `on` hold part m along its length: its centre lies within their extent along its longer level side (a
 * lying part as wide as it is long: along either side). A cleat screwed to a panel along one edge is held along its
 * length; a batten with a post under one end is not.
 */
function heldAlong(m: Member, on: Support[]): boolean {
  const load = [{ rect: footprint(m.box), F: 1 }]
  if (!m.lying) return holdsAt(m, on, load, [m.face.thicknessAxis === 'width' ? 'z' : 'x'])
  const dx = m.box.x1 - m.box.x0, dz = m.box.z1 - m.box.z0
  if (Math.abs(dx - dz) <= MIN_OVERLAP_MM) return holdsAt(m, on, load, ['x']) || holdsAt(m, on, load, ['z'])
  return holdsAt(m, on, load, [dx > dz ? 'x' : 'z'])
}

/**
 * The parts that hang on what lies on them although they have a support of their own (Member.onItsLoad, decision 0315): a
 * part that is no upright part, held by its joint to a part lying on it (Support.lyingOn) and by supports of its own that
 * do not hold it along its length. Whether such a part carries the part on it or hangs on it follows from how stiff both
 * are, which is not computed: it is not known. A part with no support of its own hangs (a batten screwed under a top), and
 * one its own supports hold along its length is held by them. A support of its own is neither a part that lies on it nor
 * one that rests on it and does not stand without it (Support.needsIt). A section is judged as the one body it stands as
 * (decision 0316): on the supports of all its parts, in the box around them, and all its parts are not known together.
 * Read once the sections are bound (bindSections).
 */
function heldByItsLoad(members: Member[]): void {
  for (const m of members) {
    if (m.inSection !== undefined || m.vertical) continue
    const on = m.supports.filter((s) => s.lyingOn), own = m.supports.filter((s) => !s.lyingOn && !s.needsIt)
    if (!on.length || !own.length || heldAlong(m.section ? { ...m, box: m.section.shape.box } : m, own)) continue
    const ids = (list: Support[]): number[] => [...new Set(list.map((s) => s.by))].sort((p, q) => p - q)
    for (const i of m.section?.parts ?? [m.index]) members[i].onItsLoad = { on: ids(on), own: ids(own) }
  }
}

/**
 * Whether the joints of a pair (`pair`, which hold) hold standing board m sideways, against buckling out of its plane,
 * along its thickness (decision 0165):
 *  - a board in m's own plane does not: two panels glued edge to edge buckle together (their thickness lies along the
 *    same world axis and their thicknesses overlap);
 *  - where the two meet across m's thickness (a batten on its face, a shelf's end against it), holding it sideways means
 *    holding a pull across the seam: fasteners, glue or a form joint do; a groove alone does not hold its host, the part
 *    let into it comes out of it (a shelf in a side's dado braces the side only with its screws);
 *  - where they meet across another axis (a top on m's edge, m let into a groove), the sideways force runs along the seam,
 *    in shear, which every joint that holds takes, a groove by its flanks.
 */
function bracesAcross(m: Member, other: Member, pair: PairJoints): boolean {
  if (m.lying) return false
  const t = WORLD_AXIS[m.face.thicknessAxis]
  if (!other.lying && other.face.thicknessAxis === m.face.thicknessAxis && t !== 'y') {
    const k = t as HAxis
    const shared = overlap(lo(m.box, k), hi(m.box, k), lo(other.box, k), hi(other.box, k))
    if (shared >= 0.5 * Math.min(m.face.thickness, other.face.thickness)) return false
  }
  return meetingAxis(m.box, other.box) !== t || pair.pullsAcross
}

/**
 * The axis across which two boxes meet: of the axes along which neither lies within the other (they touch or reach into
 * each other there), the one with the least overlap; where every axis has one inside the other (parts drawn into each
 * other), the least overlap. A shelf's end in a side's groove meets it across x, a top on a side's edge across y.
 */
function meetingAxis(a: StaticBox, b: StaticBox): 'x' | 'y' | 'z' {
  const axes = (['x', 'y', 'z'] as const).map((k) => {
    const a0 = a[`${k}0`], a1 = a[`${k}1`], b0 = b[`${k}0`], b1 = b[`${k}1`]
    const within = (a0 >= b0 - GAP_EPS_MM && a1 <= b1 + GAP_EPS_MM) || (b0 >= a0 - GAP_EPS_MM && b1 <= a1 + GAP_EPS_MM)
    return { k, within, o: overlap(a0, a1, b0, b1) }
  })
  const partial = axes.filter((x) => !x.within)
  return (partial.length ? partial : axes).reduce((p, q) => (q.o < p.o ? q : p)).k
}

/**
 * The longest unbraced stretch of a standing panel's height: between its ends (taken as
 * pinned, as before) and the joints along it that hold it sideways (a cladding nailed
 * to posts or battens; bracesAcross).
 */
function bucklingGap(m: Member): [number, number] {
  const { y0, y1 } = m.box
  const held = m.braces.map((r) => [Math.max(y0, r.y0), Math.min(y1, r.y1)] as [number, number]).filter(([p, q]) => q >= p)
  const spans: [number, number][] = [[y0, y0] as [number, number], ...held, [y1, y1] as [number, number]].sort((p, q) => p[0] - q[0])
  let best: [number, number] = [y0, y0]
  let reach = y0
  for (const [p, q] of spans) {
    if (p - reach > best[1] - best[0]) best = [reach, p]
    reach = Math.max(reach, q)
  }
  return best
}

/** A standing part whose top nothing holds sideways (freeTopOf): from `hold` (world y) up it is free; `back` mm run from that hold down to the next one, 0 where there is none */
export interface FreeTop { hold: number; back: number }

/**
 * Whether nothing holds the top of a standing part sideways (decision 0471), and from where up it is free; undefined where
 * its top is held. `parts`: the part, or all parts of its section, which stand and sway as one.
 *
 * What holds it at a height is a wall fixing there, or a part it touches or is joined to there that is held itself without
 * it: that part, with those parts taken away, still hangs together with something on the floor or a wall. A top on four legs
 * holds each of them (it stands on the other three); a board on one post holds nothing, it falls with it. A part resting on
 * its top holds it as one screwed to it does, as the calculation took every end as held before. Whether the whole frame
 * sways is another question, which the app does not answer for any part (utils/staticLevels NOT_CHECKED_OF_PIECE).
 */
function freeTopOf(parts: Member[], members: Member[], links: Map<number, { by: number; y0: number; y1: number }[]>): FreeTop | undefined {
  const own = new Set(parts.map((m) => m.index))
  const y0 = Math.min(...parts.map((m) => m.box.y0)), y1 = Math.max(...parts.map((m) => m.box.y1))
  const held = new Map<number, boolean>()
  /** Whether part i is held without `parts`: it hangs together with something on the floor or a wall */
  const stands = (i: number): boolean => {
    const known = held.get(i)
    if (known !== undefined) return known
    const seen = new Set<number>([i]), walk = [i]
    for (const k of walk) for (const l of links.get(k) ?? []) if (!own.has(l.by) && !seen.has(l.by)) { seen.add(l.by); walk.push(l.by) }
    const yes = walk.some((k) => members[k].supports.some((s) => s.by < 0) || (members[k].raw.wallFixings?.length ?? 0) > 0)
    for (const k of walk) held.set(k, yes)
    return yes
  }
  const holds: [number, number][] = []
  for (const m of parts) {
    for (const l of links.get(m.index) ?? []) if (!own.has(l.by) && stands(l.by)) holds.push([Math.max(y0, l.y0), Math.min(y1, l.y1)])
    for (const f of m.raw.wallFixings ?? []) { const y = Math.min(y1, m.box.y0 + (f.heightMm ?? m.box.y1 - m.box.y0)); holds.push([y, y]) }
    if (m.supports.some((s) => s.kind === 'floor')) holds.push([y0, y0])
  }
  // nothing holds it anywhere: no question of its top (it has no support, or hangs on what lies on it)
  if (!holds.length) return undefined
  holds.sort((p, q) => q[1] - p[1])
  const hold = holds[0][1]
  if (y1 - hold <= CONTACT_MM) return undefined
  // the hold reaches down as far as holds follow each other without a stretch between them
  let foot = holds[0][0]
  for (const [p, q] of holds) if (q >= foot - CONTACT_MM) foot = Math.min(foot, p)
  const next = holds.filter(([, q]) => q < foot - CONTACT_MM).map(([, q]) => q)
  return { hold, back: next.length ? foot - Math.max(...next) : 0 }
}

/** The free tops of all standing parts (Member.freeTop), a section's on the part it is computed with */
function findFreeTops(members: Member[], groups: number[][], linkedBy: (Support[])[]): void {
  const links = new Map<number, { by: number; y0: number; y1: number }[]>()
  const link = (a: number, b: number, y0: number, y1: number): void => {
    // a part that carries nothing holds nothing (decision 0410)
    if (members[a].raw.carriesNothing || members[b].raw.carriesNothing) return
    links.set(a, [...(links.get(a) ?? []), { by: b, y0, y1 }])
    links.set(b, [...(links.get(b) ?? []), { by: a, y0, y1 }])
  }
  for (const m of members) {
    for (const s of linkedBy[m.index]) if (s.by >= 0) link(m.index, s.by, s.kind === 'below' ? m.box.y0 : s.y0, s.kind === 'below' ? m.box.y0 : s.y1)
    for (const t of m.ties) if (t.by > m.index) link(m.index, t.by, t.y0, t.y1)
  }
  const inGroup = new Set(groups.flat())
  for (const parts of [...groups.map((g) => g.map((i) => members[i])), ...members.filter((m) => !inGroup.has(m.index)).map((m) => [m])]) {
    if (parts[0].lying || parts[0].body || parts[0].raw.carriesNothing) continue
    const free = freeTopOf(parts, members, links)
    if (free) parts[0].freeTop = free
  }
}

/**
 * Load givers before receivers: a board is processed once every board resting on it is.
 * A cycle in the support graph (two boards each holding the other, e.g. overlapping parts)
 * is broken by taking the remaining board with the highest top first (then the lower
 * index); loads it would still receive from the cycle are dropped.
 */
function processingOrder(members: Member[], desc = false): number[] {
  const n = members.length
  const receivers = members.map((m) => [...new Set(m.supports.filter((s) => s.by >= 0).map((s) => s.by))])
  const pending = new Array<number>(n).fill(0)
  for (const r of receivers) for (const j of r) pending[j]++
  const done = new Array<boolean>(n).fill(false)
  const order: number[] = []
  const pick = (ready: boolean): number => {
    let best = -1
    for (let i = 0; i < n; i++) {
      if (done[i] || (ready && pending[i] > 0)) continue
      // a tie is broken by the board's id, never by its place in the file: the same model gives the
      // same numbers whatever order its boards were drawn in
      if (best < 0 || members[i].box.y1 > members[best].box.y1 ||
        (members[i].box.y1 === members[best].box.y1 && (desc ? members[i].raw.id > members[best].raw.id : members[i].raw.id < members[best].raw.id))) best = i
    }
    return best
  }
  while (order.length < n) {
    let next = pick(true)
    if (next < 0) next = pick(false)
    done[next] = true
    order.push(next)
    for (const j of receivers[next]) pending[j]--
  }
  return order
}

interface OwnLoads {
  /** Own weight, N (spread by the FE model over the area it has, so its total is this also for a box) */
  selfN: number
  payloadN: number
  payloadKg: number
  placed: { rect: Rect; F: number }[]
  placedKg: number
}

/** Own weight, payload and placed loads of a member. */
function ownLoads(m: Member, payloadKg: number): OwnLoads {
  const raw = m.raw
  const map = m.lying ? faceToWorld(raw) : null
  // the weight shown in the properties card (cutouts taken off, a round hole as a circle), its own weight if set
  const selfN = boardWeightKg(raw, m.material) * GRAVITY
  const coveredTop = m.covers.reduce((s, r) => s + rectArea(r), 0) >= COVERED_TOP * rectArea(footprint(m.box))
  const own = typeof raw.loadKg === 'number' && raw.loadKg >= 0 ? raw.loadKg : m.lying && !coveredTop && takesPayload(raw, m.material) ? payloadKg : 0
  const placed = map ? (raw.loads ?? []).flatMap((l: PlacedLoad) => {
    const r = clip(faceRect(map, l.x, l.z, l.w, l.d), m.box)
    return r && l.kg > 0 ? [{ rect: r, F: l.kg * GRAVITY }] : []
  }) : []
  return {
    selfN,
    payloadN: own * GRAVITY,
    payloadKg: own,
    placed,
    placedKg: placed.reduce((s, p) => s + p.F, 0) / GRAVITY
  }
}

/** The centre of the downward loads lies within the extent of the supports, which is no narrow point. */
function holdsAt(m: Member, supports: Support[], loads: { rect: Rect; F: number }[], axes: readonly HAxis[]): boolean {
  return whyNotHeld(m, supports, loads, axes) === null
}

/**
 * Why the supports do not hold board m (BoardStatic.unsupported): none at all ('nothing'), the centre of its downward load
 * beside them ('offCentre'), or they cover less than MIN_SUPPORT_BASE of its length ('narrow'); null when they hold it.
 */
function whyNotHeld(m: Member, supports: Support[], loads: { rect: Rect; F: number }[], axes: readonly HAxis[]): Exclude<UnsupportedWhy, 'noState'> | null {
  if (supports.length === 0) return 'nothing'
  const down = loads.filter((l) => l.F > 0)
  const total = down.reduce((s, l) => s + l.F, 0)
  if (total <= 0) return null
  const rects = supports.flatMap((s) => s.pins ? s.pins.map((p) => ({ x0: p.x, x1: p.x, z0: p.z, z1: p.z })) : [s.rect])
  for (const a of axes) {
    const c = down.reduce((s, l) => s + l.F * (lo(l.rect, a) + hi(l.rect, a)) / 2, 0) / total
    const s0 = Math.min(...rects.map((r) => lo(r, a)))
    const s1 = Math.max(...rects.map((r) => hi(r, a)))
    const length = hi(m.box, a) - lo(m.box, a)
    if (c < s0 - MIN_OVERLAP_MM || c > s1 + MIN_OVERLAP_MM) return 'offCentre'
    if (s1 - s0 < MIN_SUPPORT_BASE * length) return 'narrow'
  }
  return null
}

interface Transfer { toId: string; load: Omit<EnteringLoad, 'from'>; runner?: true }

interface Outcome {
  result: BoardStatic | null
  transfers: Transfer[]
  /** FE solution of a lying board, for the layers resting on it */
  fe?: FeOutcome
  /**
   * What its own solution hands to the floor and to a wall (N), where the solution gives every force it hands on (a
   * finite-element solution, a part that is not bent): the load balance takes these, and what the part carries beyond all it
   * hands on is lost, never sent to the floor unseen (balanceShare). Missing: the rest goes where the part stands.
   */
  downN?: { floorN: number; wallN: number }
  /** What its solution assumes and does not check, per part it concerns (a part that does not bend: rigidShare) */
  assumed?: [string, StaticUnsure][]
  /** Its joints hold it by a couple (heldByCouple, oneJointCouple; decision 0405) */
  couple?: true
}

function centreTop(box: StaticBox): { x: number; y: number; z: number } {
  return { x: (box.x0 + box.x1) / 2, y: box.y1, z: (box.z0 + box.z1) / 2 }
}

/** A result's deflection limits (BoardStatic.deflectionLimit, deflectionCritical, deflectionCase, deflectionFrom) */
function deflectionFields(m: Member, members: Member[]): Pick<BoardStatic, 'deflectionLimit' | 'deflectionCritical' | 'deflectionCase' | 'deflectionFrom'> {
  const d = deflectionLimits(m, members)
  return { deflectionLimit: d.limits.warning, deflectionCritical: d.limits.critical, deflectionCase: d.case, deflectionFrom: d.from }
}

function baseResult(m: Member, status: StaticStatus, totalLoadN: number, own: OwnLoads, members: Member[]): BoardStatic {
  const box = m.box
  const axes: StaticField['axes'] = m.lying ? ['x', 'z'] : m.face.thicknessAxis === 'depth' ? ['x', 'y'] : ['z', 'y']
  return {
    boardId: m.raw.id,
    kind: m.vertical ? 'vertical' : 'horizontal',
    model: 'none',
    status,
    material: m.material ?? null,
    gammaM: m.material ? GAMMA_M[m.material.category] : 1,
    box,
    totalLoadN,
    payloadKg: own.payloadKg,
    ownKg: own.selfN / GRAVITY,
    ...deflectionFields(m, members),
    placedKg: own.placedKg,
    field: restingField(box, axes),
    uMax: 0,
    governing: 'stress',
    maxAt: centreTop(box),
    maxLocal: { a: 0, b: 0 },
    sagMax: 0,
    sagAt: centreTop(box),
    spanMm: 0,
    cantilever: false,
    deflectionMm: 0,
    allowableDeflectionMm: 0,
    thicknessMm: m.face.thickness,
    minThicknessMm: null,
    reactions: []
  }
}

/** A world point of field node n: on the top face of a lying board, mid-thickness of a standing one. */
function nodePoint(m: Member, f: StaticField, n: number): { x: number; y: number; z: number } {
  const na = f.a.length
  const pa = f.a[n % na], pb = f.b[Math.floor(n / na)]
  if (f.axes[1] === 'z') return { x: pa, y: m.box.y1, z: pb }
  const mid = (a: number, b: number): number => (a + b) / 2
  return f.axes[0] === 'x' ? { x: pa, y: pb, z: mid(m.box.z0, m.box.z1) } : { x: mid(m.box.x0, m.box.x1), y: pb, z: pa }
}

function fieldLocal(m: Member, f: StaticField, n: number): { a: number; b: number } {
  const na = f.a.length
  const start = (k: WorldAxis): number => (k === 'x' ? m.box.x0 : k === 'y' ? m.box.y0 : m.box.z0)
  return { a: f.a[n % na] - start(f.axes[0]), b: f.b[Math.floor(n / na)] - start(f.axes[1]) }
}

/**
 * The reactions of a board that had to be held both ways (a fastened panel base, joints
 * that had to pull, see static-fe JointMode): the pull is taken by the joint or the
 * carcass, whose give is not modelled, so only the contacts that push hand anything
 * down, together carrying the board's load. Otherwise every supporter, being taken as
 * rigid, would pass push/pull pairs on through the frame.
 */
function pushingOnly(reactions: FeOutcome['reactions'], totalN: number): FeOutcome['reactions'] {
  const net = new Map<number, { pos: number; sum: number }>()
  for (const r of reactions) {
    const g = net.get(r.support) ?? { pos: 0, sum: 0 }
    g.sum += r.F
    if (r.F > 0) g.pos += r.F
    net.set(r.support, g)
  }
  const pushing = [...net.values()].reduce((s, g) => s + Math.max(0, g.sum), 0)
  if (pushing <= 0) return []
  return reactions.flatMap((r) => {
    const g = net.get(r.support)!
    if (r.F <= 0 || g.sum <= 0) return []
    return [{ ...r, F: r.F * (g.sum / g.pos) * (totalN / pushing) }]
  })
}

/** The limits a result was rated with (BoardStatic.deflectionLimit, deflectionCritical) */
const limitsOf = (r: Pick<BoardStatic, 'deflectionLimit' | 'deflectionCritical'>): DeflectionLimits => ({ warning: r.deflectionLimit, critical: r.deflectionCritical })

/**
 * The deflection limits of a board (decision 0163): what the part names (Board.deflectionLimit: a case of
 * static-calc DEFLECTION_CASES, or its own span divisor); else stone's (STONE_DEFLECTION_LIMITS) for a stone part, a board a
 * stone layer bends with, and a board a stone part rests on or hangs on, and span/300 and span/200 for the rest. A part
 * that is stone or carries it keeps at least stone's limit, whatever it names: stone cracks before its carrier looks bent.
 */
function deflectionLimits(m: Member, members: Member[]): { limits: DeflectionLimits; case: DeflectionCase | 'own'; from: 'default' | 'stone' | 'part' } {
  // a section (decision 0305) is held to the strictest limit of its parts
  if (m.section) return m.section.parts.map((i) => deflectionLimits({ ...members[i], section: undefined }, members)).reduce((p, q) => (q.limits.warning > p.limits.warning ? q : p))
  const stone = (k: Member | undefined): boolean => k?.material?.category === 'stone'
  // what passes the limit on is a stone top, not an appliance of ceramic (decision 0308)
  const top = (k: Member | undefined): boolean => !!k && stoneTop(k)
  const byId = (id: string): Member | undefined => members.find((x) => x.raw.id === id)
  const carriesStone = stone(m) || m.underStone === true || m.layers.some((l) => top(members[l.index])) || m.received.some((l) => top(byId(l.from)))
  const named = m.raw.deflectionLimit
  if (isDeflectionLimit(named)) {
    const limits = deflectionLimitsOf(named)
    if (!carriesStone || limits.warning >= STONE_DEFLECTION_LIMITS.warning) return { limits, case: typeof named === 'number' ? 'own' : named, from: 'part' }
  }
  return carriesStone ? { limits: STONE_DEFLECTION_LIMITS, case: 'stone', from: 'stone' } : { limits: DEFLECTION_LIMITS, case: 'general', from: 'default' }
}

/** A couple in one joint counts from this share of all the board carries (below: a row of screws twisting a little) */
const COUPLE_SHARE = 0.1

/**
 * Whether a board's joints hold it by a couple (decision 0405), whatever mode held it in its solution (static-fe
 * JointMode): clamped, as decision 0027 has it; or, its base not held by the carcass assumption, it hands everything to
 * one part, by joints, which both press and pull there (each at least a tenth of all it carries), and they do not hold
 * the centre of its load (whyNotHeld): without that couple it would turn about the joint. A part lying on one support
 * and screwed down into it, the rest overhanging, is such a part, also where the couple sits inside that one support's
 * width. A lever over two supports (the far one pulls, the near one presses) is none: its pull is shown, as decision
 * 0027 has it; nor is a beam on two supports whose joints also clamp it a little.
 */
function heldByCouple(m: Member, fe: FeOutcome, totalN: number, loads: { rect: Rect; F: number }[], axes: readonly HAxis[]): boolean {
  if (fe.jointMode === 'clamped') return true
  if (fe.fastened || fe.jointMode === 'contact') return false
  const used = [...new Set(fe.reactions.filter((r) => Math.abs(r.F) > UNHELD_N).map((r) => r.support))].map((i) => m.supports[i])
  if (!used.length || used.some((s) => s.kind !== 'joint' || s.by < 0 || s.by !== used[0].by)) return false
  const least = Math.max(PULL_SHOWN_KG * GRAVITY, COUPLE_SHARE * totalN)
  const push = fe.reactions.reduce((sum, r) => sum + Math.max(0, r.F), 0), pull = fe.reactions.reduce((sum, r) => sum - Math.min(0, r.F), 0)
  return push >= least && pull >= least && whyNotHeld(m, used, loads, axes) !== null
}

/**
 * BoardStatic and the loads handed down from a finite-element solution. `couple`: its joints hold it by a couple
 * (heldByCouple, decision 0405). `across`: a post read in the plane across its own (standingPlanes), where its own
 * thickness is its width in that plane (decision 0432)
 */
function fromFe(m: Member, fe: FeOutcome, base: BoardStatic, members: Member[], couple = false, across = false): Outcome {
  const gammaM = base.gammaM
  const f = fe.field
  let sagMax = 0
  for (let n = 0; n < f.sag.length; n++) sagMax = Math.max(sagMax, f.sag[n])
  const t = m.face.thickness
  const transfers: Transfer[] = []
  const reactions: StaticReaction[] = []
  // what its joints hold, push and pull, goes to the boards they join it to: the lever law, with the pull in the
  // screws on the other side (a screwed overhang). Only a base held by the carcass assumption (fe.fastened, a
  // standing panel that would tip on its contacts alone) hands down what pushes: that pull goes into a carcass the
  // model does not have, and the board says so ('kippen')
  const pull = new Map<string | null, number>()
  // held by a couple (decision 0405): the pull half of it is what its fasteners hold, also where the pushing half sits in
  // the same part; else net per board, where the joint pulls more than it pushes (a row of screws also twists a little
  // along itself)
  let wallN = 0, floorN = 0
  for (const r of fe.fastened ? pushingOnly(fe.reactions, base.totalLoadN) : fe.reactions) {
    const s = m.supports[r.support]
    const to = s.by >= 0 ? members[s.by].raw.id : null
    const point = { x: (r.rect.x0 + r.rect.x1) / 2, y: r.y, z: (r.rect.z0 + r.rect.z1) / 2 }
    reactions.push({ ...point, F: r.F, to, ...(s.by === WALL ? { wall: true as const } : {}), ...(s.runner ? { runner: true as const } : {}) })
    // with the whole region of the support: what the piece is a part of (static-fe EnteringLoad.contact, decision 0195)
    if (s.by >= 0) transfers.push({ toId: to!, load: { rect: r.rect, y: r.y, F: r.F, contact: s.rect }, ...(s.runner ? { runner: true as const } : {}) })
    if (s.by === WALL) wallN += r.F
    else if (s.by < 0) floorN += r.F
    const key = s.by === WALL ? WALL_PULL : to
    if (!couple || r.F < 0) pull.set(key, (pull.get(key) ?? 0) - r.F)
  }
  // shelf pins: the most loaded one against what one carries (the catalogue's capacity); over it the shelf falls
  const pinKg = Math.max(0, ...fe.reactions.filter((r) => m.supports[r.support].pins && r.rect.x0 === r.rect.x1 && r.rect.z0 === r.rect.z1).map((r) => r.F / GRAVITY))
  const pinLoad = m.pins && pinKg > 0 && m.pinCapacityKg !== undefined ? { kg: Math.round(pinKg * 10) / 10, capacityKg: m.pinCapacityKg } : undefined
  const pulls = [...pull].filter(([, N]) => N >= PULL_SHOWN_KG * GRAVITY)
    .sort((p, q) => byKey(p, q, (x) => x[0] ?? ''))
    .map(([to, N]) => ({ ...(to === WALL_PULL ? { to: null, wall: true as const } : { to }), kg: Math.round((N / GRAVITY) * 10) / 10 }))
  // the wall fixings that carry it: what they carry, against what they hold together when each gives its capacity
  const wallLoad = m.supports.some((s) => s.by === WALL) ? wallLoadOf(m.carry, wallN) : undefined
  const overloaded = (pinLoad && pinLoad.kg > pinLoad.capacityKg) || (wallLoad?.capacityKg !== undefined && wallLoad.kg > wallLoad.capacityKg)
  // its own weight grows with the thickness: the advice accounts for it (a stone slab, a thick panel)
  const selfShare = base.totalLoadN > 0 ? (base.ownKg * GRAVITY) / base.totalLoadN : 0
  const minThicknessMm = m.lying
    ? minBeamThickness(t, fe.uMax, gammaM, fe.deflectionMm, fe.allowableMm, selfShare)
    : minPanelThickness(t, fe.uStress, fe.uBuckling, gammaM, fe.deflectionMm, fe.allowableMm, selfShare, across && fe.column ? { ...fe.column, widthIsThickness: true } : fe.column)
  return {
    result: {
      ...base,
      model: m.lying ? 'plate' : 'plane',
      status: overloaded ? 'critical' : rateMember(fe.uMax, fe.ratio, gammaM, limitsOf(base)),
      field: f,
      uMax: fe.uMax,
      governing: fe.uBuckling > fe.uStress ? 'buckling' : 'stress',
      maxAt: nodePoint(m, f, fe.uNode),
      maxLocal: fieldLocal(m, f, fe.uNode),
      sagMax,
      sagAt: nodePoint(m, f, fe.sagNode),
      spanMm: fe.spanMm,
      cantilever: fe.cantilever,
      deflectionMm: fe.deflectionMm,
      allowableDeflectionMm: fe.allowableMm,
      minThicknessMm,
      reactions,
      ...(pulls.length ? { pulls } : {}),
      ...(pinLoad ? { pinLoad } : {}),
      ...(wallLoad ? { wallLoad } : {}),
      // it is the free top that governs its buckling (topWays says what it is with its top held)
      ...(fe.freeTopMm !== undefined ? { freeTop: { lengthMm: Math.round(fe.freeTopMm), uHeld: 0 } } : {})
    },
    transfers,
    fe,
    downN: { floorN, wallN },
    ...(couple ? { couple: true as const } : {})
  }
}

/** The key of the pull into the wall in fromFe: no board id, as a NUL is never typed into one */
const WALL_PULL = String.fromCharCode(0) + 'wall'

/** What a part's wall fixings carry (BoardStatic.wallLoad): kg, how many, and what they hold together when every one gives it */
function wallLoadOf(carry: WallFixing[], N: number): NonNullable<BoardStatic['wallLoad']> {
  const quantity = carry.reduce((s, f) => s + f.quantity, 0)
  const known = carry.length > 0 && carry.every((f) => f.capacityKg !== undefined)
  const capacityKg = known ? carry.reduce((s, f) => s + f.quantity * (f.capacityKg ?? 0), 0) : undefined
  return { kg: Math.round((N / GRAVITY) * 10) / 10, quantity, ...(capacityKg !== undefined ? { capacityKg } : {}) }
}

/**
 * A part that does not bend, in a run that reads only who hands load to whom (SimulationOptions.supportsOnly, the support
 * graph of utils/assemblySteps): its load goes to every one of its supports by contact area, so none drops out. Never for
 * the numbers of a part: those follow from statics (rigidShare, decision 0411).
 */
function rigidTransfers(m: Member, totalN: number, members: Member[]): Transfer[] {
  if (m.supports.some((s) => s.by < 0)) return []
  const area = m.supports.reduce((sum, s) => sum + s.area, 0)
  return m.supports.map((s) => ({
    toId: members[s.by].raw.id,
    load: { rect: s.rect, y: s.kind === 'end' || s.kind === 'joint' ? (s.y0 + s.y1) / 2 : m.box.y0, F: area > 0 ? (totalN * s.area) / area : totalN / m.supports.length },
    ...(s.runner ? { runner: true as const } : {})
  }))
}

/** One support point of a part that does not bend (rigidReactions): where it holds, the region its force may act in, whether it pulls too */
export interface RigidPoint { x: number; z: number; rect: Rect; pulls: boolean }

/** Forces below this share of the load are float noise of a solution (rigidReactions) */
const RIGID_EPS = 1e-9
/** More support points than this: the most each part may take is not searched; it is taken as all of the load (rigidShare) */
const RIGID_MAX_POINTS = 30

/**
 * The reactions of a part that does not bend on its support points (decision 0411): the forces that balance its load W,
 * whose centre is `c`, in force and in moment about both horizontal axes, every point that does not pull (a contact)
 * pressing only. Where statics alone fixes them (one point; two, or several on a line, of which two carry; three not on a
 * line) they are those: the lever law over the points. Where it does not (more points than that), they are those of the
 * part on equal springs, the forces linear in the points' places (the rule of a pile group), which is the lever law where
 * statics fixes them. A moment the points cannot take by their places (a load off the line of two rails, along them) is
 * taken by moving every force by the same offset within its point's region: each region must reach that far. A point that
 * would pull and may not is let go and the rest solved again. `at`: where each force acts. Null where no state holds the
 * part: its load's centre lies beside what can press. `rank`: how many of the three equations the points' places fix (3
 * in the plane, 2 on a line, 1 at one place); more points than that are more than statics fixes.
 */
export function rigidReactions(points: RigidPoint[], W: number, c: { x: number; z: number }, clamped = false): { R: number[]; at: { x: number; z: number }[]; rank: number } | null {
  const n = points.length
  if (n === 0) return null
  const tolF = RIGID_EPS * Math.max(1, Math.abs(W))
  let active = points.map((_, i) => i)
  for (let guard = 0; guard <= n; guard++) {
    const s = equalSprings(points, active, W, c, clamped)
    if (!s) return null
    let worst = -1
    for (const i of active) if (!points[i].pulls && s.R[i] < -tolF && (worst < 0 || s.R[i] < s.R[worst])) worst = i
    if (worst < 0) return { ...s, rank: s.rank }
    active = active.filter((i) => i !== worst)
  }
  return null
}

/**
 * The forces of a part on equal springs at the points `idx` (rigidReactions): R_i = W/n + β·d_i, with the offset the regions
 * take. `clamped`: an offset beyond a region is taken by the moment of the joints there (the force at its nearest point).
 */
function equalSprings(points: RigidPoint[], idx: number[], W: number, c: { x: number; z: number }, clamped = false): { R: number[]; at: { x: number; z: number }[]; rank: number } | null {
  const n = idx.length
  if (n === 0) return null
  const xm = idx.reduce((s, i) => s + points[i].x, 0) / n, zm = idx.reduce((s, i) => s + points[i].z, 0) / n
  let sxx = 0, szz = 0, sxz = 0
  for (const i of idx) { const dx = points[i].x - xm, dz = points[i].z - zm; sxx += dx * dx; szz += dz * dz; sxz += dx * dz }
  const ex = c.x - xm, ez = c.z - zm
  const tr = sxx + szz, det = sxx * szz - sxz * sxz
  // β: the slope of the forces over the points' places; (rx, rz): the offset of the load the places cannot take
  let bx = 0, bz = 0, rx = ex, rz = ez, rank = 1
  if (tr > MIN_OVERLAP_MM ** 2 && det > 1e-6 * tr * tr) {
    bx = (W * (szz * ex - sxz * ez)) / det; bz = (W * (sxx * ez - sxz * ex)) / det; rx = 0; rz = 0; rank = 3
  } else if (tr > MIN_OVERLAP_MM ** 2) {
    // on a line: along its direction u, the eigenvector of the larger principal value
    const [u0, u1] = sxx >= szz ? [sxx, sxz] : [sxz, szz]
    const len = Math.hypot(u0, u1), ux = u0 / len, uz = u1 / len
    const along = ex * ux + ez * uz
    bx = (W * along * ux) / tr; bz = (W * along * uz) / tr; rx = ex - along * ux; rz = ez - along * uz; rank = 2
  }
  const R = new Array<number>(points.length).fill(0)
  const at = points.map((p) => ({ x: p.x, z: p.z }))
  for (const i of idx) {
    const p = points[i]
    R[i] = W / n + bx * (p.x - xm) + bz * (p.z - zm)
    // the offset the places do not take, within the point's region
    const q = { x: p.x + rx, z: p.z + rz }
    if (!clamped && (q.x < p.rect.x0 - MIN_OVERLAP_MM || q.x > p.rect.x1 + MIN_OVERLAP_MM || q.z < p.rect.z0 - MIN_OVERLAP_MM || q.z > p.rect.z1 + MIN_OVERLAP_MM)) return null
    at[i] = { x: Math.min(p.rect.x1, Math.max(p.rect.x0, q.x)), z: Math.min(p.rect.z1, Math.max(p.rect.z0, q.z)) }
  }
  return { R, at, rank }
}

/**
 * The most of W each group of points may take in any state that holds the part with every point pressing (decision 0411):
 * over the states statics fixes on `rank` points of them (the corners of the set of states). Missing for a group that takes
 * part in no such state; all of W where there are more than RIGID_MAX_POINTS points. `group`: the group of each point.
 */
function mostEach(points: RigidPoint[], group: string[], W: number, c: { x: number; z: number }, rank: number): Map<string, number> {
  const out = new Map<string, number>()
  const n = points.length
  if (n > RIGID_MAX_POINTS) { for (const g of group) out.set(g, W); return out }
  const tolF = RIGID_EPS * Math.max(1, Math.abs(W)) + 1e-9
  const keep = (idx: number[], R: number[]): void => {
    if (R.some((r) => !Number.isFinite(r) || r < -tolF)) return
    const sums = new Map<string, number>()
    idx.forEach((i, k) => sums.set(group[i], (sums.get(group[i]) ?? 0) + R[k]))
    for (const [g, v] of sums) if (v > (out.get(g) ?? -Infinity)) out.set(g, v)
  }
  if (rank === 3) {
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) {
      const p = [points[i], points[j], points[k]]
      // R_i + R_j + R_k = W, Σ R x = W cx, Σ R z = W cz (Cramer)
      const d = (a: RigidPoint, b: RigidPoint, e: RigidPoint): number => (b.x - a.x) * (e.z - a.z) - (e.x - a.x) * (b.z - a.z)
      const D = d(p[0], p[1], p[2])
      if (Math.abs(D) < 1e-6) continue
      const q = { x: c.x, z: c.z, rect: p[0].rect, pulls: false }
      keep([i, j, k], [W * d(q, p[1], p[2]) / D, W * d(p[0], q, p[2]) / D, W * d(p[0], p[1], q) / D])
    }
  } else if (rank === 2) {
    const xm = points.reduce((s, p) => s + p.x, 0) / n, zm = points.reduce((s, p) => s + p.z, 0) / n
    let sxx = 0, szz = 0, sxz = 0
    for (const p of points) { const dx = p.x - xm, dz = p.z - zm; sxx += dx * dx; szz += dz * dz; sxz += dx * dz }
    const [u0, u1] = sxx >= szz ? [sxx, sxz] : [sxz, szz]
    const len = Math.hypot(u0, u1), ux = u0 / len, uz = u1 / len
    const t = points.map((p) => p.x * ux + p.z * uz), tc = c.x * ux + c.z * uz
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      if (Math.abs(t[j] - t[i]) < 1e-6) continue
      const Rj = (W * (tc - t[i])) / (t[j] - t[i])
      keep([i, j], [W - Rj, Rj])
    }
  } else {
    for (let i = 0; i < n; i++) keep([i], [W])
  }
  return out
}

/**
 * How a part that does not bend hands its loads on (decision 0411; N2 and C4 of the audit of 2 Dec 2026): an appliance
 * placeholder, a part whose material the check cannot rate, a part turned at an angle, a small block. As a rigid body:
 *  - on the floor the floor carries all of it, on a wall fixing alone the wall, as before;
 *  - else its supports share it by statics (rigidReactions): each support is a point at the middle of where it holds (a
 *    shelf pin its own point), contacts press only, a joint that holds pulls too. Before, they shared it by their contact
 *    areas: a box on a narrow rail at its front and a wide board at its back gave the rail a third of its share;
 *  - a part that is not fastened is asked whether its supports hold it, as a rated part is (whyNotHeld: the centre of its
 *    load beside them, or one narrow point; an appliance both ways, as a box), and where no state holds it: no adequate
 *    support. A standing panel the carcass holds (it is higher than long), and a part turned at an angle (its contacts are
 *    the boxes around where it meets others, decision 0309; a load on it acts where it really is: onRealPart), are held as
 *    they are instead, and unsure ('kippen'); a part fastened by its joints alone, its load beside them, hangs on their
 *    moment, unsure ('eingespannt', the part it hangs on 'einspannung');
 *  - where its supports are more than statics fixes, it is computed on equal springs, and the most each part it rests on
 *    may take in any state is searched (mostEach): a part that may take more than it is handed (0.5 kg and 2 % of the
 *    load) is unsure ('anteil'), and so is the rigid part ('teilung'), each with that most.
 * Each force is handed over the largest region of the support centred where it acts (its whole region where it acts in
 * the middle), with the whole region as the contact it bears on (EnteringLoad.contact).
 */
function rigidShare(m: Member, own: OwnLoads, totalN: number, members: Member[]): {
  transfers: Transfer[]; reactions: StaticReaction[]; downN: { floorN: number; wallN: number }
  why?: Exclude<UnsupportedWhy, 'noState'>; assumed?: [string, StaticUnsure][]; pulls?: NonNullable<BoardStatic['pulls']>; wallLoad?: BoardStatic['wallLoad']
} {
  const mid = centreTop(m.box)
  const floor = m.supports.find((s) => s.kind === 'floor')
  if (floor) return { transfers: [], reactions: [{ x: mid.x, y: m.box.y0, z: mid.z, F: totalN, to: null }], downN: { floorN: totalN, wallN: 0 } }
  if (m.supports.some((s) => s.by === WALL)) {
    return { transfers: [], reactions: [{ x: mid.x, y: (m.box.y0 + m.box.y1) / 2, z: mid.z, F: totalN, to: null, wall: true }], downN: { floorN: 0, wallN: totalN }, wallLoad: wallLoadOf(m.carry, totalN) }
  }
  const none = { transfers: [], reactions: [], downN: { floorN: 0, wallN: 0 } }
  // a run that reads only who hands load to whom: every support by its contact area (rigidTransfers)
  if (m.byContact) {
    const transfers = rigidTransfers(m, totalN, members)
    return { transfers, reactions: asReactions(transfers), downN: { floorN: 0, wallN: 0 } }
  }
  // the loads on it and their centre: its own weight and payload at the middle of its box, the rest where it enters; on a
  // part turned at an angle where it really is, not where its bounding box meets what rests on it (static-turned onRealPart)
  const turned = turnedOffGrid(m.raw)
  const onPart = (r: Rect): Rect => {
    if (!turned) return r
    const p = onRealPart(m.raw, { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 })
    return { x0: p.x, x1: p.x, z0: p.z, z1: p.z }
  }
  const loads = [{ rect: footprint(m.box), F: own.selfN + own.payloadN }, ...own.placed, ...m.received.map((l) => ({ rect: l.rect, F: l.F }))]
    .map((l) => ({ ...l, rect: onPart(l.rect) }))
  const W = loads.reduce((s, l) => s + l.F, 0)
  const c = W !== 0
    ? { x: loads.reduce((s, l) => s + l.F * (l.rect.x0 + l.rect.x1) / 2, 0) / W, z: loads.reduce((s, l) => s + l.F * (l.rect.z0 + l.rect.z1) / 2, 0) / W }
    : { x: mid.x, z: mid.z }
  const fastened = m.supports.some((s) => s.kind === 'joint' && !s.pushOnly)
  // whether it can tip off its supports is not asked of a standing panel the carcass holds (as of a rated one), nor of a
  // part turned at an angle, whose contacts are the boxes around where it meets the other parts (decision 0309): both are
  // held as they are, and unsure where statics alone would not hold them ('kippen')
  const heldAsIs = !m.body && (m.vertical || turned)
  // asked as a rated part is whether its supports hold it: a box (an appliance, thick metal) may tip either way
  const along: HAxis = m.face.thicknessAxis === 'width' ? 'z' : 'x'
  const axes: readonly HAxis[] = heldAsIs ? [] : m.body || m.lying ? ['x', 'z'] : [along]
  const why = fastened ? null : whyNotHeld(m, m.supports, loads, axes)
  if (why) return { ...none, why }
  // nothing presses it down (its joints lift it more than it weighs) and nothing holds it: it hands nothing on
  if (!(W > 0) && !fastened) return none
  const points: (RigidPoint & { s: Support })[] = m.supports.flatMap((s) => s.pins
    ? s.pins.map((p) => ({ x: p.x, z: p.z, rect: { x0: p.x, x1: p.x, z0: p.z, z1: p.z }, pulls: false, s }))
    : [{ x: (s.rect.x0 + s.rect.x1) / 2, z: (s.rect.z0 + s.rect.z1) / 2, rect: s.rect, pulls: s.kind === 'joint' && !s.pushOnly, s }])
  const assumed: [string, StaticUnsure][] = []
  let state = rigidReactions(points, W, c)
  // no state holds it by its supports' places: fastened, its joints hold it by their moment as well (a block screwed to
  // the face of a post), which is not checked; else a part held as it is keeps what pushes, all of it, and is unsure (a
  // part turned at an angle too: where its contacts are is not known well enough to say a moment in its joints); else it
  // has no adequate support
  const carriers = [...new Set(points.filter((p) => p.pulls).map((p) => members[p.s.by].raw.id))].sort()
  if (!state && fastened && !turned) {
    state = rigidReactions(points, W, c, true)
    if (state) {
      assumed.push([m.raw.id, { reason: 'eingespannt', withId: carriers[0] ?? '', kg: 0, count: carriers.length }])
      for (const id of carriers) assumed.push([id, { reason: 'einspannung', withId: m.raw.id, kg: 0 }])
    }
  }
  if (!state) {
    if (!heldAsIs) return { ...none, why: 'offCentre' }
    const held = rigidReactions(points.map((p) => ({ ...p, pulls: true })), W, c, true) ?? { R: points.map(() => W / points.length), at: points.map((p) => ({ x: p.x, z: p.z })), rank: 1 }
    const pushing = held.R.reduce((s, r) => s + Math.max(0, r), 0)
    state = { ...held, R: held.R.map((r) => (pushing > 0 ? (Math.max(0, r) * W) / pushing : W / points.length)) }
    assumed.push([m.raw.id, { reason: 'kippen', withId: '', kg: 0 }])
  }
  const idOf = (p: { s: Support }): string => members[p.s.by].raw.id
  const transfers: Transfer[] = []
  points.forEach((p, i) => {
    const F = state!.R[i]
    if (Math.abs(F) <= RIGID_EPS * Math.abs(W)) return
    // over the largest region of the support centred where the force acts
    const q = state!.at[i], r = p.rect
    const hx = Math.max(0, Math.min(q.x - r.x0, r.x1 - q.x)), hz = Math.max(0, Math.min(q.z - r.z0, r.z1 - q.z))
    const y = p.s.kind === 'end' || p.s.kind === 'joint' ? (p.s.y0 + p.s.y1) / 2 : m.box.y0
    transfers.push({ toId: idOf(p), load: { rect: { x0: q.x - hx, x1: q.x + hx, z0: q.z - hz, z1: q.z + hz }, y, F, contact: p.s.rect }, ...(p.s.runner ? { runner: true as const } : {}) })
  })
  // more supports than statics fixes: the most each part it rests on may take in any state, against what it is handed
  const pointsRank = rigidRank(points)
  if (points.length > pointsRank && W > 0) {
    const group = points.map(idOf)
    const most = mostEach(points, group, W, c, pointsRank)
    const handed = new Map<string, number>()
    for (const t of transfers) handed.set(t.toId, (handed.get(t.toId) ?? 0) + t.load.F)
    const open = [...most].filter(([g, max]) => max - (handed.get(g) ?? 0) > Math.max(SHARE_OPEN_KG * GRAVITY, SHARE_OPEN * W)).sort((p, q) => byKey(p, q, (x) => x[0]))
    const kg = (N: number): number => Math.round((N / GRAVITY) * 10) / 10
    for (const [g, max] of open) assumed.push([g, { reason: 'anteil', withId: m.raw.id, kg: kg(handed.get(g) ?? 0), maxKg: kg(max) }])
    if (open.length) {
      const [g, max] = open.reduce((p, q) => (q[1] - (handed.get(q[0]) ?? 0) > p[1] - (handed.get(p[0]) ?? 0) ? q : p))
      assumed.push([m.raw.id, { reason: 'teilung', withId: g, kg: kg(handed.get(g) ?? 0), maxKg: kg(max), count: new Set(group).size }])
    }
  }
  // what its joints pull, per part (a pull nothing holds is handed on only where it is held: decision 0122)
  const pull = new Map<string, number>()
  for (const t of transfers) pull.set(t.toId, (pull.get(t.toId) ?? 0) - t.load.F)
  const pulls = [...pull].filter(([, N]) => N >= PULL_SHOWN_KG * GRAVITY).sort((p, q) => byKey(p, q, (x) => x[0]))
    .map(([to, N]) => ({ to, kg: Math.round((N / GRAVITY) * 10) / 10 }))
  return { transfers, reactions: asReactions(transfers), downN: { floorN: 0, wallN: 0 }, ...(assumed.length ? { assumed } : {}), ...(pulls.length ? { pulls } : {}) }
}

/**
 * The outcome of a part that does not bend (rigidShare): `rated` (ok, or not checked with its reason; an appliance
 * placeholder marked so) where its supports hold it, else no adequate support with why. Its wall fixings over their
 * capacity make it critical, as for a rated part.
 */
function rigidOutcome(m: Member, own: OwnLoads, totalN: number, members: Member[], rated: Pick<BoardStatic, 'status' | 'notChecked' | 'appliance'>): Outcome {
  const share = rigidShare(m, own, totalN, members)
  const base = baseResult(m, rated.status, totalN, own, members)
  const appliance = rated.appliance ? { appliance: true as const } : {}
  if (share.why) return { result: { ...base, ...appliance, status: 'unsupported', unsupported: share.why }, transfers: [] }
  const w = share.wallLoad
  const overloaded = w?.capacityKg !== undefined && w.kg > w.capacityKg
  return {
    result: {
      ...base, ...rated, ...(overloaded ? { status: 'critical' as const } : {}), reactions: share.reactions,
      ...(share.pulls ? { pulls: share.pulls } : {}), ...(w ? { wallLoad: w } : {})
    },
    transfers: share.transfers,
    downN: share.downN,
    ...(share.assumed ? { assumed: share.assumed } : {})
  }
}

/** How many of the equations of a rigid part its points fix by their places alone: 3 in the plane, 2 on a line, 1 at one place */
function rigidRank(points: { x: number; z: number }[]): number {
  const n = points.length
  const xm = points.reduce((s, p) => s + p.x, 0) / n, zm = points.reduce((s, p) => s + p.z, 0) / n
  let sxx = 0, szz = 0, sxz = 0
  for (const p of points) { const dx = p.x - xm, dz = p.z - zm; sxx += dx * dx; szz += dz * dz; sxz += dx * dz }
  const tr = sxx + szz, det = sxx * szz - sxz * sxz
  return tr > MIN_OVERLAP_MM ** 2 && det > 1e-6 * tr * tr ? 3 : tr > MIN_OVERLAP_MM ** 2 ? 2 : 1
}

/** A part it rests on that may take this much more than it is handed (kg, and share of the load) is unsure: below, it is the noise of a split (as 'wahl') */
const SHARE_OPEN_KG = 0.5
const SHARE_OPEN = 0.02

/** Loads handed down by a rigid board, as its reactions. */
function asReactions(transfers: Transfer[]): StaticReaction[] {
  return transfers.map((t) => ({ x: (t.load.rect.x0 + t.load.rect.x1) / 2, y: t.load.y, z: (t.load.rect.z0 + t.load.rect.z1) / 2, F: t.load.F, to: t.toId, ...(t.runner ? { runner: true as const } : {}) }))
}

/**
 * Everything a member's solution depends on but the loads it receives, as the first part of its cache key (memberKey):
 * the same through every pass of a run, so it is written once per run (simulateOnce), and again only where a pull round
 * marks a support as pressing only.
 */
function memberShape(m: Member, own: OwnLoads, members: Member[]): string {
  return JSON.stringify([
    m.raw.id, m.raw.deflectionLimit ?? null, m.underStone ?? null, m.box, m.material ?? null, m.bulk, m.freeTop ?? null, m.vertical, m.lying, m.pins, m.pinCount, m.pinCapacityKg ?? null, m.grain, m.grainUse, m.face.thicknessAxis,
    m.supports.map((s) => [s.kind, s.by >= 0 ? members[s.by].raw.id : s.by === WALL ? '@wall' : '', s.rect, s.y0, s.y1, s.pins ?? null, s.pushOnly ?? null, s.runner ?? null]),
    m.carry.map((f) => [f.kind, f.side ?? 'back', f.quantity, f.capacityKg ?? null]),
    m.joints, m.braces,
    m.covers,
    m.layers.map((l) => [l.rect, members[l.index].material ?? null, members[l.index].grain, members[l.index].grainUse, members[l.index].face.thickness]),
    m.cuts, m.raw.rotation, m.raw.width, m.raw.depth, m.raw.height,
    m.air.length > 0,
    own, m.bracket ?? null, m.byContact ?? null,
    // a section's parts (decision 0305): the whole it is computed as
    m.section ? [m.section.parts.map((i) => members[i].raw.id), m.section.shape, m.section.covers, m.section.own ?? null] : m.inSection ?? null
  ])
}

/** Everything a member's solution depends on, as a cache key: its shape (memberShape) and the loads it receives. A JSON
 *  array ends where its brackets close, so two keys are equal only where both parts are. */
function memberKey(shape: string, m: Member): string {
  return shape + JSON.stringify(m.received.map((l) => [l.rect, l.y, l.F, l.from, l.contact ?? null, l.moment ?? null]))
}

const solutionCache = new Map<string, Outcome>()

/** A cached solution, now the most recently used. */
function cached(key: string): Outcome | undefined {
  const hit = solutionCache.get(key)
  if (hit) { solutionCache.delete(key); solutionCache.set(key, hit) }
  return hit
}

/** Stores a solution, first dropping the least recently used quarter when full. */
function remember(key: string, outcome: Outcome): void {
  if (solutionCache.size >= MAX_CACHED) {
    let dropped = 0
    for (const old of solutionCache.keys()) {
      solutionCache.delete(old)
      if (++dropped >= MAX_CACHED / 4) break
    }
  }
  solutionCache.set(key, outcome)
}

function solveMember(m: Member, ownLoads: OwnLoads, members: Member[]): Outcome {
  // a part of a section (decision 0305) hands on what reaches it to the part the section is computed with, where it
  // reaches it; that part carries the section's own loads
  if (m.inSection !== undefined) return sectionHandOn(m, ownLoads, members)
  const own = m.section?.own ?? ownLoads
  const totalN = own.selfN + own.payloadN + own.placed.reduce((s, p) => s + p.F, 0) + m.received.reduce((s, l) => s + l.F, 0)
  // an appliance placeholder has a row of its own, not rated, which says whether its supports hold it (decision 0411)
  const appliance = m.bulk === 'appliance' ? { appliance: true as const } : {}
  // nothing holds it: it falls, whatever it is made of (an appliance far above everything, a panel on air)
  if (m.supports.length === 0) return { result: { ...baseResult(m, 'unsupported', totalN, own, members), ...appliance, unsupported: 'nothing' }, transfers: [] }
  const missing = m.material ? missingValues(m.material) : []
  // the model cannot rate it (its material, or a value of it, is not given: not checked, never a stand-in value; thick
  // metal that may be solid or hollow, decision 0471), it is an appliance placeholder, or it is turned at an angle and not
  // rated from its bounding box (decision 0309): it does not bend, and what it carries goes on to its supports by statics,
  // so nothing above it is lost (decision 0411)
  const notChecked: BoardStatic['notChecked'] | undefined = !m.material ? { reason: 'material', materialId: m.raw.materialId }
    : missing.length ? { reason: 'materialValues', missing }
    : m.bulk === 'appliance' ? undefined
    : m.bulk === 'unclear' ? { reason: 'thickMetal', solidKg: Math.round(solidWeightKg(m.raw, m.material) * 10) / 10 }
    : turnedOffGrid(m.raw) ? { reason: 'turned' } : undefined
  if (notChecked || m.body) return rigidOutcome(m, own, totalN, members, notChecked ? { status: 'notChecked', notChecked } : { status: 'ok', ...appliance })
  const base = baseResult(m, 'ok', totalN, own, members)
  // a section is computed over the box around its parts (decision 0305)
  const box = m.section?.shape.box ?? m.box
  const loads = [
    { rect: footprint(box), F: own.selfN + own.payloadN },
    ...own.placed,
    ...m.received.map((l) => ({ rect: l.rect, F: l.F }))
  ]

  if (m.lying) {
    // what stands on it presses it across its plane, wherever it lies: on the floor, on a block, spanning (decision 0412)
    if (m.supports.some((s) => s.kind === 'floor')) return pressedAcross(m, members, { result: base, transfers: [] })

    // a small block passes its load on without bending: by statics, held or not as any part that does not bend
    const t = m.face.thickness
    if (m.box.x1 - m.box.x0 < MIN_SLENDERNESS * t && m.box.z1 - m.box.z0 < MIN_SLENDERNESS * t) return pressedAcross(m, members, rigidOutcome(m, own, totalN, members, { status: 'ok' }))
    const fastened = m.supports.some((s) => s.kind === 'joint' && !s.pushOnly)
    const why = fastened ? null : whyNotHeld(m, m.supports, loads, ['x', 'z'])
    if (why) return { result: { ...base, status: 'unsupported', unsupported: why }, transfers: [] }
    // the plate model has no round cells: a round hole takes out its square (on the safe side); however the board
    // was modelled (lying, or standing and laid flat), its cutouts are where its face is now
    const cutouts = m.cuts.flatMap((c) => {
      const r = clip(footprint(c), m.box)
      return r ? [r] : []
    })
    const layers = m.layers.map((l) => {
      const k = members[l.index]
      // a layer whose grain direction is not known stiffens the board only as much as its weaker way (no favourable case)
      const unknown = k.grainUse === 'missing' || k.grainUse === 'thickness'
      return { rect: l.rect, t: k.face.thickness, D: unknown ? plateRigidityEitherWay(k.longTerm!, k.face.thickness) : plateRigidity(k.longTerm ?? m.longTerm!, k.grain, k.face.thickness) }
    })
    // a part that lies on the parts below over its whole face is pressed, not bent (decision 0306); what stands on it
    // presses it across its plane (decision 0412)
    return pressedAcross(m, members, bedded(m, own, members, grainWays(m, ['x', 'z'], (grain) => {
      const fe = solveLying({
        limits: limitsOf(base),
        box,
        material: m.longTerm!,
        grain,
        cutouts: m.section?.shape.holes ? cutouts.concat(m.section.shape.holes) : cutouts,
        supports: m.supports,
        selfN: own.selfN,
        payloadN: own.payloadN,
        covers: m.section?.covers ?? m.covers,
        placed: own.placed,
        received: m.received,
        layers,
        ...(m.section?.shape.across !== undefined ? { partsAcross: m.section.shape.across } : {})
      })
      return fe ? fromFe(m, fe, base, members, heldByCouple(m, fe, totalN, loads, ['x', 'z']))
        : { result: { ...base, status: 'unsupported', unsupported: 'noState' }, transfers: [] }
    })))
  }

  const along: HAxis = m.face.thicknessAxis === 'width' ? 'z' : 'x'
  // A rail on edge must rest stably on what holds it. A standing panel is not checked
  // for tipping in its plane: the carcass holds it (as in the previous model), so where
  // resting alone would let it tip, its base counts as fastened (supports pull too).
  const fastened = m.supports.some((s) => s.kind === 'joint' && !s.pushOnly)
  const why = m.vertical || fastened ? null : whyNotHeld(m, m.supports, loads, [along])
  if (why) return { result: { ...base, status: 'unsupported', unsupported: why }, transfers: [] }
  // a block fixed to the side of another part is carried in shear by its joint, not bent as a cantilever (decision 0313)
  if (m.bracket && !m.section && !m.supports.some((s) => s.pushOnly)) return grainWays(m, [along, 'y'], (grain) => bracketOutcome(m, m.bracket!, own, base, grain, members))
  // A payload set on a standing board (Board.loadKg) rests on its top edge
  const payload: EnteringLoad[] = own.payloadN > 0
    ? [{ rect: footprint(box), y: box.y1, F: own.payloadN, from: m.raw.id }]
    : []
  // a post is read in the plane its loads come from, in both where they may come from either, and rated by the worse,
  // whichever of its sides the thickness tie-break names (standingPlanes, decision 0409)
  const ownPlane = along
  const inPlane = (along: HAxis, freeTop?: FreeTop): Outcome => {
  const input = {
    limits: limitsOf(base),
    box,
    ...(m.section?.shape.plane ? { parts: m.section.shape.plane, bucklingT: m.section.shape.bucklingT } : {}),
    along,
    material: m.longTerm!,
    grain: m.grain as WorldAxis | undefined,
    supports: m.supports,
    weightN: own.selfN,
    received: [...m.received, ...payload],
    // every standing board is checked for buckling, not only one whose height is its largest size (a panel 1 mm
    // wider than high is no less slender)
    bucklingN: totalN,
    bucklingGap: bucklingGap(m),
    ...(freeTop ? { freeTop } : {}),
    // its cutouts in its own plane: holes and notches of a side panel or a back
    cutouts: m.cuts.map((c) => ({ a0: lo(c, along), a1: hi(c, along), y0: c.y0, y1: c.y1 }))
  }
  // a panel, or a board joined into a frame (a plinth glued to the frame members hanging on
  // it), is held down at its base by the carcass where resting alone would let it lift
  return grainWays(m, [along, 'y'], (grain) => {
    const fe = solveStanding({ ...input, grain }) ?? (m.vertical || m.joints.length > 0 ? solveStanding({ ...input, grain, fastened: true }) : null)
    return fe ? fromFe(m, fe, base, members, heldByCouple(m, fe, totalN, loads, [along]), along !== ownPlane)
      : { result: { ...base, status: 'unsupported', unsupported: 'noState' }, transfers: [] }
  })
  }
  const planes = standingPlanes(m, along)
  return topWays(m, worsePlane(planes.map((a) => inPlane(a))), (top) => worsePlane(planes.map((a) => inPlane(a, top))))
}

/**
 * A standing part whose top nothing in the model holds sideways (Member.freeTop, decision 0471), computed with its top held,
 * as before (`held`), and as the free post the model shows (`free`). The free post is what it is, so its numbers count. But
 * where only they make it critical, something the model does not show may hold it (the room, a part left out): then its
 * rating is not known (not checked, with both numbers), never red for it and never "ok".
 */
function topWays(m: Member, held: Outcome, free: (top: FreeTop) => Outcome): Outcome {
  const h = held.result
  if (!m.freeTop || !h || (RANK[h.status] ?? NOT_RATED_RANK) > RANK.critical!) return held
  const f = free(m.freeTop).result
  if (!f || !f.freeTop || f.uMax <= h.uMax) return held
  const round = (u: number): number => Math.round(u * 1000) / 1000
  const freeTop = { ...f.freeTop, uHeld: round(h.uMax) }
  // what it hands on, and to whom, does not change with how its top is held
  const result: BoardStatic = { ...f, freeTop, reactions: h.reactions }
  if (f.status === h.status || (f.status !== 'critical' && f.status !== 'notChecked')) return { ...held, result }
  return h.status === 'critical' ? held : { ...held, result: { ...result, status: 'notChecked', notChecked: { reason: 'freeTop', uFree: round(f.uMax), uHeld: round(h.uMax) } } }
}

/** A post's horizontal section is no longer than this many times its width: it bends either way under a load off its axis */
const POST_SECTION_RATIO = 4

/**
 * The planes a standing part is read in (decision 0409). A panel, a rail on edge, a block: its own plane (`along`, from
 * the side the thickness tie-break names). A post, upright with a section no longer than POST_SECTION_RATIO times its
 * width, and no section of several parts: both upright planes, as a load off its axis bends it in the plane it comes from
 * (a rail screwed to one of its faces), and a square post's own plane is only the tie-break's choice.
 */
function standingPlanes(m: Member, along: HAxis): HAxis[] {
  if (!m.vertical || m.section || m.inSection !== undefined) return [along]
  const dx = m.box.x1 - m.box.x0, dz = m.box.z1 - m.box.z0
  return Math.max(dx, dz) <= POST_SECTION_RATIO * Math.min(dx, dz) ? [along, other(along)] : [along]
}

/**
 * The result of a standing part read in several planes (standingPlanes), its own plane first: its rating, numbers and
 * field from the worse of those it is rated in (worseWay); what it hands on, and to whom, from its own plane, as before,
 * so how its load splits between its supports does not change with the plane it is rated in. A plane in which it finds
 * no state is not taken over one that rates it. Its minimum thickness is the board's own at which every plane it is rated
 * in passes: the thickest any of them asks for (decision 0432).
 */
function worsePlane(ways: Outcome[]): Outcome {
  const own = ways[0]
  const rated = ways.filter((w) => w.result && RANK[w.result.status] !== undefined && w.result.status !== 'unsupported')
  if (ways.length === 1 || rated.length < 2 || !own.result) return own
  const worse = rated[worseWay(rated.map((w) => w.result!))]
  const asked = rated.map((w) => w.result!.minThicknessMm).filter((t): t is number => t !== null)
  const minThicknessMm = asked.length ? Math.max(...asked) : null
  if (worse === own) return { ...own, result: { ...own.result, minThicknessMm } }
  const { reactions, pulls, pinLoad, wallLoad } = own.result
  const { pulls: _p, pinLoad: _q, wallLoad: _w, ...rating } = worse.result!
  return { ...own, result: { ...rating, minThicknessMm, reactions, ...(pulls ? { pulls } : {}), ...(pinLoad ? { pinLoad } : {}), ...(wallLoad ? { wallLoad } : {}) } }
}

/**
 * A block fixed to the side of another part (services/static-bracket, decision 0313): rated by the shear through it and the
 * bearing on it, its load handed to the part it is fixed to along the joint, with the moment of its lever where that part
 * takes it in its own plane.
 */
function bracketOutcome(m: Member, b: Bracket, own: OwnLoads, base: BoardStatic, grain: WorldAxis | undefined, members: Member[]): Outcome {
  const along: HAxis = m.face.thicknessAxis === 'width' ? 'z' : 'x'
  const x = bracketResult(b, { box: m.box, along }, m.longTerm!, grain, own.selfN + own.payloadN, m.received)
  const to = members[b.carrier].raw.id
  const uMax = Math.max(x.uShear, x.uBearing)
  // where it is worst: under what bears on its top (along its plane), else at the face it is sheared along (along the
  // axis it reaches out along, which is across its plane where its broad face lies on the part; decision 0408)
  const onTop = x.uBearing >= x.uShear && x.bearingAt !== undefined
  const y = onTop ? m.box.y1 : (b.y0 + b.y1) / 2
  const at = { ...centreTop(m.box), y }
  if (onTop) at[along] = lo(m.box, along) + x.bearingAt!
  else at[b.axis] = b.face
  const field = restingField(m.box, base.field.axes)
  field.u.fill(uMax)
  // the moment of its load about the face goes with the first piece (static-fe EnteringLoad.moment)
  const transfers: Transfer[] = x.pieces.map((p, k) => ({ toId: to, load: { rect: p.rect, y: p.y, F: p.F, ...(k === 0 && x.M !== 0 ? { moment: x.M } : {}) } }))
  return {
    result: {
      ...base, status: rateMember(uMax, 0, base.gammaM, limitsOf(base)), field, uMax,
      maxAt: at, maxLocal: { a: at[along] - lo(m.box, along), b: y - m.box.y0 },
      reactions: asReactions(transfers),
      bracket: { to, kg: Math.round((x.V / GRAVITY) * 10) / 10, screws: b.screws, leverMm: Math.round(x.leverMm * 10) / 10, momentTaken: b.inPlane }
    },
    transfers
  }
}

/** The part's own dimension (width, height, depth) that lies along world axis w */
function ownDimAlong(raw: Board, w: WorldAxis): GrainDirection {
  const dims = ['width', 'height', 'depth'] as const
  return dims.reduce((best, d) => (Math.abs(dimDirection(raw, d)[w]) > Math.abs(dimDirection(raw, best)[w]) ? d : best))
}

/**
 * A board's solution with its grain direction (decision 0061). A part whose material differs along and across the grain
 * but that has no usable direction (none, or one along its thickness: utils/grainUse) is never computed in the
 * favourable case: it is solved with its grain along each axis of its plane. Where both give the same rating, that
 * rating holds whatever the direction, and the numbers are those of the worse way. Where they differ, the rating
 * depends on a direction the model does not have: not checked (reason grain, with both ratings), the numbers and the
 * load handed on still those of the worse way.
 */
function grainWays(m: Member, plane: [WorldAxis, WorldAxis], solve: (grain: WorldAxis | undefined) => Outcome): Outcome {
  if (m.grainUse !== 'missing' && m.grainUse !== 'thickness') return solve(m.grain)
  const ways = plane.map((grain) => ({ grain, outcome: solve(grain) }))
  const results = ways.map((w) => w.outcome.result!)
  const at = worseWay(results)
  const worse = ways[at].outcome
  if (results[0].status === results[1].status) return worse
  const notChecked: BoardStatic['notChecked'] = {
    reason: 'grain', grain: m.grainUse,
    ways: ways.map((w) => {
      const along = ownDimAlong(m.raw, w.grain)
      return { along, mm: m.raw[along], status: w.outcome.result!.status }
    })
  }
  return { ...worse, result: { ...worse.result!, status: 'notChecked', notChecked } }
}

/** Which of two results of one board is the worse: the worse rating, then the higher utilisation or deflection share */
function worseWay(r: BoardStatic[]): number {
  const rank = (x: BoardStatic): number => RANK[x.status] ?? NOT_RATED_RANK
  const score = (x: BoardStatic): number => Math.max(x.uMax, x.sagMax)
  return rank(r[1]) > rank(r[0]) || (rank(r[1]) === rank(r[0]) && score(r[1]) > score(r[0])) ? 1 : 0
}

/**
 * A layer was first solved as resting on the board below (no bending). Once that board
 * is solved, the layer's share of their common moment and their common sag replace its
 * own result where they are worse.
 */
function layerResult(r: BoardStatic, k: Member, host: FeOutcome, index: number): BoardStatic {
  // a layer that is not checked stays so: its material lacks a value (a strength of 0 gave "critical" at an infinite
  // utilisation), or its own rating already depends on a grain direction it does not have
  // a bedded layer whose pressure is not checked (no compressive strength, decision 0306) still bends with its host: rated
  // so where that bending shows, its pressure said beside it
  const bed = r.notChecked?.reason === 'bearing'
  if (r.status === 'unsupported' || (r.status === 'notChecked' && !bed) || !k.material) return r
  const from: BoardStatic = bed ? { ...r, status: 'ok', notChecked: undefined } : r
  const on = (grain: WorldAxis | undefined): BoardStatic => {
    const x = layerOn(from, k, host, layerField(from.field, { material: k.longTerm!, grain, t: k.face.thickness }, host, index))
    if (x === from) return r
    // bedded and bending with its host: the worse of its pressure and its bending
    return r.bearing && r.uMax > x.uMax ? { ...x, uMax: r.uMax, maxAt: r.maxAt, maxLocal: r.maxLocal, status: rateMember(r.uMax, host.ratio, r.gammaM, limitsOf(r)) } : x
  }
  if (k.grainUse !== 'missing' && k.grainUse !== 'thickness') return on(k.grain)
  // no usable grain direction: its share of the moment one way and the other, as grainWays does for a board
  const ways = (['x', 'z'] as const).map((grain) => ({ grain, r: on(grain) }))
  const worse = ways[worseWay(ways.map((w) => w.r))].r
  if (ways[0].r.status === ways[1].r.status) return worse
  const along = (g: WorldAxis): GrainDirection => ownDimAlong(k.raw, g)
  return { ...worse, status: 'notChecked', notChecked: { reason: 'grain', grain: k.grainUse, ways: ways.map((w) => ({ along: along(w.grain), mm: k.raw[along(w.grain)], status: w.r.status })) } }
}

/**
 * A layer's result with its share of the common moment (layerField) and the common sag, each where it is worse than its
 * own: its utilisation is the higher of its own and its share, node by node, and its sag the common one where that is
 * worse. Before, the share replaced its own utilisation also where it was lower, whenever the common sag was worse (N9 of
 * the audit of 2 Dec 2026: a stone top with a load along a 40 mm overhang read 1.0 % where its own cantilever is 2.7 %).
 */
function layerOn(r: BoardStatic, k: Member, host: FeOutcome, lf: ReturnType<typeof layerField>): BoardStatic {
  if (!lf) return r
  const ownRatio = r.allowableDeflectionMm > 0 ? r.deflectionMm / (r.allowableDeflectionMm * r.deflectionLimit) : 0
  const shareWorse = lf.uMax > r.uMax, sagWorse = host.ratio > ownRatio
  if (!shareWorse && !sagWorse) return r
  // the sag and its grid from the worse of the two; the utilisation the higher at each node where both are on one grid
  const sagFrom = sagWorse ? lf.field : r.field
  const oneGrid = r.field.u.length === lf.field.u.length && r.field.axes[1] === 'z'
  const u = oneGrid ? Float32Array.from(lf.field.u, (v, n) => Math.max(v, r.field.u[n])) : (shareWorse ? lf.field.u : r.field.u)
  const field: StaticField = { ...sagFrom, u }
  let sagMax = 0
  for (let n = 0; n < field.sag.length; n++) sagMax = Math.max(sagMax, field.sag[n])
  const na = lf.field.a.length
  const at = (n: number) => ({ x: lf.field.a[n % na], y: k.box.y1, z: lf.field.b[Math.floor(n / na)] })
  const uMax = Math.max(r.uMax, lf.uMax)
  const sag = sagWorse
    ? { ratio: host.ratio, spanMm: host.spanMm, cantilever: host.cantilever, deflectionMm: host.deflectionMm, allowableDeflectionMm: host.allowableMm }
    : { ratio: ownRatio, spanMm: r.spanMm, cantilever: r.cantilever, deflectionMm: r.deflectionMm, allowableDeflectionMm: r.allowableDeflectionMm }
  return {
    ...r,
    model: 'plate',
    status: rateMember(uMax, sag.ratio, r.gammaM, limitsOf(r)),
    field,
    uMax,
    ...(shareWorse ? { maxAt: at(lf.uNode), maxLocal: { a: lf.field.a[lf.uNode % na] - k.box.x0, b: lf.field.b[Math.floor(lf.uNode / na)] - k.box.z0 } } : {}),
    sagMax,
    spanMm: sag.spanMm,
    cantilever: sag.cantilever,
    deflectionMm: sag.deflectionMm,
    allowableDeflectionMm: sag.allowableDeflectionMm,
    minThicknessMm: minBeamThickness(r.thicknessMm, uMax, r.gammaM, sag.deflectionMm, sag.allowableDeflectionMm, r.totalLoadN > 0 ? (r.ownKg * GRAVITY) / r.totalLoadN : 0)
  }
}

/** A result that is not a number (a degenerate board) is no rating: shown as without adequate support. */
function finite(r: BoardStatic): BoardStatic {
  if (Number.isFinite(r.uMax) && Number.isFinite(r.deflectionMm)) return r
  return { ...r, status: 'unsupported', unsupported: 'noState', uMax: 0, deflectionMm: 0, sagMax: 0, field: restingField(r.box, r.field.axes), minThicknessMm: null }
}

/**
 * A part that may be one of a section (services/static-composite, decision 0305): rated by the finite-element model on
 * its own, with nothing a section would not keep (shelf pins, a runner, a wall fixing, a cutout, the floor, a turn)
 */
function sectionFree(m: Member): boolean {
  return !!m.material && missingValues(m.material).length === 0 && !m.body && !m.pins && !m.runner && m.carry.length === 0 && m.cuts.length === 0
    && !m.raw.carriesNothing && !turnedOffGrid(m.raw) && !m.supports.some((s) => s.kind === 'floor' || s.by === WALL || s.pins || s.runner)
}

/**
 * A part of a section that the section is not computed with (decision 0305): it hands on what reaches it, where it reaches
 * it, to the part it is computed with. Its own loads are in the section's. Its result until the section's is there.
 */
function sectionHandOn(m: Member, own: OwnLoads, members: Member[]): Outcome {
  const to = members[m.inSection!].raw.id
  const transfers: Transfer[] = m.received.map(({ from: _from, ...load }) => ({ toId: to, load }))
  const N = transfers.reduce((s, t) => s + t.load.F, 0)
  return { result: { ...baseResult(m, 'ok', N, own, members), reactions: asReactions(transfers) }, transfers }
}

/**
 * A lying part that lies on the parts below over its whole face (services/static-layers, decision 0306): rated by the
 * pressure on its face, not by the bending its plate reads on rigid supports under all of it. A section is no such part.
 */
function bedded(m: Member, own: OwnLoads, members: Member[], solved: Outcome): Outcome {
  const r = solved.result
  if (!r || m.section || (r.status !== 'ok' && r.status !== 'warning' && r.status !== 'critical')) return solved
  const ownCuts = m.cuts.map(footprint)
  const on = beddedOn(m.box, m.supports, ownCuts, (by) => members[by].cuts.map(footprint))
  if (!on) return solved
  return { ...solved, result: bearingResult(r, m.received, own, ownCuts, bearingStrength(m.longTerm!), on.map((i) => members[i].raw.id)) }
}

/** A standing part at least this many times as high as its larger side in plan is a post (pressedAcross) */
const POST_SLENDERNESS = 3

/**
 * The bearing of each standing part on a lying part, across the lying part's plane (decision 0412; N6 of the audit of
 * 2 Dec 2026), wherever the lying part lies: on the floor, on blocks, spanning, on a board. Per standing part that rests on
 * its top, what it hands there in all, pushes and pulls together, over the region it touches the face in (static-fe
 * EnteringLoad.contact), against the part's compressive strength across its plane under a permanent load (static-layers
 * bearingStrength: across the grain for solid wood; a sheet's own value where its material gives one). Timber pressed across
 * its grain bears over the contact and up to BEARING_SPREAD_MM on each side along its grain where it goes on, the effective
 * length of EN 1995-1-1 6.1.5 with k_c,90 = 1, as on the top edge of a standing part (static-fe bearingOnTop); with no grain
 * direction set, the worse way. The worst of them counts where it is higher than the part's bending: its utilisation, its
 * rating, `pressed`. Where the material gives no compressive strength (a sheet), the pressure under a post (POST_SLENDERNESS)
 * is not checked and the part is unsure ('druck'). Before, the pressure under a post was rated only where the part under
 * it stood on edge or lay on a board over its whole face: a sill flat on the floor read 0 %, a sill spanning between blocks
 * 2.3 % (its bending) where the post presses it at 28 %. A section, a pin, a line and an appliance are no such load.
 */
function pressedAcross(m: Member, members: Member[], solved: Outcome): Outcome {
  const r = solved.result
  if (!r || !m.longTerm || m.section || (r.status !== 'ok' && r.status !== 'warning' && r.status !== 'critical')) return solved
  const byId = new Map(members.map((x) => [x.raw.id, x]))
  const givers = new Map<string, { F: number; rects: Rect[] }>()
  for (const l of m.received) {
    const g = byId.get(l.from)
    // what stands on its top: not a lying part (a layer, a bed), not an appliance, not what hangs under it
    if (!g || g.lying || g.body || Math.abs(l.y - m.box.y1) > MIN_OVERLAP_MM) continue
    const region = clip(l.contact && rectArea(l.contact) > 0 ? l.contact : l.rect, m.box)
    if (!region || !(rectArea(region) > 0)) continue
    const e = givers.get(l.from) ?? { F: 0, rects: [] }
    e.F += l.F
    if (!e.rects.some((x) => x.x0 === region.x0 && x.x1 === region.x1 && x.z0 === region.z0 && x.z1 === region.z1)) e.rects.push(region)
    givers.set(l.from, e)
  }
  if (!givers.size) return solved
  const face = footprint(m.box)
  const strength = bearingStrength(m.longTerm)
  // timber across its grain spreads along its grain, the worse way where the grain is not known
  const wood = m.material?.category === 'solid_wood'
  const ways: (HAxis | null)[] = !wood ? [null] : m.grain === 'x' || m.grain === 'z' ? [m.grain] : ['x', 'z']
  const effective = (rects: Rect[], a: HAxis | null): number => {
    const area = coveredArea(face, rects)
    if (a === null) return area
    const a0 = Math.min(...rects.map((x) => lo(x, a))), a1 = Math.max(...rects.map((x) => hi(x, a)))
    const len = a1 - a0
    if (!(len > 0)) return area
    const grown = len + Math.min(BEARING_SPREAD_MM, a0 - lo(m.box, a)) + Math.min(BEARING_SPREAD_MM, hi(m.box, a) - a1)
    return (area * grown) / len
  }
  // where its material gives no compressive strength across its plane, the bearing under a post is not known (a post: a
  // standing part at least three times as high as its larger side in plan); a panel or a rail standing on it spreads its
  // load along its length, and is not asked
  const post = (id: string): boolean => {
    const b = byId.get(id)!.box
    return b.y1 - b.y0 >= POST_SLENDERNESS * Math.max(b.x1 - b.x0, b.z1 - b.z0)
  }
  let worst: { by: string; F: number; pressure: number; rects: Rect[] } | null = null
  for (const [by, g] of [...givers].sort((p, q) => byKey(p, q, (x) => x[0]))) {
    if (!(g.F > 0) || (!strength && !post(by))) continue
    const pressure = Math.max(...ways.map((a) => g.F / effective(g.rects, a)))
    if (!worst || pressure > worst.pressure) worst = { by, F: g.F, pressure, rects: g.rects }
  }
  if (!worst) return solved
  const pressed = { by: worst.by, pressure: worst.pressure, ...(strength ? { strength } : {}) }
  if (!strength) {
    const count = [...givers.keys()].filter(post).length
    const doubt: [string, StaticUnsure] = [m.raw.id, { reason: 'druck', withId: worst.by, kg: Math.round((worst.F / GRAVITY) * 10) / 10, pressure: worst.pressure, count }]
    return { ...solved, result: { ...r, pressed }, assumed: [...(solved.assumed ?? []), doubt] }
  }
  const u = worst.pressure / strength
  if (!(u > r.uMax)) return solved
  // the field shows it where it presses: the nodes in its region, else the nearest; a part not bent shows it all over
  const f = r.field, na = f.a.length
  const field = { ...f, u: Float32Array.from(f.u) }
  const inside = (n: number): boolean => worst!.rects.some((x) => f.a[n % na] >= x.x0 - MIN_OVERLAP_MM && f.a[n % na] <= x.x1 + MIN_OVERLAP_MM && f.b[Math.floor(n / na)] >= x.z0 - MIN_OVERLAP_MM && f.b[Math.floor(n / na)] <= x.z1 + MIN_OVERLAP_MM)
  const mid = { x: (worst.rects[0].x0 + worst.rects[0].x1) / 2, z: (worst.rects[0].z0 + worst.rects[0].z1) / 2 }
  let nearest = 0
  for (let n = 0; n < field.u.length; n++) {
    if (r.model === 'none' || inside(n)) field.u[n] = Math.max(field.u[n], u)
    if (Math.hypot(f.a[n % na] - mid.x, f.b[Math.floor(n / na)] - mid.z) < Math.hypot(f.a[nearest % na] - mid.x, f.b[Math.floor(nearest / na)] - mid.z)) nearest = n
  }
  field.u[nearest] = Math.max(field.u[nearest], u)
  const ratio = r.allowableDeflectionMm > 0 ? r.deflectionMm / (r.allowableDeflectionMm * r.deflectionLimit) : 0
  const status = rateMember(u, ratio, r.gammaM, limitsOf(r))
  const rank = (s: StaticStatus): number => RANK[s] ?? 0
  return {
    ...solved,
    result: {
      ...r, field, uMax: u, governing: 'stress', status: rank(status) > rank(r.status) ? status : r.status,
      maxAt: { x: mid.x, y: m.box.y1, z: mid.z }, maxLocal: { a: mid.x - m.box.x0, b: mid.z - m.box.z0 },
      // a thicker part is pressed as much: thicker does not help
      minThicknessMm: status === 'ok' ? r.minThicknessMm : Infinity,
      pressed
    }
  }
}

/** Each part's result from its section's (`whole`, the result of the part it is computed with; decision 0305) */
function sectionResults(m: Member, whole: BoardStatic, members: Member[], owns: OwnLoads[]): BoardStatic[] {
  const s = m.section!
  const parts = s.parts.map((i) => members[i])
  const mine = partReactions(whole.reactions, parts.map((q, k) => ({ id: q.raw.id, box: q.box, receivers: s.receivers[k] })))
  return parts.map((q) => partResult(whole, baseResult(q, whole.status, whole.totalLoadN, owns[q.index], members), q.lying,
    mine.get(q.raw.id) ?? [], parts.filter((x) => x !== q).map((x) => x.raw.id)))
}

/** Runs the load simulation over `boards` (normally those of the visible assemblies). */
/** Orders two items by a text key (locale-free, so the same everywhere). */
function byKey<T>(p: T, q: T, key: (x: T) => string): number {
  const a = key(p), b = key(q)
  return a < b ? -1 : a > b ? 1 : 0
}

/** Sorts `list` in place by a text key as byKey does, each key written once instead of at every comparison; the sort
 *  is stable, so the order is the one byKey gives. */
function sortByKey<T>(list: T[], key: (x: T) => string): void {
  if (list.length < 2) return
  const keyed = list.map((x) => ({ x, k: key(x) }))
  keyed.sort((p, q) => (p.k < q.k ? -1 : p.k > q.k ? 1 : 0))
  for (let i = 0; i < keyed.length; i++) list[i] = keyed[i].x
}

/**
 * Every list a board brings into its computation is put in an order that follows from the boards' ids and
 * geometry, never from their place in the file: the same model gives the same numbers whatever order its
 * boards were drawn in (guarded by tests/unit/statics-selfcheck).
 */
function canonicalLists(members: Member[]): void {
  const id = (i: number): string => (i >= 0 ? members[i].raw.id : '')
  const r = (x: Rect): string => `${x.x0}|${x.z0}|${x.x1}|${x.z1}`
  for (const m of members) {
    sortByKey(m.supports, (s) => `${s.kind}|${id(s.by)}|${r(s.rect)}|${s.y0}|${s.y1}`)
    sortByKey(m.layers, (l) => `${id(l.index)}|${r(l.rect)}`)
    sortByKey(m.covers, r)
    sortByKey(m.joints, (j) => JSON.stringify(j))
    sortByKey(m.braces, (j) => JSON.stringify(j))
    sortByKey(m.air, (x) => `${id(x.by)}|${x.kind}|${x.mm}`)
    sortByKey(m.unproven, (x) => `${id(x.by)}|${x.at.x}|${x.at.y}|${x.at.z}`)
  }
}

/**
 * The load simulation. Loops (boards carrying each other) are closed by repeated passes (loopPasses); where one
 * does not settle it has to be broken somewhere, and which board of it is computed first is a choice. The run is
 * made both ways (ties by id up and down). A board both ways rate alike shows the worse numbers of the two, marked
 * unsure ('wahl') with the other value; one they rate differently is not known ('notChecked', reason loop, with both;
 * decision 0311), never the worse as its rating. The counts follow what is shown.
 */
export function simulateStatics(boards: Board[], options: SimulationOptions): StaticSimulation {
  const { stabilityInput, ...a } = simulateOnce(boards, options, false)
  const b = simulateOnce(boards, options, true)
  const results = new Map(a.results)
  const worse = (p: BoardStatic, q: BoardStatic): boolean =>
    (RANK[q.status] ?? NOT_RATED_RANK) > (RANK[p.status] ?? NOT_RATED_RANK) || (q.status === p.status && q.uMax > p.uMax)
  for (const [id, r] of a.results) {
    const o = b.results.get(id)
    if (!o) continue
    const dKg = (o.totalLoadN - r.totalLoadN) / GRAVITY
    // a different status, 1 % utilisation, or 0.5 kg and 2 % of the load: below that it is float noise of the split
    if (o.status === r.status && Math.abs(o.uMax - r.uMax) < 0.01 && Math.abs(dKg) < Math.max(0.5, 0.02 * r.totalLoadN / GRAVITY)) continue
    const [shown, other] = worse(r, o) ? [o, r] : [r, o]
    const kg = Math.round(((other.totalLoadN - shown.totalLoadN) / GRAVITY) * 10) / 10
    // two ratings: which state the loop is in is not known, so neither is the part's rating (decision 0311)
    if (shown.status !== other.status && LOOP_RATED.includes(shown.status) && LOOP_RATED.includes(other.status)) {
      const way = (x: BoardStatic): LoopWay => ({ status: x.status, uMax: x.uMax, loadKg: Math.round((x.totalLoadN / GRAVITY) * 10) / 10 })
      results.set(id, { ...shown, status: 'notChecked', notChecked: { reason: 'loop', ways: [way(shown), way(other)] } })
      continue
    }
    results.set(id, { ...shown, unsure: [...(shown.unsure ?? []), { reason: 'wahl', withId: '', kg, uOther: Math.round(other.uMax * 1000) / 1000 }] })
  }
  const count = (s: StaticStatus): number => [...results.values()].filter((r) => r.status === s).length
  const sim: StaticSimulation = {
    ...a, results, critical: count('critical'), warning: count('warning'), unsupported: count('unsupported'),
    stability: pieceStability(stabilityInput, results, options.outsideLoad),
    durationMs: a.durationMs + b.durationMs, solved: a.solved + b.solved, unsureCount: [...results.values()].filter((r) => r.unsure).length,
    pathBroken: [...results.values()].filter((r) => r.loadPath).length
  }
  return options.contacts === false ? sim : withContacts(sim, boards, options)
}

/** The statuses the two orders of a loop can disagree on (decision 0311): a rating, or no adequate support */
const LOOP_RATED: readonly StaticStatus[] = ['ok', 'warning', 'critical', 'unsupported']

/** Where a status that is not rated ranks against the ratings (RANK): not checked is no better than unsupported */
const NOT_RATED_RANK = 3

/** Ids that occur more than once, sorted */
const duplicates = (ids: string[]): string[] => [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))].sort()

const noContacts = (): Record<ContactClass, number> => ({ problem: 0, unproven: 0, unknown: 0, movable: 0, harmless: 0 })
/** Ratings in order: a contact helps a board when a connection there gives a lower one */
const RANK: Partial<Record<StaticStatus, number>> = { ok: 0, warning: 1, critical: 2, unsupported: 3 }
/** A connection there carries the board, though its rating may stay a warning */
const CARRIED_RANK = 1
/** Less than this share of the utilisation left with a connection: the contact is on the board's load path */
const HELPS_RATIO = 0.9
const SCREW_JOINTS: (JointType | undefined)[] = ['screw', 'pocket_screw']
/** What carries a part that is to stay removable: it rests on it, nothing holds it down */
const CARRIES_REMOVABLE: readonly SupportRemedy[] = ['pins', 'cleat', 'dado']
const CONTACT_ORDER = Object.keys(noContacts()) as ContactClass[]

/** What carries a part that moves: check its runner, hinge or shelf pins, or enter a fitting where the model has none */
function fittingFor(by: MovesBy[]): StaticContact['remedies'] {
  const of = (m: MovesBy): SupportRemedy => (m === 'slides' ? 'runner' : m === 'hinges' ? 'hinge' : m === 'pins' ? 'pins' : 'fitting')
  return [...new Set(by.map(of))].map((remedy) => ({ remedy, fits: true, inUse: false }))
}

/**
 * What tells that a board moves (MovesBy), or null: from its hardware and role, never from its name. Shelf pins make a
 * lying board a loose shelf; on a standing board (pins entered on the side panel instead of on the shelf) they move
 * nothing (decision 0407)
 */
function movesBy(b: Board, customHardware?: CustomHardwareItem[]): MovesBy | null {
  if (carriesHardware(b, 'slides', customHardware)) return 'slides'
  if (carriesHardware(b, 'hinges', customHardware)) return 'hinges'
  if (hasShelfPins(b, customHardware) && lies(b)) return 'pins'
  if (carriesHardware(b, 'handles', customHardware)) return 'handles'
  return b.role === 'drawer' ? 'drawer' : null
}

/** A board lies as the statics reads it (Member.lying): its thickness vertical, after its turn */
function lies(b: Board): boolean {
  const w = worldAligned(b)
  return boardFace({ width: w.width, height: w.height, depth: w.depth }).thicknessAxis === 'height' && w.height < Math.max(w.width, w.depth)
}

/**
 * The contacts of a run (BoardStatic.unproven, and screw joints without a screw), one report per pair, each
 * with what it means (ContactClass). Whether a board needs a contact is computed: once more with a screw at
 * every contact a board that is not ok reports; a board that is carried then (or clearly less used) needs it.
 * Nothing in the model is changed.
 */
function withContacts(sim: StaticSimulation, boards: Board[], options: SimulationOptions): StaticSimulation {
  const byId = new Map(boards.map((b) => [b.id, b]))
  type Pair = { ids: [string, string]; kind: StaticContact['kind']; sides: Map<string, UnprovenSupport>; at?: StaticContact['at'] }
  const pairs = new Map<string, Pair>()
  for (const r of sim.results.values()) {
    for (const u of r.unproven ?? []) {
      const key = idPair(r.boardId, u.by)
      const p = pairs.get(key) ?? { ids: [r.boardId, u.by].sort() as [string, string], kind: 'end', sides: new Map() }
      p.sides.set(r.boardId, u)
      if (u.kind !== 'end') p.kind = u.kind
      pairs.set(key, p)
    }
  }
  // a joint of a screw kind without a screw entered: it holds nothing, and which screw is meant is not known; reported
  // also where the boards do not need it (then it is harmless), so the plan can be completed
  for (const j of sizedJoints(options.joints ?? []).sort((p, q) => byKey(p, q, (x) => idPair(x.boardA, x.boardB)))) {
    const key = idPair(j.boardA, j.boardB)
    if (!SCREW_JOINTS.includes(j.type) || (j.fasteners?.length ?? 0) > 0 || !byId.has(j.boardA) || !byId.has(j.boardB) || pairs.has(key)) continue
    const at = j.position ?? byId.get(j.boardA)!.position
    pairs.set(key, { ids: [j.boardA, j.boardB], kind: 'screwless', sides: new Map(), at: { x: at.x, y: at.y, z: at.z } })
  }
  if (!pairs.size) return sim

  const status = (id: string): StaticStatus | undefined => sim.results.get(id)?.status
  // not rated, and no connection is tried: all but a part that hangs on what lies on it for want of a second support of
  // its own (decision 0315), which a connection at an open contact may give it, and a post whose top nothing holds, which one may hold
  const notRated = (id: string): boolean => RANK[status(id)!] === undefined && !['onItsLoad', 'freeTop'].includes(sim.results.get(id)?.notChecked?.reason ?? '')
  const moving = new Map(boards.map((b) => [b.id, movesBy(b, options.customHardware)]))
  const isBox = (m: MovesBy | null | undefined): boolean => m === 'slides' || m === 'drawer'
  // a fixed pair (neither moves, or a drawer box and its own front) or what it means already
  const fixedOrClass = (p: Pair): Pick<StaticContact, 'a' | 'class' | 'why' | 'remedies'> | null => {
    // laid in loose or on a bed on purpose (JointType loose, bed): what carries it is a support that leaves it
    // removable (shelf pins, a cleat, a groove), never a screw, bracket or dowel
    if (p.kind === 'loose' || p.kind === 'bed') {
      const a = [...p.sides.keys()].sort()[0] ?? p.ids[0]
      const fit = (p.sides.get(a)?.remedies ?? []).filter((r) => r.fits && CARRIES_REMOVABLE.includes(r.remedy))
      return { a, class: 'movable', why: { code: p.kind, board: a }, remedies: fit.length ? fit : [{ remedy: 'below', fits: false, inUse: false }] }
    }
    const [x, y] = p.ids, mx = moving.get(x), my = moving.get(y)
    if (mx && my) {
      // a loose shelf on pins is never one part with another: nothing goes between them
      if (mx === 'pins' || my === 'pins') return { a: x, class: 'movable', why: { code: 'bothMove' }, remedies: fittingFor([mx, my]) }
      // a drawer box and its front stored together are one part: their contact is judged like a fixed one
      const ax = options.assemblyOf?.[x], ay = options.assemblyOf?.[y]
      if (ax && ay && ax === ay && (isBox(mx) || isBox(my))) return null
      // otherwise the model does not tell whether they are one part (a front screwed to its box) or move apart:
      // hardware and role are hints, they prove neither, so no "no fastener needed" either
      return { a: x, class: 'unknown', why: { code: 'unitUnknown' }, remedies: [] }
    }
    if (mx || my) {
      const a = mx ? x : y, by = (mx ?? my)!
      // a handle alone does not make a part move: a fixed front has handles too; whether this one moves is not known
      if (by === 'handles') return { a, class: 'unknown', why: { code: 'handleOnly', board: a }, remedies: [{ remedy: 'fitting', fits: false, inUse: false }] }
      return { a, class: 'movable', why: { code: 'moves', board: a, by }, remedies: fittingFor([by]) }
    }
    return null
  }
  // carried: rated ok or warning, and its load reaches the floor (no BoardStatic.loadPath: every board it goes into
  // has a support and a way on down, also through appliance placeholders; a loop reaches it only through an exit)
  const carriedIn = (res: Map<string, BoardStatic>): ((id: string) => boolean) =>
    (id) => (RANK[res.get(id)?.status ?? 'unsupported'] ?? 9) <= CARRIED_RANK && !res.get(id)?.loadPath
  const carried0 = carriedIn(sim.results)
  const needing = (p: Pair): string[] => [...p.sides.keys()].filter((id) => status(id) !== 'ok' || !carried0(id)).sort()

  // once more with a connection at every fixed contact that a board not ok reports
  const pre = new Map([...pairs].map(([k, p]) => [k, fixedOrClass(p)]))
  // once more per board that needs a contact, with a connection at its own contacts only: what one board would
  // need is never mixed with what fixes another (a candidate by size, not a proof that it holds)
  const extraFor = new Map<string, JointIn[]>()
  for (const [k, p] of [...pairs].sort((u, v) => byKey(u, v, (x) => x[0]))) {
    if (pre.get(k)) continue
    for (const id of needing(p)) {
      if (notRated(id)) continue
      extraFor.set(id, [...(extraFor.get(id) ?? []), { boardA: p.ids[0], boardB: p.ids[1], type: 'screw', fasteners: [{ type: 'wood_screw' }] }])
    }
  }
  const runs = new Map([...extraFor].map(([id, extra]) => [id, simulateOnce(boards, { ...options, joints: [...(options.joints ?? []), ...extra] }, false).results]))
  const joinedFor = (id: string): Map<string, BoardStatic> => runs.get(id) ?? new Map<string, BoardStatic>()
  // the parts of a drawer box its runner pair carries (decision 0121): inside it a contact is judged like a fixed one
  const onRunner = new Set([...sim.results.values()].flatMap((r) => (r.runner?.state === 'carried' ? r.runner.parts : [])))
  const unitBy = (p: Pair): MovesBy | null => (moving.get(p.ids[0]) && moving.get(p.ids[1]) && !(onRunner.has(p.ids[0]) && onRunner.has(p.ids[1]))
    ? (isBox(moving.get(p.ids[0])) ? moving.get(p.ids[0])! : moving.get(p.ids[1])!) : null)

  const contacts: StaticContact[] = []
  for (const [key, p] of pairs) {
    const first = [...p.sides.keys()].sort()[0] ?? p.ids[0]
    let c = pre.get(key)
    if (!c) {
      const need = needing(p)
      const hung = need.find(notRated)
      // not checked for its material, or for a grain direction the rating depends on (BoardStatic.notChecked)
      if (hung) c = { a: hung, class: 'unknown', why: { code: sim.results.get(hung)?.notChecked?.reason === 'grain' ? 'grainUnknown' : 'notChecked', board: hung }, remedies: [] }
      else if (!need.length) c = { a: first, class: 'harmless', why: { code: 'carried' }, remedies: [] }
      else {
        const side = need.map((id) => {
          const s0 = status(id)!, r0 = sim.results.get(id)!, r1 = joinedFor(id).get(id)
          const s1 = r1?.status ?? s0, c0 = carried0(id), c1 = !!r1 && carriedIn(joinedFor(id))(id)
          const helps = (!c0 && c1) || (RANK[s1] ?? 9) < RANK[s0]! || (s0 !== 'unsupported' && !!r1 && r1.uMax < HELPS_RATIO * r0.uMax)
          const cls: ContactClass = !helps ? (s0 === 'unsupported' ? 'problem' : 'harmless') : c1 ? 'unproven' : 'problem'
          // inside a moving part that only its fitting carries, the calculation cannot tell
          return { id, s0, s1, cls: unitBy(p) && !c1 ? 'unknown' as const : cls }
        }).sort((u, v) => CONTACT_ORDER.indexOf(u.cls) - CONTACT_ORDER.indexOf(v.cls))[0]
        const own = p.sides.get(side.id)!
        c = side.cls === 'unknown'
          ? { a: side.id, class: 'unknown', why: { code: 'onFitting', board: side.id, by: unitBy(p)! }, remedies: own.remedies }
          : side.cls === 'harmless'
          ? { a: side.id, class: 'harmless', why: { code: 'elsewhere', board: side.id }, remedies: [] }
          : side.cls === 'unproven'
            ? { a: side.id, class: 'unproven', why: { code: 'joinHelps', board: side.id, without: side.s0, with: side.s1 }, remedies: own.remedies }
            : { a: side.id, class: 'problem', why: { code: 'stillFails', board: side.id, without: side.s0, with: side.s1 }, remedies: [{ remedy: 'below', fits: false, inUse: false }] }
      }
    }
    // a screw joint without its screw that a board needs: enter the screw (the joint type says it is meant to be one)
    if (p.kind === 'screwless' && c.class === 'unproven' && c.why.code === 'joinHelps') {
      c = { ...c, why: { ...c.why, code: 'noScrew' }, remedies: [{ remedy: 'screw', fits: true, inUse: true }] }
    }
    const b = p.ids[0] === c.a ? p.ids[1] : p.ids[0]
    contacts.push({ ...c, b, kind: p.kind, key: `${p.ids[0]}|${p.ids[1]}|${p.kind}`, at: p.sides.get(c.a)?.at ?? p.sides.get(first)?.at ?? p.at! })
  }
  contacts.sort((u, v) => CONTACT_ORDER.indexOf(u.class) - CONTACT_ORDER.indexOf(v.class) || (u.a < v.a ? -1 : u.a > v.a ? 1 : u.b < v.b ? -1 : u.b > v.b ? 1 : 0))
  const classOf = new Map(contacts.map((c) => [idPair(c.a, c.b), c.class]))
  const results = new Map(sim.results)
  for (const [id, r] of sim.results) {
    if (r.unproven) results.set(id, { ...r, unproven: r.unproven.map((u) => ({ ...u, class: classOf.get(idPair(id, u.by)) })) })
  }
  const contactCounts = noContacts()
  for (const c of contacts) contactCounts[c.class]++
  return { ...sim, results, contacts, contactCounts, unprovenCount: contacts.length }
}

/**
 * Where the load of each board ends when it does not reach the floor (BoardStatic.loadPath): every board its load
 * goes into, directly or through others, must have a support (not rated 'unsupported', an appliance placeholder
 * with a support) and a way on to the floor; those that do not are where it ends. A loop that hands its load on
 * to the floor somewhere reaches it.
 */
function loadPathEnds(members: Member[], results: Map<string, BoardStatic>, flows: Map<string, string[]>, down: Set<string>): Map<string, NonNullable<BoardStatic['loadPath']>> {
  const dead = (id: string): boolean => {
    const r = results.get(id)
    if (r) return r.status === 'unsupported'
    const m = members.find((x) => x.raw.id === id)
    return !m || m.supports.length === 0
  }
  // boards from which some load goes on to the floor (backwards from what stands on it)
  const back = new Map<string, string[]>()
  for (const [from, tos] of flows) for (const to of tos) back.set(to, [...(back.get(to) ?? []), from])
  const reaches = new Set<string>(), queue = [...down]
  for (const id of queue) {
    if (reaches.has(id) || dead(id)) continue
    reaches.add(id)
    queue.push(...(back.get(id) ?? []))
  }
  /** Every board the load of `id` goes into, directly or through others */
  const closure = (id: string): string[] => {
    const seen = new Set<string>([id]), walk = [...(flows.get(id) ?? [])]
    for (const x of walk) {
      if (seen.has(x)) continue
      seen.add(x)
      if (!dead(x)) walk.push(...(flows.get(x) ?? []))
    }
    return [...seen]
  }
  /** The shortest way from `id` along what it hands on to the first of `ends` (breadth first, ties by id), that one last */
  const chainTo = (id: string, ends: Set<string>): string[] => {
    const prev = new Map<string, string>([[id, '']]), queue = [id]
    for (let k = 0; k < queue.length; k++) {
      const x = queue[k]
      if (x !== id && ends.has(x)) {
        const path: string[] = []
        for (let y = x; y !== id; y = prev.get(y)!) path.unshift(y)
        return path
      }
      if (x !== id && dead(x)) continue
      for (const to of [...(flows.get(x) ?? [])].sort()) if (!prev.has(to)) { prev.set(to, x); queue.push(to) }
    }
    return []
  }
  /** Why the load ends in `id`: its own reason when it has no adequate support (an appliance placeholder nothing holds:
   *  'nothing'), else it has a support but no way on */
  const whyEnds = (id: string): NonNullable<BoardStatic['loadPath']>['why'] => {
    const r = results.get(id)
    if (r) return r.status === 'unsupported' ? r.unsupported ?? 'nothing' : 'noWay'
    return members.find((x) => x.raw.id === id)?.supports.length ? 'noWay' : 'nothing'
  }
  const out = new Map<string, NonNullable<BoardStatic['loadPath']>>()
  for (const m of members) {
    const id = m.raw.id
    if (!flows.get(id)?.length && !down.has(id)) continue   // it hands nothing anywhere: its own status says why
    if (reaches.has(id) && closure(id).every((x) => reaches.has(x))) continue
    // where it ends: the parts without support it goes into; else those that hand it nowhere; else the loop itself
    const all = closure(id).filter((x) => x !== id)
    const deadEnds = all.filter(dead)
    const stuckIn = all.filter((x) => !reaches.has(x) && !(flows.get(x)?.length) && !down.has(x))
    const endsIn = (deadEnds.length ? deadEnds : stuckIn.length ? stuckIn : all.filter((x) => !reaches.has(x)))
    const list = (endsIn.length ? endsIn : [id]).sort()
    const chain = chainTo(id, new Set(list))
    out.set(id, { endsIn: list, chain, why: whyEnds(chain[chain.length - 1] ?? list[0]) })
  }
  return out
}

/** One pass of simulateOnce (see pass there) */
interface Pass {
  results: Map<string, BoardStatic>
  balance: StaticBalance
  /** What was handed to a board already computed, per giver → receiver, with where it bears */
  drops: Map<string, { from: string; to: string; toIndex: number; N: number; loads: EnteringLoad[] }>
  /** What this pass was fed from the previous one (N) */
  fedN: number
  solved: number
  /** Assumptions found on the way: [board, why it is unsure] */
  assumed: [string, StaticUnsure][]
  clampedOn: { carrier: string; by: string }[]
  unweighed: string[]
  /** Per board (appliance placeholders too), the boards it hands load to, pressing or pulling, and those that hand load to the floor */
  flows: Map<string, string[]>
  down: Set<string>
  /**
   * Pulls nothing held (decision 0122): per board that ended with less than nothing (pulled up by more than it weighs,
   * with nothing that holds it down: no support that pulls, the floor), the boards whose joints pulled on it
   */
  unheld: Map<number, Set<number>>
}

/**
 * Where what a part carries and does not hand to other parts (`restN`) goes in the load balance (StaticBalance; C1 of the
 * audit of 2 Dec 2026). A part on the floor and a wall fixing (`down`) hands each what its solution hands it (`solved`: the
 * forces of its own solution there, Outcome.downN); without such a solution, all of the rest goes to the floor; a part on a
 * wall alone hands the wall all of it. A part without a way down keeps it (stuckN). What a solution hands on nowhere, more
 * than float noise, is lost (lostN, also in stuckN): it does not reach the floor, so the balance says so, and the part is
 * unsure ('verloren'). Before, it went to the floor unseen: a post that carried a rail in a notch handed on its own weight
 * only, and the floor still received the rail's.
 */
export function balanceShare(restN: number, down: boolean, onFloor: boolean, onWall: boolean, solved?: { floorN: number; wallN: number }): { floorN: number; wallN: number; stuckN: number; lostN: number } {
  const unsolved = solved ? restN - solved.floorN - solved.wallN : 0
  const lostN = unsolved > UNHELD_N ? unsolved : 0
  const kept = restN - lostN
  if (!down) return { floorN: 0, wallN: 0, stuckN: restN, lostN }
  const wallN = !onWall ? 0 : !onFloor ? kept : solved ? solved.wallN : 0
  return { floorN: kept - wallN, wallN, stuckN: lostN, lostN }
}

/** A loop is closed when what it hands round changes by less than this between two passes (N, about 5 g). */
const LOOP_CLOSED_N = 0.05
/** At most this many passes to close the loops; a loop that does not settle by then is reported as before. */
const MAX_LOOP_PASSES = 30
/** A loop settles when what it hands round shrinks at least to this share with each pass. */
const LOOP_SETTLES = 0.5
/** Less than this (N) left in a part is float noise of the split; more is a pull nothing holds (decision 0122) */
const UNHELD_N = 0.05
/** At most this many runs to find the pulls nothing holds: each run takes one more step along a chain of pulls */
const MAX_PULL_ROUNDS = 12
/** A follow-on note ('folge') only where the missing load is at least this much (kg) and this share of the board's load */
const FOLGE_MIN_KG = 0.5
const FOLGE_SHARE = 0.02

/**
 * Closes the loops of boards that carry each other: the first pass breaks each loop at one board and hands what
 * reaches a board already computed to the next pass, which gives it to that board from the start; repeated until
 * what goes round no longer changes. Then nothing is lost: the balance closes and the numbers are those of the
 * whole loop, in either processing order. A loop that does not settle (two boards that only hold each other up)
 * keeps the result of the first pass and its loss, reported as unsure ('kreis') as before.
 */
function loopPasses(pass: (feed: Map<number, EnteringLoad[]>) => Pass, mutual: Set<string>): { final: Pass; residual: { from: string; to: string; N: number }[]; fed: Map<string, number> } {
  const first = pass(new Map())
  const residualOf = (p: Pass, fed: Map<string, number>): { from: string; to: string; N: number }[] => {
    const keys = new Set([...p.drops.keys(), ...fed.keys()])
    return [...keys].sort().map((k) => {
      const d = p.drops.get(k)
      const [from, to] = d ? [d.from, d.to] : k.split('|')
      return { from, to, N: Math.abs((d?.N ?? 0) - (fed.get(k) ?? 0)) }
    })
  }
  const total = (r: { N: number }[]): number => r.reduce((s, x) => s + x.N, 0)
  // pairs whose loop does not settle: what goes round must at least halve with every pass; two boards resting on
  // each other's ends a few millimetres apart hand nearly all of it back and would only pile up load that is not
  // there. Such a pair is no longer fed: its loss stays, reported as unsure ('kreis'), the other loops still close
  const stuck = new Set<string>(mutual)
  let last = first, fed = new Map<string, number>(), residual = residualOf(first, fed)
  let solved = first.solved
  const open = (r: { from: string; to: string; N: number }[]): number => total(r.filter((x) => !stuck.has(`${x.from}|${x.to}`)))
  // a pair fed in the last pass that has just been found not to settle: one more pass without feeding it, so the last
  // pass feeds only loops that close (else what it was fed and no longer hands round would be load from nowhere)
  const fedStuck = (): boolean => [...fed.keys()].some((key) => stuck.has(key))
  for (let k = 1; k < MAX_LOOP_PASSES && (open(residual) >= LOOP_CLOSED_N || fedStuck()); k++) {
    const feed = new Map<number, EnteringLoad[]>()
    for (const [key, d] of last.drops) if (d.toIndex >= 0 && !stuck.has(key)) feed.set(d.toIndex, [...(feed.get(d.toIndex) ?? []), ...d.loads])
    fed = new Map([...last.drops].filter(([key]) => !stuck.has(key)).map(([key, d]) => [key, d.N]))
    const before = new Map(residual.map((x) => [`${x.from}|${x.to}`, x.N]))
    const next = pass(feed)
    solved += next.solved
    last = next
    residual = residualOf(next, fed)
    for (const x of residual) {
      const key = `${x.from}|${x.to}`
      if (x.N >= LOOP_CLOSED_N && x.N > LOOP_SETTLES * (before.get(key) ?? 0)) stuck.add(key)
    }
  }
  if (open(residual) >= LOOP_CLOSED_N || fedStuck()) {
    // it does not settle at all: keep the first pass and its loss, reported as unsure ('kreis')
    const again = pass(new Map())
    return { final: { ...again, solved: solved + again.solved }, residual: residualOf(again, new Map()), fed: new Map() }
  }
  // the pairs that were not fed lose what they hand round, as in the first pass
  return { final: { ...last, solved }, residual, fed }
}

function simulateOnce(boards: Board[], options: SimulationOptions, desc: boolean): StaticSimulation & { stabilityInput: StabilityInput } {
  const t0 = performance.now()
  const members = boards.map((b, i) => buildMember(b, i, options))
  const pinsInModel = members.some((m) => m.pins)
  const indexById = new Map(members.map((m) => [m.raw.id, m.index]))
  const all = throughJoints(madeJoints(sizedJoints(options.joints ?? []), members), members)
  const pairs = pairJoints(all, members)
  const explain = gapExplainer(options, pairs)
  findSupports(members, explain, pairs)
  bindRunners(members, pairs, options)
  // the sections are read before who carries whom is decided: their parts stand and are held as one body (decision 0316)
  const sections = planSections(members, pairs.values(), all, (i) => sectionFree(members[i]))
  applyJoints(members, pairs, explain, sections.groups)
  reportLooseJoints(members, pairs)
  reportBareContacts(members, pairs)
  // a part turned at an angle touches where its real box does, not its bounding box (decision 0309)
  realContacts(members)
  canonicalLists(members)
  // what rests on an elastic or removable bed (JointType bed): computed as on rigid supports, which it is not
  const onBed = members.flatMap((m) => [...new Set(m.supports.filter((s) => s.by >= 0 && pairs.get(idPair(m.raw.id, members[s.by].raw.id))?.bed).map((s) => members[s.by].raw.id))]
    .sort().map((by) => ({ id: m.raw.id, by })))
  // a layer of a layer bends with the board under both (decision 0306)
  flattenLayers(members)
  // parts joined along their length are computed as one section during the run (decision 0305)
  const contacts = members.map((m) => m.supports)
  const unbindSections = bindSections(members, sections)
  // the standing parts whose top nothing holds sideways, by the contacts and joints of every part itself (decision 0471)
  findFreeTops(members, sections.groups, contacts)
  // a part with a support of its own at one place only that hangs for the rest on what lies on it is not known (decision 0315)
  heldByItsLoad(members)
  // the stone limit goes down the build-up to the parts that carry it (decision 0308)
  for (const i of stoneCarriers(members)) members[i].underStone = true
  // a block fixed to the side of another part is carried in shear by its joint (decision 0313)
  const rated = (m: Member): boolean => !!m.material && missingValues(m.material).length === 0 && !m.body && !turnedOffGrid(m.raw)
  const planeAxis = (m: Member): HAxis => (m.face.thicknessAxis === 'width' ? 'z' : 'x')
  for (const m of members) {
    if (!rated(m) || m.section || m.inSection !== undefined || m.cuts.length || m.carry.length || m.raw.carriesNothing) continue
    const b = bracketOf({ box: m.box, lying: m.lying, along: planeAxis(m), supports: m.supports },
      (by) => all.filter((j) => idPair(j.boardA, j.boardB) === idPair(m.raw.id, members[by].raw.id)).flatMap((j) => j.fasteners ?? []),
      (by) => ({ box: members[by].box, lying: members[by].lying, along: planeAxis(members[by]), rated: rated(members[by]) }))
    if (b) m.bracket = b
  }
  // a standing part held by nothing but its joints to one part on its broad face, over its middle, which is no block (one
  // screw, glue, nails): what rests on it acts off that face, across its plane, which its own calculation does not take.
  // It keeps the reading of a cantilever, as one fixed by its edge does (decision 0408). Held at one edge of its broad
  // face (a door on a side), it is a cantilever in its own plane, which its calculation reads
  const heldAcross = new Map<number, number>()
  for (const m of members) {
    if (m.bracket || m.lying || !rated(m) || m.section || m.inSection !== undefined) continue
    const s = m.supports, a = planeAxis(m), t: HAxis = a === 'x' ? 'z' : 'x', middle = (lo(m.box, a) + hi(m.box, a)) / 2
    if (!s.length || s.some((x) => x.kind !== 'joint' || x.by < 0 || x.by !== s[0].by || x.pushOnly)) continue
    if (s.every((x) => hi(x.rect, t) - lo(x.rect, t) <= MIN_OVERLAP_MM)
      && Math.min(...s.map((x) => lo(x.rect, a))) <= middle + MIN_OVERLAP_MM && Math.max(...s.map((x) => hi(x.rect, a))) >= middle - MIN_OVERLAP_MM) heldAcross.set(m.index, s[0].by)
  }
  const unsure = new Map<string, NonNullable<BoardStatic['unsure']>>()
  const doubt = (id: string, entry: NonNullable<BoardStatic['unsure']>[number]): void => {
    const list = unsure.get(id) ?? []
    list.push(entry)
    unsure.set(id, list)
  }
  const order = processingOrder(members, desc)
  // a member's own loads and the shape of its cache key do not change from pass to pass (memberShape)
  const owns = members.map((m) => ownLoads(m, Math.max(0, options.payloadKg)))
  for (const m of members) if (m.section) m.section.own = sectionOwn(m.section.parts.map((i) => owns[i]))
  let shapes: (string | undefined)[] = []

  /**
   * One pass down the processing order. `feed`: the loads the previous pass handed to boards it had already
   * computed (a loop): this pass gives them to those boards from the start, so the loop is closed by repeating
   * the pass until what is handed round no longer changes (loopPasses).
   */
  const pass = (feed: Map<number, EnteringLoad[]>): Pass => {
    const p: Pass = {
      results: new Map(), balance: { inN: 0, floorN: 0, wallN: 0, droppedN: 0, stuckN: 0, unknownWeight: 0 }, drops: new Map(),
      fedN: 0, solved: 0, assumed: [], clampedOn: [], unweighed: [], flows: new Map(), down: new Set(), unheld: new Map()
    }
    const processed = new Array<boolean>(members.length).fill(false)
    for (const m of members) {
      m.received = (feed.get(m.index) ?? []).map((l) => ({ ...l }))
      p.fedN += m.received.reduce((s, l) => s + l.F, 0)
    }
    for (const i of order) {
      const m = members[i]
      const own = owns[i]
      if (!weightIsKnown(m.raw, m.material)) { p.balance.unknownWeight++; p.unweighed.push(m.raw.id) }
      sortByKey(m.received, (l) => `${l.from}|${l.y}|${l.rect.x0}|${l.rect.z0}|${l.rect.x1}|${l.rect.z1}|${l.F}`)
      p.balance.inN += own.selfN + own.payloadN + own.placed.reduce((sum, x) => sum + x.F, 0)
      const key = memberKey(shapes[i] ??= memberShape(m, own, members), m)
      let outcome = cached(key)
      if (!outcome) {
        outcome = solveMember(m, own, members)
        p.solved++
        remember(key, outcome)
      }
      processed[i] = true
      if (outcome.result) p.results.set(m.raw.id, finite(outcome.result))
      // what the model assumes but does not check: a base held by the carcass, a cantilever held by its joints' moment;
      // of a section it is assumed of every part (decision 0316)
      const ownIds = (m.section?.parts ?? [i]).map((k) => members[k].raw.id)
      if (outcome.result && outcome.fe?.fastened) for (const id of ownIds) p.assumed.push([id, { reason: 'kippen', withId: '', kg: 0 }])
      const onWall = m.supports.some((s) => s.by === WALL)
      // held by a couple in its joints (clamped, or its joint's area pressing beside its row of fasteners that pulls): the
      // moment of that couple is not checked, also where it sits inside one supporting part (decision 0405). Clamped only
      // at the wall, its wall fixings take it, which their capacity covers or 'wand' says is not known
      if (outcome.result && outcome.couple) {
        const carriers = [...new Set(m.supports.filter((s) => s.kind === 'joint' && s.by >= 0).map((s) => members[s.by].raw.id))].sort()
        if (carriers.length || !onWall) for (const id of ownIds) p.assumed.push([id, { reason: 'eingespannt', withId: carriers[0] ?? '', kg: 0, count: carriers.length }])
        for (const c of carriers) p.clampedOn.push({ carrier: c, by: m.raw.id })
      } else if (outcome.result && heldAcross.has(i) && m.received.some((l) => l.F > 0 && l.from !== m.raw.id)) {
        // held on its broad face and loaded from above: a cantilever across its plane (decision 0408)
        const c = members[heldAcross.get(i)!].raw.id
        p.assumed.push([m.raw.id, { reason: 'eingespannt', withId: c, kg: 0, count: 1 }])
        p.clampedOn.push({ carrier: c, by: m.raw.id })
      }
      // a block carried in shear by its joint: what its fasteners hold is not checked; where the part it is fixed to does not
      // take its moment in its own plane, that part says so (decision 0313)
      // what the solution of a part that does not bend assumes (decision 0411): held by the carcass, a share statics does not fix
      for (const entry of outcome.assumed ?? []) p.assumed.push(entry)
      const br = outcome.result?.bracket
      if (br) {
        p.assumed.push([m.raw.id, { reason: 'konsole', withId: br.to, kg: br.kg, count: br.screws, leverMm: br.leverMm }])
        if (!br.momentTaken) p.assumed.push([br.to, { reason: 'konsolmoment', withId: m.raw.id, kg: 0 }])
      }
      // held by wall fixings whose capacity is not given: what they carry is not checked
      const wl = outcome.result?.wallLoad
      if (outcome.result && onWall && outcome.result.status !== 'unsupported' && (!wl || wl.capacityKg === undefined)) {
        p.assumed.push([m.raw.id, { reason: 'wand', withId: '', kg: wl?.kg ?? 0, count: m.carry.reduce((s, f) => s + f.quantity, 0) }])
      }
      if (outcome.fe) {
        m.layers.forEach((l, li) => {
          const k = members[l.index]
          const r = p.results.get(k.raw.id)
          if (r) p.results.set(k.raw.id, layerResult(r, k, outcome.fe!, li))
        })
      }
      let handedN = 0
      // what it hands on, pressing or pulling (decision 0301): a part its joints lift hands the pull to what holds it down,
      // and the load path goes on through it
      p.flows.set(m.raw.id, [...new Set(outcome.transfers.filter((t) => t.load.F > 0 || t.load.F < -UNHELD_N).map((t) => t.toId))].sort())
      for (const t of outcome.transfers) {
        const to = indexById.get(t.toId)
        handedN += t.load.F
        // a receiver already processed can only come from a loop (see processingOrder): the next pass hands it on
        if (to !== undefined && !processed[to]) members[to].received.push({ ...t.load, from: m.raw.id })
        else {
          p.balance.droppedN += t.load.F
          const dk = `${m.raw.id}|${t.toId}`
          const d = p.drops.get(dk) ?? { from: m.raw.id, to: t.toId, toIndex: to ?? -1, N: 0, loads: [] }
          d.N += t.load.F
          d.loads.push({ ...t.load, from: m.raw.id })
          p.drops.set(dk, d)
        }
      }
      // what is not handed on goes to the floor, or stays in a board without a way down
      const carried = outcome.result?.totalLoadN ?? (own.selfN + own.payloadN + own.placed.reduce((sum, x) => sum + x.F, 0) + m.received.reduce((sum, l) => sum + l.F, 0))
      // signed: a board its joints pull up hands the floor less than nothing (the floor holds it down)
      const rest = carried - handedN
      // on the floor and not rated as falling: an appliance standing on the floor hands its weight to the floor
      const rated = outcome.result?.status
      const onFloor = m.supports.some((s) => s.kind === 'floor')
      const down = (onFloor || onWall) && rated !== 'unsupported'
      // to the floor and a wall what its solution hands there; what it hands on nowhere is lost, and the part says so (C1)
      const share = balanceShare(rest, down, onFloor, onWall, outcome.downN)
      p.balance.floorN += share.floorN; p.balance.wallN += share.wallN; p.balance.stuckN += share.stuckN
      if (share.lostN > 0) p.assumed.push([m.raw.id, { reason: 'verloren', withId: '', kg: share.lostN / GRAVITY }])
      if (down) p.down.add(m.raw.id)
      // less than nothing left in a part that does not reach the floor or a wall: a pull it received lifts it and nothing
      // holds it down (a contact only presses, a base held by the carcass assumption hands down only what presses). On
      // the floor that is the carcass assumption ('kippen'): the floor's share is then less, the balance still closes
      if (rest < -UNHELD_N && !down) {
        // a section is lifted as one body (decision 0316): the pulls are those on each of its parts, by the parts outside
        // it (what a part of it hands on to the part it is computed with is no pull of its own)
        for (const k of m.section?.parts ?? [i]) {
          const by = new Set(members[k].received.filter((l) => l.F < 0).flatMap((l) => {
            const g = indexById.get(l.from)
            return g !== undefined && members[g].inSection !== i ? [g] : []
          }))
          if (by.size) p.unheld.set(k, by)
        }
      }
    }
    // what reached the floor includes what was fed in; what is lost is what went round less what came back
    p.balance.droppedN -= p.fedN
    // each part of a section from the section's result (decision 0305)
    for (const m of members) {
      const whole = m.section ? p.results.get(m.raw.id) : undefined
      if (whole) for (const r of sectionResults(m, whole, members, owns)) p.results.set(r.boardId, finite(r))
    }
    return p
  }
  // two boards each resting on the other (ends overlapping a few millimetres): who carries whom is not defined,
  // feeding that loop would hand the same load back and forth; it stays broken and unsure
  const mutual = new Set(members.flatMap((m) => m.supports.filter((s) => s.by >= 0 && members[s.by].supports.some((t) => t.by === m.index))
    .map((s) => `${m.raw.id}|${members[s.by].raw.id}`)))
  // a pull is handed on only where it is held (decision 0122): a joint that pulls on a part nothing holds down (it lifts,
  // or the pull reaches a part already computed in a loop that does not close) presses only, and the run is made again
  let { final, residual, fed: fedLast } = loopPasses(pass, mutual)
  for (let round = 0; round < MAX_PULL_ROUNDS; round++) {
    const fresh: [number, number][] = []
    for (const [receiver, givers] of final.unheld) for (const g of givers) fresh.push([g, receiver])
    // a pull dropped in a loop that did not close: net of what the last pass was fed, it would be load from nowhere
    for (const [key, d] of final.drops) if (d.toIndex >= 0 && d.N - (fedLast.get(key) ?? 0) < -UNHELD_N) fresh.push([indexById.get(d.from)!, d.toIndex])
    let marked = false
    for (const [g, r] of fresh) {
      for (const s of members[g].supports) if (s.by === r && s.kind === 'joint' && !s.pushOnly) { s.pushOnly = true; marked = true }
    }
    if (!marked) break
    shapes = []
    const again = loopPasses(pass, mutual)
    final = { ...again.final, solved: final.solved + again.final.solved }
    residual = again.residual
    fedLast = again.fed
  }
  // what follows reads each part's own supports again
  unbindSections()
  const pressOnly = members.flatMap((m) => [...new Set(m.supports.filter((s) => s.pushOnly).map((s) => members[s.by].raw.id))].sort().map((by) => ({ id: m.raw.id, by })))
  const { results, balance } = final
  const solved = final.solved
  for (const [id, entry] of final.assumed) doubt(id, entry)
  const clampedOn = final.clampedOn
  const unweighed = final.unweighed
  // a pair whose loop did not close to 0.05 kg (below: float noise of the split): both are unsure, with the direction
  const missing = new Map<string, number>()
  for (const d of residual) {
    if (d.N < 0.05 * GRAVITY) continue
    doubt(d.from, { reason: 'kreis', role: 'gab', withId: d.to, kg: d.N / GRAVITY })
    doubt(d.to, { reason: 'kreis', role: 'fehlt', withId: d.from, kg: d.N / GRAVITY })
    missing.set(d.to, (missing.get(d.to) ?? 0) + d.N)
  }
  // ...and everything that carries load from a board missing some is rated without it too (else
  // boards downstream of such a loss would show a clean ok)
  const below = new Map<string, string[]>()
  for (const r of results.values()) below.set(r.boardId, [...new Set(r.reactions.filter((x) => x.to).map((x) => x.to as string))])
  // one note per board: the boards above it that miss load, and how much they miss together
  const upstream = new Map<string, string[]>()
  for (const src of [...missing.keys()].sort()) {
    const seen = new Set<string>([src]), queue = [...(below.get(src) ?? [])]
    while (queue.length) {
      const id = queue.shift() as string
      if (seen.has(id)) continue
      seen.add(id)
      upstream.set(id, [...(upstream.get(id) ?? []), src])
      queue.push(...(below.get(id) ?? []))
    }
  }
  for (const [id, srcs] of upstream) {
    // only where the missing load matters for this board: 0.5 kg and 2 % of what it carries (else every board down
    // to the floor would be unsure for a few grams)
    const kg = srcs.reduce((sum, x) => sum + (missing.get(x) ?? 0), 0) / GRAVITY
    const own = (results.get(id)?.totalLoadN ?? 0) / GRAVITY
    if (kg < Math.max(FOLGE_MIN_KG, FOLGE_SHARE * Math.abs(own))) continue
    doubt(id, { reason: 'folge', withId: srcs[0], kg, count: srcs.length })
  }
  // a part whose weight is not known: what carries it carries an unknown load
  for (const src of unweighed.sort()) {
    const seen = new Set<string>([src]), queue = [...(below.get(src) ?? [])]
    while (queue.length) {
      const id = queue.shift() as string
      if (seen.has(id)) continue
      seen.add(id)
      const known = (unsure.get(id) ?? []).find((u) => u.reason === 'gewicht')
      if (known) known.count = (known.count ?? 1) + 1
      else doubt(id, { reason: 'gewicht', withId: src, kg: 0, count: 1 })
      queue.push(...(below.get(id) ?? []))
    }
  }
  for (const { id, by } of onBed) doubt(id, { reason: 'bett', withId: by, kg: 0 })
  // a joint that would have to pull on a part nothing holds down, computed pressing only
  for (const { id, by } of pressOnly) doubt(id, { reason: 'zug', withId: by, kg: 0 })
  // the board a cantilever is clamped to: the moment of that clamping is not in its own calculation
  for (const { carrier, by } of clampedOn.sort((p, q) => byKey(p, q, (x) => `${x.carrier}|${x.by}`))) doubt(carrier, { reason: 'einspannung', withId: by, kg: 0 })
  // resting on or held by a part turned by other than 90°: that contact is the turned part's bounding box (decision 0309)
  for (const m of members) {
    for (const by of [...new Set(m.supports.filter((s) => s.by >= 0 && turnedOffGrid(members[s.by].raw)).map((s) => members[s.by].raw.id))].sort()) doubt(m.raw.id, { reason: 'schief', withId: by, kg: 0 })
  }
  for (const [id, list] of unsure) {
    const r = results.get(id)
    if (r) results.set(id, { ...r, unsure: list.map((u) => ({ ...u, kg: Math.round(u.kg * 10) / 10 })) })
  }

  // a part nothing holds with fittings the statics reads no connection from: name them, the joint they make is missing
  for (const m of members) {
    const r = results.get(m.raw.id)
    if (!r || r.status !== 'unsupported' || m.supports.length) continue
    const fittings = fittingsNotRead(m.raw, options.customHardware)
    if (fittings.length) results.set(m.raw.id, { ...r, fittingsNotRead: fittings })
  }
  // what each runner pair carries, against its capacity (decision 0121)
  for (const m of members) {
    const pair = m.runner
    const r = pair ? results.get(m.raw.id) : undefined
    if (!pair || !r) continue
    const runner = runnerStatic(pair, members, results)
    let next: BoardStatic = { ...r, runner }
    if (runner.state === 'carried' && runner.capacityKg !== undefined && (runner.kg ?? 0) > runner.capacityKg && (RANK[next.status] ?? NOT_RATED_RANK) < RANK.critical!) next = { ...next, status: 'critical' }
    const notes: StaticUnsure[] = []
    if (runner.state === 'carried' && runner.capacityKg === undefined) notes.push({ reason: 'schiene', withId: '', kg: runner.kg ?? 0, count: runner.quantity })
    if (runner.state === 'carried' && !runner.bridgesMm && runner.deductionMm === undefined) notes.push({ reason: 'spalt', withId: '', kg: Math.max(...(runner.gapsMm ?? []).map((g) => g ?? 0)) })
    if (notes.length) next = { ...next, unsure: [...(next.unsure ?? []), ...notes] }
    results.set(m.raw.id, next)
  }

  // what carries each part, and how that support's capacity is known (decision 0162)
  for (const m of members) {
    const r = results.get(m.raw.id)
    if (!r || !r.reactions.length) continue
    const carriedBy = carriedByOf(m, r, members, pairs, results)
    if (carriedBy.length) results.set(m.raw.id, { ...r, carriedBy })
  }

  // a standing part with air under it, whose joint to the part below connects nothing, and nothing else at its foot: it
  // stands on nothing. Its other joints make it hang on what it was to carry (a post on the rail and the top screwed to
  // it), which read as "ok"; the cause is said here, on the part (decision 0198)
  for (const m of members) {
    const r = results.get(m.raw.id)
    if (!r || r.status === 'unsupported' || !footInAir(m, members)) continue
    results.set(m.raw.id, { ...r, status: 'unsupported', unsupported: 'footInAir' })
  }

  // a part that has a support of its own at one place only and hangs for the rest on the part lying on it: whether it
  // carries that part or hangs on it is not known, so neither is its rating, which read "ok" with its own weight
  // (decision 0315). Its numbers are those of hanging; a part without adequate support keeps that
  for (const m of members) {
    const r = results.get(m.raw.id)
    if (!r || !m.onItsLoad || RANK[r.status] === undefined || r.status === 'unsupported') continue
    const ids = (list: number[]): string[] => list.filter((i) => i >= 0).map((i) => members[i].raw.id).sort()
    results.set(m.raw.id, { ...r, status: 'notChecked', notChecked: { reason: 'onItsLoad', on: ids(m.onItsLoad.on), own: ids(m.onItsLoad.own) } })
  }

  // the load path apart from the board's own use: where its load ends in a part that does not reach the floor
  const ends = loadPathEnds(members, results, final.flows, final.down)
  for (const [id, path] of ends) {
    const r = results.get(id)
    if (r && r.status !== 'unsupported') results.set(id, { ...r, loadPath: path })
  }

  // what the supports were counted across: explained gaps with their width, and the air
  // that was not counted (the rating already follows from solving without it)
  for (const m of members) {
    const r = results.get(m.raw.id)
    if (!r) continue
    const gaps = supportGaps(m, members)
    const air = m.air.map((x): SupportAir => ({ by: members[x.by].raw.id, kind: x.kind, mm: Math.round(x.mm * 10) / 10, ...(x.jointType ? { jointType: x.jointType } : {}), ...(x.pins ? { pins: true as const } : {}), at: x.at }))
    const unproven = m.unproven.map((x): UnprovenSupport => ({
      by: members[x.by].raw.id, kind: x.kind, remedies: remedies(m, members[x.by], x.axis, all, pinsInModel), at: x.at
    }))
    if (gaps.length || air.length || unproven.length) {
      results.set(m.raw.id, { ...r, ...(gaps.length ? { gaps } : {}), ...(air.length ? { air } : {}), ...(unproven.length ? { unproven } : {}) })
    }
    // what it lies on that carries nothing (decision 0220): said, never counted
    if (m.idleUnder.length) {
      const onIdle = m.idleUnder.map((x) => ({ by: members[x.by].raw.id, at: x.at })).sort((p, q) => byKey(p, q, (x) => x.by))
      results.set(m.raw.id, { ...results.get(m.raw.id)!, onIdle })
    }
  }

  let critical = 0, warning = 0, unsupported = 0
  for (const r of results.values()) {
    if (r.status === 'critical') critical++
    else if (r.status === 'warning') warning++
    else if (r.status === 'unsupported') unsupported++
  }
  const stabilityInput = stabilityParts(members, pairs, options)
  return {
    results, critical, warning, unsupported, durationMs: performance.now() - t0, solved, balance,
    unsureCount: [...results.values()].filter((r) => r.unsure).length,
    pathBroken: [...results.values()].filter((r) => r.loadPath).length,
    duplicateIds: duplicates(boards.map((b) => b.id)),
    contacts: [], contactCounts: noContacts(), unprovenCount: 0,
    stability: pieceStability(stabilityInput, results, options.outsideLoad), stabilityInput
  }
}

/**
 * A standing part (its height is its largest size) whose foot is in the air (decision 0198): a joint of its goes across
 * air nothing explains to a part that lies under it (the joint that was to stand it on that part), and it has no support
 * at its foot: not the floor, nothing it rests on, no joint or end held within reach of its lower end.
 */
function footInAir(m: Member, members: Member[]): boolean {
  if (!m.vertical) return false
  const under = m.air.some((a) => {
    if (a.kind !== 'joint') return false
    const o = members[a.by].box
    return o.y1 <= m.box.y0 + GAP_EPS_MM && overlap(m.box.x0, m.box.x1, o.x0, o.x1) > MIN_OVERLAP_MM && overlap(m.box.z0, m.box.z1, o.z0, o.z1) > MIN_OVERLAP_MM
  })
  if (!under) return false
  return !m.supports.some((s) => s.kind === 'floor' || s.kind === 'below' || s.y0 <= m.box.y0 + CONTACT_MM + GAP_EPS_MM)
}

/**
 * What the stability check (utils/stability pieceStability) needs of the parts: where each is and what it weighs, what
 * stands on the floor and what a wall carries, and which parts hold together (one rests on the other, or a joint of
 * theirs holds and connects).
 */
function stabilityParts(members: Member[], pairs: Map<string, PairJoints>, options: SimulationOptions): StabilityInput {
  const index = new Map(members.map((m) => [m.raw.id, m]))
  // joints that hold and connect; a joint across air that nothing explains connects nothing (applyJoints)
  const held = [...pairs.values()].filter((p) => p.holds && index.has(p.a) && index.has(p.b) && !index.get(p.a)!.air.some((x) => x.kind === 'joint' && members[x.by].raw.id === p.b))
  const heldTo = new Map<string, string[]>()
  for (const p of held) { heldTo.set(p.a, [...(heldTo.get(p.a) ?? []), p.b]); heldTo.set(p.b, [...(heldTo.get(p.b) ?? []), p.a]) }
  // a part turned at an angle in one vertical plane only: a diagonal there (about z: the front plane, about x: the side)
  const right = (deg: number): boolean => Math.abs(deg / 90 - Math.round(deg / 90)) < 1e-9
  const diagonal = (r: Board['rotation']): 'front' | 'side' | undefined =>
    right(r.x) && right(r.y) && !right(r.z) ? 'front' : right(r.y) && right(r.z) && !right(r.x) ? 'side' : undefined
  const parts = members.map((m) => {
    const own = ownLoads(m, Math.max(0, options.payloadKg))
    const turned = turnedOffGrid(m.raw)
    const d = turned ? diagonal(m.raw.rotation) : undefined
    return {
      id: m.raw.id, box: m.box, ownKg: own.selfN / GRAVITY, loadKg: own.payloadKg + own.placedKg, weightKnown: weightIsKnown(m.raw, m.material),
      // a part that carries nothing is no standing ground against tipping (decision 0220)
      floor: m.supports.some((s) => s.kind === 'floor') && !m.raw.carriesNothing ? footprint(m.box) : null,
      onWall: m.supports.some((s) => s.by === WALL), turned, wallFixings: m.raw.wallFixings ?? [],
      // a part that carries nothing braces nothing either (decision 0410): it is never what keeps the piece from racking
      thickness: WORLD_AXIS[m.face.thicknessAxis], ...(d ? { diagonal: d } : {}), heldTo: m.raw.carriesNothing ? [] : heldTo.get(m.raw.id) ?? []
    }
  })
  const links: [string, string][] = members.flatMap((m) => m.supports.filter((s) => s.by >= 0).map((s): [string, string] => [m.raw.id, members[s.by].raw.id]))
  for (const p of held) links.push([p.a, p.b])
  return { parts, links }
}


/**
 * What carries part m and how each support's capacity is known (BoardStatic.carriedBy, decision 0162): per part it hands
 * load to (the floor, a wall), what presses there, how it holds (the strongest kind of its supports there: a runner pair,
 * shelf pins, a joint, a groove alone, an end held, resting on it, the floor), and whether that is proven against a
 * capacity entered, exceeded, assumed or not known. The app checks parts, not connections: only a fitting with a capacity
 * is ever proven.
 */
function carriedByOf(m: Member, r: BoardStatic, members: Member[], pairs: Map<string, PairJoints>, results: Map<string, BoardStatic>): CarriedBy[] {
  // the runner pair this part rests on: its own, or that of the drawer box it belongs to (the pair is on one part of the
  // box, and every part of the box that rests on it is judged by it: before, only the part with the runner was)
  const owner = members.find((x) => x.runner?.unit.includes(m.index))
  const pairOn = r.runner ?? (owner ? results.get(owner.raw.id)?.runner : undefined)
  // per part, what presses (N) and what pulls (P, below 0): a part held there by a couple hands on the difference, and
  // the joint holds the couple besides (decision 0405); before, the pressing half was said as what it carries
  const groups = new Map<string, { to: string | null; wall: boolean; N: number; P: number }>()
  for (const x of r.reactions) {
    if (!(x.F !== 0)) continue
    const key = x.wall ? '@wall' : x.to ?? '@floor'
    const g = groups.get(key) ?? { to: x.wall ? null : x.to, wall: !!x.wall, N: 0, P: 0 }
    if (x.F > 0) g.N += x.F
    else g.P += x.F
    groups.set(key, g)
  }
  // held by a couple in its joints (heldByCouple: it carries the doubt 'eingespannt'): the couple is said per support
  const clamped = (r.unsure ?? []).some((u) => u.reason === 'eingespannt')
  const RANKED: CarriedBy['by'][] = ['runner', 'pins', 'wall', 'joint', 'groove', 'end', 'rests', 'floor']
  const out: CarriedBy[] = []
  for (const g of [...groups.values()].sort((p, q) => byKey(p, q, (x) => (x.wall ? '\u0001' : x.to ?? '\u0000')))) {
    if (Math.round((g.N / GRAVITY) * 10) / 10 < PULL_SHOWN_KG) continue
    const kg = Math.round((Math.max(0, g.N + g.P) / GRAVITY) * 10) / 10
    const pullKg = Math.round((Math.min(g.N, -g.P) / GRAVITY) * 10) / 10
    const at = g.wall ? m.supports.filter((s) => s.by === WALL) : g.to === null ? m.supports.filter((s) => s.kind === 'floor')
      : m.supports.filter((s) => s.by >= 0 && members[s.by].raw.id === g.to)
    const pair = g.to ? pairs.get(idPair(m.raw.id, g.to)) : undefined
    const kinds = at.map((s): CarriedBy['by'] => s.by === WALL ? 'wall' : s.kind === 'floor' ? 'floor' : s.runner ? 'runner' : s.pins ? 'pins'
      : s.kind === 'joint' ? (pair?.holds && !pair.pullsAcross ? 'groove' : 'joint') : s.kind === 'end' ? 'end' : 'rests')
    const by = RANKED.find((k) => kinds.includes(k)) ?? (g.wall ? 'wall' : g.to === null ? 'floor' : 'rests')
    const compared = (c: number | undefined, against: number): Pick<CarriedBy, 'proof' | 'basis' | 'comparedKg' | 'capacityKg'> =>
      c === undefined ? { proof: 'unknown', basis: 'noCapacity' } : { proof: against > c ? 'exceeded' : 'proven', basis: 'capacity', comparedKg: against, capacityKg: c }
    const proof = by === 'pins' ? (r.pinLoad ? compared(r.pinLoad.capacityKg, r.pinLoad.kg) : compared(undefined, 0))
      : by === 'runner' ? (pairOn?.state === 'carried' ? compared(pairOn.capacityKg, pairOn.kg ?? 0) : compared(undefined, 0))
        : by === 'wall' ? compared(r.wallLoad?.capacityKg, r.wallLoad?.kg ?? 0)
          : by === 'floor' ? { proof: 'assumed' as const, basis: 'rigid' as const }
            : by === 'joint' || by === 'groove' ? { proof: 'assumed' as const, basis: 'joint' as const }
              : { proof: 'assumed' as const, basis: 'bearing' as const }
    out.push({ to: g.to, ...(g.wall ? { wall: true as const } : {}), by, kg, ...(clamped && pullKg >= PULL_SHOWN_KG ? { couple: pullKg } : {}), ...proof, ...(by === 'runner' && pairOn ? { hardwareId: pairOn.hardwareId } : {}) })
  }
  return out
}

/** A runner bridges no more than this to a part beside the drawer when it gives no range (mm): beyond, it is no runner gap */
const MAX_RUNNER_GAP_MM = CONTACT_LIMITS.runnerMm
/** Gaps within this of the nearest (mm) belong to the same side: two posts the runner is screwed to, say */
const RUNNER_SIDE_TOL_MM = 0.5
/** A runner without a range is mounted across the gap its box rule takes off each side, to within this (mm) */
const RUNNER_DEDUCTION_TOL_MM = 1

/**
 * A runner pair carries its drawer (decision 0121). For each part with a runner (hardware of the category slides) the
 * drawer box is that part and the parts of its box: those stored in the same assembly with the role drawer box (without
 * the assemblies, the drawer-box parts touching it). The box runs the way the part with the runner pulls out: toward
 * its front, else along its depth axis (utils/pullOut, decisions 0051, 0302); across it, on each side, the parts
 * standing beside the whole box within the gap the runner bridges
 * (its bridgesMm range; without a range up to MAX_RUNNER_GAP_MM, then the part is unsure 'spalt') are what it is mounted
 * on, overlapping the box along its travel and in height. Bound on both sides, the box's parts at its outer faces rest on
 * the runner along their lower edge, over their length beside each such part, across the gap: a support that presses
 * (the runner gives no hold-down the model knows). A pair a joint of the model already connects is left as the joint
 * has it. A runner without a part on each side, or turned off the level, carries nothing (RunnerStatic noSide, noAxis).
 * The parts of a box hold each other only by their joints, as everywhere (decision 0013).
 */
function bindRunners(members: Member[], joints: Map<string, PairJoints>, options: SimulationOptions): void {
  const ranges = { customHardware: options.customHardware, hardwareBridges: options.hardwareBridges }
  const carriers = members.filter((m) => runnerOf(m.raw, options.customHardware))
  if (!carriers.length) return
  // the drawer box of each runner: the drawer-box parts touching the part with it, and those touching them, in its
  // assembly where that is known, and never another part with a runner (several drawers stored in one assembly are
  // several boxes)
  const carrying = new Set(carriers.map((m) => m.index))
  const unitOf = (c: Member): number[] => {
    const asm = options.assemblyOf
    const inBox = (m: Member): boolean => m === c || (m.raw.role === 'drawer' && !carrying.has(m.index) && (!asm?.[c.raw.id] || asm[m.raw.id] === asm[c.raw.id]))
    const seen = new Set([c.index]), queue = [c]
    for (let k = 0; k < queue.length; k++) {
      for (const m of members) if (!seen.has(m.index) && inBox(m) && separation(queue[k].box, m.box) <= GAP_SHOWN_MM + GAP_EPS_MM) { seen.add(m.index); queue.push(m) }
    }
    return [...seen].sort((p, q) => p - q)
  }
  const pairsFound = carriers.map((c) => ({ c, unit: unitOf(c), ...runnerOf(c.raw, options.customHardware)! }))
  const moving = new Set(pairsFound.flatMap((p) => p.unit))
  // a box with its runner on two of its parts is one pair, bound once (by the first part in id order)
  const boundUnits = new Set<string>()
  for (const { c, unit, hardwareId, item, quantity } of [...pairsFound].sort((p, q) => byKey(p, q, (x) => x.c.raw.id))) {
    const range = bridgesOf(hardwareId, ranges)
    const base = { hardwareId, item, quantity, unit, range, sides: [[], []] as [number[], number[]], gaps: [null, null] as [number | null, number | null] }
    const unitKey = unit.join('|')
    if (boundUnits.has(unitKey)) continue
    boundUnits.add(unitKey)
    // the way it pulls out: toward the front of the part with the runner, else along its depth (utils/pullOut, decision 0302)
    const way = pullOutAxis(c.raw)
    if (!way) { c.runner = { ...base, state: 'noAxis' }; continue }
    const axis = way[1] as HAxis
    const across = other(axis)
    const parts = unit.map((i) => members[i])
    // the gap it is mounted across: in its range; else as wide as its box rule takes off each side (within 1 mm); else
    // up to MAX_RUNNER_GAP_MM, and the part is unsure ('spalt')
    const deduction = item && 'drawerBox' in item ? item.drawerBox?.sideDeductionMm : undefined
    const fits = (gap: number): boolean => (range ? gap >= range[0] - 1e-6 && gap <= range[1] + 1e-6
      : typeof deduction === 'number' ? Math.abs(gap - deduction) <= RUNNER_DEDUCTION_TOL_MM
        : gap >= -GAP_SHOWN_MM - GAP_EPS_MM && gap <= MAX_RUNNER_GAP_MM)
    // it runs its nominal length back from the box's front (the end it pulls out to, decision 0051); not given: the whole box
    const nominal = typeof item?.nominalLengthMm === 'number' && item.nominalLengthMm > 0 ? item.nominalLengthMm : undefined
    const forward = way[0] === '+'
    const front = forward ? Math.max(...parts.map((m) => hi(m.box, axis))) : Math.min(...parts.map((m) => lo(m.box, axis)))
    const reach: [number, number] = nominal === undefined ? [-Infinity, Infinity] : forward ? [front - nominal, front] : [front, front + nominal]
    // the box beside part s: its parts that overlap s along the travel and in height (a front in front of the carcass is
    // not beside its sides), and how far out they reach on that side
    const beside = (s: Member, low: boolean): { parts: Member[]; edge: number } | null => {
      const by = parts.filter((m) => overlap(lo(m.box, axis), hi(m.box, axis), lo(s.box, axis), hi(s.box, axis)) > MIN_OVERLAP_MM && overlap(m.box.y0, m.box.y1, s.box.y0, s.box.y1) > MIN_OVERLAP_MM)
      if (!by.length) return null
      const edge = low ? Math.min(...by.map((m) => lo(m.box, across))) : Math.max(...by.map((m) => hi(m.box, across)))
      return { parts: by.filter((m) => Math.abs((low ? lo(m.box, across) : hi(m.box, across)) - edge) <= GAP_SHOWN_MM + GAP_EPS_MM), edge }
    }
    const sideAt = (low: boolean): { at: { i: number; face: Member[] }[]; gap: number | null } => {
      const found = members.flatMap((s) => {
        if (moving.has(s.index) || s.lying) return []
        const b = beside(s, low)
        if (!b) return []
        // s stands beside the box, on this side of it
        const gap = low ? b.edge - hi(s.box, across) : lo(s.box, across) - b.edge
        return fits(gap) ? [{ i: s.index, gap, face: b.parts }] : []
      })
      if (!found.length) return { at: [], gap: null }
      const near = Math.min(...found.map((f) => f.gap))
      return { at: found.filter((f) => f.gap <= near + RUNNER_SIDE_TOL_MM).sort((p, q) => p.i - q.i).map((f) => ({ i: f.i, face: f.face })), gap: near }
    }
    const lowSide = sideAt(true), highSide = sideAt(false)
    const pair: RunnerPair = {
      ...base, axis, sides: [lowSide.at.map((x) => x.i), highSide.at.map((x) => x.i)], gaps: [lowSide.gap, highSide.gap],
      state: lowSide.at.length && highSide.at.length ? 'carried' : 'noSide'
    }
    if (typeof deduction === 'number') pair.deduction = deduction
    c.runner = pair
    if (pair.state !== 'carried') continue
    // the box's parts at its outer face beside each part it is mounted on rest on the runner along their lower edge
    for (const [low, side] of [[true, lowSide], [false, highSide]] as const) {
      for (const { i: si, face } of side.at) {
        for (const m of face) {
          const s = members[si]
          // a joint of the pair connects them as the model has it
          if (joints.get(idPair(m.raw.id, s.raw.id))?.holds) continue
          const a0 = Math.max(lo(m.box, axis), lo(s.box, axis), reach[0]), a1 = Math.min(hi(m.box, axis), hi(s.box, axis), reach[1])
          if (a1 - a0 <= MIN_OVERLAP_MM) continue
          const y = Math.max(m.box.y0, s.box.y0)
          if (y >= m.box.y1 - MIN_OVERLAP_MM) continue
          const edge = low ? lo(m.box, across) : hi(m.box, across)
          const rect = make(axis, a0, a1, edge, edge)
          const gap = side.gap ?? 0
          const why: GapReason | undefined = isAir(gap) ? { because: 'hardware', hardwareId } : undefined
          m.supports.push({ kind: m.lying ? 'end' : 'below', by: si, rect, area: (a1 - a0) * Math.max(1, m.lying ? m.face.thickness : 1), y0: m.lying ? m.box.y0 : y, y1: m.lying ? m.box.y1 : y, runner: hardwareId, ...(why ? { gap, because: why } : {}) })
        }
      }
    }
  }
}

/** The runner on a board: the first fitted item of the category slides (data/hardware hardwareById: the project's own first), or null */
function runnerOf(b: Board, customHardware?: CustomHardwareItem[]): { hardwareId: string; item: AnyHardwareItem | undefined; quantity: number } | null {
  const h = (b.hardware ?? []).find((x) => x.quantity > 0 && hardwareById(x.hardwareId, customHardware)?.category === 'slides')
  return h ? { hardwareId: h.hardwareId, item: hardwareById(h.hardwareId, customHardware), quantity: h.quantity } : null
}

/** A runner pair as the result shows it (BoardStatic.runner): what reaches it from the box, against its capacity */
function runnerStatic(p: RunnerPair, members: Member[], results: Map<string, BoardStatic>): RunnerStatic {
  const ids = (is: number[]): string[] => is.map((i) => members[i].raw.id).sort()
  const range = p.range
  const capacity = typeof p.item?.loadCapacityKg === 'number' && p.item.loadCapacityKg > 0 ? p.quantity * p.item.loadCapacityKg : undefined
  const base: RunnerStatic = { hardwareId: p.hardwareId, state: p.state, parts: ids(p.unit), quantity: p.quantity }
  if (p.state === 'noAxis') return base
  const round = (v: number | null): number | null => (v === null ? null : Math.round(v * 10) / 10)
  const out: RunnerStatic = {
    ...base, axis: p.axis, sides: [p.sides[0].length ? ids(p.sides[0]) : null, p.sides[1].length ? ids(p.sides[1]) : null], gapsMm: [round(p.gaps[0]), round(p.gaps[1])],
    ...(range ? { bridgesMm: range } : {}), ...(p.deduction !== undefined ? { deductionMm: p.deduction } : {})
  }
  if (p.state !== 'carried') return out
  const N = p.unit.reduce((sum, i) => sum + (results.get(members[i].raw.id)?.reactions ?? []).filter((x) => x.runner).reduce((a, x) => a + x.F, 0), 0)
  return { ...out, kg: Math.round((N / GRAVITY) * 10) / 10, ...(capacity !== undefined ? { capacityKg: capacity } : {}) }
}

/**
 * The one rule what explains air between two boards:
 * a glued joint or an elastic bed between them up to the glue bed, or hardware on either board whose
 * bridgesMm range holds the width (data/hardware bridgesOf) and that bridges this kind of gap (BRIDGE_USE).
 * Nothing else does.
 */
function gapExplainer(options: SimulationOptions, pairs: Map<string, PairJoints>): Explain {
  const ranges = { customHardware: options.customHardware, hardwareBridges: options.hardwareBridges }
  // found as everywhere (data/hardware hardwareById: the project's own item first)
  const categoryOf = (id: string): string | undefined => hardwareById(id, options.customHardware)?.category
  // hardware on board m whose range holds the gap, and whose kind fits the contact and its direction (BRIDGE_USE)
  const byHardware = (m: Member, gap: number, kind: BridgeKind, axis: 'x' | 'y' | 'z'): GapReason | null => {
    const EPS = 1e-6
    const h = (m.raw.hardware ?? []).find((x) => {
      const range = x.quantity > 0 ? bridgesOf(x.hardwareId, ranges) : undefined
      if (!range || gap < range[0] - EPS || gap > range[1] + EPS) return false
      const use = BRIDGE_USE[categoryOf(x.hardwareId) ?? ''] ?? BRIDGE_USE.other
      return use.kinds.includes(kind) && (use.vertical ? axis === 'y' : axis !== 'y')
    })
    return h ? { because: 'hardware', hardwareId: h.hardwareId } : null
  }
  const explain = ((a: Member, b: Member, gap: number, kind: 'below' | 'end' | 'joint', axis: 'x' | 'y' | 'z'): GapReason | null => {
    const pair = pairs.get(idPair(a.raw.id, b.raw.id))
    if (gap <= GLUE_BED_MM + GAP_EPS_MM && pair?.glued) return { because: 'glued' }
    if (gap <= GLUE_BED_MM + GAP_EPS_MM && pair?.bed) return { because: 'bed' }
    return byHardware(a, gap, kind, axis) ?? byHardware(b, gap, kind, axis)
  }) as Explain
  explain.floor = (m, gap) => byHardware(m, gap, 'floor', 'y')
  return explain
}

type BridgeKind = 'below' | 'end' | 'joint' | 'floor'
/**
 * What a hardware range bridges (HardwareItem.bridgesMm), by what the hardware is: a runner or a hinge only the
 * gap across a joint beside its board (horizontal: a side runner bridges no vertical gap); shelf pins only the end
 * play of a shelf (horizontal); anything else (levelling feet, shims, the project's own 'other') only a gap below a
 * board, to a board or to the floor. A range never says how much load it carries: that is not checked.
 */
const BRIDGE_USE: Record<string, { kinds: readonly BridgeKind[]; vertical: boolean }> = {
  slides: { kinds: ['joint'], vertical: false },
  hinges: { kinds: ['joint'], vertical: false },
  shelfPins: { kinds: ['end'], vertical: false },
  other: { kinds: ['below', 'floor'], vertical: true }
}

const idPair = (p: string, q: string): string => (p < q ? `${p}|${q}` : `${q}|${p}`)

/**
 * A joint that connects (as a structural engineer and a cabinetmaker see it): a dowel, biscuit, dovetail, lap,
 * dado, rabbet or glued joint holds by its form or its glue; a butt or mitre joint only with fasteners (screws,
 * nails, an angle bracket), and a screw or pocket-screw joint only with its screw entered (which screw, and whether
 * there is one, is otherwise not known). Without, it only presses across the seam: no connection. A joint without a
 * type counts as a butt joint. A dado or rabbet holds without fasteners only where the board reaches into the
 * other (jointHolds, which knows the geometry).
 */
export function fastenedJoint(j: { type?: JointType; fasteners?: unknown[] }): boolean {
  const fastened = (j.fasteners?.length ?? 0) > 0
  if (PRESS_ONLY.includes(j.type)) return false
  if (j.type === undefined || j.type === 'butt' || j.type === 'miter' || SCREW_JOINTS.includes(j.type)) return fastened
  return true
}

/**
 * A fastener that is there (decision 0197): one whose length or diameter is given as 0 or less is none, and so is one
 * entered with no pieces, a quantity of 0 or less (decision 0406; the drilling list drills none). A screw of no length
 * holds nothing, whatever the file says of it; the file check lets any size through (utils/validateProject
 * validateFastener). A size or quantity that is not given at all (the trial joints of withContacts) is not judged.
 */
export function fastenerHolds(f: { length?: unknown; diameter?: unknown; quantity?: unknown }): boolean {
  const none = (v: unknown): boolean => typeof v === 'number' && !(v > 0)
  return !none(f.length) && !none(f.diameter) && !none(f.quantity)
}

/** The joints with only the fasteners that are there (fastenerHolds): what every rule below counts as "has a fastener" */
function sizedJoints(joints: JointIn[]): JointIn[] {
  return joints.map((j) => (j.fasteners?.some((f) => !fastenerHolds(f)) ? { ...j, fasteners: j.fasteners.filter(fastenerHolds) } : j))
}

/**
 * A joint as it can be made (decision 0406). Of two parts that touch, a fastener driven from one into the other that the
 * drilling list finds too short to reach the second part (utils/drillings fastenerReaches) is none, and the joint says
 * so (`tooShort`) where none of its fasteners is left. Two parts that touch along an edge line or at a corner only give
 * no joint at all (`edgeOnly`): no fastener or glue goes between them, as the drilling list says ("the parts do not
 * touch"). Both hold nothing and are reported (pairJoints, PairJoints.notHolding). Parts apart, or turned at an angle, are
 * judged elsewhere (throughJoints, the air of applyJoints, realContacts).
 */
function madeJoints(joints: JointIn[], members: Member[]): (JointIn & { tooShort?: true; edgeOnly?: true })[] {
  const byId = new Map(members.map((m) => [m.raw.id, m]))
  return joints.map((j) => {
    const a = byId.get(j.boardA), b = byId.get(j.boardB)
    if (!a || !b || a === b || turnedOffGrid(a.raw) || turnedOffGrid(b.raw) || isAir(separation(a.box, b.box))) return j
    if (touchArea(a.box, b.box) === 'edge') return { ...j, edgeOnly: true as const }
    const fasteners = j.fasteners ?? []
    const kept = fasteners.filter((f) => fastenerReaches(f, j.fastenFrom, a.raw, b.raw) !== false)
    return kept.length === fasteners.length ? j : { ...j, fasteners: kept, ...(kept.length ? {} : { tooShort: true as const }) }
  })
}

/** How two boxes that touch meet: over an area, or along an edge line or at a corner only (they overlap by more than
 *  rounding along at most one axis); null where they are apart */
function touchArea(a: StaticBox, b: StaticBox): 'area' | 'edge' | null {
  if (isAir(separation(a, b))) return null
  const wide = [[a.x0, a.x1, b.x0, b.x1], [a.y0, a.y1, b.y0, b.y1], [a.z0, a.z1, b.z0, b.z1]].filter(([p0, p1, q0, q1]) => overlap(p0, p1, q0, q1) > MIN_OVERLAP_MM).length
  return wide >= 2 ? 'area' : 'edge'
}

const GROOVE_JOINTS: readonly (JointType | undefined)[] = ['dado', 'rabbet']
/**
 * Joints that only press (JointType bed, loose): they are no connection, never pull and brace nothing, so a frame
 * under a top on cork is not braced by the top. A bed explains a gap up to the bed (GLUE_BED_MM); what rests on it
 * is computed as on rigid supports and marked unsure ('bett'): how an elastic bed spreads the load is not known.
 */
const PRESS_ONLY: readonly (JointType | undefined)[] = ['bed', 'loose']

/**
 * The groove a dado or rabbet joint asks of its host (boardA) where the let-in part (boardB) reaches in: the one the 3D
 * view, the cut list and the DXF give (utils/machining jointGroove, decision 0033). Its depth in mm, or why there is
 * none the workshop can cut: 'noDepth' where the part only touches (the depth is not known), 'fault' where the groove
 * would go through the host or lie outside it (as drawn, with this host).
 */
function jointGrooveDepth(j: JointIn, a: Board, b: Board): number | 'noDepth' | 'fault' {
  const g = jointGroove(a, b, { id: '', type: j.type ?? 'dado' }, 0)
  if (g.problems.includes('noDepth')) return 'noDepth'
  return isBuilt(g) ? g.step.depth ?? 0 : 'fault'
}

/**
 * A joint of these boards holds (fastenedJoint); a dado or rabbet without fasteners only where its groove
 * (jointGrooveDepth) is deeper than GROOVE_MM. A groove whose depth is not known holds nothing: the conservative side.
 */
function jointHolds(j: JointIn, a: Board, b: Board): boolean {
  if (!fastenedJoint(j)) return false
  if (!GROOVE_JOINTS.includes(j.type) || (j.fasteners?.length ?? 0) > 0) return true
  const depth = jointGrooveDepth(j, a, b)
  return typeof depth === 'number' && depth > GROOVE_MM
}

type JointIn = NonNullable<SimulationOptions['joints']>[number]

/**
 * A joint whose fasteners go from one of its parts through a third into the other (utils/fastenerPath, decision 0123):
 * the two it names are apart, one part between them touches both, and its screws or nails are long enough to reach
 * through. It holds as the fasteners do, the first part to the one between and that to the far part: two joints of its
 * type and fasteners. Without such a path it stays a joint across air (reported, jointAir).
 */
function throughJoints(joints: JointIn[], members: Member[]): JointIn[] {
  const byId = new Map(members.map((m) => [m.raw.id, m]))
  const boards = members.map((m) => m.raw)
  return joints.flatMap((j) => {
    const a = byId.get(j.boardA), c = byId.get(j.boardB)
    const fasteners = (j.fasteners ?? []).filter(passesThrough)
    if (!a || !c || a === c || !fasteners.length || !isAir(separation(a.box, c.box))) return [j]
    const path = fastenerPath(a.raw, c.raw, boards)
    if (!path || !pathReached(fasteners, path, j.fastenFrom)) return [j]
    return [{ ...j, boardA: a.raw.id, boardB: path.via.id }, { ...j, boardA: path.via.id, boardB: c.raw.id }]
  })
}

/**
 * What all joints between one pair of boards say together: several joints of one pair are one connection, and
 * the result does not depend on their order in the file.
 */
interface PairJoints {
  /** The pair's ids, the smaller first */
  a: string
  b: string
  /** At least one of its joints holds (jointHolds): a connection, pushing and pulling */
  holds: boolean
  /**
   * One of its joints that hold also holds a pull across its seam: by fasteners, glue or its form, not by a groove alone
   * (a groove holds what is let into it across its flanks, not its host against the part pulling out): it braces a panel
   * whose thickness runs across the seam (bracesAcross)
   */
  pullsAcross: boolean
  /** One of its joints claims to connect (any type but a butt or mitre joint without fasteners): across air it is reported */
  claims: boolean
  /** One of its joints is glued: it explains a gap up to the glue bed */
  glued: boolean
  /** One of its joints is an elastic or removable bed (JointType 'bed'): it explains a gap up to the bed, and only presses */
  bed: boolean
  /** It has joints but none holds: what they are, named by the first that applies (UnprovenKind order) */
  notHolding: Exclude<UnprovenKind, 'end' | 'overlap'> | null
  /** A screw or pocket-screw joint with no screw entered is among them */
  screwless: boolean
  /** The type to name it by: the first that holds, else the one notHolding names */
  type: JointType | undefined
  /** The deepest groove its dado or rabbet joints give (jointGrooveDepth), mm: how far an end may reach in; missing: none */
  grooveMm?: number
}

/** The order in which a pair's joints that do not hold name it (PairJoints.notHolding). */
const NOT_HOLDING_ORDER: readonly Exclude<UnprovenKind, 'end' | 'overlap'>[] = ['loose', 'bed', 'edgeOnly', 'tooShort', 'screwless', 'dado', 'grooveFault', 'butt']

function pairJoints(joints: (JointIn & { tooShort?: true; edgeOnly?: true })[], members: Member[]): Map<string, PairJoints> {
  const raw = new Map(members.map((m) => [m.raw.id, m.raw]))
  const out = new Map<string, PairJoints>()
  const sorted = [...joints].sort((p, q) => byKey(p, q, (j) => `${j.type ?? ''}|${j.fasteners?.length ?? 0}`))
  for (const j of sorted) {
    const ba = raw.get(j.boardA), bb = raw.get(j.boardB)
    if (!ba || !bb || j.boardA === j.boardB) continue
    const key = idPair(j.boardA, j.boardB)
    const [a, b] = j.boardA < j.boardB ? [j.boardA, j.boardB] : [j.boardB, j.boardA]
    const p = out.get(key) ?? { a, b, holds: false, pullsAcross: false, claims: false, glued: false, bed: false, notHolding: null, screwless: false, type: undefined }
    // a joint that cannot be made holds nothing (madeJoints, decision 0406): parts that touch along an edge line only,
    // fasteners too short to reach the second part
    const holds = !j.edgeOnly && jointHolds(j, ba, bb)
    p.pullsAcross ||= holds && !(GROOVE_JOINTS.includes(j.type) && (j.fasteners?.length ?? 0) === 0)
    const screwless = SCREW_JOINTS.includes(j.type) && (j.fasteners?.length ?? 0) === 0 && !j.tooShort
    const groove = GROOVE_JOINTS.includes(j.type) ? jointGrooveDepth(j, ba, bb) : null
    if (typeof groove === 'number') p.grooveMm = Math.max(p.grooveMm ?? 0, groove)
    const kind: Exclude<UnprovenKind, 'end' | 'overlap'> = j.type === 'loose' || j.type === 'bed' ? j.type
      : j.edgeOnly ? 'edgeOnly' : j.tooShort ? 'tooShort'
        : screwless ? 'screwless' : groove === 'fault' ? 'grooveFault' : GROOVE_JOINTS.includes(j.type) ? 'dado' : 'butt'
    if (holds && !p.holds) p.type = j.type
    if (!holds && !p.holds && (p.notHolding === null || NOT_HOLDING_ORDER.indexOf(kind) < NOT_HOLDING_ORDER.indexOf(p.notHolding))) { p.notHolding = kind; p.type = j.type }
    p.holds ||= holds
    // a bed or a loose lay-in only presses: it claims no connection, also with something entered as fastener
    p.claims ||= !PRESS_ONLY.includes(j.type) && ((j.type !== undefined && j.type !== 'butt' && j.type !== 'miter') || (j.fasteners?.length ?? 0) > 0)
    p.glued ||= j.type === 'glued'
    p.bed ||= j.type === 'bed'
    p.screwless ||= screwless
    out.set(key, p)
  }
  for (const p of out.values()) if (p.holds) p.notHolding = null
  return out
}

/**
 * A joint that does not hold and is no end contact holds nothing either (a front that would hang on a side
 * panel by a butt joint). Reported on each board of the pair that does not stand on the floor, rests on
 * nothing of the other and carries nothing of it, once per pair; an end contact of the pair is reported already.
 */
function reportLooseJoints(members: Member[], joints: Map<string, PairJoints>): void {
  const index = new Map(members.map((m) => [m.raw.id, m.index]))
  for (const j of joints.values()) {
    const a = index.get(j.a), b = index.get(j.b)
    if (a === undefined || b === undefined || j.holds || j.notHolding === null) continue
    for (const [x, y] of [[a, b], [b, a]]) {
      const m = members[x], o = members[y]
      if (m.supports.some((s) => s.kind === 'floor' || s.by === y) || o.supports.some((s) => s.by === x) || m.unproven.some((u) => u.by === y)) continue
      if (separation(m.box, o.box) > CONTACT_MM + GAP_EPS_MM) continue   // apart: no contact to claim anything for
      const r = contactRegion(m.box, o.box, CONTACT_MM + GAP_EPS_MM)
      const at = r ? { x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2, z: (r.z0 + r.z1) / 2 } : centreBetween(m.box, o.box)
      m.unproven.push({ by: y, kind: j.notHolding, axis: null, at })
    }
  }
}

/**
 * A part nothing holds (no support of any kind once the joints are applied) says what it touches: every part it touches
 * face to face or along an edge, with no joint drawn between them, neither resting on the other, and no other report of
 * the pair, is an unproven contact of kind 'face'. So a part hung by a fitting the model does not have as a joint is not
 * silently "unsupported": the contact report names the part it would hang on and what would make it hold.
 */
function reportBareContacts(members: Member[], joints: Map<string, PairJoints>): void {
  for (const m of members) {
    if (m.supports.length || m.body) continue
    for (const o of members) {
      // a back panel too thin to hold the end of another holds no part hung on it either (MIN_END_SUPPORT_THICKNESS_MM);
      // a steel angle is thin and holds
      const thin = o.face.thickness < MIN_END_SUPPORT_THICKNESS_MM && o.material?.category !== 'metal'
      if (o === m || thin || o.raw.carriesNothing || joints.has(idPair(m.raw.id, o.raw.id))) continue
      if (o.supports.some((s) => s.by === m.index) || m.unproven.some((u) => u.by === o.index) || m.air.some((a) => a.by === o.index)) continue
      if (separation(m.box, o.box) > GAP_SHOWN_MM + GAP_EPS_MM) continue
      const r = contactRegion(m.box, o.box, GAP_SHOWN_MM + GAP_EPS_MM)
      if (!r) continue
      // a contact at one corner point only is no contact to hang on
      const flat = [r.x1 - r.x0, r.y1 - r.y0, r.z1 - r.z0].filter((v) => v <= MIN_OVERLAP_MM).length
      if (flat > 1) continue
      m.unproven.push({ by: o.index, kind: 'face', axis: null, at: { x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2, z: (r.z0 + r.z1) / 2 } })
    }
  }
}

/** The fittings on a part the statics reads no connection from (BoardStatic.fittingsNotRead), sorted */
function fittingsNotRead(b: Board, customHardware?: CustomHardwareItem[]): string[] {
  return [...new Set((b.hardware ?? []).filter((h) => h.quantity > 0 && !readByStatics(hardwareById(h.hardwareId, customHardware)?.category))
    .map((h) => h.hardwareId))].sort()
}

/** Fastener and joint types that stand for a remedy (SupportRemedy inUse) */
const REMEDY_USES: Partial<Record<ConnectionRemedy, string[]>> = {
  bracket: ['angle_bracket', 'joist_hanger'],
  screw: ['wood_screw', 'confirmat', 'pocket_screw', 'screw'],
  dowel: ['dowel_pin', 'biscuit', 'dowel'],
  dado: ['dado', 'rabbet']
}
/** A board this thick or more takes a screw or a dowel in its end, a shelf pin or a groove in its face (mm) */
const REMEDY_MIN_MM = 15
/** A screw through the other board reaches the end when the other board is at most this deep there (an 80 mm screw) */
const SCREW_THROUGH_MM = 60
/** A bracket or a cleat needs this much face of the other board above or below the end (mm) */
const REMEDY_LEG_MM = 15

/**
 * What would make board m's end contact with s along `axis` a support, from the dimensions and what the two
 * boards already use (UnprovenSupport.remedies). Recognised, not checked: neither strength nor room around them.
 */
function remedies(m: Member, s: Member, axis: HAxis | null, joints: NonNullable<SimulationOptions['joints']>, pinsInModel: boolean): UnprovenSupport['remedies'] {
  const used = new Set<string>()
  for (const j of joints) {
    if (j.boardA !== m.raw.id && j.boardB !== m.raw.id && j.boardA !== s.raw.id && j.boardB !== s.raw.id) continue
    if (j.type) used.add(j.type)
    for (const f of j.fasteners ?? []) used.add(f.type)
  }
  const t = m.face.thickness
  const below = m.box.y0 - s.box.y0, above = s.box.y1 - m.box.y1
  let fits: Record<ConnectionRemedy, boolean>
  if (axis === null) {
    // no end contact (a butt joint face to face): a bracket, a screw into the thicker board or dowels into both
    fits = {
      bracket: true, screw: Math.max(t, s.face.thickness) >= REMEDY_MIN_MM, dowel: Math.min(t, s.face.thickness) >= REMEDY_MIN_MM,
      pins: false, dado: false, cleat: false
    }
  } else {
    const deep = hi(s.box, axis) - lo(s.box, axis)   // the other board behind the contact face
    fits = {
      bracket: below >= REMEDY_LEG_MM || above >= REMEDY_LEG_MM,
      screw: t >= REMEDY_MIN_MM && deep <= SCREW_THROUGH_MM,
      dowel: t >= REMEDY_MIN_MM && deep >= REMEDY_MIN_MM,
      pins: m.lying && s.vertical && deep >= REMEDY_MIN_MM,
      dado: s.vertical && deep >= REMEDY_MIN_MM,
      cleat: s.vertical && below >= REMEDY_LEG_MM
    }
  }
  // a lying board's end against a standing board: first what carries it and leaves it removable (pins, a cleat, a
  // groove), then what fastens it; whether it is meant to come out the model does not know
  const carriesFirst = axis !== null && m.lying && s.vertical
  return remediesInOrder(fits, used, pinsInModel, carriesFirst)
}

function remediesInOrder(fits: Record<ConnectionRemedy, boolean>, used: Set<string>, pinsInModel: boolean, carriesFirst = false): UnprovenSupport['remedies'] {
  const order: ConnectionRemedy[] = carriesFirst ? ['pins', 'cleat', 'dado', 'bracket', 'screw', 'dowel'] : ['bracket', 'screw', 'dowel', 'pins', 'dado', 'cleat']
  const list = order.map((remedy) => ({
    remedy, fits: fits[remedy],
    inUse: remedy === 'pins' ? pinsInModel : (REMEDY_USES[remedy] ?? []).some((x) => used.has(x))
  }))
  const rank = (r: (typeof list)[number]): number => (r.fits ? (r.inUse ? 0 : 1) : 2)
  return list.map((r, i) => ({ r, i })).sort((p, q) => rank(p.r) - rank(q.r) || p.i - q.i).map((x) => x.r)
}

/** The widest joint a board has across air (a screw that bridges nothing), or null: a mistake to report. */
export function jointAir(r: Pick<BoardStatic, 'air'>): SupportAir | null {
  const joints = (r.air ?? []).filter((x) => x.kind === 'joint')
  return joints.length ? joints.reduce((a, b) => (b.mm > a.mm ? b : a)) : null
}

function supportGaps(m: Member, members: Member[]): SupportGap[] {
  return m.supports.flatMap((s) => s.gap === undefined || !s.because ? [] : [{
    by: s.by >= 0 ? members[s.by].raw.id : null,
    kind: s.kind,
    mm: Math.round(s.gap * 10) / 10,
    because: s.because.because,
    ...(s.because.because === 'hardware' ? { hardwareId: s.because.hardwareId } : {}),
    at: { x: (s.rect.x0 + s.rect.x1) / 2, y: s.kind === 'below' || s.kind === 'floor' ? s.y0 - s.gap / 2 : (s.y0 + s.y1) / 2, z: (s.rect.z0 + s.rect.z1) / 2 }
  }])
}

/** Empties the solution cache and the remembered contact states (tests, benchmarks). */
export function clearStaticCache(): void {
  solutionCache.clear()
  clearContactMemo()
}
