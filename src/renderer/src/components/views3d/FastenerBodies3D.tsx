import { useEffect, useMemo, type JSX } from 'react'
import * as THREE from 'three'
import { useProjectStore } from '../../store/useProjectStore'
import { shownStep, useUIStore } from '../../store/useUIStore'
import { boardStepState } from '../../utils/assemblySteps'
import { useViewHidden } from '../../hooks/useViewHidden'
import { bodyState, fastenerBodyCheck } from '../../utils/fastenerBodyCheck'
import type { BodyBox } from '../../utils/drillingBodies'
import { STATE_COLORS } from '../../utils/stateColors'

const METAL = '#9ca3af'
const noRaycast = (): void => {}

/** One box of a body the check found something of: in its state's colour, with its edges drawn, so that it reads on
 *  wood and from far (as a collision's and a room finding's box are marked, components/overlays/CollisionOverlay3D) */
function MarkedBox({ box, color, data }: { box: BodyBox; color: string; data: Record<string, unknown> }) {
  const [sx, sy, sz] = box.size
  const geometry = useMemo(() => new THREE.BoxGeometry(sx, sy, sz), [sx, sy, sz])
  const edges = useMemo(() => new THREE.EdgesGeometry(geometry), [geometry])
  useEffect(() => () => { geometry.dispose(); edges.dispose() }, [geometry, edges])
  return (
    <group position={box.centre}>
      <mesh geometry={geometry} raycast={noRaycast} name="fastener-body" userData={data}>
        <meshStandardMaterial color={color} metalness={0.3} roughness={0.5} />
      </mesh>
      <lineSegments geometry={edges} raycast={noRaycast} renderOrder={2}>
        <lineBasicMaterial color={color} depthTest={false} />
      </lineSegments>
    </group>
  )
}

/**
 * Fasteners with a body (angle brackets, joist hangers, flat connectors; data/fasteners body) as bodies in 3D, where
 * the one rule seats them (utils/fastenerSeat, decision 0376): an angle in the inner corner its joint states or the
 * app chooses, a plate across the seam, at the places along the joint the drilling list gives them — so they follow
 * the parts. A body the check found something of (utils/fastenerBodyCheck, decision 0377) is drawn in the colour of
 * that state, with its edges: the warning's for one that does not fit, passes through a part or lies on another, the
 * colour of "not known" where only that is said. A fastener of a part the step view or the eye hides is not drawn, nor
 * one of a joint the shown step makes: the step's picture brings that one in (components/views3d/StepFixings3D).
 */
export function FastenerBodies3D() {
  const assemblies = useProjectStore((s) => s.project.assemblies)
  const hidden = useViewHidden()
  const current = useUIStore(shownStep)
  const steps = useProjectStore((s) => s.project.assemblySteps)
  const customMaterials = useProjectStore((s) => s.project.customMaterials)
  const materialStock = useProjectStore((s) => s.project.materialStock)
  const check = useMemo(() => fastenerBodyCheck({ assemblies }), [assemblies])
  const out: JSX.Element[] = []
  // made in the shown step: one of its parts goes in now
  const madeNow = (id: string): boolean => current >= 0 && boardStepState({ assemblies, assemblySteps: steps, customMaterials, materialStock }, current, id) === 'current'
  for (const body of check.bodies) {
    if (hidden.has(body.boardA) || hidden.has(body.boardB)) continue
    if (madeNow(body.boardA) || madeNow(body.boardB)) continue
    const state = bodyState(body.problems)
    const data = { jointId: body.jointId, fastenerId: body.fastener.id, state: state ?? 'none', side: body.seat?.taken?.seat.side ?? null }
    body.pieces.flat().forEach((box, i) => {
      const key = `${body.jointId}-${body.fastener.id}-${i}`
      out.push(state
        ? <MarkedBox key={key} box={box} color={STATE_COLORS[state].screen} data={data} />
        : (
          <mesh key={key} position={box.centre} raycast={noRaycast} name="fastener-body" userData={data}>
            <boxGeometry args={box.size} />
            <meshStandardMaterial color={METAL} metalness={0.6} roughness={0.35} />
          </mesh>
        ))
    })
  }
  return <>{out}</>
}
