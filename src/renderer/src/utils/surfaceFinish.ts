import { BOARD_ROLES, SURFACE_FINISHES, type Board, type BoardRole, type JointType, type Project, type SurfaceFinish, type SurfaceFinishKind } from '../types/furniture'
import { activeAssemblies, countingJoints } from './activeParts'
import { jointContact } from './drillings'
import { cleanName } from './validateProject'
import { faceRoomName, roomAxisOfDim } from './machiningFace'
import { boardFace } from './boardFace'
import { clampCutouts } from './geometry'
import { isSawn } from './cuttingDims'
import type { RoomAxis } from './cutoutPlace'
import type { TextHolder, TextOwner } from './texts'

/**
 * A part's surface finish (decision 0136): its own (Board.finish), else its role's (Project.roleFinishes), else not
 * given. Shown in the cut list and the drawings; and a glued joint on a face that takes no glue is reported: only a raw
 * face takes glue, and a sealed edge takes none. A part whose finish is not given is not judged (neither a problem nor
 * fine). A face may have a finish of its own (SurfaceFinish.faces, decision 0228): a joint is judged by the face it
 * is glued on. And the cut edges that must be closed are checked (openCutEdges): a board that came coated is cut
 * through at every edge and cut-out. The one place these rules live.
 */

/** A face of a part: 'min' at the start of its thickness axis, 'max' the far one (as utils/machining names them) */
export type FaceSide = 'min' | 'max'
export const FACE_SIDES: readonly FaceSide[] = ['min', 'max']

/** The finish of one face: its own, else the part's */
export const faceFinish = (f: SurfaceFinish, side: FaceSide): SurfaceFinishKind => f.faces?.[side] ?? f.kind

/** The face of a part that lies toward a plane across `normal`, the part on `side` of it (utils/drillings jointContact) */
function faceToward(part: Board, normal: RoomAxis, side: 1 | -1): FaceSide {
  const { room, sign } = roomAxisOfDim(part, boardFace(part).thicknessAxis)
  if (room !== normal) return 'min'
  // the part lies on the high side: its low face in the room touches; that is 'min' when its thickness runs up the axis
  return (side > 0) === (sign > 0) ? 'min' : 'max'
}

/** Joint types whose parts are glued at the contact: a glue joint, dowels and biscuits (glued in), dovetails, laps */
export const GLUED_JOINTS: ReadonlySet<JointType> = new Set<JointType>(['glued', 'dowel', 'biscuit', 'dovetail', 'lap'])

export const isFinishKind = (v: unknown): v is SurfaceFinishKind => SURFACE_FINISHES.includes(v as SurfaceFinishKind)

/** A face of this finish takes glue */
export const takesGlue = (kind: SurfaceFinishKind): boolean => kind === 'raw'

/** The finish of a part: its own, else its role's; undefined: not given */
export function finishOf(b: Pick<Board, 'finish' | 'role'>, roleFinishes?: Project['roleFinishes']): SurfaceFinish | undefined {
  return b.finish ?? (b.role ? roleFinishes?.[b.role] : undefined)
}

/** One glued contact on a surface that takes no glue */
export interface GlueProblem {
  jointId: string
  jointType: JointType
  boardId: string
  /** the other part of the joint */
  partnerId: string
  /** where the part is glued: with its face, or with an edge */
  at: 'face' | 'edge'
  finish: SurfaceFinishKind
}

/**
 * Every glued joint that counts (GLUED_JOINTS, utils/activeParts) where a part is glued on a surface that takes no
 * glue: with its face, when its face finish is not raw; with an edge, when its edges are sealed. Parts that do not
 * touch, or are turned at an angle, are left to the other checks.
 */
export function glueProblems(project: Pick<Project, 'assemblies' | 'roleFinishes'>): GlueProblem[] {
  const boards = new Map(activeAssemblies(project).flatMap((a) => a.boards).map((b) => [b.id, b]))
  const out: GlueProblem[] = []
  for (const j of countingJoints(project.assemblies)) {
    if (!GLUED_JOINTS.has(j.type)) continue
    const a = boards.get(j.boardA), b = boards.get(j.boardB)
    if (!a || !b) continue
    const c = jointContact(a, b)
    if (c === 'noContact' || c === 'turned') continue
    for (const [part, other, face, side] of [[a, b, c.faceA, c.sideA], [b, a, c.faceB, c.sideB]] as const) {
      const f = finishOf(part, project.roleFinishes)
      if (!f) continue
      // glued with its face: the finish of the face that touches (its own, where the part states one per face)
      const kind = face ? faceFinish(f, faceToward(part, c.normal, side)) : 'sealed'
      if (face ? !takesGlue(kind) : !!f.sealedEdges) {
        out.push({ jointId: j.id, jointType: j.type, boardId: part.id, partnerId: other.id, at: face ? 'face' : 'edge', finish: kind })
      }
    }
  }
  return out
}

type T = (key: string, values?: Record<string, unknown>) => string

/** A finish in words, the same in the cut list and the drawings: "geölt, Kanten versiegelt (Hartwachsöl)"; a face with
 *  a finish of its own is named — in the room when the part is given ("unten roh"), else as the file names it.
 *  `note`: the finish's note as the output says it, in its language (finishNoteOf, spec 13); missing: as the file holds it. */
export function finishText(f: SurfaceFinish | undefined, t: T, part?: Board, note?: string): string {
  if (!f) return ''
  const faces = FACE_SIDES.filter((s) => f.faces?.[s] && f.faces[s] !== f.kind)
    .map((s) => `${part ? t(`cutout.edge.${faceRoomName(part, s)}`) : t(`finish.face.${s}`)} ${t(`finish.kind.${f.faces![s]}`)}`)
  // text-ok: the stand-in for a caller that says no note (an output not yet in two languages); the lists pass theirs
  const words = note ?? f.note
  return [t(`finish.kind.${f.kind}`), ...faces, ...(f.sealedEdges ? [t('finish.edgesSealed')] : [])].join(', ') + (words ? ` (${words})` : '')
}

/** How an output says a text in its language: the resolver of a print (utils/textMarks printTextsOf) or of the window */
type Say = (kind: TextOwner, owner: TextHolder & object, path: string) => string

/**
 * The note of a part's finish as an output says it, in its language (spec 13): the note of its own finish is the
 * part's text (`finish.note`), the note of its role's finish the project's (`roleFinishes.<role>.note`); '' without one.
 * The finish itself is finishOf's: this says only whose note it is.
 */
export function finishNoteOf(b: Pick<Board, 'finish' | 'role'> & TextHolder, project: Pick<Project, 'roleFinishes'> & TextHolder, say: Say): string {
  if (b.finish) return say('board', b, 'finish.note')
  return b.role && project.roleFinishes?.[b.role] ? say('project', project, `roleFinishes.${b.role}.note`) : ''
}

/** Finishes a board comes with from its maker: the coating lies on the faces only, and every cut goes through it */
export const COATED_BOARD: ReadonlySet<SurfaceFinishKind> = new Set<SurfaceFinishKind>(['filmFaced', 'melamine'])

/** The cut edges of one part that lie open: neither banded nor stated as sealed */
export interface OpenCutEdges {
  boardId: string
  /** the coating that is cut through; a film face is there against water, so its open edge is a warning */
  finish: SurfaceFinishKind
  /** the outer edges without a band, as the edge banding names them */
  edges: ('e1' | 'e2' | 'e3' | 'e4')[]
  /** how many cut-outs it has: their rims can only be sealed, never banded */
  rims: number
}

/**
 * The cut edges that must be closed and are not (decision 0228): per sawn part that counts with a face that came coated
 * (COATED_BOARD) and whose edges are not stated as sealed, the outer edges without a band and the rims of its cut-outs.
 * A part whose finish is not given, or is applied in the workshop (oil, lacquer: the edges are finished with the
 * faces), is not judged.
 */
export function openCutEdges(project: Pick<Project, 'assemblies' | 'roleFinishes'>): OpenCutEdges[] {
  const out: OpenCutEdges[] = []
  for (const b of activeAssemblies(project).flatMap((a) => a.boards)) {
    if (!isSawn(b)) continue
    const f = finishOf(b, project.roleFinishes)
    if (!f || f.sealedEdges) continue
    const kinds = FACE_SIDES.map((s) => faceFinish(f, s)).filter((k) => COATED_BOARD.has(k))
    if (!kinds.length) continue
    const edges = (['e1', 'e2', 'e3', 'e4'] as const).filter((e) => !b.edgeBanding?.[e])
    const rims = clampCutouts(b).length
    if (edges.length || rims) out.push({ boardId: b.id, finish: kinds.includes('filmFaced') ? 'filmFaced' : kinds[0], edges, rims })
  }
  return out
}

/** A film face is there against water: its open cut edge is to look at; a melamine part's is for the record */
export const isOpenEdgeWarning = (o: OpenCutEdges): boolean => o.finish === 'filmFaced'

/** One part's open cut edges in words: "Schnittkanten offen (filmbeschichtet): E1, E3, 2 Ausschnitte – …" */
export function openCutEdgesText(o: OpenCutEdges, t: T): string {
  const what = [...o.edges.map((e) => e.toUpperCase()), ...(o.rims ? [t('finish.openCutouts', { count: o.rims })] : [])].join(', ')
  return t('finish.openEdges', { finish: t(`finish.kind.${o.finish}`), what })
}

/** One glue problem in words, naming the other part by `label` */
export function glueProblemText(p: GlueProblem, t: T, label: (id: string) => string): string {
  return t(p.at === 'face' ? 'finish.glueOnFace' : 'finish.glueOnEdge', { type: t(`joints.${p.jointType}`), part: label(p.partnerId), finish: t(`finish.kind.${p.finish}`) })
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** A finish from a file or the store: a known kind (else the finish is dropped), sealed edges true or left out, a note
 *  one line; `faces` only on a part's own finish (`perFace`), each a known kind that differs from `kind`, else dropped.
 *  Unknown fields stay. */
export function cleanFinish(v: unknown, perFace = false): SurfaceFinish | undefined {
  if (!isRecord(v) || !isFinishKind(v.kind)) return undefined
  const { kind, sealedEdges, note, faces, ...rest } = v
  const words = cleanName(note, '')
  const own: { min?: SurfaceFinishKind; max?: SurfaceFinishKind } = {}
  if (perFace && isRecord(faces)) for (const s of FACE_SIDES) { const k = faces[s]; if (isFinishKind(k) && k !== kind) own[s] = k }
  return { ...rest, kind, ...(Object.keys(own).length ? { faces: own } : {}), ...(sealedEdges === true ? { sealedEdges: true } : {}), ...(words ? { note: words } : {}) }
}

/** Project.roleFinishes from a file: per role a usable finish; none: dropped */
export function cleanRoleFinishes(v: unknown): Project['roleFinishes'] {
  if (!isRecord(v)) return undefined
  const out: Partial<Record<BoardRole, SurfaceFinish>> = {}
  for (const [role, f] of Object.entries(v)) {
    const clean = BOARD_ROLES.includes(role as BoardRole) ? cleanFinish(f) : undefined
    if (clean) out[role as BoardRole] = clean
  }
  return Object.keys(out).length ? out : undefined
}
