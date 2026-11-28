export type Unit = 'mm' | 'cm' | 'm'
export type MaterialCategory = 'solid_wood' | 'panel' | 'stone' | 'glass' | 'metal'
export type GrainDirection = 'width' | 'height' | 'depth'
/**
 * How two parts are joined. bed: laid on an elastic or removable bed (cork, silicone under a stone top), loose: laid
 * in loose (a shelf on pins, a pane in a rebate). Both only press, never pull, and brace nothing (services/static-sim
 * fastenedJoint). An older build reads either as 'butt' and its load report says so.
 */
export type JointType = 'butt' | 'miter' | 'dado' | 'rabbet' | 'dowel' | 'biscuit' | 'screw' | 'pocket_screw' | 'dovetail' | 'lap' | 'glued' | 'bed' | 'loose'
/**
 * flat_connector: a flat plate across the seam (Flachverbinder); cam_lock: a cam connector (Minifix and the like),
 * its diameter the housing's, its length the housing's distance from the edge. What each kind needs drilled:
 * data/fasteners.ts. An older build drops a fastener of the last two kinds and its load report says so.
 */
export type FastenerType = 'wood_screw' | 'confirmat' | 'dowel_pin' | 'biscuit' | 'pocket_screw' | 'angle_bracket' | 'joist_hanger' | 'nail' | 'flat_connector' | 'cam_lock'
export type HeadType = 'countersunk' | 'pan' | 'hex'
export type FastenerMaterial = 'steel' | 'stainless' | 'brass'

/**
 * What a part is, the way a cabinetmaker sorts it: decides material, edge and
 * surface requirements. Independent of the assembly tree (which is per cabinet
 * or compartment), so a project can be built by compartment and still be listed
 * and costed by role. The order is the order of the lists.
 *  visible      Sichtteil: front, end panel, filler/cover strip
 *  carcass      Korpus: bottoms, tops, sides, middle sides, shelves
 *  back         Rückwand
 *  substructure Unterkonstruktion: frame, battens, rails
 *  drawer       Schubkasten-Kasten (the box, not its front)
 *  worktop      Arbeitsplatte and what carries it
 *  plinth       Sockel
 *  appliance    Einbaugerät (oven, fridge … as a placeholder part)
 *  bought       Kaufteil: bought ready-made, not sawn from the list (a glass shelf, a steel frame)
 * Appliances and bought parts are not sawn: they leave the cut list, the sheet layout and the
 * sheet cost and are listed as items (utils/cuttingDims.ts isSawn).
 */
export const BOARD_ROLES = ['visible', 'carcass', 'back', 'substructure', 'drawer', 'worktop', 'plinth', 'appliance', 'bought'] as const
export type BoardRole = (typeof BOARD_ROLES)[number]

/**
 * Banded edges of the face (utils/boardFace: u and v, utils/faceDrawing edgeSegment). Where an edge is
 * in the room depends on how the part lies; the outputs name it in words ("E1 hinten"):
 *  e1  along u, at v = 0: on a lying part the back edge (wall side), on a side panel the back edge too
 *  e2  along u, at v = V: on a lying part and a side panel the front edge
 *  e3  along v, at u = 0: on a lying part the left edge, on a side panel the bottom edge
 *  e4  along v, at u = U: on a lying part the right edge, on a side panel the top edge
 * (An older comment called e1 the front edge; the drawings and the edge picker always put it at v = 0.)
 */
export interface EdgeBanding {
  e1?: boolean
  e2?: boolean
  e3?: boolean
  e4?: boolean
  /** Band thickness in mm, the same on every banded edge of the part. The model holds the finished
   *  size, so each banded edge is sawn this much smaller (utils/cuttingDims). Missing: not given;
   *  the cut size is the model size and the cut list says so. */
  thickness?: number
}

export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface AttachedHardware {
  hardwareId: string
  quantity: number
  /** The face edge it sits at, named as for edge banding (E1–E4, utils/faceDrawing edgeSegment).
   *  For hinges the hinge side: the cups are drilled along this edge. Missing: not given (older
   *  files); the boring list then puts the cups on the left of the drawing and says so. */
  edge?: 'e1' | 'e2' | 'e3' | 'e4'
}

/** A cutout through the full thickness of a board, lying or standing: a rectangle (a
 *  hole inside, a notch — Ausklinkung — at the edge) or a round hole. It sits on the
 *  board's face (utils/boardFace): x along the face's first axis (u), z along its second
 *  (v), from the face's min corner; width × depth its size there (a circle: its diameter
 *  both ways). On a lying board that is x along the width and z along the depth, as before.
 *  Where it sits in the room and how its edges are named: utils/cutoutPlace.
 *  ponytail: rectangles and circles, always through the thickness. */
export interface BoardCutout {
  id: string
  /** Missing: a rectangle */
  shape?: 'circle'
  x: number      // mm along the face's first axis (u)
  z: number      // mm along the face's second axis (v)
  width: number  // mm along u
  depth: number  // mm along v
  /** The edges it is measured from (Bezugskanten) along u and v: at 0 ('min') or at the
   *  far end ('max'). x and z are its distances from these edges, so it keeps its place
   *  from them when the board changes size. Missing: measured from 0, shown from the nearer
   *  edge. Read it through utils/geometry (faceCutout, clampCutouts), never directly. */
  uFrom?: 'min' | 'max'
  vFrom?: 'min' | 'max'
}

/**
 * A machining step on a part that does not go through (spec 08): a groove, a rebate (Falz), a chamfer (Fase)
 * or a round (Rundung). Each runs along one face edge E1–E4 (named as for edge banding, utils/faceDrawing)
 * and sits on one face of the part: `face` 'min' is the face at the start of the thickness axis, 'max' the
 * far one (utils/boardFace; the outputs name it in the room, "unten"). Measured from its edge, so it keeps its
 * place from that edge when the part changes size, as cutouts do. Read it through utils/machining.
 *  groove   width × depth, `offset` from the edge to its near flank; `length` along the edge (missing:
 *           through), starting `start` from the edge's start (`startFrom` 'max': from its end)
 *  rebate   width × depth at the edge, along the whole edge
 *  chamfer  45°, `size` the leg; round: `size` the radius
 * An older build keeps the field unread (unknown field) and its outputs do not show the step.
 */
export const MACHINING_KINDS = ['groove', 'rebate', 'chamfer', 'round'] as const
export type MachiningKind = (typeof MACHINING_KINDS)[number]
export interface MachiningStep {
  id: string
  kind: MachiningKind
  edge: 'e1' | 'e2' | 'e3' | 'e4'
  face: 'min' | 'max'
  /** groove: mm from the edge to the groove's near flank */
  offset?: number
  /** groove, rebate: mm across the edge */
  width?: number
  /** groove, rebate: mm into the face */
  depth?: number
  /** chamfer: leg in mm; round: radius in mm */
  size?: number
  /** groove: mm along the edge; missing = through */
  length?: number
  /** groove with a length: mm from the edge's start (or its end, startFrom 'max') to the groove's start */
  start?: number
  startFrom?: 'min' | 'max'
}

/** A load placed on a board's top face: a w × d patch at x/z from the board's
 *  min corner in its width/depth plane (like cutouts), carrying kg. */
export interface PlacedLoad {
  id: string
  x: number   // mm along the width axis
  z: number   // mm along the depth axis
  kg: number
  w: number   // mm along the width axis
  d: number   // mm along the depth axis
}

export interface Board {
  id: string
  name: string
  width: number   // mm
  height: number  // mm
  depth: number   // mm
  position: Vec3  // mm
  rotation: Vec3  // degrees
  materialId: string
  color: string
  grainDirection?: GrainDirection
  /** The dimension that is the sheet thickness (an apron 15 mm high cut from 18 mm sheet: 'depth').
   *  Missing: the smallest dimension (utils/boardFace, decision 0028). */
  thicknessAxis?: GrainDirection
  /** Part role (Bauteilart) for lists and costing; missing = not assigned */
  role?: BoardRole
  /**
   * Part number within its assembly (1, 2, 3 …), fixed once given. With the
   * assembly's short word it is the part's label in every list and print:
   * "Regal 2" (utils/partLabel.ts). The store fills in missing numbers.
   */
  partNo?: number
  edgeBanding?: EdgeBanding
  cutouts?: BoardCutout[]
  /** Grooves, rebates, chamfers and rounds that do not go through (MachiningStep, utils/machining) */
  machining?: MachiningStep[]
  hardware?: AttachedHardware[]
  /** Payload in kg on this board for the load simulation; missing = the global payload per shelf */
  loadKg?: number  /** Loads placed on the top face for the load simulation (a box of books, a TV) */
  loads?: PlacedLoad[]
  /** Weight of this part in kg (an appliance from its datasheet); missing = volume × material density */
  weightKg?: number
  // Formula strings for parametric dimensions (raw expression, e.g. "H - 40")
  widthFormula?: string
  heightFormula?: string
  depthFormula?: string
}

export interface Assembly {
  id: string
  name: string
  /** Parent assembly; missing = top level. The tree order is the array order among siblings. */
  parentId?: string
  visible: boolean
  /** Short word for the part labels ("Regal" → "Regal 2"); missing = the first word of the name */
  shortName?: string
  /** The highest part number this assembly has given since it was last renumbered: a new part takes the
   *  next one, so the number of a deleted part is not given again (utils/partLabel numberParts).
   *  Missing: the highest number in use (older files). */
  lastPartNo?: number
  boards: Board[]
  joints: Joint[]
}

export interface Joint {
  id: string
  type: JointType
  boardA: string
  boardB: string
  position: Vec3
  fasteners: Fastener[]
  /** Workshop note, e.g. "schräg, vorgebohrt". Joints may reference boards in other assemblies. */
  note?: string
  /** The part the fasteners are driven in from (go through first): 'a' boardA, 'b' boardB. Missing: told
   *  from the parts, the one whose face touches the other's edge (utils/drillings); where that cannot be
   *  told (face to face), a driven fastener is not drilled and the drilling list says so. */
  fastenFrom?: 'a' | 'b'
}

export interface Fastener {
  id: string
  type: FastenerType
  diameter: number  // mm
  length: number    // mm
  quantity: number
  headType: HeadType
  material: FastenerMaterial
}

export interface Material {
  id: string
  name: string
  nameEn: string
  category: MaterialCategory
  density: number              // kg/m³
  eModul: number               // N/mm²
  bendingStrength: number      // N/mm²
  compressiveStrength?: number // N/mm²
  /** Strength factor under permanent load (EN 1995-1-1 k_mod); missing = by category (data/materials.ts PERMANENT) */
  kmod?: number
  /** Creep factor (EN 1995-1-1 k_def): final deflection = (1 + k_def) × instant; missing = by category */
  kdef?: number
  defaultThickness: number[]   // mm
  color: string
  grain: boolean
}

/** One step of the assembly instruction (Montageanleitung): the boards installed in it,
 *  in the order of the steps. Fasteners are not stored: a joint belongs to the step in
 *  which the second of its two boards is installed (utils/assemblySteps.ts). */
export interface AssemblyStep {
  id: string
  title: string
  note?: string
  /** Boards installed in this step; a board is in at most one step */
  boardIds: string[]
}

export interface CustomHardwareItem {
  id: string
  name: string
  nameEn: string
  category: string
  drillingDiameter?: number
  unitPrice: number
  manufacturer?: string
  /**
   * The gap this hardware bridges between the board it is on and its neighbour, from–to in mm
   * (a side-mounted drawer runner: 12.5–13). Only such a range explains a support or a joint
   * across air in the statics (services/static-sim, data/hardware bridgingHardware).
   */
  bridgesMm?: [number, number]
}

export interface Project {
  id: string
  name: string
  assemblies: Assembly[]
  displayUnit: Unit
  language: 'de' | 'en'
  createdAt: string
  updatedAt: string
  parameters?: Record<string, number>
  materialPrices?: Record<string, number>  // price per m² in currency
  customMaterials?: Material[]
  customHardware?: CustomHardwareItem[]
  /**
   * The gap a catalogue hardware item bridges in this project, from–to mm by its id (the
   * catalogue gives none): only such a range lets the statics count air across it
   * (data/hardware bridgesOf). The project's own hardware keeps it in its bridgesMm.
   */
  hardwareBridges?: Record<string, [number, number]>
  /** Assembly instruction steps in order; boards in no step are not planned yet */
  assemblySteps?: AssemblyStep[]
  laborHours?: number
  laborRate?: number    // per hour
  overheadPct?: number  // 0–1
}
