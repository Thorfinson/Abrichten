import type { JSX } from 'react'
import { useProjectStore } from '../../store/useProjectStore'
import { useViewHidden } from '../../hooks/useViewHidden'
import { countingJoints } from '../../utils/activeParts'
import { fastenerBodies } from '../../utils/drillingBodies'

const METAL = '#9ca3af'

/**
 * Fasteners with a body (angle brackets, joist hangers, flat connectors; data/fasteners body) as bodies in 3D, at
 * the places along their joint where the drilling list puts them (utils/drillings jointDrillings), so they follow
 * the parts. A bracket sits in the inner corner, a plate across the seam. A fastener of a part the step view or
 * the eye hides is not drawn.
 */
export function FastenerBodies3D() {
  const assemblies = useProjectStore((s) => s.project.assemblies)
  const hidden = useViewHidden()
  const boards = new Map(assemblies.flatMap((a) => a.boards).map((b) => [b.id, b]))
  const out: JSX.Element[] = []
  for (const joint of countingJoints(assemblies)) {
    const a = boards.get(joint.boardA), b = boards.get(joint.boardB)
    if (!a || !b || hidden.has(a.id) || hidden.has(b.id)) continue
    fastenerBodies(joint, a, b).forEach((box, i) => out.push(
      <mesh key={`${joint.id}-${i}`} position={box.centre} raycast={() => null} name="fastener-body">
        <boxGeometry args={box.size} />
        <meshStandardMaterial color={METAL} metalness={0.6} roughness={0.35} />
      </mesh>
    ))
  }
  return <>{out}</>
}
