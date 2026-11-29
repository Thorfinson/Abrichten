import { BOARD_ROLES, SURFACE_FINISHES, type Board, type BoardRole, type JointType, type Project, type SurfaceFinish, type SurfaceFinishKind } from '../types/furniture'
import { activeAssemblies, countingJoints } from './activeParts'
import { jointContact } from './drillings'
import { cleanName } from './validateProject'

/**
 * A part's surface finish (decision 0136): its own (Board.finish), else its role's (Project.roleFinishes), else not
 * given. Shown in the cut list and the drawings; and a glued joint on a face that takes no glue is reported: only a raw
 * face takes glue, and a sealed edge takes none. A part whose finish is not given is not judged (neither a problem nor
 * fine). The one place these rules live.
 */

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
    for (const [part, other, face] of [[a, b, c.faceA], [b, a, c.faceB]] as const) {
      const f = finishOf(part, project.roleFinishes)
      if (!f) continue
      if (face ? !takesGlue(f.kind) : !!f.sealedEdges) {
        out.push({ jointId: j.id, jointType: j.type, boardId: part.id, partnerId: other.id, at: face ? 'face' : 'edge', finish: face ? f.kind : 'sealed' })
      }
    }
  }
  return out
}

type T = (key: string, values?: Record<string, unknown>) => string

/** A finish in words, the same in the cut list and the drawings: "geölt, Kanten versiegelt (Hartwachsöl)" */
export function finishText(f: SurfaceFinish | undefined, t: T): string {
  if (!f) return ''
  return [t(`finish.kind.${f.kind}`), ...(f.sealedEdges ? [t('finish.edgesSealed')] : [])].join(', ') + (f.note ? ` (${f.note})` : '')
}

/** One glue problem in words, naming the other part by `label` */
export function glueProblemText(p: GlueProblem, t: T, label: (id: string) => string): string {
  return t(p.at === 'face' ? 'finish.glueOnFace' : 'finish.glueOnEdge', { type: t(`joints.${p.jointType}`), part: label(p.partnerId), finish: t(`finish.kind.${p.finish}`) })
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** A finish from a file or the store: a known kind (else the finish is dropped), sealed edges true or left out, a note
 *  one line. Unknown fields stay. */
export function cleanFinish(v: unknown): SurfaceFinish | undefined {
  if (!isRecord(v) || !isFinishKind(v.kind)) return undefined
  const { kind, sealedEdges, note, ...rest } = v
  const words = cleanName(note, '')
  return { ...rest, kind, ...(sealedEdges === true ? { sealedEdges: true } : {}), ...(words ? { note: words } : {}) }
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
