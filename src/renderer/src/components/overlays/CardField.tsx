import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { CardFieldId } from '../../utils/cardFields'

/** Whether the properties card shows a field now (utils/cardFields, decision 0251) */
export type ShowField = (id: CardFieldId) => boolean

/** One field of the properties card, by its id on the list of utils/cardFields: drawn when the card shows it */
export function CardField({ id, show, className, children }: { id: CardFieldId; show: ShowField; className?: string; children: ReactNode }) {
  if (!show(id)) return null
  return <div data-card-field={id} className={className}>{children}</div>
}

/** The fold of a section: "+ N more fields" opens the fields that wait at their default, "− only fields that are set"
 *  folds them again — one choice for every section, remembered with the sections */
export function MoreFields({ count, open, onToggle }: { count: number; open: boolean; onToggle: () => void }) {
  const { t } = useTranslation()
  if (count === 0) return null
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      title={open ? t('func.fewerFieldsTitle') : t('func.moreFieldsTitle')}
      data-testid={open ? 'card-fewer' : 'card-more'}
      data-count={count}
      className="mt-1.5 text-meta text-chrome-hint hover:text-white/80 rounded outline-none focus-visible:ring-1 focus-visible:ring-action"
    >
      {open ? t('func.fewerFields') : t('func.moreFields', { count })}
    </button>
  )
}
