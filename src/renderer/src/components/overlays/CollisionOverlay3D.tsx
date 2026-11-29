import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { Html } from '@react-three/drei'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { usePartLabels } from '../../hooks/usePartLabels'
import { overlapDepth, projectCollisions, type AABB3D } from '../../utils/collision'
import { formatValue } from '../../utils/units'
import { HTML_Z_RANGE, sceneLabelStyle } from '../canvasTheme'
import { STATE_COLORS } from '../../utils/stateColors'

/** One red overlap box with the two parts and how far they reach into each other. The box geometry
 *  is memoized (and disposed) so the edges aren't rebuilt — and a BoxGeometry leaked — on every render. */
function CollisionBox({ box, label }: { box: AABB3D; label: string }) {
  const sx = box.maxX - box.minX, sy = box.maxY - box.minY, sz = box.maxZ - box.minZ
  const geometry = useMemo(() => new THREE.BoxGeometry(sx, sy, sz), [sx, sy, sz])
  useEffect(() => () => geometry.dispose(), [geometry])

  return (
    <group position={[(box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2, (box.minZ + box.maxZ) / 2]}>
      <mesh geometry={geometry}>
        <meshBasicMaterial
          color={STATE_COLORS.critical.screen}
          transparent
          opacity={0.3}
          depthWrite={false}
        />
      </mesh>
      <lineSegments>
        <edgesGeometry args={[geometry]} />
        <lineBasicMaterial color={STATE_COLORS.critical.screen} />
      </lineSegments>
      <Html position={[0, sy / 2 + 10, 0]} center style={{ pointerEvents: 'none' }} zIndexRange={HTML_Z_RANGE}>
        <span data-testid="collision-label" style={{ ...sceneLabelStyle(STATE_COLORS.critical.soft, 11), fontWeight: 'bold', whiteSpace: 'nowrap' }}>{label}</span>
      </Html>
    </group>
  )
}

/**
 * 3D collision overlay: a red box where two parts overlap, named by their part labels and how far
 * they reach into each other. The collisions themselves are found whether the overlay is on or not
 * (utils/collision projectCollisions), so the light in the HUD can count them; this only draws them,
 * also where one of the parts is hidden by the eye or the step view (it is still there).
 */
export function CollisionOverlay3D() {
  const { t, i18n } = useTranslation()
  const collisions = useProjectStore((s) => projectCollisions(s.project))
  const displayUnit = useProjectStore((s) => s.project.displayUnit)
  const showCollisionOverlay = useUIStore((s) => s.showCollisionOverlay)
  const labels = usePartLabels()

  if (!showCollisionOverlay || collisions.length === 0) return null

  return (
    <>
      {collisions.map(({ boardIdA, boardIdB, overlapAABB }, idx) => (
        <CollisionBox
          key={`collision-${boardIdA}-${boardIdB}-${idx}`}
          box={overlapAABB}
          label={t('layout.hud.collisionPair', {
            a: labels.get(boardIdA) ?? '?', b: labels.get(boardIdB) ?? '?',
            depth: formatValue(overlapDepth(overlapAABB), displayUnit, i18n.language)
          })}
        />
      ))}
    </>
  )
}
