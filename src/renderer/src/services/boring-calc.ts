import { carriesHardware, drilledInRows, hardwareItems, hasShelfPins, hingePositionsMm, HINGE_CUP_EDGE_MM } from '../data/hardware'
import { edgeSides, faceDrawing } from '../utils/faceDrawing'
import { faceAxesInRoom } from '../utils/cutoutPlace'
import { boardFace } from '../utils/boardFace'
import { worldAligned } from '../utils/projection'
import { boardBox } from '../utils/snap'
import type { Board, CustomHardwareItem } from '../types/furniture'

/** 32 mm system: hole pitch, and the first hole line 37 mm from the front edge */
const SYSTEM_PITCH_MM = 32
const SYSTEM_EDGE_MM = 37

/** Holes are given on the part as it is drawn (utils/faceDrawing: standing parts upright,
 *  lying ones from above with the wall side on top): x from its left side, y from its
 *  bottom side — the same picture as the shop drawing. */
const sheetOf = (board: Board): { x: number; y: number } => {
  const d = faceDrawing(board)
  return { x: d.width, y: d.height }
}

/**
 * The side of a standing part, as drawn, where its front edge is: 'left' or 'right', or null when
 * the part lies or its front cannot be told. The front is where the part's front faces (+z, where
 * the front view looks from, unless the part or its assembly says otherwise: utils/partFront) when
 * the part's horizontal face axis runs front to back; on a part turned sideways (the axis runs left
 * to right) it is the far end of the part's own depth, the model's front, which turns with the
 * cabinet. A runner is screwed on from this edge.
 */
export function frontSideAsDrawn(board: Board): 'left' | 'right' | null {
  const d = faceDrawing(board)
  const { u, v } = faceAxesInRoom(board)
  if (u.room !== 'y' && v.room !== 'y') return null   // lying: no front edge in the drawing's width
  const acrossU = d.sheetAxis.u === 'x'
  const axis = acrossU ? u : v
  const frontAtMax = axis.maxEdge === 'front' ? true : axis.minEdge === 'front' ? false : axis.dim === 'depth' ? true : null
  if (frontAtMax === null) return null
  const at = frontAtMax ? axis.length : 0
  const p = acrossU ? d.rect(at, 0, 0, 0) : d.rect(0, at, 0, 0)
  return p.x > d.width / 2 ? 'right' : 'left'
}

export interface InferredBore {
  x: number       // mm from the left side of the part as drawn
  y: number       // mm from its bottom side
  diameter: number // mm
  /** mm; null when the hardware gives none (a project hinge has no cup depth) */
  depth: number | null
  side: 'left' | 'right' | 'top' | 'bottom' | 'face'
  source: string  // hardware name (English)
  /** The attached item it comes from */
  hardwareId: string
}

/** Why attached hardware gives fewer bores than it needs, or none: said in the boring list,
 *  never left out silently. */
export type BoringNoteReason =
  | 'unknownItem'          // neither in the catalogue nor in the project
  | 'noDrillingData'       // a project item of a kind the list cannot drill
  | 'noDiameter'           // a hinge without a cup diameter
  | 'noCupDepth'           // a project hinge: cup depth not given
  | 'hingeSideMissing'     // no hinge side stored (older files): cups shown on the left
  | 'runnerNoFront'        // a runner on a lying part, or one whose front edge cannot be told
  | 'runnerHeightUnknown'  // a runner: its height on the side is not stored, so nothing is drilled; the places from the front edge
  | 'runnerLengthMissing'  // the same for a project runner without a length: only the front place is known
  | 'runnerOnDrawer'       // a runner entered on a part of the drawer's box: its holes are in the cabinet's wall
  | 'handleNotPlaced'      // handles: where they sit is not modelled
  | 'camLockNotPlaced'     // cam locks: they belong to a joint, which has no drilling data
  | 'pinsWithoutPanel'     // a shelf on pins with no standing panel at its ends (shelfPinPanels)

export interface BoringNote {
  hardwareId: string
  /** The item's names, or the raw id for an unknown item */
  name: string
  nameEn: string
  reason: BoringNoteReason
  /** Hole spacing of a handle (mm), when the item gives one */
  spacingMm?: number
  /** A runner's screw holes as distances from the front edge of the part (mm), front hole first; for a runner entered on
   *  the drawer from the front edge of the cabinet's wall */
  fromFrontMm?: number[]
  /** How many runners the note stands for, when more than one */
  count?: number
}

/** The attached item: catalogue first, then the project's own (the order the cost list uses). A runner's
 *  length is the catalogue's `length`, else its nominal length (a project runner has only that, spec 04). */
function itemOf(id: string, customHardware?: CustomHardwareItem[]): BoringItem | undefined {
  const item: (BoringItem & { nominalLengthMm?: number }) | undefined = hardwareItems.find((h) => h.id === id) ?? customHardware?.find((h) => h.id === id)
  return item && { ...item, length: item.length ?? item.nominalLengthMm }
}
type BoringItem = { name: string; nameEn: string; category: string; drillingDiameter?: number; cupDepth?: number; length?: number; holeSpacingMm?: number }

/**
 * The bores a board's attached hardware needs, on the part as drawn (sheetOf), origin at its
 * bottom-left, and a note for every item that gives fewer or none (BoringNoteReason). Catalogue
 * and project hardware alike. Hinges: cups at the shared edge distance. Runners: no holes, their
 * height is not known; the note gives the distances from the front edge on the 32 mm grid.
 */
export function hardwareBoring(board: Board, customHardware?: CustomHardwareItem[]): { bores: InferredBore[]; notes: BoringNote[] } {
  const bores: InferredBore[] = []
  const notes: BoringNote[] = []
  const face = sheetOf(board)

  for (const attached of board.hardware ?? []) {
    if (!(attached.quantity > 0)) continue
    const hw = itemOf(attached.hardwareId, customHardware)
    const note = (reason: BoringNoteReason, extra: Partial<BoringNote> = {}): void => {
      notes.push({ hardwareId: attached.hardwareId, name: hw?.name ?? attached.hardwareId, nameEn: hw?.nameEn ?? attached.hardwareId, reason, ...extra })
    }
    if (!hw) { note('unknownItem'); continue }
    const source = hw.nameEn

    if (hw.category === 'hinges') {
      // Cup bores at the shared edge distance from the hinge side (AttachedHardware.edge), spread
      // along that edge; without a side (older files) on the left of the drawing, and said so
      if (!hw.drillingDiameter) { note('noDiameter'); continue }
      const cupDepth = hw.cupDepth ?? null
      if (cupDepth === null) note('noCupDepth')
      const side = attached.edge ? edgeSides(board)[attached.edge] : 'left'
      if (!attached.edge) note('hingeSideMissing')
      const along = side === 'left' || side === 'right' ? face.y : face.x
      for (const p of hingePositionsMm(along, attached.quantity)) {
        const [x, y] = side === 'left' ? [HINGE_CUP_EDGE_MM, p] : side === 'right' ? [face.x - HINGE_CUP_EDGE_MM, p]
          : side === 'top' ? [p, face.y - HINGE_CUP_EDGE_MM] : [p, HINGE_CUP_EDGE_MM]
        bores.push({ x, y, diameter: hw.drillingDiameter, depth: cupDepth, side: 'face', source, hardwareId: attached.hardwareId })
      }
    } else if (hw.category === 'slides') {
      // Runner screw holes in the 32 mm system: front hole 37 mm from the front edge, rear hole on
      // the 32 mm grid as far back as the runner reaches. How high the runner sits is not stored: a
      // height that is not known is no hole on a drawing (decision 0469), so the note says how far
      // from the front edge, and the height comes from the drawer and the maker's sheet.
      // Entered on a part of the drawer's box, the distances are the cabinet wall's: its holes are not in this part.
      const onDrawer = board.role === 'drawer'
      if (!onDrawer && !frontSideAsDrawn(board)) { note('runnerNoFront'); continue }
      const fromFront = [SYSTEM_EDGE_MM]
      if (hw.length !== undefined) {
        const length = onDrawer ? hw.length : Math.min(hw.length, face.x)
        const rear = SYSTEM_EDGE_MM + SYSTEM_PITCH_MM * Math.max(0, Math.floor((length - SYSTEM_EDGE_MM - 10) / SYSTEM_PITCH_MM))
        if (rear > SYSTEM_EDGE_MM) fromFront.push(rear)
      }
      note(onDrawer ? 'runnerOnDrawer' : hw.length === undefined ? 'runnerLengthMissing' : 'runnerHeightUnknown',
        { fromFrontMm: fromFront, ...(attached.quantity > 1 ? { count: attached.quantity } : {}) })
    } else if (hw.category === 'handles') {
      note('handleNotPlaced', hw.holeSpacingMm ? { spacingMm: hw.holeSpacingMm } : {})
    } else if (hw.category === 'camLocks') {
      note('camLockNotPlaced')
    } else if (!drilledInRows(hw.category)) {
      // shelf pins sit in the 32 mm rows of the side panels next to the shelf (shelfPinPanels)
      note('noDrillingData')
    }
  }

  return { bores, notes }
}

/** The bores of a board's attached hardware (hardwareBoring without the notes). */
export function inferBoringFromHardware(board: Board, customHardware?: CustomHardwareItem[]): InferredBore[] {
  return hardwareBoring(board, customHardware).bores
}

/** How far a shelf on pins may stand off the panel it rests in (mm): the play of a loose shelf. */
export const SHELF_PLAY_MM = 5

/** A standing part (one face axis up the room) whose thickness runs left–right or front–back. */
function standingThicknessAxis(b: Board): 'x' | 'z' | null {
  const w = worldAligned(b)
  const t = boardFace(w).thicknessAxis
  return t === 'width' ? 'x' : t === 'depth' ? 'z' : null
}

/** A panel this thin cannot take a shelf pin (the hole is 12 mm deep): a back panel, not a side. */
export const PIN_PANEL_MIN_MM = 12

/**
 * Where the 32 mm rows for shelf pins go: the two standing panels a shelf carrying shelf pins
 * (hasShelfPins) rests between — one at each end of the shelf along the same room axis, its face
 * within SHELF_PLAY_MM of the shelf's end, overlapping the shelf in height and across — and a
 * standing panel that carries shelf pins itself. Panels of at most PIN_PANEL_MIN_MM (backs) and
 * parts carrying hinges (doors) take no pins. Not every side panel of the project: rows in a panel
 * that holds no shelf are holes nobody needs. `lonely`: shelves on pins with no such pair, or with
 * a pair both ways (it cannot be told which pair holds the pins) — said in the boring list, not drilled.
 */
export function shelfPinPanels(boards: Board[], customHardware?: CustomHardwareItem[]): { panels: Set<string>; lonely: string[] } {
  const panels = new Set<string>()
  const lonely: string[] = []
  const standing = boards.flatMap((b) => {
    const axis = standingThicknessAxis(b)
    return axis ? [{ b, axis, box: boardBox(b) }] : []
  })
  for (const p of standing) if (hasShelfPins(p.b, customHardware)) panels.add(p.b.id)
  const holders = standing.filter((p) => boardFace(worldAligned(p.b)).thickness > PIN_PANEL_MIN_MM && !carriesHardware(p.b, 'hinges', customHardware))
  const overlap = (a0: number, a1: number, b0: number, b1: number): boolean => Math.min(a1, b1) - Math.max(a0, b0) > 0
  for (const shelf of boards) {
    if (!hasShelfPins(shelf, customHardware) || standingThicknessAxis(shelf)) continue
    const s = boardBox(shelf)
    const pairs = (['x', 'z'] as const).flatMap((a) => {
      const other = a === 'x' ? 'z' : 'x'
      const beside = holders.filter((p) => p.b.id !== shelf.id && p.axis === a &&
        overlap(s.min[other], s.max[other], p.box.min[other], p.box.max[other]) && overlap(s.min.y, s.max.y, p.box.min.y, p.box.max.y))
      const low = beside.filter((p) => Math.abs(s.min[a] - p.box.max[a]) <= SHELF_PLAY_MM)
      const high = beside.filter((p) => Math.abs(p.box.min[a] - s.max[a]) <= SHELF_PLAY_MM)
      return low.length && high.length ? [[...low, ...high]] : []
    })
    if (pairs.length !== 1) { lonely.push(shelf.id); continue }
    for (const p of pairs[0]) panels.add(p.b.id)
  }
  return { panels, lonely }
}

export interface SystemBoringOptions {
  spacing: number      // mm between rows (32 mm system)
  startOffset: number  // mm from the bottom and top edge to the first/last hole
  sideInset: number    // mm from the front and back edge to the hole rows
  diameter: number
  depth: number
}

export interface SystemBore {
  side: 'left' | 'right'
  x: number  // mm from the left side of the part as drawn
  y: number  // mm from its bottom side
  diameter: number
  depth: number
}

/** Holes per row are capped: a 2.6 m panel on the 32 mm grid has about 80. */
const MAX_HOLES_PER_ROW = 1000
/** Spacings below this would drill holes into each other. */
const MIN_SPACING_MM = 1

/** Two rows of shelf-pin holes (32 mm system) on a standing panel's face. */
export function systemBoringRows(board: Board, opts: SystemBoringOptions): SystemBore[] {
  const face = sheetOf(board)
  const step = Number.isFinite(opts.spacing) ? Math.max(MIN_SPACING_MM, opts.spacing) : 32
  const holes: SystemBore[] = []
  const { diameter, depth } = opts
  for (let i = 0, y = opts.startOffset; y <= face.y - opts.startOffset && i < MAX_HOLES_PER_ROW; i++, y += step) {
    holes.push({ side: 'left',  x: opts.sideInset, y, diameter, depth })
    holes.push({ side: 'right', x: face.x - opts.sideInset, y, diameter, depth })
  }
  return holes
}
