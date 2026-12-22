import type { Project } from '../types/furniture'
import { planAssembly } from './assemblySteps'
import { assemblyInstructionHtml, instructionChecks, type InstructionImages, type StepLine, type Translate } from './assemblyInstructions'
import { reachProblems } from './drillingReach'
import type { BuildState } from './buildStates'
import { markFileName, withReleaseMark, type ReleaseMark } from './releaseText'
import type { PrintTexts } from './textMarks'
import type { PlannedLoad } from './plannedLoad'

/**
 * The assembly instruction as a document, for the assembly workspace's print (components/panels/AssemblyModePanel.tsx)
 * and a script (scripts/export-documents.mjs): the cover with what is known of the piece's strength, every part and fixing, then a page per step with its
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
  /** what the optional design module says at a step (by its id), in words (design/designOutputs stepNoteLines): on that
   *  step's page; missing without an entries file beside the project */
  design?: (stepId: string) => StepLine[]
  /** every step's build state (utils/buildStates buildStates), when already worked out; missing: worked out here */
  states?: BuildState[]
  /** the print's texts in `lang` (utils/textMarks printTextsOf), handed in by whoever counts them (utils/documentSet);
   *  missing: the instruction makes its own */
  tx?: PrintTexts
  /** the loads the block about the piece's strength is worked out for (utils/plannedLoad); missing: the statics view's start */
  load?: PlannedLoad
}

/** The printable assembly instruction of the project as it is */
export function assemblyInstructionDocument(project: Project, ctx: InstructionContext): string {
  const plan = planAssembly(project)
  const images = ctx.images ?? { steps: plan.steps.map(() => undefined) }
  const checks = instructionChecks(project, plan, ctx.states)
  const design = ctx.design
  return withReleaseMark(assemblyInstructionHtml(project, plan, images, ctx.t, ctx.lang, reachProblems(project), design ? { ...checks, design: plan.steps.map((s) => design(s.step.id)) } : checks, ctx.tx, ctx.load), ctx.release)
}

/** "Regal_assembly_Entwurf.html" */
export const instructionFileName = (project: Pick<Project, 'name'>, ctx: { t: Translate; release: ReleaseMark }): string =>
  // text-ok: a file name, as the project is named in its file (the same in both languages)
  markFileName(`${project.name}_assembly.html`, ctx.release, ctx.t)
