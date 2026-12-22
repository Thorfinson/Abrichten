import { useEffect, useMemo } from 'react'
import { create } from 'zustand'
import type { Assembly, AssemblyStep, CustomHardwareItem, Material, Project } from '../types/furniture'
import type { StaticSimulation } from '../services/static-sim'
import { runInBackground } from '../services/checkWorker'
import { finishedProject, stepsProject, type StepsProject, type StepsResult, type WaysResult } from '../services/checkJobs'
import { gradedMaterials } from '../utils/materialGrades'
import { isDragActive } from '../utils/transformLock'
import type { OutsideLoad } from '../utils/stability'
import { useProjectStore } from './useProjectStore'
import { useUIStore } from './useUIStore'

/*
 * The checks that cost a run, as the window shows them (decision 0260): worked out in the background
 * (services/checkWorker), asked a moment after the last change and never during a drag; until a result arrives, the
 * last one stays where it is shown and the lights say they are computing. Two runs: the statics (always: the HUD's
 * light counts them), and the checks of the assembly steps — every step's build state, insertion and reach — only
 * while something looks at them: the assembly or the manufacturing workspace, the list of findings, the assistant
 * (stepsWanted). The ways the parts of the steps come in by are a run beside it, there long before the build states
 * (useWays, decision 0465): the step's picture and its motion wait for nothing else. One run for everything that shows them: the HUD's lights, the statics view, the list of findings, the
 * step list and the step panel. And the finished piece's statics, empty, for the design module's criterion "stands"
 * (components/findings/designStatics), asked when an entry needs it.
 */

/** How long after the last change a check is asked for, ms: a burst of changes (keys held, typing) asks once */
export const ASK_AFTER_MS = 150
/** While a drag goes on, asked again this often, ms */
const DRAG_RETRY_MS = 200

/** What the statics read (store/useStaticStore staticSimulation): each compared by identity */
export interface StaticsInput {
  assemblies: Assembly[]
  customMaterials?: Material[]
  customHardware?: CustomHardwareItem[]
  hardwareBridges?: Record<string, [number, number]>
  payloadKg: number
  outsideLoad?: OutsideLoad
}

/** What the checks of the assembly steps read (services/checkJobs stepsProject) */
export type StepsInput = StepsProject

interface Run<I, R> {
  /** The inputs asked for last */
  asked: I | null
  /** The last result, and the inputs it is of */
  done: { input: I; result: R } | null
  /** The last run that failed, and its inputs */
  failed: { input: I; error: string } | null
  /** A run is going on or waiting */
  computing: boolean
}
const NO_RUN = { asked: null, done: null, failed: null, computing: false }

interface CheckRunsState {
  statics: Run<StaticsInput, StaticSimulation>
  steps: Run<StepsInput, StepsResult>
  ways: Run<StepsInput, WaysResult>
  finished: Run<StepsInput, StaticSimulation>
}

export const useCheckRuns = create<CheckRunsState>(() => ({ statics: NO_RUN, steps: NO_RUN, ways: NO_RUN, finished: NO_RUN }))

const STATICS_KEYS = ['assemblies', 'customMaterials', 'customHardware', 'hardwareBridges', 'payloadKg', 'outsideLoad'] as const
export const sameStatics = (a: StaticsInput | null | undefined, b: StaticsInput | null | undefined): boolean =>
  !!a && !!b && STATICS_KEYS.every((k) => a[k] === b[k])

/** The steps as the checks read them: the same parts in the same steps, built on the bench or not (a title, a note, a view changes none of them) */
const sameSteps = (a: AssemblyStep[] | undefined, b: AssemblyStep[] | undefined): boolean =>
  a === b || (!!a && !!b && a.length === b.length && a.every((s, i) => s.id === b[i].id && s.boardIds === b[i].boardIds && (s.bench === true) === (b[i].bench === true)))
const STEPS_KEYS = ['assemblies', 'customMaterials', 'customHardware', 'hardwareBridges', 'materialGrades', 'materialStock'] as const
export const sameStepsInput = (a: StepsInput | null | undefined, b: StepsInput | null | undefined): boolean =>
  !!a && !!b && STEPS_KEYS.every((k) => a[k] === b[k]) && sameSteps(a.assemblySteps, b.assemblySteps)
/** The finished piece reads what the step checks read but the steps */
export const sameFinishedInput = (a: StepsInput | null | undefined, b: StepsInput | null | undefined): boolean =>
  !!a && !!b && STEPS_KEYS.every((k) => a[k] === b[k])

/** The inputs of the checks of the steps, and of the finished piece, of a project */
export const stepsInputOf = (project: StepsProject): StepsInput => ({
  assemblies: project.assemblies, customMaterials: project.customMaterials, customHardware: project.customHardware,
  hardwareBridges: project.hardwareBridges, materialGrades: project.materialGrades, materialStock: project.materialStock,
  assemblySteps: project.assemblySteps
})

/** The statics' inputs of a project with the statics view's payload and outside load */
export function staticsInputOf(project: Project, payloadKg: number, outsideLoad: OutsideLoad | undefined): StaticsInput {
  // graded materials as their grade says (utils/materialGrades, decision 0154): the same list for the same project data
  return { assemblies: project.assemblies, customMaterials: gradedMaterials(project), customHardware: project.customHardware, hardwareBridges: project.hardwareBridges, payloadKg, outsideLoad }
}

/** The statics' inputs now, outside React */
export function currentStaticsInput(): StaticsInput {
  const ui = useUIStore.getState()
  return staticsInputOf(useProjectStore.getState().project, ui.staticLoadKg, ui.staticOutsideLoad)
}

function ask<K extends keyof CheckRunsState>(
  key: K, input: NonNullable<CheckRunsState[K]['asked']>, same: (a: CheckRunsState[K]['asked'], b: CheckRunsState[K]['asked']) => boolean
): void {
  const run = useCheckRuns.getState()[key]
  if (same(run.asked, input)) return
  useCheckRuns.setState({ [key]: { ...run, asked: input, computing: true } } as Partial<CheckRunsState>)
  const job = key === 'statics' ? { kind: 'statics' as const, ...(input as StaticsInput) }
    : key === 'steps' || key === 'ways' ? { kind: key as 'steps' | 'ways', project: stepsProject(input as StepsInput) }
    : { kind: 'finished' as const, project: finishedProject(input as StepsInput) }
  void runInBackground(job).then((o) => {
    if ('superseded' in o) return
    const now = useCheckRuns.getState()[key]
    useCheckRuns.setState({
      [key]: {
        ...now,
        ...('result' in o ? { done: { input, result: o.result } } : { failed: { input, error: o.error } }),
        computing: !same(now.asked, input)
      }
    } as Partial<CheckRunsState>)
  })
}

const timers: Partial<Record<keyof CheckRunsState, ReturnType<typeof setTimeout>>> = {}
/** Asks for a run a moment after the last change, never during a drag */
function askSoon<K extends keyof CheckRunsState>(key: K, input: NonNullable<CheckRunsState[K]['asked']>, same: (a: CheckRunsState[K]['asked'], b: CheckRunsState[K]['asked']) => boolean): void {
  if (same(useCheckRuns.getState()[key].asked, input)) { clearTimeout(timers[key]); return }
  clearTimeout(timers[key])
  const go = (): void => {
    if (isDragActive()) { timers[key] = setTimeout(go, DRAG_RETRY_MS); return }
    ask(key, input, same)
  }
  timers[key] = setTimeout(go, ASK_AFTER_MS)
}

/** Asks for the checks of the steps and for the finished piece's statics from outside a view (the design module's
 *  source, components/findings/designStatics): a moment later, never while a view is drawn */
export const askStepsSoon = (input: StepsInput): void => askSoon('steps', input, sameStepsInput)
export const askFinishedSoon = (input: StepsInput): void => askSoon('finished', input, sameFinishedInput)

/** A run as a view shows it: the last result (perhaps of an earlier version of the model), whether it is of the model
 *  now, and whether one is being worked out */
export interface RunView<R> {
  result: R | null
  /** The result is of the inputs now */
  fresh: boolean
  /** A result for the inputs now is being worked out (or about to be asked for) */
  computing: boolean
  /** The run of the inputs now failed: its message */
  error: string | null
}

function view<I, R>(run: Run<I, R>, input: I | null, same: (a: I | null, b: I | null) => boolean): RunView<R> {
  const failed = !!run.failed && same(run.failed.input, input)
  const fresh = !!run.done && same(run.done.input, input)
  return { result: run.done?.result ?? null, fresh, computing: !fresh && !failed && input !== null, error: failed ? run.failed!.error : null }
}

/** The inputs of the statics now, as a hook */
export function useStaticsInput(): StaticsInput {
  const assemblies = useProjectStore((s) => s.project.assemblies)
  const customMaterials = useProjectStore((s) => gradedMaterials(s.project))
  const customHardware = useProjectStore((s) => s.project.customHardware)
  const hardwareBridges = useProjectStore((s) => s.project.hardwareBridges)
  const payloadKg = useUIStore((s) => s.staticLoadKg)
  const outsideLoad = useUIStore((s) => s.staticOutsideLoad)
  return useMemo(() => ({ assemblies, customMaterials, customHardware, hardwareBridges, payloadKg, outsideLoad }),
    [assemblies, customMaterials, customHardware, hardwareBridges, payloadKg, outsideLoad])
}

/** The statics of the model (the one run of the window), worked out in the background */
export function useStatics(): RunView<StaticSimulation> {
  const input = useStaticsInput()
  useEffect(() => askSoon('statics', input, sameStatics), [input])
  const run = useCheckRuns((s) => s.statics)
  return useMemo(() => view(run, input, sameStatics), [run, input])
}

/** Whether something looks at the checks of the assembly steps: the assembly or the manufacturing workspace, the list of
 *  findings, the assistant (which reads the list) */
export function useStepsWanted(): boolean {
  return useUIStore((s) => s.workspace === 'assembly' || s.workspace === 'manufacturing' || s.showFindingsPanel || s.showChatPanel)
}

/** The inputs of the checks of the assembly steps now */
export function useStepsInput(): StepsInput {
  const assemblies = useProjectStore((s) => s.project.assemblies)
  const customMaterials = useProjectStore((s) => s.project.customMaterials)
  const customHardware = useProjectStore((s) => s.project.customHardware)
  const hardwareBridges = useProjectStore((s) => s.project.hardwareBridges)
  const materialGrades = useProjectStore((s) => s.project.materialGrades)
  const materialStock = useProjectStore((s) => s.project.materialStock)
  const assemblySteps = useProjectStore((s) => s.project.assemblySteps)
  return useMemo(() => ({ assemblies, customMaterials, customHardware, hardwareBridges, materialGrades, materialStock, assemblySteps }),
    [assemblies, customMaterials, customHardware, hardwareBridges, materialGrades, materialStock, assemblySteps])
}

/**
 * The checks of every assembly step (build states, insertion, reach; without planned steps the insertion check along
 * the suggested order), worked out in the background while `wanted`; not wanted, nothing is asked and the view says so
 * (result of an earlier version at most, never fresh, not computing).
 */
export function useSteps(wanted: boolean): RunView<StepsResult> & { wanted: boolean } {
  const input = useStepsInput()
  useEffect(() => { if (wanted) askSoon('steps', input, sameStepsInput) }, [wanted, input])
  const run = useCheckRuns((s) => s.steps)
  return useMemo(() => {
    const v = view(run, input, sameStepsInput)
    return { ...v, computing: wanted && v.computing, wanted }
  }, [run, input, wanted])
}

/** How the parts of every planned step come in and what is out of reach, for the model as it is now; null until worked out */
export function useWays(): WaysResult | null {
  const input = useStepsInput()
  useEffect(() => askSoon('ways', input, sameStepsInput), [input])
  const run = useCheckRuns((s) => s.ways)
  return run.done && sameStepsInput(run.done.input, input) ? run.done.result : null
}

declare global { interface Window { __checkRuns?: typeof useCheckRuns } }
if (typeof window !== 'undefined') window.__checkRuns = useCheckRuns
