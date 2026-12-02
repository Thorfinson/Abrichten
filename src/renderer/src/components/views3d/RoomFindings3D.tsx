import { useEffect, useMemo } from 'react'
import { STATE_COLORS } from '../../utils/stateColors'
import * as THREE from 'three'
import { Html } from '@react-three/drei'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { usePartLabels } from '../../hooks/usePartLabels'
import type { AABB3D } from '../../utils/collision'
import { roomReport, type RoomFinding } from '../../utils/roomChecks'
import { elementName, zoneName } from '../../utils/roomText'
import { useTexts } from '../../hooks/useTexts'
import { formatValue } from '../../utils/units'
import { CANVAS, HTML_Z_RANGE, sceneLabelStyle } from '../canvasTheme'

/** Within the tolerance only: the warning, not the critical red (utils/stateColors, decision 0181) */
const TOLERANCE_COLOR = STATE_COLORS.warning.screen
const noRaycast = (): void => {}

function FindingBox({ box, color, label }: { box: AABB3D; color: string; label: string }) {
  const sx = box.maxX - box.minX, sy = box.maxY - box.minY, sz = box.maxZ - box.minZ
  const geometry = useMemo(() => new THREE.BoxGeometry(Math.max(sx, 0.5), Math.max(sy, 0.5), Math.max(sz, 0.5)), [sx, sy, sz])
  const edges = useMemo(() => new THREE.EdgesGeometry(geometry), [geometry])
  useEffect(() => () => { geometry.dispose(); edges.dispose() }, [geometry, edges])
  return (
    <group position={[(box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2, (box.minZ + box.maxZ) / 2]}>
      <mesh geometry={geometry} raycast={noRaycast}>
        <meshBasicMaterial color={color} transparent opacity={0.35} depthWrite={false} />
      </mesh>
      <lineSegments geometry={edges} raycast={noRaycast}>
        <lineBasicMaterial color={color} />
      </lineSegments>
      <Html position={[0, sy / 2 + 10, 0]} center style={{ pointerEvents: 'none' }} zIndexRange={HTML_Z_RANGE}>
        <span data-testid="room-finding-label" style={{ ...sceneLabelStyle(color, 11), fontWeight: 'bold', whiteSpace: 'nowrap' }}>{label}</span>
      </Html>
    </group>
  )
}

/**
 * Where a part reaches into a room element or into the zone in front of one (utils/roomChecks): a red box,
 * amber when only within the element's tolerance, labelled with the part and the element. Drawn while the
 * room is shown; found whether it is shown or not (the HUD counts them). An unknown answer has no place to
 * draw: the HUD and the room list name it.
 */
export function RoomFindings3D() {
  const { t, i18n } = useTranslation()
  const report = useProjectStore((s) => roomReport(s.project))
  const room = useProjectStore((s) => s.project.room)
  const unit = useProjectStore((s) => s.project.displayUnit)
  const showRoom = useUIStore((s) => s.showRoom)
  const labels = usePartLabels()
  // the room's names in the window's language, with their tag where they stand in the other (spec 13)
  const tx = useTexts()
  if (!showRoom) return null
  const drawn = report.findings.filter((f): f is RoomFinding & { box: AABB3D } => f.state !== 'unknown' && !!f.box)
  return (
    <>
      {drawn.map((f) => (
        <FindingBox
          key={`${f.kind}-${f.boardId}-${f.elementId}-${f.zone ?? ''}`}
          box={f.box}
          color={f.state === 'conflict' ? STATE_COLORS.critical.screen : TOLERANCE_COLOR}
          label={t('layout.hud.collisionPair', {
            a: labels.get(f.boardId) ?? '?',
            b: f.kind === 'keepFree'
              ? `${t('room.panel.keepFree')} ${elementName(room, f.elementId, tx)}${f.zone === undefined ? '' : ` · ${zoneName(f, { t: (k, o) => t(k, o ?? {}), room, tx })}`}`
              : elementName(room, f.elementId, tx),
            depth: f.state === 'conflict' ? formatValue(f.depth ?? 0, unit, i18n.language) : `${formatValue(f.gap ?? 0, unit, i18n.language)} (${t('room.gap.near')})`
          })}
        />
      ))}
    </>
  )
}
