import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog, Button, FIELD_CLASS, segmentClass } from '../components/ui/Dialog'
import { useDesignLocked } from '../hooks/useDesignLocked'
import { DESIGN_FILTERS, filterEntries, type EntryReport } from './designChecks'
import { checkText, linkTitle, linkValueText, problemText, reasonText, resultText, type DesignWords } from './designText'
import { ENTRY_STATUSES, type EntryStatus } from './designModel'
import { NotOkMarks, StatusChip, notOkTone, resultTone, RESULT_SIGN, useDesignReport, useDesignWords } from './designUi'
import { applyInWindow, notWritable } from './designSync'
import { useDesignStore } from './useDesignStore'

/**
 * The entries panel (spec 06 item 4, spec 09): every entry with its status, statement, wording and date, the
 * variants considered and rejected, where it comes from, what it points at in the model — values read live —
 * its relations, the result of its criterion per part, and why it is not OK yet. Filters: open (decided, not in
 * the model), to check, pointing at a missing id, not OK, proposed. Superseded entries come last, marked, and
 * are never used. A person can mark an entry as checked against the model and set its status; everything else
 * is written through the headless path (scripts/edit-design.mjs). Read only in the assembly workspace, for a
 * file with problems and for one of a newer build.
 */
export function DesignPanel() {
  const show = useDesignStore((s) => s.showPanel)
  return show ? <DesignDialog /> : null
}

function DesignDialog() {
  const { t } = useTranslation()
  const s = useDesignStore()
  const report = useDesignReport()
  const words = useDesignWords()
  useDesignLocked()   // read only in the assembly workspace: re-render when it changes
  const close = (): void => s.setShowPanel(false)
  const why = notWritable()
  const list = report ? filterEntries(report, s.filter) : []
  const counts = report ? Object.fromEntries(DESIGN_FILTERS.map((f) => [f, filterEntries(report, f).length])) : {}
  const focusRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => { focusRef.current?.scrollIntoView({ block: 'nearest' }) }, [s.focus])
  const heading = 'text-[11px] font-semibold uppercase tracking-wide text-chrome-muted mt-3 mb-1'

  return (
    // Esc closes the panel: the app's key handler closes only the modals of the UI store
    <div onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close() } }}>
      <Dialog
        title={t('design.panel.title')}
        titleId="design-panel-title"
        onClose={close}
        className="w-[760px]"
        headerExtra={s.name ? <span className="text-xs text-chrome-muted truncate" data-testid="design-file">{t('design.panel.file', { name: s.name })}</span> : undefined}
        footer={<>
          <span className="mr-auto text-xs text-chrome-muted">{t('design.panel.count', { count: report?.entries.length ?? 0 })}</span>
          <Button onClick={close}>{t('ui.close')}</Button>
        </>}
      >
        <p className="text-xs text-chrome-muted" data-testid="design-limits">{t('design.panel.limits')}</p>
        {why && s.status === 'loaded' && <p className="mt-1 text-xs text-amber-400" data-testid="design-read-only">{t('design.panel.readOnly', { why })}</p>}
        {s.status === 'unavailable' && <p className="mt-2 text-xs text-amber-400" data-testid="design-unavailable">{t('design.panel.unavailable', { name: s.name ?? '', reason: s.reason ?? '' })}</p>}
        {s.status === 'invalid' && (
          <div className="mt-2 text-xs text-amber-400" data-testid="design-problems">
            <p>{t('design.panel.problems', { name: s.name ?? '' })}</p>
            <ul className="mt-1 list-disc pl-5">
              {s.problems.map((p, i) => <li key={i} data-testid="design-problem">{problemText(p, words.t)}</li>)}
            </ul>
          </div>
        )}
        {s.unknown.length > 0 && <p className="mt-1 text-xs text-chrome-muted" data-testid="design-unknown">{t('design.panel.unknown', { fields: s.unknown.join(', ') })}</p>}
        {report?.otherProject && <p className="mt-1 text-xs text-amber-400" data-testid="design-other-project">{t('design.panel.otherProject', { id: report.otherProject })}</p>}

        {report && (
          <div className="mt-3 flex flex-wrap gap-1" role="group" aria-label={t('design.panel.title')}>
            {DESIGN_FILTERS.map((f) => (
              <button key={f} type="button" aria-pressed={s.filter === f} title={t(`design.filterTitle.${f}`)}
                onClick={() => s.setFilter(f)} className={segmentClass(s.filter === f)} data-testid="design-filter" data-filter={f}>
                {t(`design.filter.${f}`)} <span className="font-mono text-chrome-muted">{counts[f]}</span>
              </button>
            ))}
          </div>
        )}
        {report && list.length === 0 && <p className="mt-3 text-xs text-chrome-muted">{t('design.panel.none')}</p>}
        <div className="mt-2">
          {list.map((r) => (
            <div key={r.entry.id} ref={r.entry.id === s.focus ? focusRef : undefined}>
              <EntryCard r={r} words={words} writable={!why} focused={r.entry.id === s.focus} onFocus={(id) => s.setShowPanel(true, id)} />
            </div>
          ))}
        </div>

        {(s.design?.bundles ?? []).length > 0 && (
          <>
            <div className={heading}>{t('design.panel.bundles')}</div>
            {s.design!.bundles!.map((b) => (
              <div key={b.id} className="text-xs" data-testid="design-bundle" data-id={b.id} data-released={b.released ? 'true' : 'false'}>
                <span className="font-mono text-chrome-muted">{b.id}</span> {b.title} · {b.entries.join(', ')} ·{' '}
                <span className={b.released ? '' : 'text-amber-400'}>{b.released ? t('design.panel.bundleReleased', { at: b.released.at ?? '—' }) : t('design.panel.bundleOpen')}</span>
              </div>
            ))}
          </>
        )}
      </Dialog>
    </div>
  )
}

function EntryCard({ r, words, writable, focused, onFocus }: { r: EntryReport; words: DesignWords; writable: boolean; focused: boolean; onFocus: (id: string) => void }) {
  const t = words.t
  const e = r.entry
  const p = e.provenance
  const muted = r.superseded ? 'opacity-50' : ''
  return (
    <div className={`mb-2 rounded border px-2 py-1.5 text-xs ${focused ? 'border-action' : 'border-chrome-border'} ${muted}`}
      data-testid="design-entry" data-id={e.id} data-status={e.status} data-not-ok={r.notOk.join(' ')}
      data-open={r.open ? 'true' : 'false'} data-to-check={r.toCheck ? 'true' : 'false'} data-missing={r.missing ? 'true' : 'false'}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span className="font-mono text-chrome-muted">{e.id}</span>
        <span className="text-chrome-muted">{t(`design.kind.${e.kind}`)}</span>
        <span className="font-semibold flex-1 min-w-[12rem] break-words">{e.statement}</span>
        <StatusChip status={e.status} t={t} />
        <NotOkMarks kinds={r.notOk} t={t} />
      </div>
      {r.superseded && (
        <div className="text-chrome-muted" data-testid="design-superseded">
          {t('design.panel.superseded')} · {r.supersededBy.length ? t('design.panel.supersededBy', { ids: r.supersededBy.join(', ') }) : t('design.panel.supersededByNone')}
        </div>
      )}
      {e.wording && <div className="mt-0.5 italic text-chrome-secondary whitespace-pre-wrap" data-testid="design-wording">{t('design.panel.wording')}: {e.wording}</div>}
      <div className="mt-0.5 flex flex-wrap gap-x-3 text-chrome-muted">
        {e.date && <span>{t('design.panel.date', { date: e.date })}</span>}
        {e.known && <span className={e.known === 'assumed' || e.known === 'open' ? 'text-amber-400' : ''}>{t('design.panel.known', { known: t(`design.known.${e.known}`) })}</span>}
        {p && (
          <span data-testid="design-provenance">
            {t('design.panel.provenance')}:{' '}
            {[p.sourceKind ? t(`design.sourceKind.${p.sourceKind}`) : '', p.source ? t('design.panel.source', { source: p.source }) : '',
              p.by ? t('design.panel.by', { by: p.by }) : '', p.agent ? `(${t(`design.agent.${p.agent}`)})` : '', p.at ? t('design.panel.at', { at: p.at }) : '',
              p.version ?? ''].filter(Boolean).join(' ')}
          </span>
        )}
        {!r.superseded && <span>{e.checked ? t('design.panel.checked', { at: e.checked.at ?? '—' }) : r.links.length ? t('design.panel.neverChecked') : ''}</span>}
        {(e.groups ?? []).length > 0 && <span data-testid="design-groups">{t('design.panel.groups')}: {e.groups!.map((g) => t(`design.group.${g}`)).join(', ')}</span>}
      </div>

      {r.links.length > 0 && (
        <div className="mt-1">
          <span className="text-chrome-muted">{t('design.panel.points')}: </span>
          {r.links.map((l, i) => {
            const value = linkValueText(l.link, words)
            const tone = !l.found.exists ? 'text-amber-400' : l.changed.length ? 'text-amber-400' : ''
            return (
              <span key={i} className={`mr-2 ${tone}`} data-testid="design-link" data-kind={l.link.kind} data-id={l.link.id} data-exists={l.found.exists ? 'true' : 'false'}>
                {linkTitle(l.link, words)}{value ? ` · ${value}` : ''}{i < r.links.length - 1 ? ';' : ''}
              </span>
            )
          })}
        </div>
      )}
      {(e.relations ?? []).length > 0 && (
        <div className="mt-0.5">
          <span className="text-chrome-muted">{t('design.panel.relations')}: </span>
          {e.relations!.map((rel, i) => (
            <button key={i} type="button" onClick={() => onFocus(rel.to)} className="mr-2 underline decoration-dotted hover:text-chrome-text" data-testid="design-relation" data-kind={rel.kind} data-to={rel.to}>
              {t(`design.relation.${rel.kind}`)} {rel.to}
            </button>
          ))}
        </div>
      )}
      {e.check && (
        <div className="mt-0.5" data-testid="design-check">
          <span className="text-chrome-muted">{t('design.check.label')}: </span>{checkText(e.check, words)}
          {!r.superseded && r.results.map((p, i) => (
            <span key={i} className={`ml-2 ${resultTone(p.result)}`} data-testid="design-result" data-result={p.result} data-part={p.partId}>
              {RESULT_SIGN[p.result]} {resultText(p, words)}
            </span>
          ))}
        </div>
      )}
      {(e.variants ?? []).length > 0 && (
        <div className="mt-0.5">
          <span className="text-chrome-muted">{t('design.panel.variants')}: </span>
          {e.variants!.map((v, i) => (
            <span key={i} className="mr-2" data-testid="design-variant" data-rejected={v.rejected ? 'true' : 'false'}>
              {v.text} ({t(v.rejected ? 'design.panel.rejected' : 'design.panel.considered')}{v.reason ? `; ${t('design.panel.reason', { reason: v.reason })}` : ''})
            </span>
          ))}
        </div>
      )}
      {r.reasons.length > 0 && (
        <ul className="mt-1 space-y-0.5" data-testid="design-reasons">
          {r.reasons.map((x, i) => (
            <li key={i} className={notOkTone(x.kind)} data-testid="design-reason" data-kind={x.kind} data-code={x.code}>
              {t(`design.notOk.${x.kind}`)}: {reasonText(x, words)}
            </li>
          ))}
        </ul>
      )}
      {(e.history ?? []).length > 0 && (
        <div className="mt-0.5 text-chrome-muted">
          {t('design.panel.history')}:{' '}
          {e.history!.map((h) => [t(`design.status.${h.status}`), h.at, h.by, h.agent ? `(${t(`design.agent.${h.agent}`)})` : '', h.reason ? `– ${h.reason}` : ''].filter(Boolean).join(' ')).join(' → ')}
        </div>
      )}
      {writable && !r.superseded && (
        <div className="mt-1.5 flex items-center gap-2">
          <Button size="sm" onClick={() => { void applyInWindow('confirm', [e.id]) }} title={t('design.action.confirmTitle')} data-testid="design-confirm">
            {t('design.action.confirm')}
          </Button>
          <label className="flex items-center gap-1 text-chrome-muted">
            {t('design.action.status')}
            <select
              value={e.status}
              onChange={(ev) => { void applyInWindow('setStatus', [e.id, ev.target.value as EntryStatus]) }}
              className={FIELD_CLASS}
              data-testid="design-set-status"
            >
              {ENTRY_STATUSES.filter((x) => x !== 'superseded').map((x) => <option key={x} value={x}>{t(`design.status.${x}`)}</option>)}
            </select>
          </label>
        </div>
      )}
    </div>
  )
}
