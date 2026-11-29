import { useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../store/useProjectStore'
import type { Translate } from '../services/contactText'
import { modelIndex } from './designRefs'
import { designReport, staticsVersion, subscribeStatics, type CheckResult, type DesignReport, type NotOkKind } from './designChecks'
import type { DesignWords } from './designText'
import type { EntryStatus } from './designModel'
import { useDesignStore } from './useDesignStore'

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
export const notOkTone = (k: NotOkKind): string => (k === 'contradictory' ? 'text-red-400' : 'text-amber-400')

export function NotOkMarks({ kinds, t }: { kinds: readonly NotOkKind[]; t: Translate }) {
  if (!kinds.length) return null
  return (
    <span className="inline-flex gap-1 shrink-0" data-testid="design-not-ok">
      {kinds.map((k) => (
        <span key={k} className={`font-mono ${notOkTone(k)}`} title={t(`design.notOk.${k}`)} aria-label={t(`design.notOk.${k}`)}>{NOT_OK_SIGN[k]}</span>
      ))}
    </span>
  )
}

const STATUS_TONE: Record<EntryStatus, string> = {
  proposed: 'border-sky-400/50 text-sky-300',
  decided: 'border-amber-400/50 text-amber-300',
  inModel: 'border-white/25 text-white/70',
  superseded: 'border-white/10 text-white/35 line-through'
}

export function StatusChip({ status, t }: { status: EntryStatus; t: Translate }) {
  return (
    <span className={`shrink-0 rounded border px-1 text-[9px] leading-[14px] ${STATUS_TONE[status]}`} data-testid="design-status" data-status={status}>
      {t(`design.status.${status}`)}
    </span>
  )
}

export const RESULT_SIGN: Record<CheckResult, string> = { met: '✓', notMet: '✕', unknown: '?' }
export const resultTone = (r: CheckResult): string => (r === 'notMet' ? 'text-red-400' : r === 'unknown' ? 'text-amber-400' : 'text-white/70')
