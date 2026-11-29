import type { Project } from '../types/furniture'
import { planAssembly } from './assemblySteps'
import { assemblyInstructionHtml, instructionChecks, type InstructionImages, type Translate } from './assemblyInstructions'
import { reachProblems } from './drillingReach'
import { markFileName, withReleaseMark, type ReleaseMark } from './releaseText'

/**
 * The assembly instruction as a document, for the assembly workspace's print (components/panels/AssemblyModePanel.tsx)
 * and a script (scripts/export-documents.mjs): the cover with every part and fixing, then a page per step with its
 * parts, fixings, reach problems, build state, check list, key dimensions and wall fixings (utils/assemblyInstructions),
 * and the release mark of the project on top and at the foot of every page (utils/releaseText, decision 0104).
 * Pictures are optional: the 3D pictures where WebGL draws them (utils/assemblySnapshots), the line pictures from the
 * model's geometry otherwise (utils/assemblyLinePictures), or none.
 */

export interface InstructionContext {
  t: Translate
  lang: 'de' | 'en'
  release: ReleaseMark
  /** the pictures of the model and of each step; missing: none */
  images?: InstructionImages
}

/** The printable assembly instruction of the project as it is */
export function assemblyInstructionDocument(project: Project, ctx: InstructionContext): string {
  const plan = planAssembly(project)
  const images = ctx.images ?? { steps: plan.steps.map(() => undefined) }
  return withReleaseMark(assemblyInstructionHtml(project, plan, images, ctx.t, ctx.lang, reachProblems(project), instructionChecks(project, plan)), ctx.release)
}

/** "Regal_assembly_Entwurf.html" */
export const instructionFileName = (project: Pick<Project, 'name'>, ctx: { t: Translate; release: ReleaseMark }): string =>
  markFileName(`${project.name}_assembly.html`, ctx.release, ctx.t)
