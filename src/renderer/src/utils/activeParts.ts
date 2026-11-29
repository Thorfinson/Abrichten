import type { Assembly, Board, Joint, Project } from '../types/furniture'
import { withFronts } from './partFront'
import { gradedMaterials } from './materialGrades'
import { pieceJoints, pieces } from './pieces'

/**
 * Does this assembly count? The one reading of its tick (Assembly.visible, the tick in the
 * parts column, components/ui/CountsCheck): an unticked assembly is out of the 3D view AND
 * out of every list and total — cutting list, fastener summary, cost, nesting, boring list,
 * shop drawings, statics, assembly steps. This is how design variants of one project are
 * switched. No tick saved means it counts (older files). What only hides from view is the
 * eye (store/useUIStore hiddenParts), not this. A guard test keeps every reading here.
 */
export function assemblyCounts(a: { visible?: unknown }): boolean {
  return a.visible !== false
}

/** The assemblies that count (assemblyCounts), their parts as the outputs read them: a part that states no front
 *  of its own carries its assembly's (utils/partFront withFronts, decision 0131; the same parts when none states one). */
export function activeAssemblies(project: Pick<Project, 'assemblies'>): Assembly[] {
  return withFronts(project.assemblies).filter(assemblyCounts)
}

export interface ActiveJoint {
  joint: Joint
  /** Assembly that stores the joint (needed to remove it). */
  ownerId: string
}

/**
 * Joints whose two boards both count, wherever the joint is stored. A joint belongs to its boards:
 * unticking the assembly that merely stores it (often the one it was drawn in) does not take it out.
 * The one reading of "which joints count" — statics, collisions,
 * markers, grooves, fasteners, assembly steps, the AI context. A guard test keeps every reading here.
 */
export function activeJoints(project: Pick<Project, 'assemblies'>): ActiveJoint[] {
  const boardIds = new Set(activeAssemblies(project).flatMap((a) => a.boards.map((b) => b.id)))
  return project.assemblies.flatMap((a) =>
    a.joints
      .filter((j) => boardIds.has(j.boardA) && boardIds.has(j.boardB))
      .map((joint) => ({ joint, ownerId: a.id }))
  )
}

/** The joints that count (activeJoints), without where they are stored. */
export function countingJoints(assemblies: Assembly[]): Joint[] {
  return activeJoints({ assemblies }).map((x) => x.joint)
}

/**
 * What the load simulation reads (services/static-sim simulateStatics): the boards of the assemblies that
 * count, the joints that count, the assembly each board is stored in, and the project's own materials and
 * hardware. The one reading for the statics window, the AI context and an outside script,
 * so all three count the same boards and contacts. A graded material (Project.materialGrades, decision 0154) comes as
 * its grade says (utils/materialGrades gradedMaterials).
 */
export function staticInputs(project: Pick<Project, 'assemblies' | 'customMaterials' | 'customHardware' | 'hardwareBridges'> & Partial<Pick<Project, 'materialGrades'>>): {
  boards: Board[]
  options: { joints: Joint[]; assemblyOf: Record<string, string>; customMaterials: Project['customMaterials']; customHardware: Project['customHardware']; hardwareBridges: Project['hardwareBridges'] }
} {
  const active = activeAssemblies(project)
  return {
    boards: active.flatMap((a) => a.boards),
    options: {
      // the plates of one piece are rigidly joined, without a joint drawn (utils/pieces, decision 0223)
      joints: [...countingJoints(project.assemblies), ...pieceJoints(pieces(active.flatMap((a) => a.boards)).pieces)],
      assemblyOf: Object.fromEntries(active.flatMap((a) => a.boards.map((b) => [b.id, a.id]))),
      customMaterials: gradedMaterials(project), customHardware: project.customHardware, hardwareBridges: project.hardwareBridges
    }
  }
}
