export type Unit = 'mm' | 'cm' | 'm'

/**
 * The two languages a text of a project is written in (decision 0418): every text a person reads stands in German and
 * in English. A text keeps the language it was written in in its own field; the other language stands beside it, in
 * the `translations` of the object that holds the text. The one rule for reading them is utils/texts.
 */
export const TEXT_LANGS = ['de', 'en'] as const
export type Lang = (typeof TEXT_LANGS)[number]
/** Who wrote a translation without a person reading it in the window: a script (scripts/edit-project.mjs,
 *  scripts/edit-design.mjs) or the assistant. Taken off only by a person in the window. */
export const TEXT_DOORS = ['script', 'assistant'] as const
export type TextDoor = (typeof TEXT_DOORS)[number]

/**
 * A text in the other language than its field's (decision 0418). `of` is the hash of the field's text it was last made
 * to match (utils/texts textHash; '' when it was written while the field was empty); which side is older is computed
 * from it and never stored (utils/texts textState). An older build keeps the whole field as an unknown field.
 */
export interface TranslatedText {
  /** The text in this language; missing only with `same` */
  text?: string
  /** utils/texts textHash of the field's text this one was made to match; '' when written without one */
  of: string
  /** Changed by a person after both languages were in step: the field's text is the older one */
  ahead?: true
  /** Reads the same in both languages (a name, a size): no text of its own */
  same?: true
  /** Written by a script or the assistant and not read by a person in the window since */
  unread?: TextDoor
  /** Written by the app in its own words, in both languages at once (decision 0427): a word loading fills in, a step's
   *  title it suggests, a preset's name. No script or assistant wrote it, so a door's run never marks it `unread` */
  app?: true
}

/**
 * The translations of the texts an object holds (decision 0418), by language and by the text's path in the object
 * (utils/texts TEXT_PATHS: "name", "cutouts[id:c1].purpose", "installation.gaps[0].note", "width.history[2].reason").
 * `base`: the language the object's own fields are written in, where it is not the project's (Project.textLanguage).
 */
export interface Translations {
  base?: Lang
  de?: Record<string, TranslatedText>
  en?: Record<string, TranslatedText>
}

/**
 * The translations of one object a person accepted on their word given outside the window (decision 0444, utils/byWord):
 * by language and by the text's path, the hash of the translation as it was accepted (utils/byWord acceptedHash). A
 * translation changed since no longer matches its hash, and reads as what it is again.
 */
export type AcceptedTexts = Partial<Record<Lang, Record<string, string>>>

/**
 * A person's acceptance given in words outside the window, entered by a script (decision 0444): who gave the word, the
 * day, and the words as said. Not a confirmation in the window: what it accepts reads "accepted on the word of …, not
 * read in the window". `by`, `at` and `wording` go where a file is published without provenance; it then reads "the
 * owner's word".
 */
export interface WordStamp {
  by?: string
  /** YYYY-MM-DD */
  at?: string
  /** The person's words, verbatim */
  wording?: string
  /** The door it came through: a script, never the window and never the assistant */
  via: 'script'
  /** The words' translation beside them (decision 0451): in the language they were not said in, `{ en: { wording: … } }`,
   *  read by the quote rule of an entry's wording (utils/byWord wordSaid); written by the script that enters the word */
  translations?: Translations
}

/** One acceptance on a person's word in a project file: the texts it accepted, by object ('project', 'board:b7' …; utils/byWord ownerKey) */
export interface WordAcceptance extends WordStamp {
  texts: Record<string, AcceptedTexts>
}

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
/** aluminium: rivets, aluminium screws and nails. An older build reads it as 'steel' and its load report says so. */
export type FastenerMaterial = 'steel' | 'stainless' | 'brass' | 'aluminium'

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
  /** What the cutout is for, in words ("Steckdose", "Kabel", "Lüftung"), one line; printed in the cut list
   *  and the DXF (spec 07). Missing: not said. */
  purpose?: string
  /** The room element it frees (RoomElement.id, Project.room): the room check lists the element and the
   *  parts directly behind the cutout, and says when one blocks it or the element no longer lies behind
   *  it (utils/roomChecks). Missing: it serves no room element. */
  roomElementId?: string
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

/**
 * An end of a part sawn at an angle (decision 0379), stated in the workpiece's own terms, so moving or turning the part
 * changes nothing of it. The part's box stays the stock piece: its length is the length over the long points, and a cut
 * only takes material away. Read it through utils/endCuts (the planes, what does not fit) and utils/partBody (the body).
 *
 * The part's own frame: l along its length, the longer side of its face (the rule of the cut list, utils/cuttingDims),
 * w along its width, the shorter side of the face, t through its thickness (utils/boardFace); each from 0 at the start
 * of that size's own axis (Board.width runs along the part's x, height along y, depth along z, before its rotation).
 *  end     'min': the end at l = 0, 'max': the end at l = length
 *  across  the section size the saw line runs across: 'width' (the cut is seen at an angle on the face, its long and
 *          short point lie on the two edges) or 'thickness' (seen on the edge, the points lie on the two faces)
 *  cuts    one cut, or two that meet in a ridge (a point that sits in a corner)
 *  ridge   two cuts: where the ridge lies, mm across from the 'min' side of `across` (above 0, less than that size)
 * A cut is a plane square to the face (across 'width') or to the edge (across 'thickness'), turned `angle` degrees
 * from the square end. It keeps the full length at its long point and sets the end back by tan(angle) for every mm
 * away from it: one cut has its long point on the edge or face at the `long` side of `across` ('min': at 0, 'max':
 * at the far side); of two cuts both have theirs on the ridge, the one with long 'max' lies between the 'min' side and
 * the ridge, the one with long 'min' between the ridge and the 'max' side.
 * An older build keeps the field unread (unknown field) and reads the part as its box.
 */
export interface EndCutFace {
  /** Degrees from the square end, above 0 and at most 89 */
  angle: number
  /** The side of `across` its long point lies toward: the cut sets the end back toward the other side */
  long: 'min' | 'max'
}
export interface EndCut {
  end: 'min' | 'max'
  across: 'width' | 'thickness'
  cuts: EndCutFace[]
  ridge?: number
}

/**
 * A fixing of a part to a wall (decision 0091): the only way a wall carries anything in the statics and the stability
 * check (the room itself is never counted, decision 0042).
 *  hanger   cabinet hangers on a rail or hooks: carries the part's weight and holds it to the wall
 *  anchor   screws with wall plugs through the part into the wall: carries and holds, as a hanger
 *  antiTip  an anti-tip angle or strap: holds the part against tipping away from the wall, carries no weight
 * An older build keeps the field unread (unknown field) and computes the part as without it.
 */
export const WALL_FIXING_KINDS = ['hanger', 'anchor', 'antiTip'] as const
export type WallFixingKind = (typeof WALL_FIXING_KINDS)[number]
/** The side of the part that faces the wall, in the room's axes: back (its smallest z: the wall behind), front, left (smallest x), right */
export const WALL_SIDES = ['back', 'front', 'left', 'right'] as const
export type WallSide = (typeof WALL_SIDES)[number]
export interface WallFixing {
  id: string
  kind: WallFixingKind
  /** The side of the part toward the wall. Missing: back, the wall behind the part */
  side?: WallSide
  /** The room element it goes into (RoomElement.id, a wall), to name it; missing: "the wall behind", not named.
   *  The statics never reads the room: the side says where the wall is. */
  wallId?: string
  /** How many, 1 to 1,000 */
  quantity: number
  /** What one holds, kg, as the maker or a test states it (the load for a hanger or an anchor, the pull for an
   *  anti-tip fixing). Missing: not known, and the checks say so. */
  capacityKg?: number
  /** Its height above the part's bottom edge, mm (the lever the stability check takes). Missing: at the part's top */
  heightMm?: number
  /** The fixing as bought or done ("Dübel 8 × 50, Schraube 5 × 70"), one line */
  note?: string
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

/**
 * Where the front of a part (or of an assembly's parts) faces, in the room's axes (decision 0131): '+z' toward the
 * room's front, the back wall behind it (as every part was taken before); '-z' toward the back wall; '+x' to the right
 * (a run along the left wall); '-x' to the left (along the right wall). The names of a part's edges and faces (E1–E4
 * "vorne", "links" …), how its drawing is laid out, and the front edge a runner is measured from follow it: left and
 * right as seen from in front of it. An older build keeps the field unread and names everything as for '+z'.
 */
export const PART_FRONTS = ['+z', '-z', '+x', '-x'] as const
export type PartFront = (typeof PART_FRONTS)[number]

/**
 * How a part's faces are finished (decision 0136): raw (sanded, untreated), oiled, waxed, lacquered, painted,
 * film-faced (a phenolic film, as on shuttering plywood), melamine (a decor coating) or sealed. Only a raw face takes
 * glue: a glued joint on any other face is reported (utils/surfaceFinish). An older build keeps the field unread.
 */
export const SURFACE_FINISHES = ['raw', 'oiled', 'waxed', 'lacquered', 'painted', 'filmFaced', 'melamine', 'sealed'] as const
export type SurfaceFinishKind = (typeof SURFACE_FINISHES)[number]
export interface SurfaceFinish {
  /** The finish of its faces */
  kind: SurfaceFinishKind
  /** The finish of one face where it differs from `kind` (decision 0228): 'min' the face at the start of the part's
   *  thickness axis, 'max' the far one, as machining names them (the outputs name them in the room: "unten"). On a
   *  part's own finish only — which face is which differs from part to part, so a role's finish names none. Missing:
   *  both faces as `kind`. An older build keeps the field unread and takes both faces as `kind`. */
  faces?: { min?: SurfaceFinishKind; max?: SurfaceFinishKind }
  /** Its cut edges are sealed too (lacquer, edge sealant): they take no glue either. Missing: the edges are not sealed */
  sealedEdges?: boolean
  /** The finish as bought or done ("Hartwachsöl, 2 Schichten"), one line */
  note?: string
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
  /** Where the part's front faces (PartFront, decision 0131). Missing: as its assembly says (Assembly.front, up the
   *  tree), else '+z' as before. Read through utils/partFront, never directly. */
  front?: PartFront
  /** Where the part comes from (PartOrigin, decision 0135): stock on hand, bought material, cut by the supplier,
   *  made to measure after a site survey, bought ready. Missing: from bought material by its material's stock form
   *  (utils/stockForms partSupply), as before. An older build keeps the field unread. */
  origin?: PartOrigin
  /** How its faces and edges are finished (SurfaceFinish, decision 0136). Missing: as its role says
   *  (Project.roleFinishes), else not given. */
  finish?: SurfaceFinish
  /** An appliance's installation requirements, as its manual states them (ApplianceInstallation, decision 0137): the
   *  furniture around it is checked against them (utils/installation). Missing: none stated, nothing checked. */
  installation?: ApplianceInstallation
  /**
   * Part number within its assembly (1, 2, 3 …), fixed once given. With the
   * assembly's short word it is the part's label in every list and print:
   * "Regal 2" (utils/partLabel.ts). The store fills in missing numbers.
   */
  partNo?: number
  /** What a person wrote on the cut piece in the workshop, as written ("3b": the second piece of bar 3), one short line
   *  (utils/partLabel cleanMark, decision 0467). The bar plan is worked out anew with every change, so the mark is kept on
   *  the part and never read from the plan. Missing: nothing written on it. An older build keeps the field unread. */
  writtenMark?: string
  edgeBanding?: EdgeBanding
  cutouts?: BoardCutout[]
  /** Grooves, rebates, chamfers and rounds that do not go through (MachiningStep, utils/machining) */
  machining?: MachiningStep[]
  /** Its ends sawn at an angle (EndCut, decision 0379): at most one statement per end. Missing: both ends square, as
   *  before. An older build keeps the field unread and reads the part as its box. */
  endCuts?: EndCut[]
  hardware?: AttachedHardware[]
  /** Payload in kg on this board for the load simulation; missing = the global payload per shelf */
  loadKg?: number  /** Loads placed on the top face for the load simulation (a box of books, a TV) */
  loads?: PlacedLoad[]
  /** Weight of this part in kg (an appliance from its datasheet); missing = volume × material density */
  weightKg?: number
  /** Where that weight comes from and how it is known (ValueBasis, decision 0364): estimated while the assistant filled
   *  it in and no person has confirmed it. Missing: as a person entered it. An older build keeps the field unread. */
  weightBasis?: ValueBasis
  /**
   * Its deflection limit in the statics (decision 0163): a case (DeflectionCase), or its own span divisor for a warning
   * (span/N, 50 to 2000; critical at N / 1.5). Missing: by its material, span/300, or span/720 for stone and what carries it
   */
  deflectionLimit?: DeflectionCase | number
  /** How the part is fixed to a wall (WallFixing, decision 0091); missing: not fixed to any wall */
  wallFixings?: WallFixing[]
  /** The tolerance the part takes up (a shim, an adjustable foot, a levelling strip: Compensation, decision 0153). Missing:
   *  it compensates nothing. An older build keeps the field unread. */
  compensation?: Compensation
  /** Why the part's material or thickness differs from the other parts of its role and size, one line (utils/sameMaterial,
   *  decision 0152): the exception is then shown with its reason, not as a finding. Missing: none recorded. */
  materialReason?: string
  /** The part carries nothing but itself (a plinth facing, a cladding strip, a cover: decision 0220). The statics never
   *  takes it as a support, puts no payload on it and does not count it as standing ground against tipping; what would
   *  rest on it is said (utils/carriesNothing). Its own weight still needs its way to the floor. Missing or false: it
   *  carries what rests on it, as before. An older build keeps the field unread and counts the part as a support. */
  carriesNothing?: boolean
  /** The plate is a leg of a piece of several plates — an angle, a channel, a T or a tube profile (decision 0223): the id
   *  of the piece's main plate (Board.id), which is no leg itself. Together they are one part, bought or made as one: the
   *  statics takes them as rigidly joined, and the lists say that they are one piece (utils/pieces). Missing: a part of
   *  its own. An older build keeps the field unread and reads every plate as a part. */
  pieceOf?: string
  // Formula strings for parametric dimensions (raw expression, e.g. "H - 40")
  widthFormula?: string
  heightFormula?: string
  depthFormula?: string
  /** Its texts in the other language (Translations, decision 0418): name, materialReason, the notes of its finish, its
   *  compensation, its wall fixings and its installation, its cut-outs' purposes (utils/texts TEXT_PATHS.board) */
  translations?: Translations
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
  /** Where the front of its parts faces (PartFront, decision 0131), for its parts and those of its sub-assemblies that
   *  state none. Missing: as its parent says, else '+z' as before. */
  front?: PartFront
  boards: Board[]
  joints: Joint[]
  /** Its name and its short word in the other language (Translations, decision 0418) */
  translations?: Translations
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
  /** Its note in the other language (Translations, decision 0418) */
  translations?: Translations
}

export interface Fastener {
  id: string
  type: FastenerType
  diameter: number  // mm
  length: number    // mm
  quantity: number
  headType: HeadType
  material: FastenerMaterial
  /** Where each piece sits along the joint, in mm from the end of the contact named by `positionsFrom`
   *  (utils/drillings fastenerPlaces): stated per joint instead of spread evenly. Given, the pieces are
   *  these, and `quantity` is their number. Missing: `quantity` pieces spread evenly between the end
   *  distances, as before. An older build keeps the field unread and spreads the pieces evenly. */
  positions?: number[]
  /** The end of the contact the positions are measured from: 'min' its start in the room (left, bottom,
   *  back), 'max' its far end (right, top, front). Missing: 'min'. */
  positionsFrom?: 'min' | 'max'
  /** Where the pieces sit across the joint, in mm (decision 0468): from the start of the contact across its line in the
   *  room (left, bottom, back); for a bracket's own screws (`fastenFrom` 'each') from the corner or the seam along the
   *  leg. One number for every piece, or one per piece in the order of `positions`. Missing: in the middle, as before.
   *  So two rows of screws that come from two sides can miss each other. An older build keeps the field unread and sets
   *  the pieces in the middle. */
  positionsAcross?: number[]
  /** How this fastener is driven, for a screw or nail (utils/drillings jointDrillings): 'a' or 'b' through that part
   *  first into the other, as Joint.fastenFrom says for the whole joint; 'each' fixed into each part on its own from
   *  outside the joint — the screws of an angle bracket or a plate, half of the pieces into each part (stated
   *  positions: alternately A, B), never through one part into the other. Missing: as the joint says. An older
   *  build keeps the field unread and drills the pieces as through-screws. */
  fastenFrom?: 'a' | 'b' | 'each'
  /** Of a fastener fixed into each part (`fastenFrom` 'each'): how many of its pieces go into part A (`Joint.boardA`);
   *  the rest go into part B (decision 0200). A bracket with two screws in one leg and four in the other, or a row of
   *  screws that all go into one part (0, or the quantity) beside a row of another size for the other part. Of stated
   *  positions the first `intoA` are part A's. Missing: half into each part (stated positions alternately), as
   *  before. An older build keeps the field unread and splits the pieces half and half. */
  intoA?: number
  /** Of a fastener with a body (an angle bracket, a joist hanger, a flat connector): on which side of the joint it sits,
   *  as a direction of the room (decision 0376, utils/fastenerSeat). An angle sits in the inner corner on that side of
   *  the part that meets with its end or edge: one leg on that part's face looking that way ('-y': under it), the other
   *  on the face of the part that reaches past it there. A flat connector lies across the seam on the two parts' faces
   *  looking that way. The drilling list (the bracket's own screws), the 3D body and the reach of the tool follow it.
   *  Missing: the app chooses — an angle as before toward the middle of the part that meets with its face, or, where
   *  another part is in the way there or the angle does not fit its faces, the next corner that is free; a plate as
   *  before. A side that names no inner corner of the joint as the parts lie is said by the check of the body and not
   *  followed. An older build keeps the field unread and places the angle by its own rule. */
  seat?: PartFace
}

/**
 * How a material is bought (decision 0134), stored in the project per material (Project.materialStock), for catalogue
 * and project materials alike:
 *  sheet        sheets of a size (lengthMm along the sheet's grain × widthMm); parts are nested on them
 *  bar          bars of a length (lengthMm); parts up to 100 mm wide are planned on bars (battens, profiles)
 *  piece        by the piece: each part is counted (shims, blocks)
 *  area         by the m²: the parts' face area is summed (tiles, cork)
 *  supplierCut  cut by the supplier to the finished size (stone, glass): a cut order per supplier, nothing nested
 * A size not given takes the panel's. An older build keeps the field unread and lays every material out as sheets.
 */
export const STOCK_KINDS = ['sheet', 'bar', 'piece', 'area', 'supplierCut'] as const
export type StockKind = (typeof STOCK_KINDS)[number]
export interface StockForm {
  kind: StockKind
  /** sheet: its size along the grain; bar: its length (mm). Missing: the panel's size */
  lengthMm?: number
  /** bar: the planing allowance on the section (mm, decision 0202): the bar is bought rough, this much wider and
   *  thicker than the finished part, and planed to size. The order list orders the raw section, the bar plan names
   *  it. Missing: bought at the finished section, as before. An older build keeps the field unread.
   *  sheet: the planing allowance on the thickness (decision 0205): a glued sheet of solid wood is bought or glued up
   *  this much thicker than the finished board and planed to thickness; the order list orders the raw thickness. */
  allowanceMm?: number
  /** bar: the allowance in length per piece (mm): each piece is cut from the bar this much longer and trimmed to
   *  length after planing; the bar plan fits fewer pieces on a bar by it. Missing: none.
   *  sheet: each part is cut out this much longer and wider (decision 0205) and trimmed to size after planing; the
   *  sheet layout lays the rough parts out, so fewer fit on a sheet. */
  lengthAllowanceMm?: number
  /** sheet: its size across the grain (mm). Missing: the panel's size */
  widthMm?: number
  /** Who sells or cuts it, one line (the cut order groups by it). Missing: not named */
  supplier?: string
  /** The material cannot be bought again in this form (decision 0204): a slab, a batch of veneered sheets, old timber.
   *  Its line in the order list, its sheets in the layout and its bars in the bar plan say so: there is no second
   *  piece if a cut goes wrong. Only `true` is kept. An older build keeps the field unread. */
  oneOff?: boolean
}

/**
 * Where a part comes from (decision 0135):
 *  stock     made from stock on hand: laid out and cut, not ordered
 *  purchase  made from bought material (a sheet, a bar), as before
 *  supplier  cut by the supplier to its finished size: in the supplier's cut order, not nested
 *  survey    made to measure after a site survey: listed apart with its planned size, ordered later
 *  ready     bought ready: not sawn, listed as an item (as the role "bought")
 */
export const PART_ORIGINS = ['stock', 'purchase', 'supplier', 'survey', 'ready'] as const
export type PartOrigin = (typeof PART_ORIGINS)[number]

/**
 * Stock on hand as a quantity (decision 0203): whole sheets or whole bars, or m², of a material at a thickness (bars: at
 * a finished section) that lie in the workshop. The order list sets them against what the plan needs and orders the
 * rest: first the parts marked as made from stock on hand (Board.origin 'stock') take from it, what is left is set
 * against the bought material. It is a fact about the workshop, not about the design: no cut changes with it.
 * An older build keeps the field unread and orders the whole need.
 */
export const STOCK_ON_HAND_KINDS = ['sheet', 'bar', 'area'] as const
export interface StockOnHand {
  /** What the quantity counts: whole sheets, whole bars, or m² */
  kind: (typeof STOCK_ON_HAND_KINDS)[number]
  materialId: string
  /** The finished thickness of the parts it is for, mm (as the sheet layout and the bar plan group them) */
  thicknessMm: number
  /** bar: the finished width of the section, mm */
  widthMm?: number
  /** How many sheets or bars (whole), or how many m² */
  qty: number
}

/**
 * The deflection limit a part is checked against in the statics (decision 0163; the limits and their sources in
 * services/static-calc DEFLECTION_CASES):
 *  general  span/300 warns, span/200 critical: the furniture limit
 *  shelf    a shelf under load for years (books, crockery): span/400, the sag after creep the eye notices
 *  tile     ceramic tiles bonded on it: span/360
 *  stone    natural stone on it, or a stone part: span/720 (also chosen by itself for stone and what carries it)
 */
export const DEFLECTION_CASES = ['general', 'shelf', 'tile', 'stone'] as const
export type DeflectionCase = (typeof DEFLECTION_CASES)[number]

/**
 * A part that takes up a tolerance (decision 0153): a shim, an adjustable foot, a levelling strip or another part fitted
 * to take up what the floor, the wall or the parts before it deviate. Along one room axis, by how much it can give less
 * (`minusMm`) and more (`plusMm`) than its size in the model. A key dimension can name it (KeyDimension.compensatedBy);
 * the assembly check says where compensation is planned (utils/compensation). An older build keeps the field unread.
 */
export const COMPENSATION_KINDS = ['shim', 'foot', 'strip', 'other'] as const
export type CompensationKind = (typeof COMPENSATION_KINDS)[number]
export interface Compensation {
  kind: CompensationKind
  /** The room axis it takes up a deviation along (a foot: 'y') */
  axis: 'x' | 'y' | 'z'
  /** How much less and more it can give than its size in the model, mm (0 to 1,000); at least one above 0 */
  minusMm?: number
  plusMm?: number
  /** What is meant ("Stellfuß 100–125 mm"), one line */
  note?: string
}

/**
 * The grade of a material (decision 0154), stored in the project per material id (Project.materialGrades), for
 * catalogue and project solid wood alike: a timber strength class of EN 338 (data/materials STRENGTH_CLASSES), with the
 * statics taking the class's values, or 'unknown' — old or ungraded stock: then its strength is not known and its parts
 * are not checked, never a silent C24. An older build keeps the field unread and computes with the material's values.
 */
export interface MaterialGrade {
  /** 'C24', 'C16', 'D30' … (data/materials STRENGTH_CLASSES), or 'unknown' */
  strengthClass: string
  /** Who graded it, how ("visuell nach DIN 4074, Händler"), one line. Missing: not said */
  source?: string
}

/**
 * How the order list estimates the consumables (decision 0155): glue by the area of glued joints, oil, wax, lacquer and
 * paint by the area of finished parts and the coats, sealant by the length of sealed edges, silicone by the length of
 * bed joints, screws and nails by the box. Every value is optional: a missing one takes the guide value
 * (utils/consumables CONSUMABLE_GUIDE), which the list says. An older build keeps the field unread.
 */
export interface ConsumableSettings {
  /** Glue per m² of glued contact, kg */
  glueKgPerSqm?: number
  /** Oil, wax, lacquer or paint per m² and coat, litres */
  finishLPerSqm?: number
  /** Coats of the finish */
  finishCoats?: number
  /** A bead of silicone or sealant per m, ml */
  beadMlPerM?: number
  /** Screws and nails per box */
  piecesPerBox?: number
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
  /**
   * Mean bending modulus across the grain, N/mm² (eModul is the one along it): across the face grain of a plywood,
   * along the minor axis of an OSB. Missing: solid wood takes E/30 (EN 338), every other category the same in every
   * direction, as before (services/static-fe inPlane). An older build ignores it and computes as without.
   */
  eModulAcross?: number
  /** Characteristic bending strength across the grain, N/mm². Missing: as eModulAcross (solid wood f/60). */
  bendingStrengthAcross?: number
  /** Strength factor under permanent load (EN 1995-1-1 k_mod); missing = by category (data/materials.ts PERMANENT) */
  kmod?: number
  /** Creep factor (EN 1995-1-1 k_def): final deflection = (1 + k_def) × instant; missing = by category */
  kdef?: number
  defaultThickness: number[]   // mm
  color: string
  grain: boolean
  /**
   * The look the realistic view draws the material with, by its name in utils/realisticLooks LOOKS ("oak", "marble";
   * decision 0371). Missing: a built-in material's own look, a material of the project the look of its category. A name
   * this build does not know is kept and has no look: the material is drawn in neutral grey and named. Read by the
   * realistic look only, never by a list, a check or an output. An older build keeps the field unread.
   */
  look?: string
}

/** The state of the order of the assembly steps (Project.assemblyOrderState, utils/assemblyOrderState) */
export type AssemblyOrderState = 'suggested' | 'confirmed'

/** One step of the assembly instruction (Montageanleitung): the boards installed in it,
 *  in the order of the steps. Fasteners are not stored: a joint belongs to the step in
 *  which the second of its two boards is installed (utils/assemblySteps.ts). */
export interface AssemblyStep {
  id: string
  title: string
  note?: string
  /** Boards installed in this step; a board is in at most one step */
  boardIds: string[]
  /** The step's own picture view in the instruction and the binder (utils/stepView, decision 0184); missing: the fixed
   *  view (from the front right, a little from above, the whole model) */
  view?: StepView
  /** Built on the bench (decision 0457): the parts of the step that are joined to each other in it are put together
   *  before they go in, and go in as one piece (utils/stepPieces). Missing: the parts go in one by one */
  bench?: true
  /** Its title and note in the other language (Translations, decision 0418) */
  translations?: Translations
}

/** Where a step's picture looks from, and what it frames (utils/stepView cleanStepView) */
export interface StepView {
  /** The direction from the model towards the camera, in the room's axes (x right, y up, z to the front); its length
   *  does not matter, it may not be zero */
  from: Vec3
  /** The whole model (missing, as the fixed view), or only the parts installed up to and with the step */
  frame?: 'model' | 'step'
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

/**
 * Where a value of the model comes from, and how it is known (decision 0364; the one key of decision 0218): `estimated`
 * while the assistant filled the value in from a source and no person has confirmed it; no status: as a person entered
 * or confirmed it. The checks that use an estimated value say so (utils/estimatedValues).
 */
export interface ValueBasis {
  status?: 'estimated'
  /** Where it comes from, one line: a page's title and address with the day it was read, a data sheet's name */
  source?: string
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
  /** Where the item's data come from and how they are known (ValueBasis, decision 0364): estimated while the assistant
   *  filled them in and no person has confirmed them. Missing: as a person entered them. */
  basis?: ValueBasis
  /** What is bought with it (data/hardware cleanAccessories) */
  accessories?: HardwareAccessory[]
  /** A runner's rules for the drawer box (utils/drawerBox) */
  drawerBox?: DrawerBoxRules
  /** Its accessories' names and its data's source in the other language (Translations, decision 0418). Its own name is
   *  the pair `name` (German) and `nameEn` (English), as a material's (utils/texts TEXT_PAIRS) */
  translations?: Translations
}

/**
 * How a room value is known (spec 07): measured on site, read from a photo, estimated, computed from other
 * values, assumed, or open. An open value has no number (never 0), and a check that needs it answers
 * "unknown" (utils/roomChecks, decision 0041).
 */
export const ROOM_VALUE_STATUSES = ['measured', 'photo', 'estimated', 'computed', 'assumed', 'open'] as const
export type RoomValueStatus = (typeof ROOM_VALUE_STATUSES)[number]

/** Where a room value stands in its life, apart from how it is known: valid (missing), to be checked again,
 *  or superseded — a superseded value is kept but never used (an open value for every check). */
export const ROOM_VALUE_LIVES = ['valid', 'toCheck', 'superseded'] as const
export type RoomValueLife = (typeof ROOM_VALUE_LIVES)[number]

/** A value an element held before a newer one replaced it: kept, with its reason, never used */
export type RoomValueRecord = Omit<RoomValue, 'history'>

/** One value of the room in mm, with how it is known. */
export interface RoomValue {
  /** mm. Missing exactly when the status is 'open' */
  value?: number
  status: RoomValueStatus
  /** Where it comes from (a measuring sheet, a photo, a plan), one line. Missing: not said. */
  source?: string
  /** A position only: which side of the element the number gives along its axis — 'min' (left, bottom,
   *  back), 'middle' or 'max' (right, top, front). A socket's height to its middle is `at: 'middle'`.
   *  Missing: 'min', the corner of the box. */
  at?: 'min' | 'middle' | 'max'
  /** Missing: valid */
  life?: RoomValueLife
  /** Why this value replaced the one before it ("nachgemessen"), one line */
  reason?: string
  /** The values it replaced, oldest first (utils/roomModel withHistory) */
  history?: RoomValueRecord[]
}

/** The min corner of a room element's box, each coordinate a room value */
export interface RoomPosition {
  x: RoomValue
  y: RoomValue
  z: RoomValue
}

/**
 * What a room element is. wall: a finished surface (plaster, tiles), also a ceiling; floor: the finished
 * floor; skirting: a skirting board; socket, switch, valve, pipe, box: things on or in the wall, with how far
 * they stand out; opening: a window, a door or a hatch in a wall — no body of its own, a part in it does not
 * hit the wall there. All but an opening are solid for the room check (utils/roomModel isSolid).
 */
export const ROOM_ELEMENT_KINDS = ['wall', 'floor', 'skirting', 'socket', 'switch', 'valve', 'pipe', 'box', 'opening'] as const
export type RoomElementKind = (typeof ROOM_ELEMENT_KINDS)[number]

/** The side of a room element's box that faces the room: a wall's finished surface, the front a socket
 *  stands out to (where its keep-free zone lies). '+z' faces the front (the back wall), '+x' faces right
 *  (the left wall), '-x' faces left (the right wall), '+y' up (the floor), '-y' down (a ceiling). */
export const ROOM_FACINGS = ['+x', '-x', '+y', '-y', '+z', '-z'] as const
export type RoomFacing = (typeof ROOM_FACINGS)[number]

/** Space that must stay free in front of a room element (on its facing side): `depth` in front of it, and
 *  `margin` round it on the other sides of that zone (missing: none). */
export interface RoomKeepFree {
  depth: RoomValue
  margin?: RoomValue
}

/**
 * One more zone that must stay free at a room element (decision 0133), besides `keepFree`: room for a plug in
 * front of a socket and a strip below it for the cable are two zones. From the element's facing side out to
 * `depth`; across, the element's extent moved out on each side by `sides` (by the side, '-y' down: a strip to the
 * floor; below 0 it stays inside the element's extent), a side not named by `margin`, else 0. An older build keeps the
 * field unread and checks only `keepFree`.
 */
export interface RoomKeepFreeZone {
  /** What it is for, one line ("Stecker", "Kabel"). Missing: not said. */
  name?: string
  depth: RoomValue
  margin?: RoomValue
  sides?: Partial<Record<RoomFacing, RoomValue>>
}

/**
 * A piece of the room as reference geometry (spec 07): shown and checked against the parts, never counted
 * as a part (in no list, total, nesting, boring list, drawing, statics, weight or assembly step). A box along
 * the project's axes, placed like an unrotated board: `position` its min corner, `width` along x, `height`
 * along y, `depth` along z (decision 0040 for the axes of a room with two walls).
 */
export interface RoomElement {
  id: string
  kind: RoomElementKind
  name: string
  position: RoomPosition
  width: RoomValue
  height: RoomValue
  depth: RoomValue
  /** The side facing the room. Missing: not said (a floor faces up); a wall without it has no gap check */
  facing?: RoomFacing
  /** How far the real surfaces may lie from the stated ones, ± mm (a wall that is not plane, how well it
   *  was measured). A part within it is reported as "within the tolerance", not as clear. Missing: exact. */
  tolerance?: number
  /** The tolerance per side of the box (decision 0133), ± mm by the side it moves ('+z' the side toward the room of
   *  a box on the back wall: how far it may stand out more): a side named here takes this, one not named
   *  `tolerance`. A finding is judged on the side the part is on. Missing: `tolerance` on every side, as before. */
  toleranceSides?: Partial<Record<RoomFacing, number>>
  keepFree?: RoomKeepFree
  /** Further zones to keep free (RoomKeepFreeZone), checked like `keepFree`. Missing: none. */
  keepFreeZones?: RoomKeepFreeZone[]
  /** A note, one line or more */
  note?: string
  /** Its name, note, zones' names and its values' sources and reasons in the other language (Translations, decision 0418) */
  translations?: Translations
}

/** The room the furniture stands in, as reference geometry (spec 07). */
export interface Room {
  elements: RoomElement[]
}

/**
 * The release of the workshop outputs for cutting (utils/release, decision 0080): what the parts that count
 * (utils/activeParts) were when the designer released them. The outputs read as released while the parts are
 * the same, else as a draft, and name what changed since. Short hashes of the fields, never the fields
 * themselves: the file stays small, and a script can still compare (`fingerprint`). Missing: never released
 * (a draft). An older build keeps the field unread (unknown field) and marks no output.
 */
export interface ProjectRelease {
  /** When it was released, ISO time */
  at: string
  /** One hash over everything below: equal exactly when nothing that counts changed */
  fingerprint: string
  /** Per part that counted, by its id: its label and name then, and a hash per group of its fields
   *  (utils/release RELEASE_GROUPS: name, size, place, material, edges, cutouts, machining, hardware, and wall fixings
   *  only when it has any, decision 0085) */
  parts: Record<string, { label: string; name: string; groups: Record<string, string> }>
  /** Per joint that counted, by its id: its two parts and a hash of its fields */
  joints: Record<string, { a: string; b: string; hash: string }>
  /** A hash of the project's own materials and of its own hardware (what the outputs read of them), and of its key
   *  dimensions when it has any (decision 0085) */
  data: Record<string, string>
  /** The translations as they were at the release, apart from the fingerprint (utils/release releaseTexts, decision
   *  0428): a change to them leaves the release in force and is said beside it. Missing: a release made before it was
   *  kept ("not recorded at the release"); an older build keeps it as an unknown field. */
  texts?: ReleaseTexts
}

/** What a release keeps of the translations of a file: one hash over them, and how many texts had one */
export interface ReleaseTextsHash {
  hash: string
  count: number
}

/** The translations at a release (decision 0428): of the project file, and of the entries file beside it where the
 *  window held one (a script's release reads no entries file: missing) */
export interface ReleaseTexts {
  project: ReleaseTextsHash
  entries?: ReleaseTextsHash
  /** The language the labels and names the release kept are written in (E89, utils/texts recordedIn): a part that is
   *  gone is said with its own tag. Missing: a release made before it was kept */
  in?: RecordedIn
}

/**
 * The language a record's labels and names are written in (a release, a printed plan set; utils/texts recordedIn): the
 * project's text language then (missing where none was stated: said as written), and each part whose texts are in the
 * other language (its own `translations.base`), by id. Kept beside the record, in no fingerprint.
 */
export interface RecordedIn {
  lang?: Lang
  parts?: Record<string, Lang>
}

/**
 * A face of a part, named by the side of the room it faces: '+x' its right face, '-x' its left, '+y' its top,
 * '-y' its bottom, '+z' its front, '-z' its back (for a part turned in 90° steps; utils/keyDims faceAt).
 */
export const PART_FACES = ['+x', '-x', '+y', '-y', '+z', '-z'] as const
export type PartFace = (typeof PART_FACES)[number]

/** The smallest and largest size a niche may have, mm; a limit not given is not checked */
export interface SizeRange {
  min?: number
  max?: number
}

/**
 * What an appliance needs of the furniture around it, entered per project from its manual (decision 0137; the app
 * carries no maker's data). Sides and places are in the room's axes from the appliance's box: '+y' above, '-z' behind,
 * a connection zone from the box's min corner (left, bottom, back); the niche's width and depth follow the appliance's
 * front (decision 0222). The checks (utils/installation) read the parts
 * that count; a requirement they cannot measure in the model is "not known", never met. An older build keeps the field
 * unread.
 */
export interface ApplianceInstallation {
  /** Where the requirements come from (the manual, its page), one line. Missing: not said */
  source?: string
  /** How the requirements are known (decision 0364): 'estimated' while the assistant filled them in from a source and
   *  no person has confirmed them; the installation check then says so. Missing: as a person entered them. */
  status?: 'estimated'
  /** The clear niche between the parts around the appliance: its width across the appliance's front, its height, and
   *  its depth from the part behind it to the front faces of the parts beside it (Board.front; missing '+z': width along
   *  x, depth along z, as before). Each is also a key dimension the appliance states (decision 0222) */
  niche?: { width?: SizeRange; height?: SizeRange; depth?: SizeRange }
  /** A free gap it needs on one side (ventilation, a door that opens), mm */
  gaps?: { side: PartFace; mm: number; note?: string }[]
  /** A zone that must stay free of furniture (a socket, a water or gas connection), mm from the appliance's min corner */
  connections?: { name: string; x: number; y: number; z: number; width: number; height: number; depth: number }[]
  /** Where it is fixed to the furniture: a part must touch it on that side to fix it into */
  fixings?: { side: PartFace; note?: string }[]
}

/** One end of a key dimension: a face of a part */
export interface KeyDimensionEnd {
  boardId: string
  face: PartFace
}

/**
 * A key dimension (Schlüsselmaß, stage 1 of "key dimensions and tolerances"): a dimension between a face of one
 * part and a face of another that matters more than the rest — a clear height for an appliance, a reveal, the
 * height of a worktop. It is an annotation: it changes no part, and the app checks the model against it
 * (utils/keyDims keyDimensionCheck), shows it on the parts, in the shop drawing as a toleranced dimension and at
 * its assembly step as a check. Both faces lie across the same room axis; the dimension is their distance along it.
 * An older build keeps the field unread (unknown field).
 */
export interface KeyDimension {
  id: string
  /** What it is, one line ("Lichte Höhe Backofen") */
  name: string
  a: KeyDimensionEnd
  b: KeyDimensionEnd
  /** The target, mm */
  target: number
  /** How far below and above the target it may lie, mm (0: exact). Missing: not given, and the check says
   *  "limits not given" instead of a result. */
  minus?: number
  plus?: number
  /** A limit on one side only (decision 0225): 'atLeast' — not smaller than target − minus (minus missing: 0), open
   *  above ("a gap of at least 3"); 'atMost' — not larger than target + plus (plus missing: 0), open below. Missing: both
   *  sides, by minus and plus. An older build keeps the field unread and judges both sides, or says "limits not given". */
  limit?: 'atLeast' | 'atMost'
  /** Where the target comes from (a data sheet, the room), one line. Missing: not said. */
  source?: string
  /** The part that takes up a deviation (a filler strip, levelling feet), by its id. Missing: none named. */
  compensatedBy?: string
  /** The assembly step at which it is checked (AssemblyStep.id). Missing: no step. */
  checkStepId?: string
  /** Not final: measured and marked on the workpiece (at the step, or on site) rather than taken from the model.
   *  The check then shows the model's value as provisional, never as ok. */
  mark?: boolean
  /** Its name and source in the other language (Translations, decision 0418) */
  translations?: Translations
}

/**
 * How exactly the workshop holds a size, ± mm (decision 0226): what a tolerance chain takes each of its links with
 * (utils/toleranceChains). Every value is optional; one not stated is not taken as 0 — a chain with such a link has no
 * worst case and says how much each link may be off instead. An older build keeps the field unread.
 */
export interface WorkshopTolerances {
  /** A size that is cut: a length or a width */
  cutMm?: number
  /** The thickness of a sheet or a planed board, as bought or thicknessed */
  thicknessMm?: number
  /** Where one part sits on another: a drilling, a marking, a stop */
  positionMm?: number
}

/**
 * The workshop's settings for the sheet layout and the bar plan (decision 0265): one set, kept in the project and read by
 * every output that lays out sheets or bars — the sheet layout, the bar plan, the order list, the workshop
 * binder and a script's documents (utils/workshopSettings). Every value is optional; a missing one is the start value
 * (WORKSHOP_DEFAULTS: a sheet of 2800 × 2070 mm, kerf 3 mm, no rotation, the grain along the width; bars of 4000 mm,
 * kerf 5 mm, 10 mm trimmed at each end). A material's own sheet size or bar length (Project.materialStock) still comes
 * first. A release holds them (decision 0265): changing them after a release makes the outputs a draft again. An
 * older build keeps the field unread and lays out with its panels' own fields.
 */
export interface WorkshopSettings {
  /** The sheet the parts are laid out on, mm */
  sheetWidthMm?: number
  sheetHeightMm?: number
  /** The saw cut between two parts on a sheet, mm */
  sheetKerfMm?: number
  /** Parts without a grain the structural check relies on may be turned by 90° */
  allowRotation?: boolean
  /** Which sheet dimension carries the sheet's grain */
  sheetGrain?: 'width' | 'height'
  /** The length of one stock bar, mm */
  barStockMm?: number
  /** The saw cut between two pieces on a bar, mm */
  barKerfMm?: number
  /** Cut off at each end of a bar before use, mm */
  barTrimMm?: number
}

/**
 * The sizes of a part as measured after machining, mm (decision 0226), by the names of its sizes in the model. A record
 * of the workpiece, not the design: the part and every output keep the model's sizes; the tolerance chains of the key
 * dimensions take a measured size as it is (utils/toleranceChains). A size not measured is left out.
 */
export interface MeasuredSizes {
  width?: number
  height?: number
  depth?: number
}
/** A part as the last printed plan set saw it (utils/planSetLog partPrint): its label then, its size (w×h×d), place
 *  (x,y,z), turn (x,y,z), material id, and a hash of its cutouts, machining, edges, hardware, grain and role. */
export interface PlanSetPart {
  l: string
  s: string
  p: string
  r: string
  m: string
  o: string
}

/** One change between two printed plan sets: a part added, removed or changed (and in what), the joints, or the room
 *  the sheets show (decision 0201; an older build drops a change of this kind, reported). */
export interface PlanSetChange {
  kind: 'added' | 'removed' | 'changed' | 'joints' | 'room'
  /** the part's label and name when the change was found ('' for the joints and the room), in the language its texts
   *  were written in: a record, said as kept where the part is gone */
  label: string
  /** the part's id, so a line names a part that is still there by its label and name in the line's language (decision
   *  0428); missing in a change recorded before it was kept, and for the joints and the room */
  id?: string
  what?: ('size' | 'position' | 'rotation' | 'material' | 'details')[]
  /** the language `label` is written in (E89): '' where the project stated none when the change was found; missing in a
   *  change recorded before it was kept */
  lang?: Lang | ''
}

/** A printed plan set: its number, when it was printed (ISO), the model's fingerprint then, what changed since the one before */
export interface PlanSetRevision {
  n: number
  date: string
  fingerprint: string
  changes: PlanSetChange[]
}

/**
 * The change list of the plan sets (decision 0103): the printed sets, and the parts and joints as the last one saw
 * them, so the next set can say what changed since. Written when a plan set is printed, in either workspace: it is
 * about the documents, not the design. An older build keeps the field unread (unknown field).
 */
export interface PlanSetLog {
  revisions: PlanSetRevision[]
  /** by part id */
  parts: Record<string, PlanSetPart>
  /** a hash of the joints and key dimensions then */
  jointsHash: string
  /** a hash of the room as the sheets showed it then (utils/planSetRoom roomPrint, decision 0201); '' without a room.
   *  Missing (a set printed by an older build): not known, so no change of the room is said until the next set. */
  roomHash?: string
  /** the language the parts' labels in `parts` are written in (E89): a change names a part that is gone with its tag */
  textsIn?: RecordedIn
}

export interface Project {
  /** The file format the file was written in (src/shared/projectFile.ts FORMAT_VERSION, decision 0170). The app writes its
   *  own on every save; in the app it is kept only for a file of a newer or an unreadable format, which is then read only
   *  (never saved over: what this version does not know would be changed or lost). Missing: format 1 or this app's. */
  formatVersion?: unknown
  id: string
  name: string
  assemblies: Assembly[]
  displayUnit: Unit
  language: 'de' | 'en'
  /** The language the project's texts are written in, in their own fields (decision 0418): the other language stands
   *  beside each text in `translations`. Not `language` (the window's language when the file was last written).
   *  Missing: not stated — every text shows as written and no translation is read until it is stated. */
  textLanguage?: Lang
  /** Translations a person accepted on their word given outside the window, entered by a script (decision 0444, utils/byWord):
   *  one acceptance per word, oldest first; a text stands in one of them at most. Missing: none */
  acceptedByWord?: WordAcceptance[]
  createdAt: string
  updatedAt: string
  parameters?: Record<string, number>
  materialPrices?: Record<string, number>  // price per m² in currency
  /** How each material is bought, by material id, catalogue and project materials alike (StockForm, decision 0134):
   *  its forms in order. Missing for a material: by its category (utils/stockForms defaultStockForms). */
  materialStock?: Record<string, StockForm[]>
  /** What of the materials is on hand, as quantities the order list sets against the need (StockOnHand, decision 0203).
   *  Missing: nothing stated; only the parts marked as from stock on hand are not ordered, as before. */
  stockOnHand?: StockOnHand[]
  /** The finish of every part of a role that states none of its own (SurfaceFinish, decision 0136). Missing: none. */
  roleFinishes?: Partial<Record<BoardRole, SurfaceFinish>>
  /** The grade of each graded material, by material id (MaterialGrade, decision 0154). Missing for a material: its own values. */
  materialGrades?: Record<string, MaterialGrade>
  /** How the order list estimates the consumables (ConsumableSettings, decision 0155). Missing: the guide values. */
  consumables?: ConsumableSettings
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
  /**
   * Where the order of the assembly steps comes from (decision 0338): 'suggested' — the app or a script proposed it and
   * nobody has confirmed it —, or 'confirmed' by a person in the window. Missing: nothing is said about it (steps made
   * by hand, a file of before). It belongs to the assembly plan: the assembly workspace sets it, and a release does not
   * hold it. One statement for the whole plan, instead of a note on every step.
   */
  assemblyOrderState?: AssemblyOrderState
  laborHours?: number
  laborRate?: number    // per hour
  overheadPct?: number  // 0–1
  /** The room as reference geometry: shown and checked, never counted (spec 07). Missing: no room. */
  room?: Room
  /** The workshop outputs released for cutting (utils/release, decision 0080). Missing: a draft, never released. */
  release?: ProjectRelease
  /** Key dimensions between faces of parts, with their limits (KeyDimension). Missing: none. */
  keyDimensions?: KeyDimension[]
  /** The printed plan sets and what the last one saw (PlanSetLog). Missing: no set printed yet. */
  planSets?: PlanSetLog
  /** How exactly the workshop holds a cut size, a thickness and a position (WorkshopTolerances, decision 0226). Missing:
   *  not stated; the tolerance chains then give no worst case. */
  tolerances?: WorkshopTolerances
  /** The sheet size, kerf, rotation and grain of the sheet layout and the bar length, kerf and trim of the bar plan, for
   *  every output (WorkshopSettings, decision 0265). Missing: the start values, as before. */
  workshopSettings?: WorkshopSettings
  /** The sizes measured after machining, by part id (MeasuredSizes, decision 0226): records beside the design — a part
   *  that is copied does not take them along, and a part that is gone keeps its record unread. Missing: none measured. */
  measured?: Record<string, MeasuredSizes>
  /** Notes on findings of the checks that an earlier version kept here (FindingNote, decision 0211). The app writes none
   *  and applies none any more: an accepted finding is an entry of the design module beside the project file, seen is a
   *  mark of the window (decision 0233). A file that has them keeps them until the person takes them away or turns an
   *  accepted one into an entry (decision 0234). Missing: none. */
  findingNotes?: FindingNote[]
  /** The project's own texts in the other language (Translations, decision 0418): its name, the notes of the finishes
   *  per role, the sources of the material grades */
  translations?: Translations
}

/**
 * A note on a finding of the checks as an earlier version wrote it (utils/findingNotes; decisions 0211, 0234): seen, or
 * accepted with a reason. Read, kept and shown apart; it changes no check, no output and no finding's state.
 */
export interface FindingNote {
  /** The finding's key (utils/findings Finding.key) */
  key: string
  /** seen: looked at, still to do; accepted: left as it is, with the reason */
  state: 'seen' | 'accepted'
  /** The check the finding comes from (utils/findings FINDING_KINDS) and its severity when noted (SEVERITIES) */
  kind: string
  severity: string
  /** Why (required for accepted) */
  reason?: string
  /** What the note was written on: a hash of the finding's parts, number and step (utils/findingNotes findingBasis).
   *  Missing: the note holds while the severity stays */
  basis?: string
  /** The finding's words when noted, for the record once the checks no longer give it */
  text?: string
  /** When it was noted (ISO 8601) */
  at?: string
}
