import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useDesignLocked } from '../../hooks/useDesignLocked'
import type { ValueBasis } from '../../types/furniture'
import type { EstimatedKind } from '../../utils/estimatedValues'
import { knownClass } from '../../utils/stateColors'

/**
 * The mark of a value that is estimated (decision 0364): the assistant filled it in from a source and no person has
 * confirmed it. Said where the value is entered, in the colour the one key gives "estimated" (decision 0218), with
 * its source and the one thing only a person does: confirm it. Confirming takes the mark off and keeps the source
 * line. Nothing is shown for a value a person entered or confirmed.
 */
export function EstimatedMark({ kind, id, basis, testId }: { kind: Exclude<EstimatedKind, 'installation'>; id: string; basis: ValueBasis | undefined; testId: string }) {
  const { t } = useTranslation()
  const locked = useDesignLocked()
  if (basis?.status !== 'estimated') return null
  return (
    <div className={`text-meta ${knownClass('estimated')}`} data-testid={testId} data-known="estimated">
      <span>{basis.source ? t(`estimated.${kind}`, { source: basis.source }) : t(`estimated.${kind}NoSource`)}</span>{' '}
      {/* design-lock-ok: the button is off where the design is read only, and the store refuses the change there */}
      <button type="button" disabled={locked} className="rounded border border-white/15 px-1.5 py-0.5 text-white/80 enabled:hover:text-white disabled:opacity-50" data-testid={`${testId}-confirm`}
        title={t('estimated.confirmTitle')} onClick={() => useProjectStore.getState().confirmEstimated(kind, id)}>{t('estimated.confirm')}</button>
    </div>
  )
}
