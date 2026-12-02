import { useTranslation } from 'react-i18next'
import { STATE_CLASSES } from '../../utils/stateColors'
import { useProjectStore } from '../../store/useProjectStore'
import { useRoomWords } from '../../hooks/useRoomWords'
import type { Board, BoardCutout } from '../../types/furniture'
import { TextField } from '../ui/TextField'
import { useTexts } from '../../hooks/useTexts'
import { plainShown } from '../../utils/textMarks'
import { cleanName } from '../../utils/validateProject'
import { roomReport } from '../../utils/roomChecks'
import { cutoutCheckText } from '../../utils/roomText'
import { FIELD_SM_CLASS } from '../ui/Dialog'

const SELECT = `${FIELD_SM_CLASS} min-w-0 max-w-[50%]`
const OPTION = 'bg-gray-800 text-white'

/**
 * What a cutout is for (spec 07), in the cutout editor: its purpose in words ("Steckdose") and the room
 * element it frees, and below it the room check's answer — the element it frees and the parts directly
 * behind it, or what blocks it, or that its element no longer lies behind it. The purpose is printed in the
 * cut list and the DXF. `n`: the cutout's number in the part's list.
 */
export function CutoutPurposeFields({ board, cutout, n, onChange }: { board: Board; cutout: BoardCutout; n: number; onChange: (next: BoardCutout) => void }) {
  const { t } = useTranslation()
  const elements = useProjectStore((s) => s.project.room?.elements) ?? []
  const report = useProjectStore((s) => roomReport(s.project))
  const words = useRoomWords()
  const tx = useTexts()
  const check = report.purposes.find((c) => c.boardId === board.id && c.n === n)
  const missing = cutout.roomElementId && !elements.some((e) => e.id === cutout.roomElementId) ? cutout.roomElementId : null
  const without = (key: 'purpose' | 'roomElementId'): BoardCutout => { const next = { ...cutout }; delete next[key]; return next }

  return (
    <div className="pl-4 mt-0.5" data-testid="cutout-purpose">
      <div className="flex items-start gap-1">
        <span className="text-chrome-hint shrink-0">{t('room.purpose.label')}</span>
        {/* in the window's language, the other behind its chip (spec 13): the purpose is a text of the part */}
        <div className="flex-1 min-w-0">
          <TextField
            key={cutout.id}
            target={{ board: board.id }} owner={board} path={`cutouts[id:${cutout.id}].purpose`} testId="cutout-purpose-field"
            placeholder={t('room.purpose.placeholder')}
            label={t('room.purpose.label')}
            // one line, as the file check keeps it; empty: no purpose
            onPlain={(text) => { const p = cleanName(text, ''); onChange(p ? { ...cutout, purpose: p } : without('purpose')) }}
            className={`${FIELD_SM_CLASS} w-full min-w-0`}
          />
        </div>
        {(elements.length > 0 || missing) && (
          <select
            aria-label={t('room.purpose.element')}
            title={t('room.purpose.element')}
            value={cutout.roomElementId ?? ''}
            onChange={(e) => onChange(e.target.value ? { ...cutout, roomElementId: e.target.value } : without('roomElementId'))}
            className={SELECT}
          >
            <option className={OPTION} value="">{t('room.purpose.noElement')}</option>
            {elements.map((e) => <option key={e.id} className={OPTION} value={e.id}>{plainShown(tx.shown('roomElement', e, 'name'))} · {t(`room.kind.${e.kind}`)}</option>)}
            {missing && <option className={OPTION} value={missing}>{t('room.purpose.gone', { id: missing })}</option>}
          </select>
        )}
      </div>
      {check && (
        <div className={`mt-0.5 ${check.state === 'clear' ? 'text-white/50' : check.state === 'noElement' || check.state === 'unknown' ? STATE_CLASSES.unknown.soft : check.state === 'tolerance' ? STATE_CLASSES.warning.soft : STATE_CLASSES.critical.soft}`}
          data-testid="cutout-purpose-check" data-state={check.state}>
          {cutoutCheckText(check, words)}
        </div>
      )}
    </div>
  )
}
