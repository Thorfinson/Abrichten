import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useUIStore } from '../../store/useUIStore'
import { useProjectStore } from '../../store/useProjectStore'
import { usePartLabels } from '../../hooks/usePartLabels'
import { partTitle } from '../../utils/partLabel'
import { printHtml } from '../../utils/printHtml'
import {
  ATTENTION, FINDING_KINDS, SEVERITIES, SEVERITY_STATE, filterFindings, findingCounts,
  type Finding, type FindingKind, type FindingState, type Severity
} from '../../utils/findings'
import { FINDING_STATES, boardsById, needsAttention, noteFor, stateCounts } from '../../utils/findingNotes'
import { findingsHtml } from '../../utils/findingsDocument'
import { releaseMarkOf } from '../../utils/releaseText'
import { STATE_CLASSES } from '../../utils/stateColors'
import { FIELD_CLASS, CHECK_CLASS, segmentClass } from '../ui/Dialog'
import { useFindings } from './useFindings'
import { openFindingDetail, showFindingPart } from './findingJump'

type SeverityChoice = 'attention' | 'all' | Severity
/** Which findings by where the person stands with them: any, one state, or the notes whose finding is gone */
type StateChoice = 'any' | FindingState | 'resolved'

const NOTE_BTN = 'rounded px-1.5 py-0.5 text-[10px] text-chrome-muted hover:bg-chrome-hover hover:text-chrome-text'

/**
 * The one list of findings (decision 0180), docked beside the model: every check's findings with their severity, their
 * parts, a short reason and the step they belong to, worst first. Calm by default: only what needs attention (info,
 * such as the draft mark, under "All"). Filters by check and severity, and to the selected part. A click on a finding
 * shows its part in every view (the list stays open); "Open" goes to the view of its check. ↑/↓ go from finding to
 * finding, Enter opens, Esc closes. The views of the checks stay as they are.
 *
 * Where the person stands with a finding (decision 0211): "Seen" marks one as looked at — it still counts —, "Accept …"
 * leaves it as it is with a reason, and takes it out of what needs attention; "Reopen" takes the note back. A finding
 * that changed since it was noted is open again and says so. The notes whose finding the checks no longer give are
 * listed as resolved, to be removed.
 */
export function FindingsPanel() {
  const { t, i18n } = useTranslation()
  const show = useUIStore((s) => s.showFindingsPanel)
  const presetPart = useUIStore((s) => s.findingsPart)
  const setShow = useUIStore((s) => s.setShowFindingsPanel)
  const selected = useUIStore((s) => s.selectedBoardIds)
  const project = useProjectStore((s) => s.project)
  const labels = usePartLabels()
  const list = useFindings()

  const [severity, setSeverity] = useState<SeverityChoice>('attention')
  const [state, setState] = useState<StateChoice>('any')
  const [kind, setKind] = useState<FindingKind | 'all'>('all')
  const [onlyPart, setOnlyPart] = useState(false)
  // only the findings whose check says they are unsure (decision 0216)
  const [onlyUnsure, setOnlyUnsure] = useState(false)
  const [current, setCurrent] = useState<string | null>(null)
  // the finding whose reason is being typed, and the reason so far
  const [accepting, setAccepting] = useState<{ key: string; reason: string } | null>(null)
  // opened for a part (from its card): only its findings, all severities
  useEffect(() => { if (show && presetPart) { setOnlyPart(true); setSeverity('all'); setState('any') } }, [show, presetPart])

  const partId = onlyPart ? (presetPart ?? selected[0] ?? null) : null
  const all = list?.findings ?? []
  const counts = useMemo(() => findingCounts(all), [all])
  const states = useMemo(() => stateCounts(all), [all])
  const shown = useMemo(() => {
    if (state === 'resolved') return []
    const some = filterFindings(all, {
      kinds: kind === 'all' ? undefined : [kind],
      severities: severity === 'attention' ? ATTENTION : severity === 'all' ? undefined : [severity],
      states: state === 'any' ? undefined : [state],
      certainties: onlyUnsure ? ['unsure'] : undefined,
      partId
    })
    // what needs attention: not what the person accepted with a reason (it waits under "accepted")
    return severity === 'attention' && state === 'any' ? some.filter(needsAttention) : some
  }, [all, kind, severity, state, partId, onlyUnsure])
  const unsureCount = useMemo(() => all.filter((f) => f.certainty === 'unsure').length, [all])
  const kindsPresent = useMemo(() => FINDING_KINDS.filter((k) => all.some((f) => f.kind === k)), [all])

  if (!show) return null

  const names = new Map(project.assemblies.flatMap((a) => a.boards).map((b) => [b.id, partTitle(labels.get(b.id), b.name)]))
  const part = (id: string): string => names.get(id) ?? id
  const at = shown.findIndex((f) => f.key === current)
  const go = (f: Finding | undefined): void => {
    if (!f) return
    setCurrent(f.key)
    showFindingPart(f)
    document.querySelector(`[data-finding-key="${CSS.escape(f.key)}"]`)?.scrollIntoView({ block: 'nearest' })
  }
  const step = (dir: 1 | -1): void => go(shown[at < 0 ? (dir > 0 ? 0 : shown.length - 1) : Math.max(0, Math.min(shown.length - 1, at + dir))])
  const print = (): void => {
    if (!list) return
    // with the project's release mark, as every workshop document (utils/findingsDocument): the export command's page
    const lang = i18n.language === 'en' ? 'en' : 'de'
    const tr = (k: string, v?: Record<string, unknown>): string => t(k, v ?? {})
    // what the filters of the checks show — check, severity, certainty, part — whatever a person noted on a finding: a
    // finding marked seen or accepted is printed like any other, so a note never takes a finding off the page (E42)
    const printed = filterFindings(all, {
      kinds: kind === 'all' ? undefined : [kind],
      severities: severity === 'attention' ? ATTENTION : severity === 'all' ? undefined : [severity],
      certainties: onlyUnsure ? ['unsure'] : undefined,
      partId
    })
    printHtml(findingsHtml(project, list, printed, { t: tr, lang, release: releaseMarkOf(project, tr, lang) }))
  }
  // a note on a finding as it is now (utils/findingNotes noteFor); null takes it away
  const note = (f: Finding, to: 'seen' | 'accepted' | null, reason?: string): void => {
    const store = useProjectStore.getState()
    store.setFindingNote(f.key, to ? noteFor(f, to, reason, boardsById(store.project), '') : null)
  }
  const accept = (f: Finding): void => {
    if (!accepting || accepting.key !== f.key || !accepting.reason.trim()) return
    note(f, 'accepted', accepting.reason)
    setAccepting(null)
  }
  const attention = all.filter(needsAttention).length
  const chip = (c: SeverityChoice, label: string, n: number, sev?: Severity) => (
    <button key={c} type="button" onClick={() => { setSeverity(c); if (state === 'resolved') setState('any') }} aria-pressed={severity === c && state !== 'resolved'} data-testid={`findings-severity-${c}`}
      className={`${segmentClass(severity === c && state !== 'resolved')} px-1.5! py-0.5! text-[10px]! ${sev ? STATE_CLASSES[SEVERITY_STATE[sev]].soft : ''}`}>
      {label} <span className="font-mono tabular-nums">{n}</span>
    </button>
  )
  // a state shows every finding in it, whatever its severity
  const stateChip = (c: StateChoice, n: number) => (
    <button key={c} type="button" onClick={() => { const next = state === c ? 'any' : c; setState(next); if (next !== 'any') setSeverity('all') }}
      aria-pressed={state === c} data-testid={`findings-state-${c}`} className={`${segmentClass(state === c)} px-1.5! py-0.5! text-[10px]!`}>
      {t(`findings.state.${c}`)} <span className="font-mono tabular-nums">{n}</span>
    </button>
  )
  const resolved = list?.resolved ?? []
  const waiting = list?.waiting ?? []
  const total = state === 'resolved' ? resolved.length : shown.length

  return (
    <aside
      role="complementary"
      aria-label={t('findings.title')}
      data-testid="findings-panel"
      className="w-96 shrink-0 min-h-0 border-l border-chrome-border bg-chrome-bg text-chrome-text flex flex-col"
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        const tag = (e.target as HTMLElement).tagName
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (accepting) setAccepting(null); else setShow(false); return }
        if (tag === 'SELECT' || tag === 'INPUT') return
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); step(e.key === 'ArrowDown' ? 1 : -1) }
        if (e.key === 'Enter' && at >= 0 && !(e.target as HTMLElement).closest('[data-note-actions]')) { e.preventDefault(); e.stopPropagation(); openFindingDetail(shown[at]) }
      }}
    >
      <div className="flex items-center gap-1.5 h-9 px-3 border-b border-chrome-border shrink-0">
        <h2 className="text-xs font-semibold flex-1">{t('findings.title')}</h2>
        <span className="text-[10px] text-chrome-muted tabular-nums" data-testid="findings-shown">{t('findings.shownOf', { shown: total, total: all.length })}</span>
        <button type="button" onClick={() => step(-1)} disabled={!shown.length} aria-label={t('findings.prev')} title={t('findings.prev')}
          className="w-6 h-6 rounded text-chrome-secondary hover:bg-chrome-hover disabled:opacity-30">‹</button>
        <button type="button" onClick={() => step(1)} disabled={!shown.length} aria-label={t('findings.next')} title={t('findings.next')}
          className="w-6 h-6 rounded text-chrome-secondary hover:bg-chrome-hover disabled:opacity-30">›</button>
        <button type="button" onClick={() => setShow(false)} aria-label={t('ui.close')} title={t('ui.close')}
          className="w-6 h-6 rounded text-chrome-muted hover:bg-chrome-hover hover:text-chrome-text">×</button>
      </div>

      {/* Filters: severity (calm by default), where the person stands, check, part */}
      <div className="px-3 py-2 border-b border-chrome-border space-y-1.5 shrink-0">
        <div className="flex flex-wrap gap-1" role="group" aria-label={t('findings.severityLabel')}>
          {chip('attention', t('findings.attention'), attention)}
          {chip('all', t('findings.all'), all.length)}
          {SEVERITIES.filter((s) => counts[s] > 0).map((s) => chip(s, t(`findings.severity.${s}`), counts[s], s))}
        </div>
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label={t('findings.stateLabel')} data-testid="findings-states">
          <span className="text-[10px] text-chrome-muted mr-0.5">{t('findings.stateLabel')}</span>
          {FINDING_STATES.map((s) => stateChip(s, states[s]))}
          {resolved.length > 0 && stateChip('resolved', resolved.length)}
          {(unsureCount > 0 || onlyUnsure) && (
            <button type="button" onClick={() => setOnlyUnsure(!onlyUnsure)} aria-pressed={onlyUnsure} title={t('findings.certainty.unsureTitle')} data-testid="findings-unsure"
              className={`${segmentClass(onlyUnsure)} px-1.5! py-0.5! text-[10px]! ml-auto`}>
              {t('findings.certainty.unsure')} <span className="font-mono tabular-nums">{unsureCount}</span>
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <select value={kind} onChange={(e) => setKind(e.target.value as FindingKind | 'all')} aria-label={t('findings.kindLabel')}
            className={`${FIELD_CLASS} flex-1 min-w-0`} data-testid="findings-kind">
            <option value="all">{t('findings.kindAll')}</option>
            {kindsPresent.map((k) => <option key={k} value={k}>{`${t(`findings.kind.${k}`)} (${all.filter((f) => f.kind === k).length})`}</option>)}
          </select>
          <label className="flex items-center gap-1 text-[10px] text-chrome-muted shrink-0">
            <input type="checkbox" className={CHECK_CLASS} checked={onlyPart} onChange={(e) => setOnlyPart(e.target.checked)}
              disabled={!presetPart && selected.length === 0} data-testid="findings-only-part" />
            {t('findings.onlyPart')}
          </label>
        </div>
      </div>

      {/* The findings, worst first — or the notes whose finding is gone */}
      <ol className="flex-1 min-h-0 overflow-y-auto py-1" data-testid="findings-list">
        {!list && <li className="px-3 py-2 text-xs text-chrome-muted">{t('findings.hudPending')}</li>}
        {list && state !== 'resolved' && shown.length === 0 && <li className="px-3 py-2 text-xs text-chrome-muted" data-testid="findings-empty">{t('findings.empty')}</li>}
        {state === 'resolved' && (
          <>
            <li className="px-3 py-1.5 text-[10px] text-chrome-muted flex items-start gap-2">
              <span className="flex-1">{t('findings.note.resolvedIntro')}</span>
              <button type="button" className={NOTE_BTN} data-testid="findings-resolved-clear"
                onClick={() => { for (const n of resolved) useProjectStore.getState().setFindingNote(n.key, null); setState('any') }}>{t('findings.note.removeAll')}</button>
            </li>
            {resolved.map((n) => (
              <li key={n.key} className="flex items-start gap-2 px-3 py-1.5 text-[11px]" data-testid="finding-resolved">
                <span className="flex-1 min-w-0">
                  <span className="block text-[9px] uppercase tracking-wider text-chrome-muted">
                    {t('findings.state.resolved')} · {t(`findings.kind.${n.kind}`)} · {t(`findings.state.${n.state}`)}
                  </span>
                  <span className="block text-chrome-secondary break-words">{n.text ?? n.key}</span>
                  {n.reason && <span className="block text-chrome-muted break-words">{t('findings.note.reason')}: {n.reason}</span>}
                </span>
                <button type="button" className={NOTE_BTN} onClick={() => useProjectStore.getState().setFindingNote(n.key, null)}>{t('findings.note.remove')}</button>
              </li>
            ))}
          </>
        )}
        {shown.map((f) => {
          const c = STATE_CLASSES[SEVERITY_STATE[f.severity]]
          const on = f.key === current
          const st = f.state ?? 'open'
          const typing = accepting?.key === f.key
          return (
            <li key={f.key} data-finding-key={f.key} data-testid="finding" data-kind={f.kind} data-severity={f.severity} data-certainty={f.certainty} data-state={st}
              className={`group px-3 py-1.5 text-[11px] border-l-2 ${on ? `bg-chrome-surface ${c.border}` : 'border-transparent hover:bg-chrome-surface/60'} ${st === 'accepted' ? 'opacity-70' : ''}`}>
              <div className="flex items-start gap-2">
                <button type="button" className="flex-1 min-w-0 text-left flex items-start gap-2" onClick={() => go(f)}
                  title={f.partIds.length ? t('findings.toPart') : undefined} aria-current={on || undefined}>
                  <span aria-hidden="true" className={`mt-1 w-2 h-2 shrink-0 rounded-full ${st === 'accepted' ? 'border border-chrome-muted' : c.dot}`} />
                  <span className="min-w-0">
                    <span className={`block text-[9px] uppercase tracking-wider ${c.soft}`}>
                      {t(`findings.severity.${f.severity}`)} · {t(`findings.kind.${f.kind}`)}{f.step !== undefined ? ` · ${t('findings.step', { n: f.step + 1 })}` : ''}
                      {f.certainty === 'unsure' ? <span className="text-chrome-muted" title={t('findings.certainty.unsureTitle')} data-testid="finding-certainty"> · {t('findings.certainty.unsure')}</span> : null}
                      {st !== 'open' ? <span className="text-chrome-muted" data-testid="finding-state"> · {t(`findings.state.${st}`)}</span> : null}
                    </span>
                    <span className="block text-chrome-secondary break-words">{f.text}</span>
                  </span>
                </button>
                <button type="button" onClick={() => openFindingDetail(f)} data-testid="finding-open"
                  title={t(`findings.detail.${f.detail.view}`)}
                  className="shrink-0 rounded px-1.5 py-0.5 text-[10px] text-chrome-muted hover:bg-chrome-hover hover:text-chrome-text">
                  {t('findings.toDetail')}
                </button>
              </div>
              {/* what was noted, and what can be noted now */}
              {f.note?.reason && <p className="pl-4 mt-0.5 text-[10px] text-chrome-muted break-words" data-testid="finding-reason">{t('findings.note.reason')}: {f.note.reason}</p>}
              {f.changed && (
                <p className={`pl-4 mt-0.5 text-[10px] break-words ${STATE_CLASSES.warning.soft}`} data-testid="finding-changed">
                  {t('findings.note.changed', { state: t(`findings.state.${f.changed.state}`) })}{f.changed.reason ? `: ${f.changed.reason}` : ''}
                </p>
              )}
              {typing ? (
                <div className="pl-4 mt-1 flex items-center gap-1" data-note-actions>
                  <input
                    type="text" autoFocus value={accepting.reason} placeholder={t('findings.note.reasonPlaceholder')} aria-label={t('findings.note.reason')}
                    onChange={(e) => setAccepting({ key: f.key, reason: e.target.value })}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); accept(f) } }}
                    className={`${FIELD_CLASS} flex-1 min-w-0 py-0.5! text-[10px]!`} data-testid="finding-reason-input" />
                  <button type="button" className={NOTE_BTN} disabled={!accepting.reason.trim()} onClick={() => accept(f)} data-testid="finding-accept-ok">{t('findings.note.ok')}</button>
                  <button type="button" className={NOTE_BTN} onClick={() => setAccepting(null)}>{t('findings.note.cancel')}</button>
                </div>
              ) : (
                <div data-note-actions className={`pl-4 mt-0.5 gap-1 ${on ? 'flex' : 'hidden group-hover:flex group-focus-within:flex'}`}>
                  {st === 'open' && <button type="button" className={NOTE_BTN} title={t('findings.note.seenTitle')} onClick={() => note(f, 'seen')} data-testid="finding-seen">{t('findings.note.seen')}</button>}
                  {st !== 'accepted' && <button type="button" className={NOTE_BTN} title={t('findings.note.acceptTitle')} onClick={() => { setCurrent(f.key); setAccepting({ key: f.key, reason: '' }) }} data-testid="finding-accept">{t('findings.note.accept')}</button>}
                  {(st !== 'open' || f.changed) && <button type="button" className={NOTE_BTN} title={t('findings.note.reopenTitle')} onClick={() => note(f, null)} data-testid="finding-reopen">{t('findings.note.reopen')}</button>}
                </div>
              )}
            </li>
          )
        })}
      </ol>

      <div className="px-3 py-2 border-t border-chrome-border space-y-1 shrink-0 text-[10px] text-chrome-hint">
        {list && list.pending.length > 0 && (
          <p className={STATE_CLASSES.unknown.soft} data-testid="findings-pending">{t('findings.pending', { kinds: list.pending.map((k) => t(`findings.kind.${k}`)).join(', ') })}</p>
        )}
        {list && list.absent.length > 0 && <p data-testid="findings-absent">{t('findings.absent', { kinds: list.absent.map((k) => t(`findings.kind.${k}`)).join(', ') })}</p>}
        {waiting.length > 0 && <p className={STATE_CLASSES.unknown.soft} data-testid="findings-waiting">{t('findings.note.waiting', { count: waiting.length })}</p>}
        <p>{t('findings.limits')}</p>
        <div className="flex justify-end">
          <button type="button" onClick={print} disabled={!list} className="rounded px-2 py-1 bg-chrome-surface text-chrome-text hover:bg-chrome-hover disabled:opacity-40">{t('findings.print')}</button>
        </div>
      </div>
    </aside>
  )
}
