import type { JSX } from 'react'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { useViewHidden } from '../../hooks/useViewHidden'
import { isBuilt, jointMachiningOf, stepWorldBox } from '../../utils/machining'
import { FastenerBodies3D } from '../views3d/FastenerBodies3D'

/**
 * With the joint markers on: the grooves and rebates of dado and rabbet joints, drawn through the parts so they
 * read in a closed carcass. The groove is the one the cut list and the DXF give (utils/machining jointGroove): in
 * the host (boardA) where the let-in part (boardB) reaches in now, as deep as it reaches in. Where it only
 * touches, the depth is not known and nothing is drawn (it used to be a guessed 35 % of the host's thickness), the
 * cut list says so. Always: the bodies of brackets and plates (views3d/FastenerBodies3D).
 */
export function JointGrooves3D() {
  const showJointMarkers = useUIStore((s) => s.showJointMarkers)
  const assemblies = useProjectStore((s) => s.project.assemblies)
  const hidden = useViewHidden()

  const grooves: JSX.Element[] = []
  if (showJointMarkers) {
    const boardMap = new Map(assemblies.flatMap((a) => a.boards).map((b) => [b.id, b]))
    for (const [hostId, steps] of jointMachiningOf(assemblies).grooves) {
      const host = boardMap.get(hostId)
      if (!host || hidden.has(hostId)) continue
      for (const st of steps) {
        // a groove of a part the assembly step view hides is not drawn
        if (!isBuilt(st) || hidden.has(st.source.partnerId ?? '')) continue
        const { centre, size } = stepWorldBox(host, st)
        grooves.push(
          <mesh key={st.step.id} position={centre} renderOrder={1} raycast={() => null} name="joint-groove">
            <boxGeometry args={[size[0] + 0.5, size[1] + 0.5, size[2] + 0.5]} />
            <meshStandardMaterial color="#3b1e0a" transparent opacity={0.65} depthTest={false} />
          </mesh>
        )
      }
    }
  }

  return <>{grooves}<FastenerBodies3D /></>
}
