import { useTranslation } from 'react-i18next'
import { LIGHT_COUNT, LIGHT_SEP, LIGHT_UNIT, NEUTRAL_COUNT, UNKNOWN_COUNT } from './hudLight'

/**
 * The counts of a light in the HUD, worded (decision 0284): what it counts, with its unit where the label does not
 * say it ("Statik 12 Teile"), and apart, in the unknown colour, what it cannot decide ("· 96 offen") — never a bare
 * "?96". A neutral count (the joints) stays in the light's grey. Nothing is shown for a count of 0.
 * `testId`: the light's; the count is `<testId>-count`, the open ones `<testId>-unknown`.
 */
export function LightCounts({ count = 0, unknown = 0, unit, neutral, testId }: {
  count?: number
  unknown?: number
  /** The word after the count, for that count ("Teile") */
  unit?: (count: number) => string
  /** A count that is no alarm */
  neutral?: boolean
  testId?: string
}) {
  const { t } = useTranslation()
  return (
    <>
      {count ? <span className={neutral ? NEUTRAL_COUNT : LIGHT_COUNT} data-testid={testId && `${testId}-count`}>{count}</span> : null}
      {count && unit ? <span className={LIGHT_UNIT}>{unit(count)}</span> : null}
      {count && unknown ? <span aria-hidden="true" className={LIGHT_SEP}>·</span> : null}
      {unknown ? <span className={UNKNOWN_COUNT} data-testid={testId && `${testId}-unknown`}>{t('layout.hud.open', { count: unknown })}</span> : null}
    </>
  )
}
