import { useTranslation } from 'react-i18next'
import { PART_ORIGINS, type Board, type PartOrigin } from '../../types/furniture'
import { useProjectStore } from '../../store/useProjectStore'

const OPTION_DARK = 'bg-gray-800 text-white'

/**
 * Where the selected part comes from (decision 0135): stock on hand, bought material, cut by the supplier, made to
 * measure after a site survey, bought ready. The order list groups by it; without one the part is made from bought
 * material by its material's stock form, as before.
 */
// design-lock-ok: shown only inside FloatingPropertiesCard, which the assembly workspace leaves out
export function PartOriginField({ assemblyId, board }: { assemblyId: string; board: Board }) {
  const { t } = useTranslation()
  const updateBoard = useProjectStore((s) => s.updateBoard)
  return (
    <div data-testid="part-origin">
      <div className="text-meta text-chrome-hint mt-2 mb-1">{t('origin.label')}</div>
      <select
        value={board.origin ?? ''}
        onChange={(e) => updateBoard(assemblyId, board.id, { origin: (e.target.value || undefined) as PartOrigin | undefined })}
        className="w-full text-meta bg-white/8 border border-white/15 text-white rounded px-1.5 py-1 outline-none"
        aria-label={t('origin.label')}
        title={t('origin.hint')}
      >
        <option value="" className={OPTION_DARK}>{t('origin.auto')}</option>
        {PART_ORIGINS.map((o) => <option key={o} value={o} className={OPTION_DARK}>{t(`origin.${o}`)}</option>)}
      </select>
    </div>
  )
}
