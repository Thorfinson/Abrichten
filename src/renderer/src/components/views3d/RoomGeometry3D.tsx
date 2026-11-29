import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import type { RoomElement, RoomElementKind } from '../../types/furniture'
import type { AABB3D } from '../../utils/collision'
import { elementBox, keepFreeBoxes, knownBox, roomValues } from '../../utils/roomModel'

/**
 * The room (spec 07) in every view, drawn so that it never reads as a part: translucent cool fills with their
 * own edges, where parts are opaque in their material colour. An opening is only its outline; the zone to
 * keep free in front of an element is amber. An element whose values are not all measured (from a photo,
 * estimated …) gets dashed edges. An element whose box is not known (a value open) is not drawn — the room
 * list says so — never drawn at a stand-in size. Nothing here takes a click: the room is not picked,
 * moved or edited in the window (it is written through the headless path of spec 01).
 */
export const ROOM_COLORS: Record<RoomElementKind | 'keepFree', string> = {
  wall: '#94a3b8', floor: '#94a3b8', skirting: '#a5b4fc',
  socket: '#22d3ee', switch: '#22d3ee', valve: '#2dd4bf', pipe: '#2dd4bf', box: '#67e8f9',
  opening: '#38bdf8', keepFree: '#fbbf24'
}
const FILL_OPACITY: Record<RoomElementKind | 'keepFree', number> = {
  wall: 0.12, floor: 0.12, skirting: 0.25, socket: 0.4, switch: 0.4, valve: 0.4, pipe: 0.4, box: 0.35, opening: 0, keepFree: 0.12
}
const noRaycast = (): void => {}

function RoomBox({ box, kind, dashed, name, elementId }: { box: AABB3D; kind: RoomElementKind | 'keepFree'; dashed: boolean; name: string; elementId: string }) {
  const sx = box.maxX - box.minX, sy = box.maxY - box.minY, sz = box.maxZ - box.minZ
  const geometry = useMemo(() => new THREE.BoxGeometry(Math.max(sx, 0.01), Math.max(sy, 0.01), Math.max(sz, 0.01)), [sx, sy, sz])
  const edges = useMemo(() => new THREE.EdgesGeometry(geometry), [geometry])
  useEffect(() => () => { geometry.dispose(); edges.dispose() }, [geometry, edges])
  const color = ROOM_COLORS[kind]
  const opacity = FILL_OPACITY[kind]
  return (
    <group position={[(box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2, (box.minZ + box.maxZ) / 2]} name={name} userData={{ room: elementId, roomKind: kind, dashed }}>
      {opacity > 0 && (
        <mesh geometry={geometry} raycast={noRaycast}>
          <meshBasicMaterial color={color} transparent opacity={opacity} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      )}
      <lineSegments geometry={edges} raycast={noRaycast} ref={(l) => { if (l && dashed) l.computeLineDistances() }}>
        {dashed
          ? <lineDashedMaterial color={color} dashSize={20} gapSize={12} transparent opacity={0.9} />
          : <lineBasicMaterial color={color} transparent opacity={0.9} />}
      </lineSegments>
    </group>
  )
}

/** Not every value of its box is measured: drawn dashed */
const notMeasured = (e: RoomElement): boolean => roomValues(e).some(({ value }) => value.status !== 'measured')

export function RoomGeometry3D() {
  const room = useProjectStore((s) => s.project.room)
  const showRoom = useUIStore((s) => s.showRoom)
  if (!showRoom || !room) return null
  return (
    <group name="room">
      {room.elements.map((e) => {
        const body = knownBox(elementBox(e))
        // every zone to keep free: keepFree and the further ones (decision 0133)
        const zones = keepFreeBoxes(e).flatMap((z) => { const k = knownBox(z.box); return k ? [{ ...z, known: k }] : [] })
        const dashed = notMeasured(e)
        return (
          <group key={e.id}>
            {body && <RoomBox box={body} kind={e.kind} dashed={dashed} name={`room:${e.id}`} elementId={e.id} />}
            {zones.map((z) => (
              <RoomBox key={z.zone ?? -1} box={z.known} kind="keepFree" dashed name={z.zone === undefined ? `room-keep-free:${e.id}` : `room-keep-free:${e.id}:${z.zone}`} elementId={e.id} />
            ))}
          </group>
        )
      })}
    </group>
  )
}
