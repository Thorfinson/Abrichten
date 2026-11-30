import { useState, type MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { SEVERITY_STATE, type Finding } from '../../utils/findings'
import { boardsById, findingMark } from '../../utils/findingStates'
import { STATE_CLASSES } from '../../utils/stateColors'
import { FIELD_CLASS } from '../ui/Dialog'
import { openFindingDetail } from './findingJump'
import { acceptFinding, openDesignEntry, useAcceptBlocked } from './designFindings'
import { useSeenFindings } from './seenFindings'

const NOTE_BTN = 'rounded px-1.5 py-0.5 text-meta text-chrome-muted hover:bg-chrome-hover hover:text-chrome-text'

/** The left inset of a row by its level in the tree: a check, what stands under it, a part's findings */
export const ROW_INSET = ['pl-3', 'pl-3', 'pl-6', 'pl-9'] as const

export interface FindingRowProps {
  finding: Finding
  /** The row's id in its tree, and its level there (1: it stands for itself) */
  rowId: string
  level: number
  /** The row the list is on: highlighted, with what can be said about the finding */
  current: boolean
  testId: string
  /** The keys of every finding the list holds now: a seen mark of a finding that is gone is dropped with the next one */
  present: () => string[]
  /** Makes it the row the list is on, and shows its part in the model */
  onPick: () => void
}

/**
 * A finding as a row of the tree of findings (FindingTree): its severity, its check and step, the sentence its check
 * uses, "Open" for the view of its check, and — on the row the list is on — where the person stands with it: seen,
 * accept with a reason, the entry that accepts it (decision 0233). The row itself takes the click: it shows the
 * finding's part in the model.
 */
export function FindingRow({ finding: f, rowId, level, current: on, testId, present, onPick }: FindingRowProps) {
  const { t } = useTranslation()
  const project = useProjectStore((s) => s.project)
  // the reason being typed, while the finding is being accepted
  const [reason, setReason] = useState<string | null>(null)
  // why the window cannot accept a finding now (no project file held, entries it may not write, another workspace)
  const blocked = useAcceptBlocked()
  const c = STATE_CLASSES[SEVERITY_STATE[f.severity]]
  const st = f.state ?? 'open'
  // why this finding cannot be accepted at all, or now; null: it can
  const why = f.kind === 'design' ? t('findings.accept.notForEntry') : f.byPlace ? t('findings.accept.byPlace') : blocked
  // the entry that accepts it, or accepted it before it changed
  const entry = (f.acceptance ?? f.changed)?.entryId
  // seen: the window's mark on the finding as it is now (./seenFindings), in no file; false takes it away
  const see = (yes: boolean): void => {
    const marks = useSeenFindings.getState()
    if (yes) marks.mark(project.id, f.key, findingMark(f, boardsById(project)), present())
    else marks.unmark(project.id, f.key)
  }
  // what an acceptance says, without a value: the finding's own words are read from the list, live
  const accept = (): void => {
    if (reason === null || !reason.trim()) return
    void acceptFinding(f.key, t('findings.accept.statement', { kind: t(`findings.kind.${f.kind}`) }), reason).then((ok) => { if (ok) setReason(null) })
  }
  // the row takes the click; a button or a field in it keeps its own
  const pick = (e: MouseEvent): void => { if (!(e.target as HTMLElement).closest('button, input')) onPick() }
  return (
    <li role="treeitem" aria-level={level} aria-current={on || undefined} data-row-id={rowId} data-row-type="finding" data-opened={on || undefined}
      data-finding-key={f.key} data-testid={testId} data-kind={f.kind} data-severity={f.severity} data-certainty={f.certainty} data-state={st}
      className={`group ${ROW_INSET[level] ?? 'pl-9'} pr-3 py-1.5 text-[11px] border-l-2 outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-action ${on ? `bg-chrome-surface ${c.border}` : 'border-transparent hover:bg-chrome-surface/60'} ${st === 'accepted' ? 'opacity-70' : ''}`}>
      <div className="flex items-start gap-2 cursor-pointer" data-row-main onClick={pick} title={f.partIds.length ? t('findings.toPart') : undefined}>
        <span aria-hidden="true" className={`mt-1 w-2 h-2 shrink-0 rounded-full ${st === 'accepted' ? 'border border-chrome-muted' : c.dot}`} />
        <span className="flex-1 min-w-0">
          <span className={`block section-label ${c.soft}`}>
            {t(`findings.severity.${f.severity}`)} · {t(`findings.kind.${f.kind}`)}{f.step !== undefined ? ` · ${t('findings.step', { n: f.step + 1 })}` : ''}
            {f.certainty === 'unsure' ? <span className="text-chrome-muted" title={t('findings.certainty.unsureTitle')} data-testid="finding-certainty"> · {t('findings.certainty.unsure')}</span> : null}
            {st !== 'open' ? <span className="text-chrome-muted" data-testid="finding-state"> · {t(`findings.state.${st}`)}</span> : null}
          </span>
          <span className="block text-chrome-secondary break-words" data-testid="finding-text">{f.text}</span>
        </span>
        <button type="button" onClick={() => openFindingDetail(f)} data-testid="finding-open" data-row-open
          title={t(`findings.detail.${f.detail.view}`)}
          className="shrink-0 rounded px-1.5 py-0.5 text-meta text-chrome-muted hover:bg-chrome-hover hover:text-chrome-text">
          {t('findings.toDetail')}
        </button>
      </div>
      {/* the entry that accepts it with its reason, and what can be said now */}
      {f.acceptance && (
        <p className="pl-4 mt-0.5 text-meta text-chrome-muted break-words" data-testid="finding-reason" data-entry={f.acceptance.entryId}>
          <span className="font-mono">{f.acceptance.entryId}</span> · {t('findings.note.reason')}: {f.acceptance.reason}
        </p>
      )}
      {f.changed && (
        <p className={`pl-4 mt-0.5 text-meta break-words ${STATE_CLASSES.warning.soft}`} data-testid="finding-changed" data-entry={f.changed.entryId}>
          {t('findings.accept.changed', { entry: f.changed.entryId })} · {t('findings.note.reason')}: {f.changed.reason}
        </p>
      )}
      {reason !== null ? (
        <div className="pl-4 mt-1 flex items-center gap-1" data-note-actions>
          <input
            type="text" autoFocus value={reason} placeholder={t('findings.note.reasonPlaceholder')} aria-label={t('findings.note.reason')}
            onChange={(e) => setReason(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); accept() }
              // Esc takes the reason back, and leaves the list open
              if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setReason(null) }
            }}
            className={`${FIELD_CLASS} flex-1 min-w-0 py-0.5! text-meta!`} data-testid="finding-reason-input" />
          <button type="button" className={NOTE_BTN} disabled={!reason.trim()} onClick={accept} data-testid="finding-accept-ok">{t('findings.note.ok')}</button>
          <button type="button" className={NOTE_BTN} onClick={() => setReason(null)}>{t('findings.note.cancel')}</button>
        </div>
      ) : (
        <div data-note-actions className={`pl-4 mt-0.5 gap-1 ${on ? 'flex' : 'hidden group-hover:flex group-focus-within:flex'}`}>
          {st === 'open' && <button type="button" className={NOTE_BTN} title={t('findings.note.seenTitle')} onClick={() => see(true)} data-testid="finding-seen">{t('findings.note.seen')}</button>}
          {st !== 'accepted' && f.kind !== 'design' && (
            <button type="button" className={`${NOTE_BTN} disabled:opacity-40`} disabled={!!why} title={why ?? t('findings.note.acceptTitle')}
              onClick={() => { onPick(); setReason('') }} data-testid="finding-accept">{t('findings.note.accept')}</button>
          )}
          {st === 'seen' && <button type="button" className={NOTE_BTN} title={t('findings.note.reopenTitle')} onClick={() => see(false)} data-testid="finding-reopen">{t('findings.note.reopen')}</button>}
          {entry && <button type="button" className={NOTE_BTN} title={t('findings.accept.entryTitle', { entry })} onClick={() => openDesignEntry(entry)} data-testid="finding-entry">{t('findings.accept.entry', { entry })}</button>}
        </div>
      )}
    </li>
  )
}
