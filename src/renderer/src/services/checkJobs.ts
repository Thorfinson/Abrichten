import type { Assembly, CustomHardwareItem, Material, Project } from '../types/furniture'
import { simulateStatics, type StaticSimulation } from './static-sim'
import { staticInputs } from '../utils/activeParts'
import { buildStates } from '../utils/buildStates'
import { insertionPaths, type PartInsertion } from '../utils/insertionPaths'
import { reachProblems } from '../utils/drillingReach'
import { insertionBySuggestedOrder } from '../utils/insertionSuggested'
import { finishedStatics, suggestChosen, type SuggestedVariant } from '../utils/assemblySteps'
import type { StepResults } from '../utils/findings'
import type { OutsideLoad } from '../utils/stability'

/*
 * The checks that cost a run, as jobs the window hands to a worker (decision 0260): the statics, the checks of every
 * assembly step, and the suggested order. Each job is the same call a script makes (scripts/evaluate-project.mjs,
 * utils/findingsDocument): one implementation, run here in the window's worker (services/checks.worker.ts, through
 * services/checkWorker.ts) or, where no worker can be started, on the window's thread. A job carries the data it reads
 * and nothing else, so its result is a function of the job alone: the same job again gives the result kept for it.
 */

/** The statics as the window shows them (store/useStaticStore staticSimulation): graded materials, the payload per
 *  shelf of the statics view, the outside load of the stability check */
export interface StaticsJob {
  kind: 'statics'
  assemblies: Assembly[]
  customMaterials?: Material[]
  customHardware?: CustomHardwareItem[]
  hardwareBridges?: Record<string, [number, number]>
  payloadKg: number
  outsideLoad?: OutsideLoad
}

/** What the checks of the assembly steps read of a project (stepsProject) */
export type StepsProject = Pick<Project, 'assemblies' | 'customMaterials' | 'customHardware' | 'hardwareBridges' | 'materialGrades' | 'materialStock' | 'assemblySteps'>

/** The checks of every assembly step: build states, insertion, reach; without planned steps the insertion check along the
 *  suggested order (utils/findingsDocument findingSources, the same calls) */
export interface StepsJob { kind: 'steps'; project: StepsProject }

/** How the parts of every planned step come in and what is out of the tool's reach: the part of the steps' checks the
 *  step's picture and its motion read (components/views3d/StepPicture3D). A job of its own, because it takes a fraction
 *  of a second where the build states of a long plan take many (decision 0465) */
export interface WaysJob { kind: 'ways'; project: StepsProject }

/** The suggested order after the first `keep` steps, with the numbers it was chosen by (utils/assemblySteps suggestChosen) */
export interface SuggestJob { kind: 'suggest'; project: StepsProject; keep: number }

/** The finished piece's statics, empty, as the build states and the design module's criterion "stands" read them
 *  (utils/assemblySteps finishedStatics); the steps play no part */
export interface FinishedJob { kind: 'finished'; project: StepsProject }

/**
 * The statics of a model beside the window's own: the model a proposal of the assistant would make, or the window's
 * model where the assistant asks before the window's run of it is there (assistant/window.ts staticsOf). The same
 * reading and the same run as the statics job; a kind of its own, so that it never takes the place of the window's
 * waiting run in its lane, nor the window's run its place.
 */
export interface ProposalJob extends Omit<StaticsJob, 'kind'> { kind: 'proposal' }

export type CheckJob = StaticsJob | StepsJob | WaysJob | SuggestJob | FinishedJob | ProposalJob

export interface StepsResult {
  /** With planned steps: the checks of every step; null without */
  steps: StepResults | null
  /** Without planned steps: what cannot be put in along the suggested order; null with planned steps */
  suggested: PartInsertion[] | null
}

export type WaysResult = Pick<StepResults, 'insertion' | 'reach'>

export interface CheckResults { statics: StaticSimulation; steps: StepsResult; ways: WaysResult; suggest: SuggestedVariant; finished: StaticSimulation; proposal: StaticSimulation }
export type ResultOf<J extends CheckJob> = CheckResults[J['kind']]

/** What the finished piece's statics read of a project (FinishedJob): as stepsProject, without the steps */
export function finishedProject(project: StepsProject): StepsProject {
  return { ...stepsProject(project), assemblySteps: undefined }
}

/**
 * What the checks of the assembly steps read of a project, and nothing else: the parts, joints and materials the
 * statics read, how the materials are bought (which plates are one part, utils/supplyUnits onePartOf), and of the steps
 * the parts each installs and whether it is built on the bench. A step's title, note or picture view changes none of these
 * checks, so renaming a step gives the same job (and its kept result).
 */
export function stepsProject(project: StepsProject): StepsProject {
  return {
    assemblies: project.assemblies,
    customMaterials: project.customMaterials,
    customHardware: project.customHardware,
    hardwareBridges: project.hardwareBridges,
    materialGrades: project.materialGrades,
    materialStock: project.materialStock,
    assemblySteps: project.assemblySteps?.map((s) => ({ id: s.id, title: '', boardIds: s.boardIds, ...(s.bench ? { bench: true } : {}) }))
  }
}

/** The checks read a whole project; the job holds the parts of it they read (stepsProject) */
const asProject = (p: StepsProject): Project => p as Project

const waysOf = (project: Project): WaysResult => ({ insertion: insertionPaths(project), reach: reachProblems(project) })

function run(job: CheckJob): unknown {
  switch (job.kind) {
    case 'statics':
    case 'proposal': {
      // the one reading of what the statics see (utils/activeParts staticInputs), as store/useStaticStore staticSimulation
      const { boards, options } = staticInputs({ assemblies: job.assemblies, customMaterials: job.customMaterials, customHardware: job.customHardware, hardwareBridges: job.hardwareBridges })
      return simulateStatics(boards, { payloadKg: job.payloadKg, ...options, ...(job.outsideLoad ? { outsideLoad: job.outsideLoad } : {}) })
    }
    case 'steps': {
      const project = asProject(job.project)
      const hasSteps = (project.assemblySteps?.length ?? 0) > 0
      return {
        steps: hasSteps ? { states: buildStates(project), ...waysOf(project) } : null,
        // no steps planned: the suggested order is asked whether every part can be put in
        suggested: hasSteps ? null : insertionBySuggestedOrder(project)?.problems ?? null
      } satisfies StepsResult
    }
    case 'ways':
      return waysOf(asProject(job.project))
    case 'suggest':
      return suggestChosen(asProject(job.project), { keep: job.keep })
    case 'finished':
      return finishedStatics(asProject(job.project))
  }
}

/** How many results of each kind are kept for the same job asked again (an undo, a step renamed and back) */
const KEPT = 4
const kept = new Map<CheckJob['kind'], Map<string, unknown>>()

/**
 * The result of a job: worked out, or the one kept for the same job (the same data, compared as text). A result is
 * handed on as it is: through the worker it arrives as a copy, so nothing that reads it changes the one kept; on the
 * window's thread (no worker) it is the one object, read only, as every result of the checks is.
 */
export function runCheckJob<J extends CheckJob>(job: J): ResultOf<J> {
  const key = JSON.stringify(job)
  let byKey = kept.get(job.kind)
  if (!byKey) { byKey = new Map(); kept.set(job.kind, byKey) }
  if (byKey.has(key)) {
    const hit = byKey.get(key)
    byKey.delete(key)
    byKey.set(key, hit)
    return hit as ResultOf<J>
  }
  const result = run(job)
  byKey.set(key, result)
  if (byKey.size > KEPT) byKey.delete(byKey.keys().next().value!)
  return result as ResultOf<J>
}

/** Forgets the kept results (tests) */
export function clearCheckJobs(): void {
  kept.clear()
}
