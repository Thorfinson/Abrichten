import { useState } from 'react'
import { STATE_CLASSES } from '../../utils/stateColors'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { useDesignHint, useDesignLocked } from '../../hooks/useDesignLocked'
import { Dialog, Button } from '../ui/Dialog'
import { activeAssemblies, countingJoints } from '../../utils/activeParts'
import { useReleaseMark } from './ReleaseMark'

/**
 * The release gate (decision 0080): the workshop outputs are a draft until the designer releases them for
 * cutting, with a confirmation. The release keeps a fingerprint of the parts that count; any change to them voids
 * it, and every output says so and names what changed. Releasing is a change of the design: in the assembly
 * workspace it is locked like every other (store/designLock.ts), and the store refuses it there anyway.
 */
export function ReleasePanel() {
  const show = useUIStore((s) => s.showReleasePanel)
  return show ? <ReleaseDialog /> : null
}

function ReleaseDialog() {
  const { t } = useTranslation()
  const mark = useReleaseMark()
  const project = useProjectStore((s) => s.project)
  const setReleased = useProjectStore((s) => s.setReleased)
  const setShow = useUIStore((s) => s.setShowReleasePanel)
  const locked = useDesignLocked()
  const { readOnly } = useDesignHint()
  const [asking, setAsking] = useState(false)
  const close = (): void => setShow(false)
  const parts = activeAssemblies(project).reduce((n, a) => n + a.boards.length, 0)
  const joints = countingJoints(project.assemblies).length
  const release = (): void => {
    setAsking(false)
    if (!locked) setReleased(true)
  }
  const withdraw = (): void => {
    if (!locked) setReleased(false)
  }
  const color = STATE_CLASSES[mark.state === 'released' ? 'released' : 'draft'].soft

  return (
    <Dialog
      title={t('release.title')}
      titleId="release-panel-title"
      onClose={close}
      className="w-[560px]"
      footer={<>
        {asking ? <>
          <span className="mr-auto text-xs text-chrome-secondary">{t('release.confirmQuestion')}</span>
          <Button onClick={() => setAsking(false)} data-testid="release-cancel">{t('release.cancel')}</Button>
          <Button variant="primary" onClick={release} disabled={locked} data-testid="release-confirm">{t('release.confirm')}</Button>
        </> : <>
          {mark.state === 'released'
            ? <Button variant="danger" onClick={withdraw} disabled={locked} title={locked ? readOnly : undefined} data-testid="release-withdraw">{t('release.withdraw')}</Button>
            : <Button variant="primary" onClick={() => setAsking(true)} disabled={locked || parts === 0} title={locked ? readOnly : undefined} data-testid="release-start">
                {mark.state === 'void' ? t('release.again') : t('release.start')}
              </Button>}
          <Button onClick={close}>{t('ui.close')}</Button>
        </>}
      </>}
    >
      <div className="space-y-3 text-xs">
        <div data-testid="release-state" data-state={mark.state} className={`font-semibold ${color}`}>{mark.title}</div>
        {mark.changes.length > 0 && (
          <div data-testid="release-panel-changes">
            <div className="mb-0.5 text-chrome-muted">{t('release.changedSinceHead')}</div>
            <ul className="ml-4 list-disc">{mark.changes.map((c, i) => <li key={i}>{c}</li>)}</ul>
          </div>
        )}
        <p className="text-chrome-secondary">{t('release.covers', { parts, joints })}</p>
        <p className="text-chrome-muted">{t('release.notFrozen')}</p>
        <p className="text-chrome-muted">{t('release.noCheck')}</p>
        {locked && <p className={STATE_CLASSES.warning.soft} data-testid="release-locked">{readOnly}</p>}
        {asking && <p role="alert" className="rounded border border-action/50 bg-action/10 px-2 py-1.5 text-chrome-text" data-testid="release-asking">{t('release.confirmText')}</p>}
      </div>
    </Dialog>
  )
}
