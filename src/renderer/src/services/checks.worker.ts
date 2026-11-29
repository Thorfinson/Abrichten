import { runCheckJob, type CheckJob } from './checkJobs'

/*
 * The worker the window hands the checks that cost a run to (decision 0260): it runs a job of services/checkJobs and
 * posts its result back, one job at a time, so the window's thread stays free for the person. Started by
 * services/checkWorker.ts; its own copy of the statics keeps its own cache of finite-element solutions.
 */

interface Request { id: number; job: CheckJob }
const scope = self as unknown as { onmessage: ((e: MessageEvent<Request>) => void) | null; postMessage: (message: unknown) => void }

scope.onmessage = (e) => {
  const { id, job } = e.data
  try {
    scope.postMessage({ id, result: runCheckJob(job) })
  } catch (err) {
    scope.postMessage({ id, error: err instanceof Error ? err.message : String(err) })
  }
}
