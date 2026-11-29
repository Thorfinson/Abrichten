import { useTranslation } from 'react-i18next'
import { STATE_CLASSES } from '../../utils/stateColors'
import { useProjectStore } from '../../store/useProjectStore'
import { useRoomWords } from '../../hooks/useRoomWords'
import type { Board, BoardCutout } from '../../types/furniture'
import { CommitInput } from '../ui/CommitInput'
import { cleanName } from '../../utils/validateProject'
import { roomReport } from '../../utils/roomChecks'
import { cutoutCheckText } from '../../utils/roomText'

const FIELD = 'flex-1 min-w-0 text-[10px] bg-white/8 border border-white/15 text-white rounded px-1 py-0.5 outline-none'
const SELECT = 'min-w-0 max-w-[50%] text-[10px] bg-white/8 border border-white/15 text-white rounded px-0.5 py-0.5 outline-none'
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
  const check = report.purposes.find((c) => c.boardId === board.id && c.n === n)
  const missing = cutout.roomElementId && !elements.some((e) => e.id === cutout.roomElementId) ? cutout.roomElementId : null
  const without = (key: 'purpose' | 'roomElementId'): BoardCutout => { const next = { ...cutout }; delete next[key]; return next }

  return (
    <div className="pl-4 mt-0.5" data-testid="cutout-purpose">
      <div className="flex items-center gap-1">
        <span className="text-white/40 shrink-0">{t('room.purpose.label')}</span>
        <CommitInput
          key={`${cutout.id}-p-${cutout.purpose ?? ''}`}
          type="text"
          value={cutout.purpose ?? ''}
          placeholder={t('room.purpose.placeholder')}
          aria-label={t('room.purpose.label')}
          // one line, as the file check keeps it; empty: no purpose
          onCommit={(text) => { const p = cleanName(text, ''); onChange(p ? { ...cutout, purpose: p } : without('purpose')) }}
          className={FIELD}
        />
        {(elements.length > 0 || missing) && (
          <select
            aria-label={t('room.purpose.element')}
            title={t('room.purpose.element')}
            value={cutout.roomElementId ?? ''}
            onChange={(e) => onChange(e.target.value ? { ...cutout, roomElementId: e.target.value } : without('roomElementId'))}
            className={SELECT}
          >
            <option className={OPTION} value="">{t('room.purpose.noElement')}</option>
            {elements.map((e) => <option key={e.id} className={OPTION} value={e.id}>{e.name} · {t(`room.kind.${e.kind}`)}</option>)}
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
