import { useTranslation } from 'react-i18next'
import { KNOWN_KINDS, knownClass } from '../../utils/stateColors'

/**
 * The key of how a value is known (decision 0218), for a view that shows values with their status: measured or
 * decided in the text's own colour, estimated in the colour of "with care", open in the colour of "not known". One
 * line, the same words and colours wherever it stands.
 */
export function KnownKey({ className = '' }: { className?: string }) {
  const { t } = useTranslation()
  return (
    <p className={`text-[10px] text-chrome-muted ${className}`} data-testid="known-key">
      {t('known.key')}{' '}
      {KNOWN_KINDS.map((k, i) => (
        <span key={k}>
          {i > 0 ? ' · ' : ''}
          <span className={knownClass(k) || 'text-chrome-text'} data-known={k}>{t(`known.${k}`)}</span>
        </span>
      ))}
    </p>
  )
}
