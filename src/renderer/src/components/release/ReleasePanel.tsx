import { useMemo, useState } from 'react'
import { STATE_CLASSES } from '../../utils/stateColors'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { useDesignStore, type DesignState } from '../../design/useDesignStore'
import { useDesignHint, useDesignLocked } from '../../hooks/useDesignLocked'
import { useTexts } from '../../hooks/useTexts'
import { Dialog, Button, SECTION_LABEL_CLASS } from '../ui/Dialog'
import { activeAssemblies, countingJoints } from '../../utils/activeParts'
import { GATE_STATES, releaseGateRows, type GateGroup, type GateRow } from '../../utils/releaseChecks'
import { releaseTextsNotes, translationsNow, type EntriesTexts } from '../../utils/release'
import { releaseMarkOf } from '../../utils/releaseText'
import { UNREAD_MARK } from '../../utils/texts'
import { useFindings } from '../findings/useFindings'
import { releaseLook } from './ReleaseMark'

/** No entries file beside the project: nothing of it to translate */
const NO_ENTRIES: EntriesTexts = { entries: [] }

/**
 * The entries file as the window holds it, for the release (decision 0428): read, with or without problems; none beside
 * the project file (an empty one: nothing of it is translated); null where it is not known (no project file held, or one
 * that cannot be read). A selector of the design module's store: the same object while the file is the same.
 */
export const windowEntries = (s: Pick<DesignState, 'status' | 'design'>): EntriesTexts | null =>
  s.status === 'none' ? NO_ENTRIES : (s.status === 'loaded' || s.status === 'invalid') && s.design ? s.design : null

/**
 * The release gate (decision 0080): the workshop outputs are a draft until the designer releases them for
 * cutting, with a confirmation. The release keeps a fingerprint of the parts that count; any change to them voids
 * it, and every output says so and names what changed. Releasing is a change of the design: in the assembly
 * workspace it is locked like every other (store/designLock.ts), and the store refuses it there anyway.
 * It shows what the checks report now (decision 0273): informing, never blocking.
 * And the translations (decision 0428): before releasing, how many a script or the assistant wrote that no person read
 * (printed with "†"; nothing blocks); while released, what changed in them since — of the project file and of the entries
 * file the window holds — with the way to release again with the translations of now. A release keeps them apart from
 * its fingerprint: a change to them never voids it.
 */
export function ReleasePanel() {
  const show = useUIStore((s) => s.showReleasePanel)
  return show ? <ReleaseDialog /> : null
}

function ReleaseDialog() {
  const { t, i18n } = useTranslation()
  const project = useProjectStore((s) => s.project)
  // the entries file beside the project, as the window holds it: its translations are kept with the release too
  const entries = useDesignStore(windowEntries)
  const tx = useTexts()
  const mark = useMemo(() => releaseMarkOf(project, (k, p) => t(k, p ?? {}), i18n.language, { tx, entries }), [project, t, i18n.language, tx, entries])
  const texts = useMemo(() => {
    const now = translationsNow(project, entries)
    const notes = project.release && mark.state === 'released' ? releaseTextsNotes(project.release, now) : []
    return { count: now.project.count + (now.entries?.count ?? 0), unread: now.project.unread + (now.entries?.unread ?? 0), renew: notes.some((n) => n.what !== 'unread') }
  }, [project, entries, mark.state])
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
    if (!locked) setReleased(true, entries)
  }
  const withdraw = (): void => {
    if (!locked) setReleased(false)
  }

  return (
    <Dialog
      title={t('release.title')}
      titleId="release-panel-title"
      onClose={close}
      size="md"
      footer={<>
        {asking ? <>
          <span className="mr-auto text-xs text-chrome-secondary">{t('release.confirmQuestion')}</span>
          <Button onClick={() => setAsking(false)} data-testid="release-cancel">{t('release.cancel')}</Button>
          <Button variant="primary" onClick={release} disabled={locked} data-testid="release-confirm">{t('release.confirm')}</Button>
        </> : <>
          {mark.state === 'released' && texts.renew && (
            <Button onClick={() => setAsking(true)} disabled={locked} title={locked ? readOnly : t('texts.release.renewTitle')} data-testid="release-renew">{t('texts.release.renew')}</Button>
          )}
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
        {/* the state as the mark on every output shows it: tinted in the draft colour until released */}
        <div data-testid="release-state" data-state={mark.state} className={`rounded border px-3 py-2 font-semibold ${releaseLook(mark.state)}`}>{mark.title}</div>
        {mark.changes.length > 0 && (
          <div data-testid="release-panel-changes">
            <div className="mb-0.5 text-chrome-muted">{t('release.changedSinceHead')}</div>
            <ul className="ml-4 list-disc">{mark.changes.map((c, i) => <li key={i}>{c}</li>)}</ul>
          </div>
        )}
        <OpenChecks onGo={close} />
        {(texts.count > 0 || (mark.texts?.length ?? 0) > 0) && (
          <section data-testid="release-texts-section" aria-labelledby="release-texts-head">
            <h3 id="release-texts-head" className={SECTION_LABEL_CLASS}>{t('texts.release.head')}</h3>
            {mark.state === 'released' && (mark.texts?.length ?? 0) > 0 && <>
              <ul className="ml-4 mt-1 list-disc" data-testid="release-texts-notes">{mark.texts!.map((x, i) => <li key={i}>{x}</li>)}</ul>
              {texts.renew && <p className="mt-1 text-chrome-secondary" data-testid="release-texts-holds">{t('texts.release.holds')}</p>}
            </>}
            {mark.state !== 'released' && (
              <p className="mt-1 text-chrome-secondary" data-testid="release-texts-unread" data-count={texts.unread}>
                {texts.unread > 0 ? t('texts.release.before', { count: texts.unread, mark: UNREAD_MARK }) : t('texts.release.allRead')}
              </p>
            )}
            <p className="mt-1 text-chrome-muted">{t('texts.release.kept')}</p>
          </section>
        )}
        <div className="grid grid-cols-2 gap-4" data-testid="release-scope">
          <div>
            <h3 className={SECTION_LABEL_CLASS}>{t('release.appliesHead')}</h3>
            <ul className="ml-4 mt-1 list-disc space-y-0.5 text-chrome-secondary" data-testid="release-applies">
              <li>{t('release.applies.outputs')}</li>
              <li>{t('release.applies.parts', { parts, joints })}</li>
              <li>{t('release.applies.data')}</li>
              <li>{t('release.applies.ends')}</li>
            </ul>
          </div>
          <div>
            <h3 className={SECTION_LABEL_CLASS}>{t('release.notAppliesHead')}</h3>
            <ul className="ml-4 mt-1 list-disc space-y-0.5 text-chrome-muted" data-testid="release-not-applies">
              <li>{t('release.notApplies.settings')}</li>
              <li>{t('release.notApplies.other')}</li>
              <li>{t('release.notApplies.checks')}</li>
            </ul>
          </div>
        </div>
        {locked && <p className={STATE_CLASSES.warning.soft} data-testid="release-locked">{readOnly}</p>}
        {asking && <p role="alert" className="rounded border border-action/50 bg-action/10 px-2 py-1.5 text-chrome-text" data-testid="release-asking">{t('release.confirmText')}</p>}
      </div>
    </Dialog>
  )
}

/** Where each group's detail is: the statics overview, the room's list, the collisions in the model, the list of findings */
function openGroup(group: GateGroup): void {
  const ui = useUIStore.getState()
  if (group === 'statics') ui.setShowStaticSummary(true)
  else if (group === 'room') ui.setShowRoomPanel(true)
  else if (group === 'collision') { if (!ui.showCollisionOverlay) ui.toggleCollisionOverlay() }
  else ui.setShowFindingsPanel(true)
}

/**
 * What the checks report now, by state, for the statics, the room, the collisions and the whole list of findings
 * (utils/releaseChecks, decision 0273), each a link to its view. A check still being worked out says so, never 0.
 */
function OpenChecks({ onGo }: { onGo: () => void }) {
  const { t } = useTranslation()
  const list = useFindings()
  const hasRoom = useProjectStore((s) => !!s.project.room)
  const rows = releaseGateRows(list, hasRoom)
  const go = (group: GateGroup): void => { onGo(); openGroup(group) }
  return (
    <section data-testid="release-checks" aria-labelledby="release-checks-head">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 id="release-checks-head" className={SECTION_LABEL_CLASS}>{t('release.open.head')}</h3>
        <span className="text-[11px] text-chrome-muted">{t('release.open.hint')}</span>
      </div>
      <ul className="mt-1 divide-y divide-chrome-border rounded border border-chrome-border">
        {rows.map((r) => {
          const label = t(`release.open.group.${r.group}`)
          return (
            <li key={r.group} className="flex items-baseline gap-3 px-2 py-1" data-testid={`release-check-${r.group}`} data-status={r.status} data-state={r.state}>
              <button type="button" onClick={() => go(r.group)} title={t('release.open.link', { group: label })} data-testid={`release-check-link-${r.group}`}
                className="w-28 shrink-0 rounded text-left font-medium text-chrome-text underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-action">
                {label}
              </button>
              <GateCounts row={r} />
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function GateCounts({ row }: { row: GateRow }) {
  const { t } = useTranslation()
  if (row.status === 'pending') return <span className="italic text-chrome-muted">{t('release.open.pending')}</span>
  if (row.status === 'absent') return <span className="text-chrome-muted">{t('release.open.noRoom')}</span>
  const shown = GATE_STATES.filter((s) => row.counts[s] > 0)
  return (
    <span className="flex min-w-0 flex-wrap gap-x-3 gap-y-0.5">
      {shown.length === 0 && row.status === 'counted' && <span className={STATE_CLASSES.ok.text}>{t('release.open.nothing')}</span>}
      {shown.map((s) => (
        <span key={s} className={`inline-flex items-center gap-1 ${STATE_CLASSES[s].soft}`} data-testid="release-check-count" data-state={s}>
          <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${STATE_CLASSES[s].dot}`} />
          {t(`release.open.${s}`, { count: row.counts[s] })}
        </span>
      ))}
      {row.status === 'partial' && (
        <span className="italic text-chrome-muted" data-testid="release-check-partial">
          {t('release.open.partial', { kinds: row.pending.map((k) => t(`findings.kind.${k}`)).join(', ') })}
        </span>
      )}
    </span>
  )
}
