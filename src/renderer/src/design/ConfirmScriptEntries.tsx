import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '../components/ui/Dialog'
import type { EntryReport } from './designChecks'
import { writeInWindow } from './designSync'

/*
 * "Confirm all shown entries a script entered" (decision 0442): the entries panel's filter shows entries, and those of
 * them a script entered and no person has confirmed in the window since (designModel entryDoor 'script') are confirmed in
 * one write — each by the action confirmInWindow, the one rule of what a confirmation is (decision 0194). A person's act
 * in the window only: it says how many it confirms and what a confirmation says, and asks once. Entries the assistant
 * entered and those whose door is not known are not among them: each is confirmed on its own.
 */
export function ConfirmScriptEntries({ shown }: { shown: readonly EntryReport[] }) {
  const { t } = useTranslation()
  const ids = shown.filter((r) => !r.superseded && r.door === 'script').map((r) => r.entry.id)
  const key = ids.join(' ')
  const [asking, setAsking] = useState(false)
  // another filter, or entries confirmed meanwhile: the question was about other entries
  useEffect(() => { setAsking(false) }, [key])
  if (!ids.length) return null
  const confirm = (): void => {
    setAsking(false)
    void writeInWindow((apply) => { for (const id of ids) apply('confirmInWindow', [id]) })
  }
  return (
    <div className="mt-2 text-xs" data-testid="design-confirm-script" data-count={ids.length}>
      {!asking
        ? <Button size="sm" onClick={() => setAsking(true)} title={t('texts.panel.scriptEntries.title')} data-testid="design-confirm-script-all">{t('texts.panel.scriptEntries.button', { count: ids.length })}</Button>
        : (
          <div className="rounded border border-action/60 bg-chrome-surface/40 px-3 py-2" role="group" aria-label={t('texts.panel.scriptEntries.title')} data-testid="design-confirm-script-ask">
            <p>{t('texts.panel.scriptEntries.ask', { count: ids.length })}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" variant="primary" onClick={confirm} data-testid="design-confirm-script-yes">{t('texts.panel.scriptEntries.yes', { count: ids.length })}</Button>
              <Button size="sm" onClick={() => setAsking(false)} data-testid="design-confirm-script-no">{t('texts.panel.confirmAllNo')}</Button>
            </div>
          </div>
        )}
    </div>
  )
}
