import type { Board, Joint } from '../types/furniture'
import { boardBox, type SnapBox } from './snap'
import { squareToRoom } from './machiningFace'
import { boardFace } from './boardFace'

/**
 * A piece of several plates (Board.pieceOf, decision 0223): an angle, a channel, a T or a tube profile is modelled as
 * its plates — boxes are what the 3D view, the collision check, the drillings and the statics' contacts understand —
 * and each further plate names the piece's main plate. Together they are one part: bought or made as one, never cut one
 * by one. The one place for what belongs to a piece, what its section is and what is wrong with it; the statics reads
 * the plates as rigidly joined (utils/activeParts staticInputs), and the lists that still count plates say so
 * (pieceNote). Nothing here changes a part.
 */

type Axis = 'x' | 'y' | 'z'
const AXES: readonly Axis[] = ['x', 'y', 'z']
/** Plates closer than this (mm) touch */
const TOUCH_MM = 0.5

/** The shape of a piece's cross-section, told from how its plates lie: an angle, a channel, a T, a closed tube; other:
 *  plates of one piece whose section the app has no name for */
export type PieceShape = 'L' | 'U' | 'T' | 'tube' | 'other'

export type PieceProblem =
  | 'turned'       // a plate is turned at an angle: no section can be read
  | 'apart'        // a plate touches no other plate of the piece
  | 'materials'    // the plates are not of one material

export interface Piece {
  /** The main plate: the piece has its label and name */
  main: Board
  /** Every plate of the piece, the main one first, the others by id */
  plates: Board[]
  /** The piece's box in the room, mm; missing when a plate is turned at an angle */
  box?: SnapBox
  /** The axis it runs along (its longest), its length, the two sizes of its section (larger first) and its wall
   *  thickness (the thinnest plate), mm */
  axis?: Axis
  length?: number
  section?: [number, number]
  wall?: number
  shape: PieceShape
  problems: PieceProblem[]
}

/** A leg whose main plate is not usable: not among the parts, itself a leg of another plate, or the part itself */
export interface StrayLeg { board: Board; why: 'missing' | 'chain' | 'self' }

const overlaps = (a: SnapBox, b: SnapBox, k: Axis, by = 0): boolean => Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k]) > by
/** Two boxes touch or overlap: no gap above TOUCH_MM along any axis */
const touching = (a: SnapBox, b: SnapBox): boolean => AXES.every((k) => overlaps(a, b, k, -TOUCH_MM))

/** The section's shape from the plates' boxes across the piece's axis */
function shapeOf(boxes: SnapBox[], env: SnapBox, axis: Axis): PieceShape {
  const [p, q] = AXES.filter((k) => k !== axis)
  // the sides of the envelope's section a plate lies flush on
  const flush = (b: SnapBox): string[] => [
    ...(Math.abs(b.min[p] - env.min[p]) <= TOUCH_MM ? [`${p}0`] : []), ...(Math.abs(b.max[p] - env.max[p]) <= TOUCH_MM ? [`${p}1`] : []),
    ...(Math.abs(b.min[q] - env.min[q]) <= TOUCH_MM ? [`${q}0`] : []), ...(Math.abs(b.max[q] - env.max[q]) <= TOUCH_MM ? [`${q}1`] : [])
  ]
  // a plate spans the section along one of its axes when it is flush on both sides there
  const sides = boxes.map(flush)
  if (boxes.length === 2) {
    // one plate lies along a side of the section; the other stands on it at an end (an angle) or in between (a T)
    const atEnd = sides.every((s) => s.length >= 2) && sides.some((s) => s.length >= 3)
    if (!atEnd) return sides.some((s) => s.length >= 3) && sides.some((s) => s.length === 1) ? 'T' : 'other'
    return sides.every((s) => (s.includes(`${p}0`) || s.includes(`${p}1`)) && (s.includes(`${q}0`) || s.includes(`${q}1`))) ? 'L' : 'other'
  }
  const walls = new Set(sides.flatMap((s, i) => {
    // the side a plate is a wall of: the one it lies on with its thin extent
    const b = boxes[i], thinP = b.max[p] - b.min[p] <= b.max[q] - b.min[q]
    return s.filter((x) => x.startsWith(thinP ? p : q))
  }))
  if (boxes.length === 3 && walls.size === 3) return 'U'
  if (boxes.length === 4 && walls.size === 4) return 'tube'
  return 'other'
}

/**
 * The pieces among `boards` (the parts that count): every plate that names a main plate which is there and is no leg
 * itself, with that plate. `strays`: the legs whose main plate is not usable; each stays a part of its own.
 */
export function pieces(boards: Board[]): { pieces: Piece[]; strays: StrayLeg[] } {
  const byId = new Map(boards.map((b) => [b.id, b]))
  const legs = new Map<string, Board[]>()
  const strays: StrayLeg[] = []
  for (const b of boards) {
    if (!b.pieceOf) continue
    const main = byId.get(b.pieceOf)
    if (b.pieceOf === b.id) strays.push({ board: b, why: 'self' })
    else if (!main) strays.push({ board: b, why: 'missing' })
    else if (main.pieceOf) strays.push({ board: b, why: 'chain' })
    else legs.set(main.id, [...(legs.get(main.id) ?? []), b])
  }
  const out = [...legs].sort(([a], [b]) => (a < b ? -1 : 1)).map(([mainId, rest]): Piece => {
    const main = byId.get(mainId)!
    const plates = [main, ...rest.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))]
    const problems: PieceProblem[] = []
    if (new Set(plates.map((p) => p.materialId)).size > 1) problems.push('materials')
    if (!plates.every(squareToRoom)) return { main, plates, shape: 'other', problems: ['turned', ...problems] }
    const boxes = plates.map(boardBox)
    if (boxes.some((b, i) => !boxes.some((o, k) => k !== i && touching(b, o)))) problems.push('apart')
    const box: SnapBox = {
      min: { x: Math.min(...boxes.map((b) => b.min.x)), y: Math.min(...boxes.map((b) => b.min.y)), z: Math.min(...boxes.map((b) => b.min.z)) },
      max: { x: Math.max(...boxes.map((b) => b.max.x)), y: Math.max(...boxes.map((b) => b.max.y)), z: Math.max(...boxes.map((b) => b.max.z)) }
    }
    const size = (k: Axis): number => box.max[k] - box.min[k]
    const axis = [...AXES].sort((a, b) => size(b) - size(a))[0]
    const section = AXES.filter((k) => k !== axis).map(size).sort((a, b) => b - a) as [number, number]
    const round = (v: number): number => Math.round(v * 10) / 10
    return {
      main, plates, box, axis, length: round(size(axis)), section: [round(section[0]), round(section[1])],
      wall: round(Math.min(...plates.map((p) => boardFace(p).thickness))),
      shape: problems.includes('apart') ? 'other' : shapeOf(boxes, box, axis), problems
    }
  })
  return { pieces: out, strays }
}

/** The piece a part belongs to (as its main plate or a leg), among `list`; undefined: a part of its own */
export const pieceOfPart = (list: Piece[], boardId: string): Piece | undefined => list.find((p) => p.plates.some((b) => b.id === boardId))

/** "L 30 × 30 × 3": the shape's sign, the section's two sizes and the wall thickness; the sizes alone for a section
 *  without a name; '' when no section can be read */
export function sectionLabel(p: Piece, text: (v: number) => string = String): string {
  if (!p.section || p.wall === undefined) return ''
  const sign: Record<PieceShape, string> = { L: 'L ', U: 'U ', T: 'T ', tube: '□ ', other: '' }
  return `${sign[p.shape]}${text(p.section[0])} × ${text(p.section[1])} × ${text(p.wall)}`
}

/**
 * The joints the statics takes between the plates of each piece (decision 0223): one piece is rigid, so every two of
 * its plates that touch hold each other both ways, as a glued joint does, without one being drawn. Their ids start with
 * "piece:" and are in no file. A piece with a plate turned at an angle gets none (the statics says what it then misses).
 */
export function pieceJoints(list: Piece[]): Joint[] {
  return list.flatMap((p) => {
    if (!p.box) return []
    const boxes = p.plates.map(boardBox)
    return p.plates.flatMap((a, i) => p.plates.slice(i + 1).flatMap((b, k): Joint[] => (touching(boxes[i], boxes[i + 1 + k])
      ? [{ id: `piece:${a.id}:${b.id}`, type: 'glued', boardA: a.id, boardB: b.id, position: { x: 0, y: 0, z: 0 }, fasteners: [] }]
      : [])))
  })
}

type T = (key: string, values?: Record<string, unknown>) => string

/** "ein Stück mit Regal 3, Regal 4: L 30 × 30 × 3, 2000 lang – nicht einzeln zuschneiden": for a list that still counts
 *  the plates one by one; '' for a part of its own */
export function pieceNote(list: Piece[], boardId: string, t: T, label: (id: string) => string, text: (v: number) => string = String): string {
  const p = pieceOfPart(list, boardId)
  if (!p) return ''
  const others = p.plates.filter((b) => b.id !== boardId).map((b) => label(b.id)).join(', ')
  const section = sectionLabel(p, text)
  return t(section ? 'modelling.piece.note' : 'modelling.piece.noteNoSection', { others, section, length: p.length === undefined ? '' : text(p.length) })
}

/** What is wrong with a piece, or with a leg whose main plate is not usable, in words */
export function pieceProblemTexts(found: { pieces: Piece[]; strays: StrayLeg[] }, t: T, label: (id: string) => string): { partIds: string[]; text: string }[] {
  return [
    ...found.strays.map((s) => ({ partIds: [s.board.id], text: t(`modelling.piece.stray.${s.why}`, { part: label(s.board.id) }) })),
    ...found.pieces.flatMap((p) => p.problems.map((problem) => ({ partIds: p.plates.map((b) => b.id), text: t(`modelling.piece.problem.${problem}`, { part: label(p.main.id) }) })))
  ]
}
