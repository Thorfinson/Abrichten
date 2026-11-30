import i18n from '../i18n'
import { useUIStore } from '../store/useUIStore'
import { useProjectStore } from '../store/useProjectStore'
import { isDesignLocked } from '../store/designLock'
import { IS_WEB_PAGE } from '../services/webPage'
import { conflictOf, ipcErrorReason, refusalOf } from '../utils/changedFile'
import { designFileContent, type DesignObservation } from '../../../shared/designFile'
import { applyDesignAction, DesignRefusal, emptyDesign, readDesignText, todayText, type Agent, type DesignActionName, type DesignContext, type DesignFile } from './designModel'
import { refusalText } from './designText'
import { OFF, useDesignStore } from './useDesignStore'

/*
 * The window and its entries file (decision 0070). The main process finds the file beside the project file the
 * window holds and reads and writes it (src/main/designFile.ts); the page names no path, only the project file
 * it means. It is read when the window takes another project file, on window focus and on a timer (a script
 * may write it next to the running app), and an unchanged file is not read again. A change made in the window
 * is written at once, through the guarded write, over exactly the version read: one that changed outside is
 * refused, read again, and said. Without a project file or without an entries file nothing happens and
 * nothing is shown. The one write that makes an entries file is the first acceptance of a finding (writeInWindow
 * with `create`, decision 0233): beside a project file the window holds, where there is none yet.
 * On the web page (services/webPage.ts, decision 0240) the entries of the published example are shown and none is
 * ever written: the page keeps nothing. That is said before a person types anything (writesNoEntries), not only when
 * a write is refused.
 */

const ui = useUIStore.getState
const ds = useDesignStore.getState
const t = (key: string, params?: Record<string, string | number>): string => i18n.t(key, params)
const say = (msg: string): void => ui().setExportStatus(msg)

/** How often the file is looked at while a project file is held, in ms */
const POLL_MS = 2500

let queue: Promise<unknown> = Promise.resolve()
/** One read or write at a time, in the order asked */
function serial<T>(op: () => Promise<T>): Promise<T> {
  const run = queue.then(op, op)
  queue = run.catch(() => {})
  return run
}

/** What the main process found, into the store; `target`: the project file it was asked for. `quiet`: a
 *  change is not said (a refused write has said it already) */
function take(obs: DesignObservation, target: string, quiet = false): void {
  if (ui().projectFile?.target !== target) return   // the window holds another file by now
  const before = ds()
  switch (obs.kind) {
    case 'noProject':
      useDesignStore.setState({ ...OFF })
      return
    case 'none':
      useDesignStore.setState({ ...OFF, status: 'none', name: obs.name, projectTarget: target })
      return
    case 'same':
      return
    case 'unavailable':
      useDesignStore.setState({ ...OFF, status: 'unavailable', name: obs.name, projectTarget: target, reason: obs.reason })
      return
    case 'file': {
      const reading = readDesignText(obs.content)
      useDesignStore.setState({
        status: reading.design ? 'loaded' : 'invalid',
        name: obs.name, hash: obs.hash, projectTarget: target,
        design: reading.design, problems: reading.problems, unknown: reading.unknown, newer: reading.newer, reason: null
      })
      // read again while the window held it (a script wrote it): said once
      if (!quiet && before.projectTarget === target && before.hash && before.hash !== obs.hash) say(t('design.said.reloaded', { name: obs.name }))
    }
  }
}

/** Look at the entries file beside the held project file now; `quiet`: do not say that it changed */
export function readDesignNow(quiet = false): Promise<void> {
  return serial(async () => {
    const api = window.electronAPI
    const ref = ui().projectFile
    if (!api?.designRead || !ref) {
      if (ds().status !== 'off') useDesignStore.setState({ ...OFF })
      return
    }
    const known = ds().projectTarget === ref.target ? ds().hash : null
    try {
      take(await api.designRead(ref.target, known), ref.target, quiet)
    } catch (err) {
      console.error('Reading the design entries failed:', err)
      take({ kind: 'unavailable', name: ds().name ?? '', reason: ipcErrorReason(err) }, ref.target)
    }
  })
}

/** Starts the reading: on another project file, on focus, on a timer. Returns the stop. */
export function startDesignSync(): () => void {
  const off = useUIStore.subscribe((s, prev) => {
    if (s.projectFile?.target !== prev.projectFile?.target || s.projectFile?.path !== prev.projectFile?.path) void readDesignNow()
  })
  const onFocus = (): void => { void readDesignNow() }
  window.addEventListener('focus', onFocus)
  const timer = setInterval(() => { if (ui().projectFile && window.electronAPI?.designRead) void readDesignNow() }, POLL_MS)
  void readDesignNow()
  return () => {
    off()
    window.removeEventListener('focus', onFocus)
    clearInterval(timer)
  }
}

/**
 * Where this window never writes entries, in words; null where it may. The web page keeps nothing (services/webPage.ts
 * IS_WEB_PAGE, the one rule for "is this the web page"): it shows the entries published beside an example and has no
 * file to write one to. One sentence for the entries panel, for accepting a finding (components/findings/
 * designFindings useAcceptBlocked) and for a write that is asked all the same (services/webFiles.ts designWrite).
 */
export const writesNoEntries = (): string | null => (IS_WEB_PAGE ? t('webPage.entriesNotWritten') : null)

/** Why the window does not change the entries file now; null: it may. `create`: also where the held project file has
 *  no entries file beside it yet (the write then makes it) */
export function notWritable(create = false): string | null {
  // the web page: never, whatever the file's state, and said first
  const never = writesNoEntries()
  if (never) return never
  const s = ds()
  if (s.status === 'invalid') return t('design.panel.readOnlyProblems')
  if (s.newer) return t('design.panel.readOnlyNewer')
  // named after the workspace shown: the manufacturing workspace reads the entries as the assembly workspace does
  if (isDesignLocked()) return t(ui().workspace === 'manufacturing' ? 'design.panel.readOnlyManufacturing' : 'design.panel.readOnlyAssembly')
  if (create && s.status === 'none' && !!s.projectTarget && s.projectTarget === ui().projectFile?.target) return null
  if (s.status !== 'loaded' || !s.design) return t('design.refused.noProject')
  return null
}

/**
 * An action on the entries from the window (a person, through the door "window", decision 0194): applied to the file as read, against the window's model,
 * and written at once over exactly that version. Refused, changed outside or not written: said, and the
 * entries stay as they were. True when written.
 */
export function applyInWindow(action: DesignActionName, args: unknown[]): Promise<boolean> {
  return writeInWindow((apply) => { apply(action, args) })
}

/**
 * A finding of the checks accepted in the window (decision 0233): a decision that stands as the model is, with the
 * person's reason, pointing at the finding by its key, and checked against the finding as it is now — one write,
 * through the door "window". The first one of a project makes its entries file. `statement` says what is accepted in
 * words without a value; what the finding says is read from the list, live.
 */
export function acceptFindingInWindow(key: string, statement: string, reason: string): Promise<boolean> {
  return writeInWindow((apply) => {
    const id = apply('addEntry', [{ kind: 'decision', status: 'inModel', statement, reason: reason.trim(), links: [{ kind: 'finding', id: key }] }])
    apply('confirm', [id])
  }, true)
}

/** What an action from the window is applied against: the window's model, today, the findings as the window has them
 *  now (what a pointer at a finding is written and checked against), through the door "window". `agent`: who writes */
const windowContext = (agent: Agent): DesignContext => ({ project: useProjectStore.getState().project, at: todayText(), agent, findings: ds().findings, via: 'window' })

/** What `plan` applies, in order */
export type DesignPlan = (apply: (action: DesignActionName, args: unknown[]) => unknown) => void

/**
 * What `plan` would make of the entries as the window holds them, without writing anything: the entries after it, or
 * why not, in words — where the window writes no entries (notWritable), or an action that is refused. The same rules
 * and the same context as the write (writeInWindow): what a proposal of entries is tried against before a person
 * takes it over (assistant/entryProposals, spec 11 part 3). `create`: also where there is no entries file yet.
 */
export function tryInWindow(plan: DesignPlan, create = false, agent: Agent = 'person'): { design: DesignFile; before: DesignFile; hash: string | null } | { refused: string } {
  const why = notWritable(create)
  if (why) return { refused: t('design.refused.notWritable', { why }) }
  const s = ds()
  const ref = ui().projectFile
  const before = s.design ?? (create && s.status === 'none' ? emptyDesign(useProjectStore.getState().project.id) : null)
  if (!window.electronAPI?.designWrite || !ref || ref.target !== s.projectTarget || !before) return { refused: t('design.refused.noProject') }
  let next = before
  try {
    const ctx = windowContext(agent)
    plan((action, args) => {
      const out = applyDesignAction(next, action, args, ctx)
      next = out.design
      return out.returned
    })
  } catch (err) {
    if (err instanceof DesignRefusal) return { refused: refusalText(err, t) }
    throw err
  }
  return { design: next, before, hash: s.design ? s.hash : null }
}

/** What a write from the window came to: written, or not, with why in words ('' where nothing is to be said) */
export type WindowWrite = { written: true } | { written: false; why: string }

/**
 * One write from the window of what `plan` applies (`apply` gives back what an action returns, a new entry's id): all
 * of it applies, or nothing is written. With `create`, where the held project file has no entries file beside it yet,
 * the actions are applied to an empty one and it is written as a new file (none expected: a file that appeared
 * meanwhile is not overwritten). `agent`: who writes — a person, or the assistant ('ai'), whose entries then read
 * "entered by the assistant, not confirmed in the window" (decision 0342); the code path that calls says it, never
 * what is written. Refused, changed outside or not written: the entries stay as they were, and the reason comes back
 * in words.
 */
export function writeInWindowTold(plan: DesignPlan, create = false, agent: Agent = 'person'): Promise<WindowWrite> {
  return serial(async (): Promise<WindowWrite> => {
    const tried = tryInWindow(plan, create, agent)
    if ('refused' in tried) return { written: false, why: tried.refused }
    const s = ds()
    const api = window.electronAPI
    const ref = ui().projectFile
    if (!api?.designWrite || !ref) return { written: false, why: t('design.refused.noProject') }
    try {
      const written = await api.designWrite(ref.target, designFileContent(tried.design), tried.hash)
      if (ui().projectFile?.target !== ref.target) return { written: false, why: '' }
      useDesignStore.setState({ design: tried.design, hash: written.hash, name: written.name, status: 'loaded', problems: [], unknown: s.design ? s.unknown : [], newer: false, reason: null })
      return { written: true }
    } catch (err) {
      console.error('Writing the design entries failed:', err)
      if (conflictOf(err)?.reason === 'changed') {
        // read what is there now (after this turn of the queue); the sentence says it already
        void readDesignNow(true)
        return { written: false, why: t('design.said.conflict', { name: s.name ?? '' }) }
      }
      const refused = refusalOf(err)
      return { written: false, why: t('design.said.failed', { reason: refused ? t(refused.key, { name: refused.name, folder: refused.folder }) : ipcErrorReason(err) }) }
    }
  })
}

/** writeInWindowTold, said in the window where it is refused or fails. True when written. */
export function writeInWindow(plan: DesignPlan, create = false, agent: Agent = 'person'): Promise<boolean> {
  return writeInWindowTold(plan, create, agent).then((r) => {
    if (!r.written && r.why) say(r.why)
    return r.written
  })
}
