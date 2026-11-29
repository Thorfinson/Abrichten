import type { Board, BoardRole, Project } from '../types/furniture'
import { activeAssemblies } from './activeParts'
import { boardFace } from './boardFace'
import { isSawn } from './cuttingDims'
import { roomAxisOfDim, squareToRoom } from './machiningFace'
import { boardBox } from './snap'
import type { RoomAxis } from './cutoutPlace'

/**
 * Same function, same material (decision 0152, the fork's design principle): parts with the same role and the same
 * demands get the same material and thickness, and so do parts seen together that look alike, unless construction or
 * function argue otherwise. Compared: the sawn parts that count, with a role, in groups —
 *  - "same size": the same role, lying the same way (thickness along the same room axis), each face side within
 *    SIZE_TOLERANCE of the group's first part;
 *  - "seen together": visible parts (role "visible") lying the same way whose outer faces lie in one plane (fronts in
 *    one line), whatever their size.
 * In a group the material and thickness most of its parts have is the reference; every part that differs is a finding,
 * unless it records why (Board.materialReason): then the finding is accepted with that reason. A group with no majority
 * (one part each way) is a finding naming all of them. Parts without a role are not compared, and the result says how
 * many. A check, never a change: nothing here writes the model.
 */

/** Each face side within this share of the group's (or 20 mm, the larger) is "the same size" */
export const SIZE_TOLERANCE = 0.1
export const SIZE_TOLERANCE_MM = 20
/** Outer faces closer than this lie in one plane, mm */
export const PLANE_TOLERANCE_MM = 1

export interface SameMaterialFinding {
  /** what the group is */
  kind: 'size' | 'seen'
  role: BoardRole
  /** every part of the group, the reference (most of them) and the parts that differ */
  group: string[]
  reference?: { materialId: string; thickness: number }
  differ: { id: string; materialId: string; thickness: number; what: 'material' | 'thickness' | 'both'; reason?: string }[]
  /** no majority: as many parts one way as another */
  tie: boolean
  /** every part that differs records why */
  state: 'open' | 'accepted'
}

export interface SameMaterialResult {
  findings: SameMaterialFinding[]
  /** sawn parts that count without a role: not compared */
  noRole: number
  /** groups of two or more compared */
  groups: number
}

interface Part { b: Board; t: number; axis: RoomAxis | null; sides: [number, number] }

const near = (a: number, b: number): boolean => Math.abs(a - b) <= Math.max(SIZE_TOLERANCE_MM, SIZE_TOLERANCE * Math.max(a, b))

/** One finding of a group, or none when every part has the same material and thickness */
function judge(kind: SameMaterialFinding['kind'], role: BoardRole, group: Part[]): SameMaterialFinding | null {
  const key = (p: Part): string => `${p.b.materialId}|${p.t}`
  const counts = new Map<string, number>()
  for (const p of group) counts.set(key(p), (counts.get(key(p)) ?? 0) + 1)
  if (counts.size < 2) return null
  const ranked = [...counts.entries()].sort((x, y) => y[1] - x[1])
  const tie = ranked[0][1] === ranked[1][1]
  const ref = group.find((p) => key(p) === ranked[0][0])!
  const differing = tie ? group : group.filter((p) => key(p) !== ranked[0][0])
  const differ = differing.map((p) => {
    const material = p.b.materialId !== ref.b.materialId, thick = p.t !== ref.t
    return { id: p.b.id, materialId: p.b.materialId, thickness: p.t, what: (material && thick ? 'both' : material ? 'material' : 'thickness') as 'material' | 'thickness' | 'both',
      ...(p.b.materialReason ? { reason: p.b.materialReason } : {}) }
  })
  return {
    kind, role, group: group.map((p) => p.b.id), ...(tie ? {} : { reference: { materialId: ref.b.materialId, thickness: ref.t } }),
    differ, tie, state: differ.every((d) => d.reason) ? 'accepted' : 'open'
  }
}

/** The findings of the rule over the parts that count (see above) */
export function sameMaterialFindings(project: Pick<Project, 'assemblies'>): SameMaterialResult {
  const sawn = activeAssemblies(project).flatMap((a) => a.boards).filter(isSawn)
  const noRole = sawn.filter((b) => !b.role).length
  const parts: Part[] = sawn.filter((b) => b.role).map((b) => {
    const f = boardFace(b)
    return { b, t: f.thickness, axis: squareToRoom(b) ? roomAxisOfDim(b, f.thicknessAxis).room : null, sides: [Math.max(f.u, f.v), Math.min(f.u, f.v)] as [number, number] }
  })
  const findings: SameMaterialFinding[] = []
  let groups = 0
  const roles = [...new Set(parts.map((p) => p.b.role!))]
  for (const role of roles) {
    const own = parts.filter((p) => p.b.role === role)
    // same role, lying the same way, about the same size
    const left = [...own].sort((x, y) => y.sides[0] * y.sides[1] - x.sides[0] * x.sides[1])
    while (left.length) {
      const first = left.shift()!
      const group = [first, ...left.filter((p) => p.axis === first.axis && near(p.sides[0], first.sides[0]) && near(p.sides[1], first.sides[1]))]
      for (const p of group.slice(1)) left.splice(left.indexOf(p), 1)
      if (group.length < 2) continue
      groups++
      const f = judge('size', role, group)
      if (f) findings.push(f)
    }
    // seen together: visible parts whose outer faces lie in one plane
    if (role !== 'visible') continue
    const planes = new Map<string, Part[]>()
    for (const p of own) {
      if (!p.axis) continue
      const box = boardBox(p.b)
      const at = Math.round(box.max[p.axis] / PLANE_TOLERANCE_MM) * PLANE_TOLERANCE_MM
      planes.set(`${p.axis}|${at}`, [...(planes.get(`${p.axis}|${at}`) ?? []), p])
    }
    for (const group of planes.values()) {
      if (group.length < 2) continue
      groups++
      const f = judge('seen', role, group)
      // a difference the size groups found already is not said twice
      if (f && !findings.some((g) => g.kind === 'size' && f.differ.every((d) => g.differ.some((e) => e.id === d.id)))) findings.push(f)
    }
  }
  return { findings, noRole, groups }
}

/** The open findings (those not accepted with a reason) */
export const openFindings = (r: SameMaterialResult): SameMaterialFinding[] => r.findings.filter((f) => f.state === 'open')

/**
 * One finding in a sentence, for a list (utils/findings): the group, the parts that differ with their material and
 * thickness, and what most of the group have, or that there is no majority. `label` names a part, `material` a material.
 */
export function sameMaterialText(f: SameMaterialFinding, t: (key: string, values?: Record<string, unknown>) => string, label: (id: string) => string, material: (id: string) => string): string {
  const head = t(`modelling.same.kind.${f.kind}`, { role: t(`role.${f.role}`), count: f.group.length })
  const parts = f.differ.map((d) => `${label(d.id)} (${material(d.materialId)} ${d.thickness} mm)`).join(', ')
  const rule = f.reference ? t('modelling.same.reference', { material: material(f.reference.materialId), t: f.reference.thickness }) : t('modelling.same.tie')
  return `${head}: ${parts} – ${rule}`
}
