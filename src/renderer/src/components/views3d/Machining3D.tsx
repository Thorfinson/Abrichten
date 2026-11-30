import { memo } from 'react'
import { CANVAS } from '../canvasTheme'
import { Line } from '@react-three/drei'
import { useProjectStore } from '../../store/useProjectStore'
import type { Board } from '../../types/furniture'
import { boardFace } from '../../utils/boardFace'
import { isBuilt, jointMachiningOf, partMachining } from '../../utils/machining'

/** How far a mark stands out of the face it is on (mm), so it is seen and not fought over with the face. */
const LIFT = 0.4
const GROOVE_COLOR = '#3b1e0a'
const EDGE_COLOR = CANVAS.accent
const MITER_COLOR = '#ea580c'

/**
 * The machining of a part in 3D (spec 08), drawn inside the part's mesh, in its own frame: grooves and rebates
 * as dark inlays where they take material away, chamfers and rounds as a strip along their edge, miters as their
 * cut line on the two faces it shows on. From the same list as the cut list and the DXF (utils/machining
 * partMachining, jointMachiningOf). The part's outer box stays as it is: what collides and what is sawn does not
 * change.
 */
export const Machining3D = memo(function Machining3D({ board }: { board: Board }) {
  const assemblies = useProjectStore((s) => s.project.assemblies)
  const joints = jointMachiningOf(assemblies)
  const steps = partMachining(board, joints).filter(isBuilt)
  const miters = joints.miters.get(board.id) ?? []
  if (steps.length === 0 && miters.length === 0) return null
  const f = boardFace(board)
  const size = { u: f.u, v: f.v, t: f.thickness }
  // the part's frame (u, v on the face, t through it) in the mesh's own axes, centred like the box
  const local = (p: { u: number; v: number; t: number }): [number, number, number] => {
    const at = { width: 0, height: 0, depth: 0 }
    at[f.uAxis] = p.u - f.u / 2
    at[f.vAxis] = p.v - f.v / 2
    at[f.thicknessAxis] = p.t - f.thickness / 2
    return [at.width, at.height, at.depth]
  }
  const lift = (a0: number, a1: number, len: number): [number, number] => [a0 <= 1e-6 ? a0 - LIFT : a0, a1 >= len - 1e-6 ? a1 + LIFT : a1]
  return (
    <group>
      {steps.map((st) => {
        const [u0, u1] = lift(st.u0, st.u1, size.u), [v0, v1] = lift(st.v0, st.v1, size.v), [t0, t1] = lift(st.t0, st.t1, size.t)
        const a = local({ u: u0, v: v0, t: t0 }), b = local({ u: u1, v: v1, t: t1 })
        const centre = a.map((c, i) => (c + b[i]) / 2) as [number, number, number]
        const dims = a.map((c, i) => Math.max(0.2, Math.abs(b[i] - c))) as [number, number, number]
        const edge = st.step.kind === 'chamfer' || st.step.kind === 'round'
        return (
          <mesh key={`${st.n}-${st.step.id}`} position={centre} raycast={() => null} renderOrder={1} name={`machining-${st.step.kind}`}>
            <boxGeometry args={dims} />
            <meshStandardMaterial color={edge ? EDGE_COLOR : GROOVE_COLOR} transparent opacity={edge ? 0.55 : 0.8} depthWrite={false}
              polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
          </mesh>
        )
      })}
      {miters.map((m) => {
        const L = size[m.lengthAxis], C = size[m.crossAxis]
        const common = (['u', 'v', 't'] as const).find((k) => k !== m.lengthAxis && k !== m.crossAxis)!
        const pos = (p: number): number => (m.atMax ? p : L - p)
        const out = m.outsideAtMax ? C : 0, inn = m.outsideAtMax ? 0 : C
        const point = (along: number, across: number, w: number): [number, number, number] => {
          const p = { u: 0, v: 0, t: 0 }
          p[m.lengthAxis] = along; p[m.crossAxis] = across; p[common] = w
          return local(p)
        }
        return [-LIFT, size[common] + LIFT].map((w, i) => (
          <Line key={`${m.jointId}-${i}`} points={[point(pos(m.longPoint), out, w), point(pos(m.shortPoint), inn, w)]} color={MITER_COLOR} lineWidth={2} raycast={() => null} />
        ))
      })}
    </group>
  )
})
