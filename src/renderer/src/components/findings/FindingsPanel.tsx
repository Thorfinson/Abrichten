import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useUIStore } from '../../store/useUIStore'
import { useProjectStore } from '../../store/useProjectStore'
import { usePartLabels } from '../../hooks/usePartLabels'
import { partTitle } from '../../utils/partLabel'
import { printHtml } from '../../utils/printHtml'
import {
  ATTENTION, FINDING_KINDS, SEVERITIES, SEVERITY_STATE, filterFindings, findingCounts,
  type Finding, type FindingKind, type Severity
} from '../../utils/findings'
import { findingsHtml } from '../../utils/findingsDocument'
import { releaseMarkOf } from '../../utils/releaseText'
import { STATE_CLASSES } from '../../utils/stateColors'
import { FIELD_CLASS, CHECK_CLASS, segmentClass } from '../ui/Dialog'
import { useFindings } from './useFindings'
import { openFindingDetail, showFindingPart } from './findingJump'

type SeverityChoice = 'attention' | 'all' | Severity

/**
 * The one list of findings (decision 0180), docked beside the model: every check's findings with their severity, their
 * parts, a short reason and the step they belong to, worst first. Calm by default: only what needs attention (info,
 * such as the draft mark, under "All"). Filters by check and severity, and to the selected part. A click on a finding
 * shows its part in every view (the list stays open); "Open" goes to the view of its check. ↑/↓ go from finding to
 * finding, Enter opens, Esc closes. The views of the checks stay as they are.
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
  const [kind, setKind] = useState<FindingKind | 'all'>('all')
  const [onlyPart, setOnlyPart] = useState(false)
  const [current, setCurrent] = useState<string | null>(null)
  // opened for a part (from its card): only its findings, all severities
  useEffect(() => { if (show && presetPart) { setOnlyPart(true); setSeverity('all') } }, [show, presetPart])

  const partId = onlyPart ? (presetPart ?? selected[0] ?? null) : null
  const all = list?.findings ?? []
  const counts = useMemo(() => findingCounts(all), [all])
  const shown = useMemo(() => filterFindings(all, {
    kinds: kind === 'all' ? undefined : [kind],
    severities: severity === 'attention' ? ATTENTION : severity === 'all' ? undefined : [severity],
    partId
  }), [all, kind, severity, partId])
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
    printHtml(findingsHtml(project, list, shown, { t: tr, lang, release: releaseMarkOf(project, tr, lang) }))
  }
  const attention = ATTENTION.reduce((n, s) => n + counts[s], 0)
  const chip = (c: SeverityChoice, label: string, n: number, state?: Severity) => (
    <button key={c} type="button" onClick={() => setSeverity(c)} aria-pressed={severity === c} data-testid={`findings-severity-${c}`}
      className={`${segmentClass(severity === c)} px-1.5! py-0.5! text-[10px]! ${state ? STATE_CLASSES[SEVERITY_STATE[state]].soft : ''}`}>
      {label} <span className="font-mono tabular-nums">{n}</span>
    </button>
  )

  return (
    <aside
      role="complementary"
      aria-label={t('findings.title')}
      data-testid="findings-panel"
      className="w-96 shrink-0 min-h-0 border-l border-chrome-border bg-chrome-bg text-chrome-text flex flex-col"
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        const tag = (e.target as HTMLElement).tagName
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setShow(false); return }
        if (tag === 'SELECT' || tag === 'INPUT') return
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); step(e.key === 'ArrowDown' ? 1 : -1) }
        if (e.key === 'Enter' && at >= 0) { e.preventDefault(); e.stopPropagation(); openFindingDetail(shown[at]) }
      }}
    >
      <div className="flex items-center gap-1.5 h-9 px-3 border-b border-chrome-border shrink-0">
        <h2 className="text-xs font-semibold flex-1">{t('findings.title')}</h2>
        <span className="text-[10px] text-chrome-muted tabular-nums" data-testid="findings-shown">{t('findings.shownOf', { shown: shown.length, total: all.length })}</span>
        <button type="button" onClick={() => step(-1)} disabled={!shown.length} aria-label={t('findings.prev')} title={t('findings.prev')}
          className="w-6 h-6 rounded text-chrome-secondary hover:bg-chrome-hover disabled:opacity-30">‹</button>
        <button type="button" onClick={() => step(1)} disabled={!shown.length} aria-label={t('findings.next')} title={t('findings.next')}
          className="w-6 h-6 rounded text-chrome-secondary hover:bg-chrome-hover disabled:opacity-30">›</button>
        <button type="button" onClick={() => setShow(false)} aria-label={t('ui.close')} title={t('ui.close')}
          className="w-6 h-6 rounded text-chrome-muted hover:bg-chrome-hover hover:text-chrome-text">×</button>
      </div>

      {/* Filters: severity (calm by default), check, part */}
      <div className="px-3 py-2 border-b border-chrome-border space-y-1.5 shrink-0">
        <div className="flex flex-wrap gap-1" role="group" aria-label={t('findings.severityLabel')}>
          {chip('attention', t('findings.attention'), attention)}
          {chip('all', t('findings.all'), all.length)}
          {SEVERITIES.filter((s) => counts[s] > 0).map((s) => chip(s, t(`findings.severity.${s}`), counts[s], s))}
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

      {/* The findings, worst first */}
      <ol className="flex-1 min-h-0 overflow-y-auto py-1" data-testid="findings-list">
        {!list && <li className="px-3 py-2 text-xs text-chrome-muted">{t('findings.hudPending')}</li>}
        {list && shown.length === 0 && <li className="px-3 py-2 text-xs text-chrome-muted" data-testid="findings-empty">{t('findings.empty')}</li>}
        {shown.map((f) => {
          const c = STATE_CLASSES[SEVERITY_STATE[f.severity]]
          const on = f.key === current
          return (
            <li key={f.key} data-finding-key={f.key} data-testid="finding" data-kind={f.kind} data-severity={f.severity}
              className={`group flex items-start gap-2 px-3 py-1.5 text-[11px] border-l-2 ${on ? `bg-chrome-surface ${c.border}` : 'border-transparent hover:bg-chrome-surface/60'}`}>
              <button type="button" className="flex-1 min-w-0 text-left flex items-start gap-2" onClick={() => go(f)}
                title={f.partIds.length ? t('findings.toPart') : undefined} aria-current={on || undefined}>
                <span aria-hidden="true" className={`mt-1 w-2 h-2 shrink-0 rounded-full ${c.dot}`} />
                <span className="min-w-0">
                  <span className={`block text-[9px] uppercase tracking-wider ${c.soft}`}>
                    {t(`findings.severity.${f.severity}`)} · {t(`findings.kind.${f.kind}`)}{f.step !== undefined ? ` · ${t('findings.step', { n: f.step + 1 })}` : ''}
                  </span>
                  <span className="block text-chrome-secondary break-words">{f.text}</span>
                </span>
              </button>
              <button type="button" onClick={() => openFindingDetail(f)} data-testid="finding-open"
                title={t(`findings.detail.${f.detail.view}`)}
                className="shrink-0 rounded px-1.5 py-0.5 text-[10px] text-chrome-muted hover:bg-chrome-hover hover:text-chrome-text">
                {t('findings.toDetail')}
              </button>
            </li>
          )
        })}
      </ol>

      <div className="px-3 py-2 border-t border-chrome-border space-y-1 shrink-0 text-[10px] text-chrome-hint">
        {list && list.pending.length > 0 && (
          <p className={STATE_CLASSES.unknown.soft} data-testid="findings-pending">{t('findings.pending', { kinds: list.pending.map((k) => t(`findings.kind.${k}`)).join(', ') })}</p>
        )}
        {list && list.absent.length > 0 && <p data-testid="findings-absent">{t('findings.absent', { kinds: list.absent.map((k) => t(`findings.kind.${k}`)).join(', ') })}</p>}
        <p>{t('findings.limits')}</p>
        <div className="flex justify-end">
          <button type="button" onClick={print} disabled={!list} className="rounded px-2 py-1 bg-chrome-surface text-chrome-text hover:bg-chrome-hover disabled:opacity-40">{t('findings.print')}</button>
        </div>
      </div>
    </aside>
  )
}
