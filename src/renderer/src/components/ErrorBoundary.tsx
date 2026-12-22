import { Component, useState, type ErrorInfo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { autoSave, copyTime } from '../services/autoSave'
import { canUndo, undo } from '../services/history'
import { isAsRestored, saveProjectFile, startWithoutProject, stateBefore, takeStateBefore } from '../services/projectFile'
import { hasUnsavedWork, leaveWithoutAsking } from '../services/unsavedWork'
import { IS_WEB_PAGE } from '../services/webPage'
import { useUIStore } from '../store/useUIStore'
import { fileNameOf } from '../utils/changedFile'
import { endDragHistory } from '../utils/dragHistory'
import { endTransform } from '../utils/transformLock'
import { Button } from './ui/Dialog'

interface Props { children: ReactNode }
interface State { error: Error | null }

/**
 * Last line of defence: a render error in any panel used to unmount the whole
 * React tree and leave a white window (React #310 in the cutting list did
 * exactly that). Writes the auto-save at once and shows the crash screen instead.
 * ponytail: one boundary at the root; per-panel boundaries if a panel keeps crashing.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Render error caught by ErrorBoundary:', error, info.componentStack)
    // a drag the fault interrupted has lost its handle: it ends here, as one step back, or the undo history stayed paused
    endTransform()
    endDragHistory()
    void autoSave.fault()
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children
    return <CrashScreen message={this.state.error.message} onContinue={() => this.setState({ error: null })} />
  }
}

/**
 * The crash screen (decision 0470). The rest of the window is gone, the project is not: it is in the stores, and the
 * auto-save and the saving are no part of the window's components. So the screen says what is so of the copy and of the
 * file, and the person can save the project from here, or go back to the state before the fault: by taking back the last
 * change, and after a reload, which has no undo steps, by the copy from before it. The screen reads no more of the
 * project than that, so that what broke the window does not break it too.
 */
function CrashScreen({ message, onContinue }: { message: string; onContinue: () => void }) {
  const { t, i18n } = useTranslation()
  const copy = autoSave.state()
  const [said, setSaid] = useState('')
  const [busy, setBusy] = useState(false)
  const time = copy.at && copyTime(copy.at, i18n.language)
  const file = useUIStore.getState().projectFile
  /** Nothing is unsaved: the file holds it all, or there is no file and nothing was changed */
  const saved = !hasUnsavedWork()
  const kept = saved || (!IS_WEB_PAGE && copy.current)
  const before = stateBefore()

  /** What has become of the work, and nothing that is only hoped for */
  const state = (): string => {
    if (!copy.ready) return IS_WEB_PAGE ? '' : t('ui.crashNotStarted')
    if (saved && !file) return t('ui.crashNothingToKeep')
    if (IS_WEB_PAGE) return t(saved ? 'ui.crashWebPageSaved' : 'ui.crashWebPage')
    if (copy.current) return time ? t('ui.crashCopied', { time }) : t('ui.crashNothingToKeep')
    if (copy.failed === null) return t('ui.crashCopying')
    if (saved && file) {
      const name = fileNameOf(file.path)
      return time ? t('ui.crashInFile', { name, time, reason: copy.failed }) : t('ui.crashInFileNoCopy', { name, reason: copy.failed })
    }
    return time ? t('ui.crashCopyFailed', { time, reason: copy.failed }) : t('ui.crashNoCopy', { reason: copy.failed })
  }

  /** One of the screen's actions at a time; what the app has to say about it stands on the screen, whose toast is gone */
  const run = async (action: () => Promise<string>): Promise<void> => {
    setBusy(true)
    useUIStore.getState().setExportStatus(null)
    try { setSaid(await action()) } finally { setBusy(false) }
  }
  const save = async (): Promise<string> => {
    // the question about a file changed outside is a part of the window that is gone
    const written = await saveProjectFile({ canAsk: false })
    return useUIStore.getState().exportStatus ?? (written ? t('ui.crashDownloaded') : '')
  }
  const takeBack = async (): Promise<string> => {
    undo()
    onContinue()
    return ''
  }
  const startWithout = async (): Promise<string> => {
    if (!(await startWithoutProject())) return t('ui.crashStartWithoutFailed')
    onContinue()
    return ''
  }
  const startAgain = (): string => {
    leaveWithoutAsking()
    window.location.reload()
    return ''
  }
  const openBefore = async (): Promise<string> => (await takeStateBefore()) ? startAgain() : t('ui.crashStartWithoutFailed')
  const reload = async (): Promise<string> => {
    // nothing is lost when the copy holds it all, or a file does; else the person decides
    if (!(await autoSave.store()) && hasUnsavedWork() && !window.confirm(t('ui.crashReloadLoses'))) return ''
    return startAgain()
  }

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-chrome-deep p-8 text-chrome-text [color-scheme:dark]">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="error-boundary-title"
        className="w-full max-w-xl rounded-lg border border-chrome-border border-t-2 border-t-danger bg-chrome-bg p-6 shadow-2xl"
      >
        <h1 id="error-boundary-title" className="mb-2 text-sm font-semibold text-danger-text">
          {t('ui.crashTitle')}
        </h1>
        <p className="mb-2 text-sm text-chrome-secondary">{t('ui.crashText')}{copy.ready && ` ${t('ui.crashProjectHere')}`}</p>
        <p className="mb-4 text-sm text-chrome-text" role="status" data-testid="crash-copy" data-kept={kept}>{state()}</p>
        <pre className="mb-4 max-h-40 overflow-auto whitespace-pre-wrap rounded border border-chrome-border bg-chrome-deep p-3 font-mono text-xs text-chrome-muted">{message}</pre>
        {said && <p className="mb-4 break-words text-sm text-chrome-text" role="status" data-testid="crash-said">{said}</p>}
        {canUndo() && (
          <div className="mb-4 text-sm text-chrome-secondary">
            <p className="mb-2">{t('ui.crashUndoText')}</p>
            <Button size="sm" disabled={busy} onClick={() => void run(takeBack)}>{t('ui.crashUndo')}</Button>
          </div>
        )}
        {/* only while the window shows the project as the start opened it: the fault may come back with every start */}
        {isAsRestored() && (
          <div className="mb-4 text-sm text-chrome-secondary">
            <p className="mb-2">{before
              ? t('ui.crashStateBeforeText', { name: before.name, time: copyTime(before.at, i18n.language) })
              : t('ui.crashStartWithoutText')}</p>
            <div className="flex flex-wrap gap-2">
              {before && <Button size="sm" disabled={busy} onClick={() => void run(openBefore)}>{t('ui.crashStateBefore')}</Button>}
              <Button size="sm" disabled={busy} onClick={() => void run(startWithout)}>{t('ui.crashStartWithout')}</Button>
            </div>
          </div>
        )}
        <div className="flex flex-wrap gap-2 justify-end">
          <Button autoFocus disabled={busy} onClick={onContinue}>{t('ui.crashContinue')}</Button>
          {/* before the start has opened the last project, the window holds none worth a file */}
          {copy.ready && <Button variant={kept ? 'secondary' : 'primary'} disabled={busy} onClick={() => void run(save)}>{t('ui.crashSave')}</Button>}
          <Button variant={kept || !copy.ready ? 'primary' : 'secondary'} disabled={busy} onClick={() => void run(reload)}>{t('ui.crashReload')}</Button>
        </div>
      </div>
    </div>
  )
}
