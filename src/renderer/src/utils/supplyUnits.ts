import type { Board, Joint, Material, Project } from '../types/furniture'
import { getMaterialById } from '../data/materials'
import { activeAssemblies } from './activeParts'
import { cuttingDims, isSawn } from './cuttingDims'
import { hasEndCuts } from './endCuts'
import { nameWords, sharedName } from './nameWords'
import { pieceOfPart, pieces, profileOf, type Piece, type Profile } from './pieces'
import { partSupply, type Supply } from './stockForms'

/**
 * What is ordered, one by one (decision 0472): a part, or a piece of several plates (Board.pieceOf, utils/pieces) as
 * the one thing it is bought as. An angle drawn as two strips is one length of angle, an oven drawn as a body and a
 * front is one oven. The one rule the order list, the bar plan, the sheet layout, the cut list's items and the
 * cross-check read, so none of them counts a plate the others count as part of a piece, and every part stands for
 * exactly one unit.
 *
 * Only what the project says is one piece is taken as one: parts that merely touch, and battens glued along their
 * length (a glued joint, decision 0455), stay parts of their own, because each of them is sawn. A piece stays its
 * plates where it cannot be one thing to order:
 *  - its plates are apart, turned at an angle, of different materials or of different origins, or some are sawn and some
 *    bought ready (the list of findings says each of these, utils/pieces PieceProblem);
 *  - its material comes as sheets or by the m²: what is bought is the sheet the plates are cut from, wherever each
 *    plate comes from;
 *  - it is a body of plates (no section) of a material that comes as bars.
 * A piece waits for a site survey as soon as one of its plates does: it is bought at the length measured there.
 */
export interface SupplyUnit {
  /** The part, or the piece's main plate: its name, label, material, role and origin are the unit's */
  board: Board
  /** Every part the unit stands for, by id, `board` first */
  ids: string[]
  /** The size it is ordered at, mm: a part's cut size (utils/cuttingDims); a profile's length and the two sizes of its
   *  section; a body's three outer sizes, the longest first */
  length: number
  width: number
  thickness: number
  supply: Supply
  /** The piece, when the unit is one of several plates */
  piece?: Piece
  /** A piece that is a profile: its shape and wall */
  profile?: Profile
  /** The length is measured over the long points: an end is sawn at an angle (utils/endCuts, decision 0379) */
  endCuts: boolean
}

/**
 * What a unit is called: a part by its name; a piece by what the names of its plates share ("Musterwinkel hinten" for
 * "Musterwinkel hinten, Schenkel" and "Musterwinkel hinten, Fuß") — unless that leaves out a word of the main plate's
 * name with a number in it, a model or a size, which is what it is ordered by: then by the main plate's name. `name`:
 * a part's name as the list says it.
 */
export function unitName(u: Pick<SupplyUnit, 'board' | 'piece'>, name: (b: Board) => string): string {
  const main = name(u.board)
  if (!u.piece) return main
  const shared = sharedName(u.piece.plates.map(name))
  const kept = new Set(nameWords(shared))
  return shared && nameWords(main).every((w) => !/\d/.test(w) || kept.has(w.replace(/[\s,;:–-]+$/, ''))) ? shared : main
}

/** The size of what is bought ready, as it is drawn: width × height × depth, a piece of several boxes over all of them */
export function itemSize(u: Pick<SupplyUnit, 'board' | 'piece'>): [number, number, number] {
  const box = u.piece?.box
  const round = (v: number): number => Math.round(v * 10) / 10
  return box ? [round(box.max.x - box.min.x), round(box.max.y - box.min.y), round(box.max.z - box.min.z)] : [u.board.width, u.board.height, u.board.depth]
}

/** The units of `boards` (the parts that count), in the boards' order; a piece stands where its main plate does */
export function supplyUnits(boards: Board[], customMaterials?: Material[], stock?: Project['materialStock']): SupplyUnit[] {
  const found = pieces(boards).pieces
  const own = (b: Board): SupplyUnit => {
    const d = cuttingDims(b)
    const size = { length: d.length, width: d.width, thickness: d.thickness }
    return { board: b, ids: [b.id], ...size, supply: partSupply({ ...b, ...size }, getMaterialById(b.materialId, customMaterials), stock), endCuts: hasEndCuts(b) }
  }
  const asOne = new Map<Piece, SupplyUnit | null>(found.map((p) => [p, pieceUnit(p, customMaterials, stock)]))
  return boards.flatMap((b) => {
    const p = pieceOfPart(found, b.id)
    const unit = p ? asOne.get(p) : undefined
    return unit ? (p!.main.id === b.id ? [unit] : []) : [own(b)]
  })
}

type Supplied = Pick<Project, 'assemblies'> & Partial<Pick<Project, 'customMaterials' | 'materialStock'>>
const known = new WeakMap<object, { customMaterials: Supplied['customMaterials']; stock: Supplied['materialStock']; of: ReadonlyMap<string, string> }>()

/**
 * The plates that are one part, each with the main plate it is named by (the main plate with itself): those of a piece
 * that is ordered as one thing. Nothing is put together there, whatever the model draws it from. A part of its own is
 * not in it, nor a plate of a piece that stays its plates (see SupplyUnit): each of those is sawn or bought, and someone
 * joins them. The assembly steps, their checks and the glue read this. Worked out once per version of the parts and of
 * how their materials are bought.
 */
export function onePartOf(project: Supplied): ReadonlyMap<string, string> {
  const { customMaterials, materialStock: stock } = project
  const hit = known.get(project.assemblies)
  if (hit && hit.customMaterials === customMaterials && hit.stock === stock) return hit.of
  const of = new Map(pieces(activeAssemblies(project).flatMap((a) => a.boards)).pieces
    .filter((p) => pieceUnit(p, customMaterials, stock)).flatMap((p) => p.plates.map((b): [string, string] => [b.id, p.main.id])))
  known.set(project.assemblies, { customMaterials, stock, of })
  return of
}

/**
 * A joint between two plates of one part (`one`: onePartOf) that names no fastener: the part is bought or made as one, so
 * nothing is joined there. No step makes such a joint and no adhesive is bought for it; one with fasteners stays, and so
 * does every joint of a piece that stays its plates.
 */
export const withinOnePart = (joint: Pick<Joint, 'boardA' | 'boardB' | 'fasteners'>, one: ReadonlyMap<string, string>): boolean =>
  joint.fasteners.length === 0 && one.has(joint.boardA) && one.get(joint.boardA) === one.get(joint.boardB)

/** A piece as one unit, supplied as its main plate says, or after a site survey where one of its plates is; null where it
 *  stays its plates (see SupplyUnit above) */
function pieceUnit(p: Piece, customMaterials?: Material[], stock?: Project['materialStock']): SupplyUnit | null {
  const base = { board: p.main, ids: p.plates.map((b) => b.id), piece: p, endCuts: p.plates.some(hasEndCuts) }
  // bought ready: one item, however its plates lie
  if (p.plates.every((b) => !isSawn(b))) {
    const [length, width, thickness] = itemSize({ board: p.main, piece: p })
    return { ...base, length, width, thickness, supply: { kind: 'ready' }, ...(profileOf(p) ? { profile: profileOf(p) } : {}) }
  }
  if (p.problems.length || !p.box || p.length === undefined) return null
  const [length, width, thickness] = p.section ? [p.length, ...p.section] : [...itemSize({ board: p.main, piece: p })].sort((a, b) => b - a)
  const from = (origin: Board['origin']): Supply =>
    partSupply({ materialId: p.main.materialId, role: p.main.role, origin, width, thickness }, getMaterialById(p.main.materialId, customMaterials), stock)
  // what the material is sold as says whether the plates are cut one by one, whatever their origin
  const sold = from(undefined).kind
  if (sold === 'sheet' || sold === 'area' || (sold === 'bar' && !p.section)) return null
  const supply = from(p.plates.some((b) => b.origin === 'survey') ? 'survey' : p.main.origin)
  return { ...base, length, width, thickness, supply, ...(profileOf(p) ? { profile: profileOf(p) } : {}) }
}
