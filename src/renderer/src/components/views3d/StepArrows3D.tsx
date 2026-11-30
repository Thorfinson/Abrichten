import { useMemo } from 'react'
import * as THREE from 'three'
import { CANVAS } from '../canvasTheme'
import { STATE_COLORS } from '../../utils/stateColors'
import type { StepArrow } from '../../utils/stepWays'

/*
 * The arrows of the step view (decision 0350): the way each part of the shown step comes in, from outside to the part,
 * as the printed step picture draws it (utils/insertionArrows, decision 0212). Every arrow is made of the same two
 * shapes, made once for the whole app and only placed and scaled per arrow: a step change builds no geometry.
 */

/** A shaft and a head of size one along +y, standing on the origin: placed and scaled per arrow */
const SHAFT = new THREE.CylinderGeometry(1, 1, 1, 12).translate(0, 0.5, 0)
const HEAD = new THREE.ConeGeometry(1, 1, 20).translate(0, 0.5, 0)
/** Drawn over the model, after everything else of it: an arrow is a sign on the picture, not a body in it */
const paint = (color: string): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ color, depthTest: false, depthWrite: false, transparent: true })
/** The arrow itself, light; behind it the same shape a little larger in the canvas' own colour, so it reads on a
 *  light part as on the dark ground; a way that is not known in the unknown state's colour (decision 0181) */
const INK = paint(CANVAS.stepArrow)
const HALO = paint(CANVAS.background)
const NOT_KNOWN = paint(STATE_COLORS.unknown.screen)
const ORDER_HALO = 1000
const ORDER_INK = 1001
/** Not to be picked: no ray hits an arrow */
const NO_RAY = (): void => {}
const UP = new THREE.Vector3(0, 1, 0)

/** The shares of an arrow's length: its head's length and half width, its shaft's half width, the halo round them */
const HEAD_LENGTH = 0.3
const HEAD_RADIUS = 0.11
const SHAFT_RADIUS = 0.028
const HALO_WIDTH = 0.014
/** A way that is not known: its shaft in this many dashes with gaps of their own length */
const DASHES = 4

function Arrow({ arrow }: { arrow: StepArrow }) {
  const { turn, length } = useMemo(() => {
    const along = new THREE.Vector3(arrow.to[0] - arrow.from[0], arrow.to[1] - arrow.from[1], arrow.to[2] - arrow.from[2])
    const length = along.length()
    return { turn: new THREE.Quaternion().setFromUnitVectors(UP, along.normalize()), length }
  }, [arrow])
  if (!(length > 0)) return null
  const head = length * HEAD_LENGTH
  const shaft = length - head
  const halo = length * HALO_WIDTH
  const dashes = arrow.known ? 1 : DASHES
  const dash = shaft / (2 * dashes - 1)
  const ink = arrow.known ? INK : NOT_KNOWN
  return (
    <group name="step-arrow" position={arrow.from} quaternion={turn} userData={{ ids: arrow.ids, way: arrow.way, known: arrow.known, from: arrow.from, to: arrow.to }}>
      {Array.from({ length: dashes }, (_, i) => (
        <group key={i} position={[0, 2 * i * dash, 0]}>
          <mesh geometry={SHAFT} material={HALO} position={[0, -halo, 0]} scale={[length * SHAFT_RADIUS + halo, dash + 2 * halo, length * SHAFT_RADIUS + halo]} renderOrder={ORDER_HALO} raycast={NO_RAY} />
          <mesh geometry={SHAFT} material={ink} scale={[length * SHAFT_RADIUS, dash, length * SHAFT_RADIUS]} renderOrder={ORDER_INK} raycast={NO_RAY} />
        </group>
      ))}
      <mesh geometry={HEAD} material={HALO} position={[0, shaft - halo, 0]} scale={[length * HEAD_RADIUS + 2 * halo, head + 4 * halo, length * HEAD_RADIUS + 2 * halo]} renderOrder={ORDER_HALO} raycast={NO_RAY} />
      <mesh geometry={HEAD} material={ink} position={[0, shaft, 0]} scale={[length * HEAD_RADIUS, head, length * HEAD_RADIUS]} renderOrder={ORDER_INK} raycast={NO_RAY} />
    </group>
  )
}

/** The arrows of the shown step; a way that may be blocked is dashed and in the unknown state's colour, never as free */
export function StepArrows3D({ arrows }: { arrows: readonly StepArrow[] }) {
  return <>{arrows.map((a) => <Arrow key={`${a.known ? 'free' : 'open'}:${a.way}:${a.ids[0]}`} arrow={a} />)}</>
}
