import { useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../store/useProjectStore'
import type { Translate } from '../services/contactText'
import { modelIndex } from './designRefs'
import { designReport, NOT_OK_KINDS, staticsVersion, subscribeStatics, type CheckResult, type DesignReport, type NotOkKind } from './designChecks'
import type { DesignWords } from './designText'
import type { EntryStatus } from './designModel'
import { useDesignStore } from './useDesignStore'
import { STATE_CLASSES, type UiState } from '../utils/stateColors'

/*
 * Small pieces the card section, the entries panel and the HUD light share: the report of the entries against
 * the model now, the words for it, and the marks for status, the four kinds of "not OK yet" and a result.
 */

/** The report of the loaded entries against the model now and the findings the window has now (designChecks.ts), or
 *  null without entries */
export function useDesignReport(): DesignReport | null {
  const design = useDesignStore((s) => s.design)
  const findings = useDesignStore((s) => s.findings)
  const project = useProjectStore((s) => s.project)
  // made again once a run of the statics an entry reads arrives (designChecks StaticsSource, decision 0260)
  useSyncExternalStore(subscribeStatics, staticsVersion)
  return design ? designReport(design, project, findings) : null
}

export function useDesignWords(): DesignWords {
  const { t, i18n } = useTranslation()
  const project = useProjectStore((s) => s.project)
  const findings = useDesignStore((s) => s.findings)
  return { t: t as unknown as Translate, lang: i18n.language === 'en' ? 'en' : 'de', unit: project.displayUnit, index: modelIndex(project, findings) }
}

/** The sign of each kind of "not OK yet"; the word is in the title and in the panel */
export const NOT_OK_SIGN: Record<NotOkKind, string> = { unchecked: '?', uncertain: '~', outdated: '⟳', contradictory: '✕' }

/**
 * The state each kind of "not OK yet" is shown in (decision 0181, 0274): never checked against the model is "not
 * checked", unsure is "not known", outdated (something it rests on changed) is "to look at", a contradiction is critical.
 */
export const NOT_OK_STATE: Record<NotOkKind, UiState> = { unchecked: 'notChecked', uncertain: 'unknown', outdated: 'warning', contradictory: 'critical' }
export const notOkTone = (k: NotOkKind): string => STATE_CLASSES[NOT_OK_STATE[k]].soft
/** The worst kind an entry is not OK for (contradictory first), or null */
export const worstNotOk = (kinds: readonly NotOkKind[]): NotOkKind | null =>
  [...NOT_OK_KINDS].reverse().find((k) => kinds.includes(k)) ?? null

export function NotOkMarks({ kinds, t }: { kinds: readonly NotOkKind[]; t: Translate }) {
  if (!kinds.length) return null
  return (
    <span className="inline-flex shrink-0 items-center gap-1" data-testid="design-not-ok">
      {kinds.map((k) => k === 'contradictory'
        // a contradiction is not a small sign among others: said, on the critical tint
        ? <span key={k} className={`rounded border px-1 text-[11px] font-semibold ${STATE_CLASSES.critical.border} ${STATE_CLASSES.critical.bg} ${notOkTone(k)}`} title={t(`design.notOk.${k}`)} data-kind={k}>
            {NOT_OK_SIGN[k]} {t(`design.notOk.${k}`)}
          </span>
        : <span key={k} className={`font-mono ${notOkTone(k)}`} title={t(`design.notOk.${k}`)} aria-label={t(`design.notOk.${k}`)} data-kind={k}>{NOT_OK_SIGN[k]}</span>)}
    </span>
  )
}

/** The status of an entry is where it stands in deciding, not a check's result: calm, no state colour (decision 0274) */
const STATUS_TONE: Record<EntryStatus, string> = {
  proposed: 'border-dashed border-chrome-divider text-chrome-secondary',
  decided: 'border-chrome-divider text-chrome-text',
  inModel: 'border-chrome-border text-chrome-muted',
  superseded: 'border-chrome-border text-chrome-hint line-through'
}

export function StatusChip({ status, t }: { status: EntryStatus; t: Translate }) {
  return (
    <span className={`shrink-0 rounded border px-1 text-[11px] leading-4 ${STATUS_TONE[status]}`} title={t('design.panel.statusTitle')} data-testid="design-status" data-status={status}>
      {t(`design.status.${status}`)}
    </span>
  )
}

export const RESULT_SIGN: Record<CheckResult, string> = { met: '✓', notMet: '✕', unknown: '?' }
/** A criterion's result: not met is critical, not known is unknown, met is the ok grey (no proof, never green) */
export const resultTone = (r: CheckResult): string => STATE_CLASSES[r === 'notMet' ? 'critical' : r === 'unknown' ? 'unknown' : 'ok'].soft
