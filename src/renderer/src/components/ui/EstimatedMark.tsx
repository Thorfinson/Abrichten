import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useDesignLocked } from '../../hooks/useDesignLocked'
import { useTexts } from '../../hooks/useTexts'
import type { Board, CustomHardwareItem } from '../../types/furniture'
import type { EstimatedKind } from '../../utils/estimatedValues'
import { knownClass } from '../../utils/stateColors'
import { plainShown } from '../../utils/textMarks'

/** Where each kind of estimated value keeps its basis, and the path of its source among its owner's texts (spec 13) */
const BASIS = {
  weight: { kind: 'board', source: 'weightBasis.source' },
  hardware: { kind: 'hardware', source: 'basis.source' }
} as const

/**
 * The mark of a value that is estimated (decision 0364): the assistant filled it in from a source and no person has
 * confirmed it. Said where the value is entered, in the colour the one key gives "estimated" (decision 0218), with
 * its source and the one thing only a person does: confirm it. Confirming takes the mark off and keeps the source
 * line. Nothing is shown for a value a person entered or confirmed. The source is a citation, said as it was read; in
 * the other language its translation stands beside it, with its tag where it has none (spec 13).
 */
export function EstimatedMark(props: ({ kind: 'weight'; owner: Board } | { kind: 'hardware'; owner: CustomHardwareItem }) & { testId: string }) {
  const { kind, owner, testId } = props
  const { t } = useTranslation()
  const tx = useTexts()
  const locked = useDesignLocked()
  const at = BASIS[kind]
  const basis = kind === 'weight' ? props.owner.weightBasis : props.owner.basis
  if (basis?.status !== 'estimated') return null
  const source = plainShown(tx.shown(at.kind, owner, at.source))
  return (
    <div className={`text-meta ${knownClass('estimated')}`} data-testid={testId} data-known="estimated">
      <span>{source ? t(`estimated.${kind}`, { source }) : t(`estimated.${kind}NoSource`)}</span>{' '}
      {/* design-lock-ok: the button is off where the design is read only, and the store refuses the change there */}
      <button type="button" disabled={locked} className="rounded border border-white/15 px-1.5 py-0.5 text-white/80 enabled:hover:text-white disabled:opacity-50" data-testid={`${testId}-confirm`}
        title={t('estimated.confirmTitle')} onClick={() => useProjectStore.getState().confirmEstimated(kind satisfies Exclude<EstimatedKind, 'installation'>, owner.id)}>{t('estimated.confirm')}</button>
    </div>
  )
}
