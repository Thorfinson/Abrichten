import { useTranslation } from 'react-i18next'
import { PART_FRONTS, type Assembly, type Board, type PartFront } from '../../types/furniture'
import { useProjectStore } from '../../store/useProjectStore'
import { boardWithFront, partFront } from '../../utils/partFront'
import { useTexts } from '../../hooks/useTexts'
import { plainShown } from '../../utils/textMarks'
import { CardField, type ShowField } from './CardField'
import { FIELD_SM_CLASS } from '../ui/Dialog'

const OPTION_DARK = 'bg-gray-900 text-white'
const SELECT = `${FIELD_SM_CLASS} w-full`

/**
 * Where the selected part's front faces, and its assembly's (decision 0131): the names of its edges and faces, the
 * way its drawing is laid out and the front edge a runner is measured from follow it. The part's own choice, or as
 * its assembly says; the assembly's, or as its parent says (+z at the top).
 */
// design-lock-ok: shown only inside FloatingPropertiesCard, which the assembly workspace leaves out
export function PartFrontFields({ assembly, board, assemblies, show }: { assembly: Assembly; board: Board; assemblies: Assembly[]; show: ShowField }) {
  const { t } = useTranslation()
  const updateBoard = useProjectStore((s) => s.updateBoard)
  const setAssemblyFront = useProjectStore((s) => s.setAssemblyFront)
  // what the part's front is when it states none: its assembly's, up the tree
  const inherited = partFront(boardWithFront(assemblies, { ...board, front: undefined }))
  const name = (f: PartFront): string => t(`front.dir.${f}`)
  // the assembly's name in the window's language, with its tag where it has none there (spec 13)
  const tx = useTexts()
  const assemblyName = plainShown(tx.shown('assembly', assembly, 'name'))
  // each field shows when it is set, the rest wait under "+ N more" (utils/cardFields)
  if (!show('front') && !show('assemblyFront')) return null
  return (
    <div data-testid="part-front">
      <CardField id="front" show={show}>
      <div className="text-meta text-chrome-hint mt-2 mb-1">{t('front.part')}</div>
      <select
        value={board.front ?? ''}
        onChange={(e) => updateBoard(assembly.id, board.id, { front: (e.target.value || undefined) as PartFront | undefined })}
        className={SELECT}
        aria-label={t('front.part')}
        title={t('front.hint')}
      >
        <option value="" className={OPTION_DARK}>{t('front.asAssembly', { dir: name(inherited) })}</option>
        {PART_FRONTS.map((f) => <option key={f} value={f} className={OPTION_DARK}>{name(f)}</option>)}
      </select>
      </CardField>
      <CardField id="assemblyFront" show={show}>
      <div className="text-meta text-chrome-hint mt-2 mb-1">{t('front.assembly', { name: assemblyName })}</div>
      <select
        value={assembly.front ?? ''}
        onChange={(e) => setAssemblyFront(assembly.id, (e.target.value || undefined) as PartFront | undefined)}
        className={SELECT}
        aria-label={t('front.assembly', { name: assemblyName })}
      >
        <option value="" className={OPTION_DARK}>{t('front.asParent')}</option>
        {PART_FRONTS.map((f) => <option key={f} value={f} className={OPTION_DARK}>{name(f)}</option>)}
      </select>
      </CardField>
      <div className="text-meta text-chrome-hint mt-0.5">{t('front.hint')}</div>
    </div>
  )
}
