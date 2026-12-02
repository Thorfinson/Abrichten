import { useTranslation } from 'react-i18next'
import type { Board } from '../types/furniture'
import { partSummary, NOT_OK_KINDS } from './designChecks'
import { checkText, linkValueText, reasonText, resultText } from './designText'
import { NOT_OK_SIGN, NotOkMarks, StatusChip, notOkTone, resultTone, worstNotOk, RESULT_SIGN, useDesignReport, useDesignWords } from './designUi'
import { STATE_CLASSES } from '../utils/stateColors'
import { designShown, useDesignStore } from './useDesignStore'
import { EntryText } from './EntryText'

/**
 * The design entries of the selected part, in the properties card (spec 06 item 3): each entry that concerns it,
 * with its statement and status — a proposed one too, before the model changes — the values it reads, live
 * from the model, the result of its criterion on this part, and why it is not OK yet. Superseded entries are
 * counted apart and never used. A click opens the entry in the entries panel. Shown only when the project has
 * an entries file beside it (decision 0070); without one the card is as before.
 */
export function DesignPartSection({ board }: { board: Board }) {
  const { t } = useTranslation()
  const shown = useDesignStore(designShown)
  const status = useDesignStore((s) => s.status)
  const name = useDesignStore((s) => s.name) ?? ''
  const why = useDesignStore((s) => s.reason) ?? ''
  const setShowPanel = useDesignStore((s) => s.setShowPanel)
  const report = useDesignReport()
  const words = useDesignWords()
  if (!shown) return null
  const summary = report ? partSummary(report, board.id) : null
  const live = summary?.entries ?? []
  return (
    <div className="px-3 py-1" data-testid="design-part-section">
      <div className="flex items-center gap-1 mb-1">
        <span className="section-label text-chrome-hint flex-1">{t('design.part.title')}</span>
        {summary && (
          <span className="flex gap-1 text-meta font-mono" data-testid="design-part-summary">
            {NOT_OK_KINDS.filter((k) => summary.counts[k] > 0).map((k) => (
              <span key={k} className={notOkTone(k)} title={t(`design.notOk.${k}`)} data-kind={k}>{NOT_OK_SIGN[k]}{summary.counts[k]}</span>
            ))}
            {summary.results.notMet > 0 && <span className={resultTone('notMet')} title={t('design.result.notMet')} data-kind="notMet">{RESULT_SIGN.notMet}{summary.results.notMet}</span>}
          </span>
        )}
      </div>
      {status !== 'loaded' && (
        <button type="button" onClick={() => setShowPanel(true)} className={`text-meta text-left hover:underline ${STATE_CLASSES.warning.soft}`} data-testid="design-part-problem">
          {status === 'invalid' ? t('design.panel.problems', { name }) : t('design.panel.unavailable', { name, reason: why })}
        </button>
      )}
      {report && live.length === 0 && <div className="text-meta text-chrome-hint">{t('design.panel.none')}</div>}
      {live.map((r) => {
        const e = r.entry
        const values = r.links.filter((l) => l.link.kind === 'part' && l.link.id === board.id).map((l) => linkValueText(l.link, words)).filter(Boolean)
        const mine = r.results.filter((p) => p.partId === board.id)
        return (
          <button
            key={e.id}
            type="button"
            onClick={() => setShowPanel(true, e.id)}
            className="block w-full text-left rounded px-1 -mx-1 py-0.5 hover:bg-white/10 outline-none focus-visible:ring-1 focus-visible:ring-action"
            data-testid="design-part-entry"
            data-id={e.id}
            data-status={e.status}
            data-not-ok={r.notOk.join(' ')}
          >
            <span className="flex items-start gap-1 text-meta">
              <span className="font-mono text-chrome-hint shrink-0">{e.id}</span>
              {/* in the window's language, with its marks (decision 0423) */}
              <span className="flex-1 min-w-0 text-white/80 break-words" title={t(`design.kind.${e.kind}`)}><EntryText holder={e} path="statement" testId="design-part-statement" /></span>
              <StatusChip status={e.status} t={words.t} />
            </span>
            {values.map((v) => <span key={v} className="block text-meta text-white/50 pl-1" data-testid="design-part-value">{v}</span>)}
            {e.check && mine.map((p) => (
              <span key={p.partId} className={`block text-meta pl-1 ${resultTone(p.result)}`} data-testid="design-part-result" data-result={p.result}>
                {RESULT_SIGN[p.result]} {checkText(e.check!, words)} · {resultText(p, words)}
              </span>
            ))}
            {r.reasons.length > 0 && (
              <span className="flex gap-1 items-start text-meta pl-1">
                <NotOkMarks kinds={r.notOk} t={words.t} />
                <span className={`break-words ${notOkTone(worstNotOk(r.notOk) ?? 'unchecked')}`}>{r.reasons.map((x) => reasonText(x, words)).join(' · ')}</span>
              </span>
            )}
          </button>
        )
      })}
      {summary && summary.superseded.length > 0 && (
        <div className="text-meta text-chrome-hint" data-testid="design-part-superseded">{t('design.part.superseded', { count: summary.superseded.length })}</div>
      )}
      <button type="button" onClick={() => setShowPanel(true)} className="mt-0.5 text-meta text-chrome-hint hover:text-white/80" data-testid="design-part-all">
        {t('design.part.all')} →
      </button>
    </div>
  )
}
