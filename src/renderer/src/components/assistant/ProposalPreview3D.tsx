import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { Board } from '../../types/furniture'
import { useProjectStore } from '../../store/useProjectStore'
import { shownProposal, useProposals, type PartChange } from '../../assistant/proposals'
import { PROPOSAL_COLOR, PROPOSAL_DASH, PROPOSAL_GHOST_OPACITY } from '../../assistant/previewTheme'

/*
 * The assistant's proposal in the 3D view, before it counts (spec 11 part 3, decision 0343): the parts it would add,
 * move and remove, drawn over the model as it is — which the proposal has not changed. The three are told apart by
 * their form, in the assistant's own hue (assistant/previewTheme):
 *   - what would be there (a new part, a part's new place or size): a solid outline with a see-through body;
 *   - where a part was: a dashed outline, joined to its new place by a line;
 *   - what would go: a dashed outline with a cross through it.
 * A part that would change without moving (its material, its role) keeps its place and gets the solid outline alone.
 * Nothing here takes a pointer event, and nothing is drawn for a proposal made for another state of the model, for a
 * proposal of entries, or for a part of an assembly that does not count (the views do not show those).
 * The objects are named, so a test finds them: proposal:<added|now|was|removed|kept>:<part id>.
 */

const noRaycast = (): void => {}
const centre = (b: Board): [number, number, number] => [b.position.x + b.width / 2, b.position.y + b.height / 2, b.position.z + b.depth / 2]
const turn = (b: Board): [number, number, number] => [((b.rotation?.x ?? 0) * Math.PI) / 180, ((b.rotation?.y ?? 0) * Math.PI) / 180, ((b.rotation?.z ?? 0) * Math.PI) / 180]

/** The outline of a part as a box, placed and turned as the part is (views3d/Board3D): solid, or dashed; with a cross */
function Outline({ board, name, dashed = false, cross = false }: { board: Board; name: string; dashed?: boolean; cross?: boolean }) {
  const { width, height, depth } = board
  const lines = useMemo(() => {
    const box = new THREE.BoxGeometry(width, height, depth)
    const edges = new THREE.EdgesGeometry(box)
    box.dispose()
    let geometry: THREE.BufferGeometry = edges
    if (cross) {
      const [x, y, z] = [width / 2, height / 2, depth / 2]
      const points = [...(edges.getAttribute('position').array as ArrayLike<number> as number[]), -x, -y, -z, x, y, z, -x, y, z, x, -y, -z]
      geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
      edges.dispose()
    }
    const material = dashed
      ? new THREE.LineDashedMaterial({ color: PROPOSAL_COLOR, ...PROPOSAL_DASH, depthTest: false, depthWrite: false, transparent: true })
      : new THREE.LineBasicMaterial({ color: PROPOSAL_COLOR, depthTest: false, depthWrite: false, transparent: true })
    const object = new THREE.LineSegments(geometry, material)
    if (dashed) object.computeLineDistances()
    object.renderOrder = 997
    object.raycast = noRaycast
    return object
  }, [width, height, depth, dashed, cross])
  useEffect(() => () => { lines.geometry.dispose(); (lines.material as THREE.Material).dispose() }, [lines])
  return <primitive object={lines} name={name} position={centre(board)} rotation={turn(board)} />
}

/** The see-through body of a part that is not in the model yet */
function Body({ board }: { board: Board }) {
  return (
    <mesh position={centre(board)} rotation={turn(board)} raycast={noRaycast} renderOrder={996}>
      <boxGeometry args={[board.width, board.height, board.depth]} />
      <meshBasicMaterial color={PROPOSAL_COLOR} transparent opacity={PROPOSAL_GHOST_OPACITY} depthWrite={false} />
    </mesh>
  )
}

/** The line from where a part was to where it would be */
function Way({ from, to }: { from: Board; to: Board }) {
  const line = useMemo(() => {
    const geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...centre(from)), new THREE.Vector3(...centre(to))])
    const object = new THREE.Line(geometry, new THREE.LineDashedMaterial({ color: PROPOSAL_COLOR, ...PROPOSAL_DASH, depthTest: false, depthWrite: false, transparent: true }))
    object.computeLineDistances()
    object.renderOrder = 997
    object.raycast = noRaycast
    return object
  }, [from, to])
  useEffect(() => () => { line.geometry.dispose(); (line.material as THREE.Material).dispose() }, [line])
  return <primitive object={line} />
}

function Part({ change }: { change: PartChange }) {
  const { what, id, before, after } = change
  if (what === 'added' && after) return <><Body board={after} /><Outline board={after} name={`proposal:added:${id}`} /></>
  if (what === 'removed' && before) return <Outline board={before} name={`proposal:removed:${id}`} dashed cross />
  if (what === 'changed' && before && after) {
    if (!change.moved) return <Outline board={after} name={`proposal:kept:${id}`} />
    return (
      <>
        <Outline board={before} name={`proposal:was:${id}`} dashed />
        <Way from={before} to={after} />
        <Body board={after} />
        <Outline board={after} name={`proposal:now:${id}`} />
      </>
    )
  }
  return null
}

export function ProposalPreview3D() {
  const proposal = useProposals(shownProposal)
  const project = useProjectStore((s) => s.project)
  // only for the model the proposal was made for: against another one it would show places that are no longer true
  if (!proposal || proposal.kind !== 'design' || project !== proposal.basis) return null
  return (
    <group name="proposal-preview" userData={{ proposal: proposal.id }}>
      {proposal.parts.filter((c) => c.counts).map((c) => <Part key={`${c.what}:${c.id}`} change={c} />)}
    </group>
  )
}
