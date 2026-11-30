import i18n from '../i18n'
import type { Project } from '../types/furniture'
import type { StaticSimulation } from '../services/static-sim'
import { runInBackground } from '../services/checkWorker'
import { sameStatics, staticsInputOf, useCheckRuns } from '../store/useCheckRuns'
import { useProjectStore } from '../store/useProjectStore'
import { useUIStore } from '../store/useUIStore'
import type { T } from '../utils/findings'
import type { StatedList } from '../utils/findingStates'

/*
 * What the assistant's tools read of the window, outside its views (spec 11 part 2): the project the window holds, the
 * app's words in the language shown, the statics as the window shows them, and the list of findings the window shows.
 * The tools run no check of their own on the window's thread: the statics come from the window's background run where
 * it is of the model asked for, else from a run in the same worker (services/checkWorker), and the list of findings
 * is the one the views show, handed over by the card that is always there (components/assistant/ProposalCard).
 * In Node (a test, no window) the same calls work: the runs happen on the calling thread, a moment later.
 */

export interface Words {
  /** the app's words, with plurals (the i18n runtime's) */
  t: T
  lang: 'de' | 'en'
}

/** The app's words in the language the window shows */
export const words = (): Words => ({ t: (key, values) => i18n.t(key, values ?? {}) as string, lang: i18n.language === 'en' ? 'en' : 'de' })

/** The project the window holds, as it is now */
export const projectNow = (): Project => useProjectStore.getState().project

/** The payload per shelf the statics view has now, kg */
export const payloadNow = (): number => useUIStore.getState().staticLoadKg

let mine: Promise<unknown> = Promise.resolve()
/** One run of the assistant's at a time, so none takes the place of another that still waits in the lane */
function inTurn<R>(run: () => Promise<R>): Promise<R> {
  const next = mine.then(run, run)
  mine = next.catch(() => {})
  return next
}

/**
 * The statics of `project` as the window shows them: its payload per shelf, its outside load, the graded materials
 * (store/useCheckRuns staticsInputOf). The window's own run where it is of this model; else a run of the same job in
 * the window's worker, under a kind of its own (services/checkJobs ProposalJob) — for the model a proposal would make,
 * and for the window's model before the window's run of it is there. Rejects where the run fails.
 */
export function staticsOf(project: Project): Promise<StaticSimulation> {
  const ui = useUIStore.getState()
  const input = staticsInputOf(project, ui.staticLoadKg, ui.staticOutsideLoad)
  const done = useCheckRuns.getState().statics.done
  if (done && sameStatics(done.input, input)) return Promise.resolve(done.result)
  return inTurn(async () => {
    for (;;) {
      const outcome = await runInBackground({ kind: 'proposal', ...input })
      if ('result' in outcome) return outcome.result
      if ('error' in outcome) throw new Error(outcome.error)
      // superseded: only another run of the assistant's could have taken its place; ask again
    }
  })
}

// ── The list of findings the window shows ───────────────────────────────────

interface Shown {
  /** a view hands the list over (the card is mounted): without one, there is no window to wait for */
  handed: boolean
  list: StatedList | null
  project: Project | null
  waiting: Set<() => void>
}
const shown: Shown = { handed: false, list: null, project: null, waiting: new Set() }

/** The list of findings as the window shows it now, for `project` (components/findings/useFindings): handed over by the
 *  card over the canvas whenever it changes */
export function handFindings(list: StatedList | null, project: Project): void {
  shown.handed = true
  shown.list = list
  shown.project = project
  for (const wake of [...shown.waiting]) wake()
}

/** How long a tool waits for the window's list of the model now, ms: the statics of a large model take a second or two */
export const FINDINGS_WAIT_MS = 20_000

/**
 * The list of findings the window shows for `project`, with where the person stands with each finding, once its
 * statics are worked out. Null where no window hands one over (a script, a test), where the model changed meanwhile,
 * or where it takes longer than `waitMs`: the caller then works the list out through the reading interface, and says
 * what that did not work out.
 */
export function windowFindings(project: Project, waitMs = FINDINGS_WAIT_MS): Promise<StatedList | null> {
  const ready = (): StatedList | null => (shown.project === project && shown.list && !shown.list.pending.includes('statics') ? shown.list : null)
  if (!shown.handed) return Promise.resolve(null)
  const now = ready()
  if (now) return Promise.resolve(now)
  return new Promise((resolve) => {
    const done = (list: StatedList | null): void => {
      clearTimeout(timer)
      shown.waiting.delete(wake)
      resolve(list)
    }
    const wake = (): void => {
      if (projectNow() !== project) done(null)
      else if (ready()) done(ready())
    }
    const timer = setTimeout(() => done(null), waitMs)
    shown.waiting.add(wake)
  })
}
