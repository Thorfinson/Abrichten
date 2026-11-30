import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import type { RoomElement, RoomElementKind } from '../../types/furniture'
import type { AABB3D } from '../../utils/collision'
import { keepFreeBoxes, knownBox, roomValues } from '../../utils/roomModel'
import { partsExtent, roomDrawing, seenFromBehind, type RoomDrawn, type RoomDrawnShape } from '../../utils/roomDrawing'
import { roomFieldWord } from '../../utils/roomText'
import { CANVAS, HTML_Z_RANGE, sceneLabelStyle } from '../canvasTheme'

/**
 * The room (spec 07) in every view, drawn so that it never reads as a part: translucent fills with their own edges in
 * the room's one colour (decision 0289: a desaturated cool tone that is no state and not a workspace's hue), where parts
 * are opaque in their material colour, and behind them (no depth written). The kinds differ by how much they fill: a
 * wall and the floor faintly, what is on the wall more. An opening is only its outline; the zone to keep free in front
 * of an element is a faint dashed box. An element whose values are not all measured (from a photo, estimated …) gets
 * dashed edges.
 *
 * What is drawn while a value is open is utils/roomDrawing's (decision 0255): a wall or floor whose finished
 * surface is known is drawn, its open length, height or thickness past the model, with a lighter fill and a label
 * that names the open values; another element whose position is known is drawn flat where a size is open, also
 * labelled; anything else with an open value is not drawn — the room list says so. A wall or floor seen from
 * behind (the camera on its body's side, so it stands between the camera and the room) is faded, in every view,
 * so it never hides the piece. Nothing here takes a click: the room is never picked, counted or collided.
 */
export const ROOM_COLORS: Record<RoomElementKind | 'keepFree', string> = {
  wall: CANVAS.room, floor: CANVAS.room, skirting: CANVAS.room,
  socket: CANVAS.room, switch: CANVAS.room, valve: CANVAS.room, pipe: CANVAS.room, box: CANVAS.room,
  opening: CANVAS.room, keepFree: CANVAS.room
}
const FILL_OPACITY: Record<RoomElementKind | 'keepFree', number> = {
  wall: 0.12, floor: 0.12, skirting: 0.25, socket: 0.4, switch: 0.4, valve: 0.4, pipe: 0.4, box: 0.35, opening: 0, keepFree: 0.06
}
/** An extent that is open is drawn lighter than a known one */
const OPEN_FILL_FACTOR = 0.5
const EDGE_OPACITY = 0.9
/** A wall or floor seen from behind: only a trace of its edges */
const BEHIND_EDGE_OPACITY = 0.12
const noRaycast = (): void => {}

interface BoxProps {
  box: AABB3D
  kind: RoomElementKind | 'keepFree'
  dashed: boolean
  name: string
  elementId: string
  shape?: RoomDrawnShape
  /** The open values, as the label says them; none: no label */
  label?: string
  /** The drawing a wall or floor fades by when seen from behind */
  drawn?: RoomDrawn
}

function RoomBox({ box, kind, dashed, name, elementId, shape = 'box', label, drawn }: BoxProps) {
  const sx = box.maxX - box.minX, sy = box.maxY - box.minY, sz = box.maxZ - box.minZ
  const geometry = useMemo(() => new THREE.BoxGeometry(Math.max(sx, 0.01), Math.max(sy, 0.01), Math.max(sz, 0.01)), [sx, sy, sz])
  const edges = useMemo(() => new THREE.EdgesGeometry(geometry), [geometry])
  useEffect(() => () => { geometry.dispose(); edges.dispose() }, [geometry, edges])
  const color = ROOM_COLORS[kind]
  const opacity = FILL_OPACITY[kind] * (shape === 'box' ? 1 : OPEN_FILL_FACTOR)
  const fill = useRef<THREE.MeshBasicMaterial>(null)
  const line = useRef<THREE.Material>(null)
  const group = useRef<THREE.Group>(null)
  const tag = useRef<HTMLDivElement>(null)
  // back walls only: a wall or floor the camera looks at from behind fades, in every view (decision 0255);
  // a 2D view judges by the way it looks, the 3D view by where the camera stands
  const look = useMemo(() => new THREE.Vector3(), [])
  const wasBehind = useRef(false)
  useFrame(({ camera }) => {
    if (!drawn) return
    const ortho = (camera as THREE.OrthographicCamera).isOrthographicCamera
    const behind = seenFromBehind(drawn, camera.position, ortho ? camera.getWorldDirection(look) : undefined)
    if (behind === wasBehind.current && group.current?.userData.behind === behind) return
    wasBehind.current = behind
    if (fill.current) fill.current.opacity = behind ? 0 : opacity
    if (line.current) line.current.opacity = behind ? BEHIND_EDGE_OPACITY : EDGE_OPACITY
    if (group.current) group.current.userData.behind = behind
    if (tag.current) tag.current.style.display = behind ? 'none' : ''
  })
  const centre: [number, number, number] = [(box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2, (box.minZ + box.maxZ) / 2]
  return (
    <group ref={group} position={centre} name={name} userData={{ room: elementId, roomKind: kind, dashed, shape, behind: false }}>
      {opacity > 0 && (
        <mesh geometry={geometry} raycast={noRaycast} renderOrder={-1}>
          <meshBasicMaterial ref={fill} color={color} transparent opacity={opacity} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      )}
      <lineSegments geometry={edges} raycast={noRaycast} ref={(l) => { if (l && dashed) l.computeLineDistances() }}>
        {dashed
          ? <lineDashedMaterial ref={line as React.Ref<THREE.LineDashedMaterial>} color={color} dashSize={20} gapSize={12} transparent opacity={EDGE_OPACITY} />
          : <lineBasicMaterial ref={line as React.Ref<THREE.LineBasicMaterial>} color={color} transparent opacity={EDGE_OPACITY} />}
      </lineSegments>
      {label && (
        // on the top edge of a wall, the front edge of a floor; a marker above itself
        <Html ref={tag} position={[0, kind === 'floor' ? 0 : sy / 2, kind === 'floor' ? sz / 2 : 0]} center style={{ pointerEvents: 'none' }} zIndexRange={HTML_Z_RANGE}>
          <span data-testid="room-open-label" data-element={elementId} data-shape={shape} style={{ ...sceneLabelStyle(color, 10), opacity: 0.85 }}>{label}</span>
        </Html>
      )}
    </group>
  )
}

/** Not every value of its box is measured: drawn dashed */
const notMeasured = (e: RoomElement): boolean => roomValues(e).some(({ value }) => value.status !== 'measured')

/** `only`: draw only these elements (the assembly workspace: what the shown step needs, components/views3d/RoomLayer3D) */
export function RoomGeometry3D({ only }: { only?: ReadonlySet<string> } = {}) {
  const { t } = useTranslation()
  const room = useProjectStore((s) => s.project.room)
  const assemblies = useProjectStore((s) => s.project.assemblies)
  const showRoom = useUIStore((s) => s.showRoom)
  const drawing = useMemo(() => new Map(roomDrawing(room, partsExtent(assemblies)).map((d) => [d.element.id, d])), [room, assemblies])
  if (!showRoom || !room) return null
  return (
    <group name="room">
      {room.elements.filter((e) => !only || only.has(e.id)).map((e) => {
        const d = drawing.get(e.id)
        // every zone to keep free: keepFree and the further ones (decision 0133)
        const zones = keepFreeBoxes(e).flatMap((z) => { const k = knownBox(z.box); return k ? [{ ...z, known: k }] : [] })
        const open = (d?.open ?? []).map((f) => roomFieldWord(f, (k, p) => t(k, p ?? {}))).join(', ')
        const label = !d || d.shape === 'box' ? undefined
          : t(d.shape === 'surface' ? 'room.view.surfaceOpen' : 'room.view.markerOpen', { name: e.name, open })
        return (
          <group key={e.id}>
            {d && <RoomBox box={d.box} kind={e.kind} dashed={notMeasured(e)} shape={d.shape} label={label}
              name={d.shape === 'marker' ? `room-marker:${e.id}` : `room:${e.id}`} elementId={e.id}
              drawn={e.kind === 'wall' || e.kind === 'floor' ? d : undefined} />}
            {zones.map((z) => (
              <RoomBox key={z.zone ?? -1} box={z.known} kind="keepFree" dashed name={z.zone === undefined ? `room-keep-free:${e.id}` : `room-keep-free:${e.id}:${z.zone}`} elementId={e.id} />
            ))}
          </group>
        )
      })}
    </group>
  )
}
