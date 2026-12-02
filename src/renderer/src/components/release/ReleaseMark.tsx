import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { releaseMarkOf, type ReleaseMark as Mark } from '../../utils/releaseText'
import { STATE_CLASSES } from '../../utils/stateColors'
import { useTexts } from '../../hooks/useTexts'

/**
 * The release state of the workshop outputs in the window's words (utils/releaseText releaseMarkOf), for the
 * screen and for what the panel prints or exports: one reading, so the screen and the paper say the same. A part is
 * named in the window's language; while the release holds, what changed in the project file's translations since and
 * how many no person read stand beside it (decision 0428). `lang`: in the words and the texts of an output's language
 * instead (components/manufacturing/outputWords, spec 13); the state is the same.
 */
export function useReleaseMark(active = true, lang?: 'de' | 'en'): Mark {
  const { t: windowT, i18n } = useTranslation()
  // in an output's language where one is given (the outputs' language, spec 13): the mark a print or a CSV carries
  const t = useMemo(() => (lang ? i18n.getFixedT(lang) : windowT), [lang, i18n, windowT])
  const language = lang ?? i18n.language
  // a panel that is closed reads nothing (a drag changes the project at every step)
  const project = useProjectStore((s) => (active ? s.project : null))
  const tx = useTexts(lang)
  return useMemo(() => (project ? releaseMarkOf(project, (k, p) => t(k, p ?? {}), language, { tx }) : CLOSED), [project, t, language, tx])
}

/** What a closed panel holds: never shown, never printed */
const CLOSED: Mark = { state: 'draft', title: '', changes: [], line: '' }

// the state colour of a draft (utils/stateColors, decision 0181); released stays calm
const DRAFT_LOOK = `${STATE_CLASSES.draft.border} ${STATE_CLASSES.draft.bg} ${STATE_CLASSES.draft.soft}`
const LOOK: Record<Mark['state'], string> = {
  draft: DRAFT_LOOK,
  void: DRAFT_LOOK,
  released: 'border-chrome-border bg-chrome-deep/60 text-chrome-secondary'
}
/** The look of a release state: tinted in the draft colour until released (the mark, and the release gate's banner) */
export const releaseLook = (state: Mark['state']): string => LOOK[state]

/**
 * The mark on top of every workshop output (cut list, nesting, drilling list, shop drawings, order list; the DXF
 * is exported from two of them): "Entwurf – nicht freigegeben" until the outputs are released, and when a release
 * no longer holds, what changed since. Loud only when not released. Its button opens the release gate.
 */
export function ReleaseMark({ mark: given, className = '' }: { mark?: Mark; className?: string }) {
  const { t } = useTranslation()
  const own = useReleaseMark(!given)
  const mark = given ?? own
  const open = useUIStore((s) => s.setShowReleasePanel)
  return (
    <div data-testid="release-mark" data-state={mark.state} className={`flex shrink-0 items-start gap-3 border-b px-4 py-1.5 text-xs ${LOOK[mark.state]} ${className}`}>
      <div className="min-w-0 flex-1">
        <span className={mark.state === 'released' ? '' : 'font-semibold'}>{mark.title}</span>
        {mark.changes.length > 0 && (
          <div className="mt-0.5 text-[11px]" data-testid="release-changes">
            {t('release.changedSince', { list: mark.changes.join('; ') })}
          </div>
        )}
        {/* what changed in the translations since a release that holds (decision 0428): beside it, never voiding it */}
        {(mark.texts?.length ?? 0) > 0 && (
          <div className="mt-0.5 text-[11px]" data-testid="release-texts">
            {t('texts.release.line', { list: mark.texts!.join('; ') })}
          </div>
        )}
      </div>
      <button type="button" onClick={() => open(true)} data-testid="release-open"
        className="shrink-0 rounded px-2 py-0.5 text-[11px] font-medium underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-action outline-none">
        {mark.state === 'released' ? t('release.manage') : t('release.toGate')}
      </button>
    </div>
  )
}
