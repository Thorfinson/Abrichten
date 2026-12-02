import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { useTexts } from '../../hooks/useTexts'
import { keyDimensionChecks, keyDimName, type KeyDimCheck } from '../../utils/keyDims'
import { keyDimCounts, keyDimShortText, nextKeyDimsShown } from '../../utils/keyDimView'
import { lightClass, lightDot } from './hudLight'
import { LightCounts } from './LightCounts'

/**
 * The key dimensions' light in the HUD (decision 0250): a click steps through what the views draw — only those not
 * within their limits (the default), all, none — and the light counts, whatever it shows, those out of their limits
 * (red) and, in violet "N offen", those not checked (decision 0284); its tooltip names the setting and lists them, with those to mark.
 * In the assembly workspace the views keep their own rule: those checked at the shown step. Only with key dimensions.
 */
export function KeyDimsHudPill() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const assemblies = useProjectStore((s) => s.project.assemblies)
  const keyDimensions = useProjectStore((s) => s.project.keyDimensions)
  const shown = useUIStore((s) => s.keyDimsShown)
  const setShown = useUIStore((s) => s.setKeyDimsShown)
  const workspace = useUIStore((s) => s.workspace)
  const checks = useMemo(() => keyDimensionChecks({ assemblies, keyDimensions }), [assemblies, keyDimensions])
  // a stated key dimension's name in the window's language (spec 13)
  const tx = useTexts()
  if (checks.length === 0) return null

  const { out, unknown, mark } = keyDimCounts(checks)
  const line = (c: KeyDimCheck): string => `${keyDimShortText(c, lang)} ${keyDimName(c, tx)}`
  const next = nextKeyDimsShown(shown)
  const title = [
    `${t('keyDims.view.label')}: ${t(`keyDims.view.${shown}`)}`,
    ...(workspace === 'assembly' ? [t('keyDims.view.assembly')] : [t('keyDims.view.selected')]),
    out.length ? t('keyDims.view.out', { count: out.length }) : t('keyDims.view.noneOut'),
    ...out.map(line),
    ...(unknown.length ? [t('keyDims.view.unknown', { count: unknown.length }), ...unknown.map(line)] : []),
    ...(mark.length ? [t('keyDims.view.mark', { count: mark.length }), ...mark.map(line)] : []),
    t('keyDims.view.click', { next: t(`keyDims.view.${next}`) })
  ].join('\n')
  const warn = out.length > 0
  const on = shown !== 'none'
  return (
    <button
      type="button"
      onClick={() => setShown(next)}
      // named by what it does and what it shows now; its counts and their list are its description (the title)
      aria-label={`${t('keyDims.view.label')}: ${t(`keyDims.view.${shown}`)}`}
      title={title}
      data-testid="hud-key-dims"
      data-shown={shown}
      data-warn={warn ? 'true' : undefined}
      data-unknown={unknown.length ? String(unknown.length) : undefined}
      className={`rounded ${lightClass(warn ? 'critical' : null, on)}`}
    >
      <span aria-hidden="true" className={lightDot(warn ? 'critical' : null, on)} />
      {t('keyDims.view.short')}
      {shown === 'all' ? <span className="font-normal normal-case opacity-80" data-testid="hud-key-dims-all">{t('keyDims.view.allShort')}</span> : null}
      <LightCounts count={out.length} unknown={unknown.length} testId="hud-key-dims" />
    </button>
  )
}
