import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useUIStore } from '../../store/useUIStore'
import { useProjectStore, isProjectDirty } from '../../store/useProjectStore'
import { answerChangedFile, postponeChangedFile } from '../../services/projectFile'
import { compareProjects, fileNameOf, folderOf } from '../../utils/changedFile'
import { Dialog, Button } from '../ui/Dialog'
import { plainShown } from '../../utils/textMarks'
import { textsOf } from '../../utils/texts'

/**
 * The held file differs from the version the app last read or wrote (services/projectFile.ts): asked
 * at startup (the start restores the auto-save) and while the app runs when there is unsaved work. When the app
 * itself had this version after the auto-save it shows, the question says that the file is newer (`newer`).
 * Load the file, keep the app's state, compare the two, or decide later. Every answer is bound to the
 * revision shown; when the file changed again meanwhile, the app asks again.
 * × / Esc / "Später entscheiden" leave it undecided: this version is not asked about again, a newer one is.
 */
export function ChangedFileDialog() {
  const { t, i18n } = useTranslation()
  const file = useUIStore((s) => s.changedFile)
  const unsaved = useProjectStore(isProjectDirty)
  const project = useProjectStore((s) => s.project)
  const [comparing, setComparing] = useState(false)
  const lang = i18n.language === 'en' ? 'en' : 'de'
  const diff = useMemo(
    () => (file && comparing ? compareProjects(project, file.project, lang) : null),
    [file, comparing, project, lang]
  )
  if (!file) return null

  const locale = lang === 'en' ? 'en-GB' : 'de-DE'
  const when = new Date(file.modifiedAt)
  const date = when.toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' })
  const time = when.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
  const folder = folderOf(file.path)

  return (
    <Dialog
      title={t(file.newer ? 'fileChanged.newerTitle' : 'fileChanged.title')}
      role="alertdialog"
      closeOnBackdrop={false}
      onClose={postponeChangedFile}
      size="md"
      footer={<>
        <Button onClick={postponeChangedFile}>{t('fileChanged.later')}</Button>
        <Button onClick={() => setComparing((c) => !c)} aria-pressed={comparing}>{t('fileChanged.compare')}</Button>
        <Button onClick={() => void answerChangedFile(false)}>{t('fileChanged.keep')}</Button>
        <Button variant="primary" onClick={() => void answerChangedFile(true)}>{t('fileChanged.load')}</Button>
      </>}
    >
      <div className="space-y-3 text-sm" data-testid="changed-file-dialog">
        <p className="font-medium">{t(file.newer ? 'fileChanged.newerQuestion' : 'fileChanged.question')}</p>
        <p className="text-chrome-secondary">
          {t(file.newer ? 'fileChanged.newerAt' : 'fileChanged.changedAt', { name: fileNameOf(file.path), date, time })}
        </p>
        {folder && (
          <p className="break-all text-xs text-chrome-hint" title={file.path}>{folder}</p>
        )}
        {file.project.id !== project.id && (
          <p className="text-chrome-secondary">{t('fileChanged.otherProject', { name: plainShown(textsOf(file.project, lang).shown('project', file.project, 'name')) })}</p>
        )}
        {/* at the start, the older auto-save holds nothing that was not saved to the file or given up for it */}
        {unsaved && !(file.newer && file.startup) && (
          <p className="rounded border border-accent/40 bg-accent-dim/40 px-3 py-2 text-accent-text">
            {t('fileChanged.unsavedWarning')}
          </p>
        )}
        {diff && (
          <div className="max-h-64 space-y-2 overflow-y-auto rounded border border-chrome-border px-3 py-2 text-xs" data-testid="changed-file-compare">
            {diff.byLoading.length === 0 && diff.byKeeping.length === 0 ? (
              <p>{t('fileChanged.compareSame')}</p>
            ) : (<>
              {diff.byLoading.length > 0 && (<>
                <p className="font-medium">{t('fileChanged.compareByLoading')}</p>
                <ul className="list-disc space-y-0.5 pl-4">{diff.byLoading.map((line, i) => <li key={i}>{line}</li>)}</ul>
              </>)}
              {diff.byKeeping.length > 0 && (<>
                <p className="font-medium">{t('fileChanged.compareByKeeping')}</p>
                <ul className="list-disc space-y-0.5 pl-4">{diff.byKeeping.map((line, i) => <li key={i}>{line}</li>)}</ul>
              </>)}
            </>)}
          </div>
        )}
      </div>
    </Dialog>
  )
}
