import { useMemo } from 'react'
import { STATE_COLORS } from '../../utils/stateColors'
import { Html, Line } from '@react-three/drei'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { useViewHidden } from '../../hooks/useViewHidden'
import { wallGaps, type WallGap } from '../../utils/roomChecks'
import { formatValue } from '../../utils/units'
import { HTML_Z_RANGE, sceneLabelStyle } from '../canvasTheme'
import { ROOM_COLORS } from './RoomGeometry3D'

/** Lines drawn over the boards, as dimension lines are */
const ON_TOP = 10
// a gap within the tolerance is a warning, one past it critical (utils/stateColors, decision 0181)
const NEAR_COLOR = STATE_COLORS.warning.screen
const CONFLICT_COLOR = STATE_COLORS.critical.screen

function GapLine({ gap, label }: { gap: WallGap & { from: NonNullable<WallGap['from']>; to: NonNullable<WallGap['to']> }; label: string }) {
  const { from, to } = gap
  const points = useMemo(() => [[from.x, from.y, from.z], [to.x, to.y, to.z]] as [number, number, number][], [from.x, from.y, from.z, to.x, to.y, to.z])
  const color = gap.state === 'conflict' ? CONFLICT_COLOR : gap.state === 'tolerance' ? NEAR_COLOR : ROOM_COLORS.wall
  return (
    <group>
      <Line points={points} color={color} lineWidth={1} dashed dashSize={6} gapSize={4} transparent depthTest={false} renderOrder={ON_TOP} />
      <Html position={[(from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2]} center style={{ pointerEvents: 'none' }} zIndexRange={HTML_Z_RANGE}>
        <span data-testid="room-gap-label" data-element={gap.elementId} style={sceneLabelStyle(color, 10)}>{label}</span>
      </Html>
    </group>
  )
}

/**
 * For the one selected part, the gap to each wall surface it stands in front of (utils/roomChecks wallGaps):
 * a dashed line from its face to the finished surface with the gap, and the wall's tolerance. Drawn while the
 * room is shown, in the design workspace; the properties card lists the same gaps, the unknown ones too.
 */
export function RoomGap3D() {
  const { i18n } = useTranslation()
  const project = useProjectStore((s) => s.project)
  const showRoom = useUIStore((s) => s.showRoom)
  const selected = useUIStore((s) => s.selectedBoardIds)
  const workspace = useUIStore((s) => s.workspace)
  const hidden = useViewHidden()
  if (!showRoom || !project.room || workspace !== 'design' || selected.length !== 1 || hidden.has(selected[0])) return null
  const board = project.assemblies.flatMap((a) => a.boards).find((b) => b.id === selected[0])
  if (!board) return null
  const mm = (n: number): string => formatValue(n, project.displayUnit, i18n.language)
  const drawn = wallGaps(project, board).filter((g): g is WallGap & { gap: number; from: NonNullable<WallGap['from']>; to: NonNullable<WallGap['to']> } =>
    g.gap !== null && !!g.from && !!g.to)
  return (
    <>
      {drawn.map((g) => (
        <GapLine key={g.elementId} gap={g} label={g.tolerance > 0 ? `${mm(g.gap)} ± ${mm(g.tolerance)}` : mm(g.gap)} />
      ))}
    </>
  )
}
