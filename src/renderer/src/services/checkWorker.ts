import { runCheckJob, type CheckJob, type ResultOf } from './checkJobs'

/*
 * The window's side of the checks that cost a run (decision 0260): a job of services/checkJobs goes to a worker, and
 * the window's thread stays free for the person — a click, a drag, a key answers while the statics or the checks of
 * the assembly steps are worked out. Three workers, so a statics run of a second never waits behind the checks of
 * every step, and a step's picture behind neither: the lane of the statics, the lane of the steps and the suggested
 * order, and the lane of the ways the parts come in by (decision 0465). Each runs one job at a time;
 * a job asked while another of its kind still waits takes that one's place (only the latest is worth working out),
 * and the one replaced is answered `superseded`. Where no worker can be started (no Worker, or its script refused),
 * the same job runs on this thread, a moment later: the same result, only not in the background.
 */

export type Lane = 'statics' | 'steps' | 'ways'
const LANE: Record<CheckJob['kind'], Lane> = { statics: 'statics', finished: 'statics', proposal: 'statics', steps: 'steps', suggest: 'steps', ways: 'ways' }

export type Outcome<R> = { result: R } | { error: string } | { superseded: true }

interface Waiting { job: CheckJob; done: (o: Outcome<unknown>) => void }
interface LaneState {
  /** undefined: not started yet; null: none (this thread runs the jobs) */
  worker: Worker | null | undefined
  running: (Waiting & { id: number }) | null
  waiting: Waiting[]
  nextId: number
}

const lanes: Record<Lane, LaneState> = {
  statics: { worker: undefined, running: null, waiting: [], nextId: 0 },
  steps: { worker: undefined, running: null, waiting: [], nextId: 0 },
  ways: { worker: undefined, running: null, waiting: [], nextId: 0 }
}

/** The worker of a lane: one module script, bundled by Vite from this URL and served from the window's own origin */
function startWorker(lane: Lane): Worker | null {
  if (typeof Worker === 'undefined') return null
  try {
    const worker = new Worker(new URL('./checks.worker.ts', import.meta.url), { type: 'module', name: `checks-${lane}` })
    worker.onmessage = (e: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
      const s = lanes[lane]
      if (!s.running || e.data.id !== s.running.id) return
      finish(lane, e.data.error !== undefined ? { error: e.data.error } : { result: e.data.result })
    }
    // the script did not load (or the worker broke down): this lane runs its jobs on the window's thread from now on
    worker.onerror = (e) => {
      e.preventDefault()
      worker.terminate()
      const s = lanes[lane]
      s.worker = null
      if (s.running) { const job = s.running.job; setTimeout(() => finish(lane, here(job)), 0) }
    }
    return worker
  } catch {
    return null
  }
}

/** A job on this thread */
function here(job: CheckJob): Outcome<unknown> {
  try {
    return { result: runCheckJob(job) }
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) }
  }
}

function finish(lane: Lane, outcome: Outcome<unknown>): void {
  const s = lanes[lane]
  const done = s.running
  s.running = null
  done?.done(outcome)
  next(lane)
}

function next(lane: Lane): void {
  const s = lanes[lane]
  if (s.running || !s.waiting.length) return
  const w = s.waiting.shift()!
  s.running = { ...w, id: ++s.nextId }
  if (s.worker === undefined) s.worker = startWorker(lane)
  if (s.worker) s.worker.postMessage({ id: s.running.id, job: w.job })
  else setTimeout(() => finish(lane, here(w.job)), 0)
}

/** Works a job out in its lane's worker: its result, its error, or `superseded` when a later job of its kind took its place */
export function runInBackground<J extends CheckJob>(job: J): Promise<Outcome<ResultOf<J>>> {
  const lane = LANE[job.kind]
  const s = lanes[lane]
  return new Promise((done) => {
    s.waiting = s.waiting.filter((w) => {
      if (w.job.kind !== job.kind) return true
      w.done({ superseded: true })
      return false
    })
    s.waiting.push({ job, done: done as (o: Outcome<unknown>) => void })
    next(lane)
  })
}

/** Whether a lane works in a worker (true), on this thread (false), or has not started (null): for tests */
export function laneInWorker(lane: Lane): boolean | null {
  const w = lanes[lane].worker
  return w === undefined ? null : !!w
}

declare global { interface Window { __checkLanes?: () => Record<Lane, boolean | null> } }
// test access, like __projectStore: whether each lane runs in its worker
if (typeof window !== 'undefined') window.__checkLanes = () => ({ statics: laneInWorker('statics'), steps: laneInWorker('steps'), ways: laneInWorker('ways') })
