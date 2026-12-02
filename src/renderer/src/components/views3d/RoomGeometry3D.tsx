import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
import { useTexts } from '../../hooks/useTexts'
import { roomLabelOrder, roomShortName } from '../../utils/roomLabels'
import { STATE_COLORS } from '../../utils/stateColors'
import { clampCentre, placeLabels, type Point2D, type Size2D } from '../layout/layoutRules'
import { CANVAS, HTML_Z_RANGE, sceneLabelStyle } from '../canvasTheme'
import { saidText } from '../../utils/saidText'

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
 * labelled; anything else with an open value is not drawn — the room list says so. The labels are short and give way
 * to each other (RoomLabels, decision 0295). A wall or floor seen from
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
  /** The drawing a wall or floor fades by when seen from behind */
  drawn?: RoomDrawn
}

function RoomBox({ box, kind, dashed, name, elementId, shape = 'box', drawn }: BoxProps) {
  const sx = box.maxX - box.minX, sy = box.maxY - box.minY, sz = box.maxZ - box.minZ
  const geometry = useMemo(() => new THREE.BoxGeometry(Math.max(sx, 0.01), Math.max(sy, 0.01), Math.max(sz, 0.01)), [sx, sy, sz])
  const edges = useMemo(() => new THREE.EdgesGeometry(geometry), [geometry])
  useEffect(() => () => { geometry.dispose(); edges.dispose() }, [geometry, edges])
  const color = ROOM_COLORS[kind]
  const opacity = FILL_OPACITY[kind] * (shape === 'box' ? 1 : OPEN_FILL_FACTOR)
  const fill = useRef<THREE.MeshBasicMaterial>(null)
  const line = useRef<THREE.Material>(null)
  const group = useRef<THREE.Group>(null)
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
    </group>
  )
}

/** A label of the room: where it sits in the room, its short and full text, and the drawing it hides with */
interface RoomLabel {
  id: string
  shape: 'surface' | 'marker'
  name: string
  short: string
  full: string
  /** on the top edge of a wall, the front edge of a floor; a marker above itself */
  at: [number, number, number]
  /** a wall or floor: its label hides while it is seen from behind */
  drawn?: RoomDrawn
}

/** A label keeps this far from the edges of its view (px) */
const EDGE_PX = 6
/** The dot of a label that gave way (px) */
const DOT_PX = 8
/** The full sentence is wrapped at this width (px) */
const FULL_MAX_PX = 320
const OPEN_MARK_COLOR = STATE_COLORS.unknown.screen
const world = new THREE.Vector3()
const inCamera = new THREE.Vector3()
/** A point of the room on the view, px from its top left; null behind the camera */
function onView(p: [number, number, number], camera: THREE.Camera, size: Size2D): Point2D | null {
  inCamera.set(p[0], p[1], p[2]).applyMatrix4(camera.matrixWorldInverse)
  if (inCamera.z >= 0) return null
  world.set(p[0], p[1], p[2]).project(camera)
  return { x: ((world.x + 1) / 2) * size.width, y: ((1 - world.y) / 2) * size.height }
}
/** The fullscreen layer of the labels sits on the view as it is, whatever the camera does */
const coverView = (_el: THREE.Object3D, _camera: THREE.Camera, size: Size2D): number[] => [size.width / 2, size.height / 2]
const stop = (e: React.SyntheticEvent): void => e.stopPropagation()

/**
 * The labels of the room's open values in one layer over the view (decision 0295, as the key dimensions' of 0250 and
 * the statics' of 0285): each short — the element's name, shortened, and a small "open" mark in the unknown colour —,
 * the full sentence while the pointer rests on it and while its element's row is the one open in the room list. In a
 * fixed order (utils/roomLabels roomLabelOrder) each takes its place centred on its spot and kept inside the view; one
 * that would cover a label placed before it moves a row up or down, or gives way to a dot whose sentence opens on
 * hover. A wall or floor seen from behind takes its label with it. The layer places again only when the camera, the
 * view, the labels, the pointer or the open row change.
 */
function RoomLabels({ labels }: { labels: RoomLabel[] }) {
  const { t } = useTranslation()
  const focus = useUIStore((s) => s.roomFocus)
  const [hovered, setHovered] = useState<string | null>(null)
  useEffect(() => { if (hovered && !labels.some((l) => l.id === hovered)) setHovered(null) }, [labels, hovered])
  const order = useMemo(() => roomLabelOrder(labels, focus), [labels, focus])
  const labelEls = useRef(new Map<string, HTMLSpanElement>())
  const dotEls = useRef(new Map<string, HTMLSpanElement>())
  // each label's size, measured once per text: the layer places them every time the camera moves
  const sizes = useRef(new Map<string, { text: string; size: Size2D }>())
  // the size each had while short: the one under the pointer keeps that place while it opens
  const shortSizes = useRef(new Map<string, Size2D>())
  const seen = useRef<{ m: number[]; w: number; h: number; order: RoomLabel[] | null; hovered: string | null }>({ m: [], w: 0, h: 0, order: null, hovered: null })
  const look = useMemo(() => new THREE.Vector3(), [])

  useFrame(({ camera, size }) => {
    if (order.length === 0) return
    camera.updateMatrixWorld()
    const m = [...camera.matrixWorld.elements, ...camera.projectionMatrix.elements]
    const s = seen.current
    if (s.order === order && s.hovered === hovered && s.w === size.width && s.h === size.height && m.every((v, i) => v === s.m[i])) return
    seen.current = { m, w: size.width, h: size.height, order, hovered }
    const ortho = (camera as THREE.OrthographicCamera).isOrthographicCamera
    const items = order.map((l) => {
      const full = l.id === focus || l.id === hovered
      const text = full ? l.full : l.short
      const el = labelEls.current.get(l.id)
      let known = sizes.current.get(l.id)
      if (el && (!known || known.text !== text || known.size.width === 0)) {
        known = { text, size: { width: el.offsetWidth, height: el.offsetHeight } }
        sizes.current.set(l.id, known)
      }
      const box = known?.size ?? { width: 0, height: 0 }
      if (!full && box.width > 0) shortSizes.current.set(l.id, box)
      // a wall or floor seen from behind hides its label (decision 0255)
      const behind = l.drawn ? seenFromBehind(l.drawn, camera.position, ortho ? camera.getWorldDirection(look) : undefined) : false
      const opened = l.id === hovered && l.id !== focus
      return { id: l.id, box, behind, anchor: behind ? null : onView(l.at, camera, size), size: opened ? shortSizes.current.get(l.id) ?? box : box }
    })
    // a label not laid out yet (no size) is measured again on the next frame
    if (items.some((i) => i.box.width === 0 && labelEls.current.has(i.id))) seen.current.order = null
    const at = placeLabels(items, size, { margin: EDGE_PX })
    for (const { id, box, anchor, behind } of items) {
      let p = at.get(id) ?? null
      const gaveWay = !p && !behind && anchor !== null
      // under the pointer: where it is (or at its dot, when it gave way), whole inside the view
      if (id === hovered && (p ?? anchor)) { const c = (p ?? anchor)!; const [x, y] = clampCentre(c.x, c.y, box, size, EDGE_PX); p = { x, y } }
      const el = labelEls.current.get(id)
      if (el) {
        const placed = p ? 'true' : 'false'
        if (el.dataset.placed !== placed) el.dataset.placed = placed
        el.style.visibility = p ? 'visible' : 'hidden'
        if (p) el.style.transform = `translate(${Math.round(p.x - box.width / 2)}px, ${Math.round(p.y - box.height / 2)}px)`
      }
      const dot = dotEls.current.get(id)
      if (dot) {
        const shown = gaveWay && id !== hovered
        dot.style.visibility = shown ? 'visible' : 'hidden'
        if (shown && anchor) dot.style.transform = `translate(${Math.round(anchor.x - DOT_PX / 2)}px, ${Math.round(anchor.y - DOT_PX / 2)}px)`
      }
    }
  })
  const keepLabel = useCallback((id: string) => (el: HTMLSpanElement | null) => { if (el) labelEls.current.set(id, el); else labelEls.current.delete(id) }, [])
  const keepDot = useCallback((id: string) => (el: HTMLSpanElement | null) => { if (el) dotEls.current.set(id, el); else dotEls.current.delete(id) }, [])
  const leave = (id: string) => () => setHovered((h) => (h === id ? null : h))
  if (labels.length === 0) return null
  return (
    <Html fullscreen calculatePosition={coverView} style={{ pointerEvents: 'none' }} zIndexRange={HTML_Z_RANGE}>
      {labels.map((l) => (
        <span
          key={`dot:${l.id}`}
          ref={keepDot(l.id)}
          data-testid="room-open-dot"
          data-element={l.id}
          aria-label={l.full}
          onPointerEnter={() => setHovered(l.id)}
          onPointerLeave={leave(l.id)}
          onPointerDown={stop} onPointerUp={stop} onPointerMove={stop} onClick={stop} onDoubleClick={stop} onContextMenu={stop}
          style={{
            position: 'absolute', left: 0, top: 0, visibility: 'hidden', width: DOT_PX, height: DOT_PX, borderRadius: '50%',
            boxSizing: 'border-box', background: CANVAS.room, border: `2px solid ${OPEN_MARK_COLOR}`, pointerEvents: 'auto', cursor: 'default'
          }}
        />
      ))}
      {labels.map((l) => {
        const full = l.id === focus || l.id === hovered
        return (
          <span
            key={`label:${l.id}`}
            ref={keepLabel(l.id)}
            data-testid="room-open-label"
            data-element={l.id}
            data-shape={l.shape}
            data-full={full ? 'true' : 'false'}
            data-sentence={l.full}
            // a label over the model must not hand the pointer to the view underneath (it would hit another place)
            onPointerEnter={() => setHovered(l.id)}
            onPointerLeave={leave(l.id)}
            onPointerDown={stop} onPointerUp={stop} onPointerMove={stop} onClick={stop} onDoubleClick={stop} onContextMenu={stop}
            style={{
              ...sceneLabelStyle(CANVAS.room, 11),
              position: 'absolute', left: 0, top: 0, visibility: 'hidden', pointerEvents: 'auto', cursor: 'default',
              ...(full && { whiteSpace: 'normal', width: 'max-content', maxWidth: FULL_MAX_PX, zIndex: l.id === hovered ? 2 : 1 })
            }}
          >
            {full ? l.full : <>{l.short} <span data-testid="room-open-mark" style={{ color: OPEN_MARK_COLOR }}>{t('room.view.openMark')}</span></>}
          </span>
        )
      })}
    </Html>
  )
}

/** Not every value of its box is measured: drawn dashed */
const notMeasured = (e: RoomElement): boolean => roomValues(e).some(({ value }) => value.status !== 'measured')

/** `only`: draw only these elements (the assembly workspace: what the shown step needs, components/views3d/RoomLayer3D) */
export function RoomGeometry3D({ only }: { only?: ReadonlySet<string> } = {}) {
  const { t } = useTranslation()
  // an element's name in the window's language, with its tag where it stands in the other (spec 13)
  const tx = useTexts()
  const room = useProjectStore((s) => s.project.room)
  const assemblies = useProjectStore((s) => s.project.assemblies)
  const showRoom = useUIStore((s) => s.showRoom)
  const drawing = useMemo(() => new Map(roomDrawing(room, partsExtent(assemblies)).map((d) => [d.element.id, d])), [room, assemblies])
  // the labels of what is open (decision 0295): short, the full sentence on hover and for the room list's open row
  const labels = useMemo((): RoomLabel[] => (room?.elements ?? []).filter((e) => !only || only.has(e.id)).flatMap((e) => {
    const d = drawing.get(e.id)
    if (!d || d.shape === 'box') return []
    const open = d.open.map((f) => roomFieldWord(f, (k, p) => t(k, p ?? {}))).join(', ')
    const b = d.box
    const mid = [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2] as const
    // on the top edge of a wall, the front edge of a floor; a marker above itself
    const at: [number, number, number] = e.kind === 'floor' ? [mid[0], mid[1], b.maxZ] : [mid[0], b.maxY, mid[2]]
    // its name in the window's language, as plain text says it (its tag where it stands in the other, spec 13)
    const name = saidText(tx, 'roomElement', e, 'name')
    return [{
      id: e.id, shape: d.shape, name, short: roomShortName(name), at,
      full: t(d.shape === 'surface' ? 'room.view.surfaceOpen' : 'room.view.markerOpen', { name, open }),
      drawn: e.kind === 'wall' || e.kind === 'floor' ? d : undefined
    }]
  }), [room, drawing, only, t, tx])
  if (!showRoom || !room) return null
  return (
    <group name="room">
      <RoomLabels labels={labels} />
      {room.elements.filter((e) => !only || only.has(e.id)).map((e) => {
        const d = drawing.get(e.id)
        // every zone to keep free: keepFree and the further ones (decision 0133)
        const zones = keepFreeBoxes(e).flatMap((z) => { const k = knownBox(z.box); return k ? [{ ...z, known: k }] : [] })
        return (
          <group key={e.id}>
            {d && <RoomBox box={d.box} kind={e.kind} dashed={notMeasured(e)} shape={d.shape}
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
