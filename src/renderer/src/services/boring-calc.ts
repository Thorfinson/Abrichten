import { drilledInRows, hardwareItems, hingePositionsMm, HINGE_CUP_EDGE_MM } from '../data/hardware'
import { faceDrawing } from '../utils/faceDrawing'
import { faceAxesInRoom } from '../utils/cutoutPlace'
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
 * the part lies or its front cannot be told. The front is the room's front (+z, where the front
 * view looks from) when the part's horizontal face axis runs front to back; on a part turned
 * sideways (the axis runs left to right in the room) it is the far end of the part's own depth,
 * the model's front, which turns with the cabinet. A runner is screwed on from this edge.
 */
export function frontSideAsDrawn(board: Board): 'left' | 'right' | null {
  const d = faceDrawing(board)
  const { u, v } = faceAxesInRoom(board)
  if (u.room !== 'y' && v.room !== 'y') return null   // lying: no front edge in the drawing's width
  const acrossU = d.sheetAxis.u === 'x'
  const axis = acrossU ? u : v
  const frontAtMax = axis.room === 'z' ? axis.maxEdge === 'front' : axis.dim === 'depth' ? true : null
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
  | 'runnerNoFront'        // a runner on a lying part, or one whose front edge cannot be told
  | 'runnerLengthMissing'  // a project runner without a length: only the front hole
  | 'runnerHeightGuessed'  // runner rows spread evenly: the drawer heights are not stored
  | 'handleNotPlaced'      // handles: where they sit is not modelled
  | 'camLockNotPlaced'     // cam locks: they belong to a joint, which has no drilling data

export interface BoringNote {
  hardwareId: string
  /** The item's names, or the raw id for an unknown item */
  name: string
  nameEn: string
  reason: BoringNoteReason
  /** Hole spacing of a handle (mm), when the item gives one */
  spacingMm?: number
}

/** The attached item: catalogue first, then the project's own (the order the cost list uses). */
function itemOf(id: string, customHardware?: CustomHardwareItem[]): { name: string; nameEn: string; category: string; drillingDiameter?: number; cupDepth?: number; length?: number; holeSpacingMm?: number } | undefined {
  return hardwareItems.find((h) => h.id === id) ?? customHardware?.find((h) => h.id === id)
}

/**
 * The bores a board's attached hardware needs, on the part as drawn (sheetOf), origin at its
 * bottom-left, and a note for every item that gives fewer or none (BoringNoteReason). Catalogue
 * and project hardware alike. Hinges: cups at the shared edge distance; runners: screw holes on
 * the 32 mm grid from the front edge.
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
      // Cup bores at the shared edge distance, spread along the door height
      if (!hw.drillingDiameter) { note('noDiameter'); continue }
      const cupDepth = hw.cupDepth ?? null
      if (cupDepth === null) note('noCupDepth')
      for (const y of hingePositionsMm(face.y, attached.quantity)) {
        bores.push({ x: HINGE_CUP_EDGE_MM, y, diameter: hw.drillingDiameter, depth: cupDepth, side: 'face', source, hardwareId: attached.hardwareId })
      }
    } else if (hw.category === 'slides') {
      // Runner screw holes in the 32 mm system: front hole 37 mm from the front edge
      // (frontSideAsDrawn: on an unrotated side panel the right side of the drawing, the left
      // is the wall side), rear hole on the 32 mm grid as far back as the runner reaches.
      // The attachment does not store drawer heights, so one row per runner, spread evenly
      // from 37 mm above the bottom to 37 mm below the top (and the list says so).
      const front = frontSideAsDrawn(board)
      if (!front) { note('runnerNoFront'); continue }
      const holeDia = 5
      const holeDepth = 12
      const fromFront = [SYSTEM_EDGE_MM]
      if (hw.length === undefined) note('runnerLengthMissing')
      else {
        const length = Math.min(hw.length, face.x)
        const rear = SYSTEM_EDGE_MM + SYSTEM_PITCH_MM * Math.max(0, Math.floor((length - SYSTEM_EDGE_MM - 10) / SYSTEM_PITCH_MM))
        if (rear > SYSTEM_EDGE_MM) fromFront.push(rear)
      }
      const rows = Math.min(Math.max(1, Math.round(attached.quantity) || 1), 10)
      note('runnerHeightGuessed')
      for (let i = 0; i < rows; i++) {
        const y = rows === 1 ? SYSTEM_EDGE_MM : SYSTEM_EDGE_MM + (i * (face.y - 2 * SYSTEM_EDGE_MM)) / (rows - 1)
        for (const d of fromFront) {
          bores.push({ x: front === 'right' ? face.x - d : d, y, diameter: holeDia, depth: holeDepth, side: 'face', source, hardwareId: attached.hardwareId })
        }
      }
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
