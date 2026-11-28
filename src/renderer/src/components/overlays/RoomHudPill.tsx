import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { useRoomWords } from '../../hooks/useRoomWords'
import { isCutoutProblem, isCutoutUnknown, roomCounts, roomReport } from '../../utils/roomChecks'
import { cutoutCheckText, roomFindingText } from '../../utils/roomText'

/**
 * The room's light in the HUD (spec 07), next to the collision light: it switches the room on and off in the
 * views (its own switch; the room is checked either way), turns red and counts what the check finds against
 * the room, and shows in amber how many checks are unknown because a value is open — never green for those.
 * Its tooltip lists them with both names; the list button opens the room list. Only shown when the project
 * has a room.
 */
export function RoomHudPill() {
  const { t } = useTranslation()
  const room = useProjectStore((s) => s.project.room)
  const report = useProjectStore((s) => roomReport(s.project))
  const showRoom = useUIStore((s) => s.showRoom)
  const toggleRoom = useUIStore((s) => s.toggleRoom)
  const setShowRoomPanel = useUIStore((s) => s.setShowRoomPanel)
  const words = useRoomWords()
  if (!room) return null

  const { problems, unknown } = roomCounts(report)
  const lines = [
    ...report.findings.filter((f) => f.state !== 'unknown').map((f) => roomFindingText(f, words)),
    ...report.purposes.filter(isCutoutProblem).map((c) => cutoutCheckText(c, words)),
    ...report.findings.filter((f) => f.state === 'unknown').map((f) => roomFindingText(f, words)),
    ...report.purposes.filter(isCutoutUnknown).map((c) => cutoutCheckText(c, words))
  ]
  const head = [
    problems ? t('room.problems', { count: problems }) : t('room.none'),
    ...(unknown ? [t('room.unknown', { count: unknown })] : [])
  ]
  const warn = problems > 0
  return (
    <span className="flex items-center">
      <button
        role="switch"
        aria-checked={showRoom}
        onClick={toggleRoom}
        title={[t('room.switchTitle'), ...head, ...lines].join('\n')}
        data-testid="hud-room"
        data-warn={warn ? 'true' : undefined}
        data-unknown={unknown ? String(unknown) : undefined}
        className={`h-5 flex items-center gap-1 px-1.5 rounded-l text-[10px] font-semibold uppercase tracking-wide cursor-pointer transition-colors ${
          warn
            ? showRoom ? 'bg-danger-dim text-danger hover:bg-danger-dim/60' : 'text-danger hover:bg-danger-dim/60'
            : showRoom ? 'bg-success-dim text-success-text hover:bg-success/40' : 'text-chrome-muted hover:text-chrome-text hover:bg-chrome-surface'
        }`}
      >
        <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${warn ? 'bg-danger' : showRoom ? 'bg-success' : 'border border-chrome-hint'}`} />
        {t('room.label')}
        {problems ? <span className="font-mono tabular-nums" data-testid="hud-room-count">{problems}</span> : null}
        {unknown ? <span className="font-mono tabular-nums text-amber-400" data-testid="hud-room-unknown">?{unknown}</span> : null}
      </button>
      <button
        onClick={() => setShowRoomPanel(true)}
        title={t('room.listTitle')}
        aria-label={t('room.list')}
        data-testid="hud-room-list"
        className="h-5 px-1 rounded-r text-[10px] text-chrome-muted hover:text-chrome-text hover:bg-chrome-surface"
      >≡</button>
    </span>
  )
}
