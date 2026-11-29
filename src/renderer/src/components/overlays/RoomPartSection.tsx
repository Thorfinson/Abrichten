import { useTranslation } from 'react-i18next'
import { STATE_CLASSES } from '../../utils/stateColors'
import { useProjectStore } from '../../store/useProjectStore'
import { useRoomWords } from '../../hooks/useRoomWords'
import type { Board } from '../../types/furniture'
import { isCutoutProblem, roomReport, roomReportOf, wallGaps } from '../../utils/roomChecks'
import { cutoutCheckText, roomFindingText, wallGapText } from '../../utils/roomText'

/**
 * The room for the selected part, in the properties card (spec 07): its gap to each wall surface it stands in
 * front of — measured from the finished surface (decision 0040), nearest first, with the wall's tolerance, an
 * unknown gap as unknown — what it hits in the room, and the answer for its cutouts that name a purpose.
 * Shown only when the project has a room or the part a cutout with a purpose.
 */
export function RoomPartSection({ board }: { board: Board }) {
  const { t } = useTranslation()
  const project = useProjectStore((s) => s.project)
  const report = useProjectStore((s) => roomReport(s.project))
  const words = useRoomWords()
  const mine = roomReportOf(report, board.id)
  if (!project.room && mine.purposes.length === 0) return null
  const gaps = wallGaps(project, board)
  const tone = (state: string): string => (state === 'conflict' ? STATE_CLASSES.critical.soft : state === 'clear' ? 'text-white/70' : state === 'tolerance' ? STATE_CLASSES.warning.soft : STATE_CLASSES.unknown.soft)
  return (
    <div className="px-3 py-1" data-testid="room-part-section">
      <div className="text-[9px] font-bold text-white/30 uppercase tracking-widest mb-1">{project.room ? t('room.gap.title') : t('room.label')}</div>
      {project.room && gaps.length === 0 && <div className="text-[10px] text-white/40">{t('room.gap.none')}</div>}
      {gaps.map((g) => (
        <div key={g.elementId} className={`text-[10px] ${tone(g.state)}`} data-testid="room-gap" data-state={g.state} data-element={g.elementId}>
          {wallGapText(g, words)}
        </div>
      ))}
      {mine.findings.map((f) => (
        <div key={`${f.kind}-${f.elementId}`} className={`text-[10px] mt-0.5 ${tone(f.state)}`} data-testid="room-part-finding" data-state={f.state}>
          {roomFindingText(f, words)}
        </div>
      ))}
      {mine.purposes.map((c) => (
        <div key={c.n} className={`text-[10px] mt-0.5 ${c.state === 'tolerance' ? STATE_CLASSES.warning.soft : isCutoutProblem(c) ? STATE_CLASSES.critical.soft : c.state === 'clear' ? 'text-white/70' : STATE_CLASSES.unknown.soft}`} data-testid="room-part-cutout" data-state={c.state}>
          {cutoutCheckText(c, words)}
        </div>
      ))}
    </div>
  )
}
