export type Unit = 'mm' | 'cm' | 'm'
export type MaterialCategory = 'solid_wood' | 'panel' | 'stone' | 'glass' | 'metal'
export type GrainDirection = 'width' | 'height' | 'depth'
/**
 * How two parts are joined. bed: laid on an elastic or removable bed (cork, silicone under a stone top), loose: laid
 * in loose (a shelf on pins, a pane in a rebate). Both only press, never pull, and brace nothing (services/static-sim
 * fastenedJoint). An older build reads either as 'butt' and its load report says so.
 */
export type JointType = 'butt' | 'miter' | 'dado' | 'rabbet' | 'dowel' | 'biscuit' | 'screw' | 'pocket_screw' | 'dovetail' | 'lap' | 'glued' | 'bed' | 'loose'
export type FastenerType = 'wood_screw' | 'confirmat' | 'dowel_pin' | 'biscuit' | 'pocket_screw' | 'angle_bracket' | 'joist_hanger' | 'nail'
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

/**
 * Something bought with a hardware item that is not the item itself: a locking device, a synchronisation
 * rod, a coupling, a push-to-open unit. Counted in the order list and the assembly steps: `quantity` per
 * piece of the item as it is counted on the part (AttachedHardware.quantity), so an item counted as a pair
 * gives its accessories per pair. A share (0.5 rods per runner) is allowed; the order list rounds the sum up.
 */
export interface HardwareAccessory {
  /** What it is, one line */
  name: string
  /** The maker's article number, as printed in the catalogue; missing: not given */
  articleNo?: string
  /** Pieces per piece of the item, above 0 and at most 1,000 */
  quantity: number
  /** Price per piece; missing: no price (the order list says so) */
  unitPrice?: number
}

/**
 * What a drawer runner asks of the drawer box (utils/drawerBox planDrawerBox). Every value is optional;
 * a missing one is not given, never a stand-in: the calculator then says what it could not work out.
 * Lengths in mm.
 */
export interface DrawerBoxRules {
  /** Taken off the clear opening width on each side: box outer width = opening − 2 × this */
  sideDeductionMm?: number
  /** Taken off the nominal length: box length = nominal length − this. Missing: the box is as long as the nominal length */
  lengthDeductionMm?: number
  /** Taken off the clear opening height: the box's sides are at most opening − this high */
  heightDeductionMm?: number
  /** The bottom sits this far above the lower edge of the sides (room for an under-mount runner) */
  bottomRaiseMm?: number
  /** The side thickness the runner is made for */
  sideThicknessMm?: number
  /** Free space behind the front that push-to-open needs to press the drawer in (the pulled-out check pushes it in by this) */
  pushGapMm?: number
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
  /** The maker's article number (order number); missing: not given. The order list groups by it. */
  articleNo?: string
  /** Nominal length in mm (a runner's NL: the length class it is sold in) */
  nominalLengthMm?: number
  /** What one piece carries, kg, as the maker states it. Shown; the statics does not read it. */
  loadCapacityKg?: number
  /** What is bought with it (data/hardware cleanAccessories) */
  accessories?: HardwareAccessory[]
  /** A runner's rules for the drawer box (utils/drawerBox) */
  drawerBox?: DrawerBoxRules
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
