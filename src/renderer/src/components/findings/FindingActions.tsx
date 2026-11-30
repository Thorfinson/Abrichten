import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import type { Finding } from '../../utils/findings'
import { boardsById, findingMark } from '../../utils/findingStates'
import { FIELD_SM_CLASS, buttonClass } from '../ui/Dialog'
import { AskAssistant } from '../ai/AskAssistant'
import { openFindingDetail } from './findingJump'
import { acceptFinding, openDesignEntry, useAcceptBlocked } from './designFindings'
import { useSeenFindings } from './seenFindings'

/** One action of a finding: a small quiet button of the compact panels */
export const FINDING_ACTION_CLASS = `${buttonClass('ghost', 'xs')} px-1.5!`

/**
 * What can be done with a finding, in one place (decision 0334): the row of small buttons under the whole sentence of
 * a finding that is opened — in the list of findings, in the manufacturing workspace's column and in the properties
 * card alike. A row of the list shows none of them; at most "Open", while the pointer or the keyboard is on it.
 *
 *  - "Open": the view of the finding's check (./findingJump openFindingDetail);
 *  - "Seen": the window's mark that it was looked at, kept in no file; "Reopen" takes it back (./seenFindings);
 *  - "Accept …": asks for the reason and writes a decision into the entries file, which points at the finding; where
 *    the window cannot do that now, the button says why (decision 0233);
 *  - "Entry E3": the entry that accepts it, or accepted it before it changed;
 *  - "Ask the assistant": opens the conversation with the request to explain this finding (components/ai/AskAssistant,
 *    decision 0361); outside the design workspace the button is there and says why it cannot be used.
 *
 * A further action of a finding is one more button in the list below. `present`: the keys of every finding the list
 * holds now — a seen mark of a finding that is gone is dropped when the next one is set.
 */
export function FindingActions({ finding: f, present }: { finding: Finding; present?: () => string[] }) {
  const { t } = useTranslation()
  // the reason being typed, while the finding is being accepted
  const [reason, setReason] = useState<string | null>(null)
  // why the window cannot accept a finding now (no project file held, entries it may not write, another workspace)
  const blocked = useAcceptBlocked()
  const st = f.state ?? 'open'
  // why this finding cannot be accepted at all, or now; null: it can
  const why = f.kind === 'design' ? t('findings.accept.notForEntry') : f.byPlace ? t('findings.accept.byPlace') : blocked
  // the entry that accepts it, or accepted it before it changed
  const entry = (f.acceptance ?? f.changed)?.entryId
  // seen: the window's mark on the finding as it is now, in no file; false takes it away
  const see = (yes: boolean): void => {
    const project = useProjectStore.getState().project
    const marks = useSeenFindings.getState()
    if (yes) marks.mark(project.id, f.key, findingMark(f, boardsById(project)), present?.())
    else marks.unmark(project.id, f.key)
  }
  // what an acceptance says, without a value: the finding's own words are read from the list, live
  const accept = (): void => {
    if (reason === null || !reason.trim()) return
    void acceptFinding(f.key, t('findings.accept.statement', { kind: t(`findings.kind.${f.kind}`) }), reason).then((ok) => { if (ok) setReason(null) })
  }
  if (reason !== null) {
    return (
      <div className="flex items-center gap-1" data-note-actions data-testid="finding-actions">
        <input
          type="text" autoFocus value={reason} placeholder={t('findings.note.reasonPlaceholder')} aria-label={t('findings.note.reason')}
          onChange={(e) => setReason(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); accept() }
            // Esc takes the reason back and leaves the list open
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setReason(null) }
          }}
          className={`${FIELD_SM_CLASS} flex-1 min-w-0`} data-testid="finding-reason-input" />
        <button type="button" className={FINDING_ACTION_CLASS} disabled={!reason.trim()} onClick={accept} data-testid="finding-accept-ok">{t('findings.note.ok')}</button>
        <button type="button" className={FINDING_ACTION_CLASS} onClick={() => setReason(null)}>{t('findings.note.cancel')}</button>
      </div>
    )
  }
  return (
    <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5 -ml-1.5" data-note-actions data-testid="finding-actions">
      {/* the actions of a finding, one button each: a further one goes here */}
      <button type="button" className={FINDING_ACTION_CLASS} title={t(`findings.detail.${f.detail.view}`)} onClick={() => openFindingDetail(f)} data-testid="finding-open" data-row-open>{t('findings.toDetail')}</button>
      {st === 'open' && <button type="button" className={FINDING_ACTION_CLASS} title={t('findings.note.seenTitle')} onClick={() => see(true)} data-testid="finding-seen">{t('findings.note.seen')}</button>}
      {st !== 'accepted' && f.kind !== 'design' && (
        <button type="button" className={FINDING_ACTION_CLASS} disabled={!!why} title={why ?? t('findings.note.acceptTitle')} onClick={() => setReason('')} data-testid="finding-accept">{t('findings.note.accept')}</button>
      )}
      {st === 'seen' && <button type="button" className={FINDING_ACTION_CLASS} title={t('findings.note.reopenTitle')} onClick={() => see(false)} data-testid="finding-reopen">{t('findings.note.reopen')}</button>}
      {entry && <button type="button" className={FINDING_ACTION_CLASS} title={t('findings.accept.entryTitle', { entry })} onClick={() => openDesignEntry(entry)} data-testid="finding-entry">{t('findings.accept.entry', { entry })}</button>}
      <AskAssistant finding={f} className={FINDING_ACTION_CLASS} />
    </div>
  )
}
