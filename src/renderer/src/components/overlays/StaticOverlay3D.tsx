import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Billboard, Html } from '@react-three/drei'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { useTranslation } from 'react-i18next'
import { CanvasViewContext, useUIStore } from '../../store/useUIStore'
import { useViewHidden } from '../../hooks/useViewHidden'
import { chainIds, loadChain } from '../../utils/staticLevels'
import { useProjectStore } from '../../store/useProjectStore'
import { useStaticSimulation, useStaticStore, modelFieldMax, DEFORMATION_SCALE, type StaticResultType } from '../../store/useStaticStore'
import { faceToWorld, worldToFace, type BoardStatic, type StaticSimulation } from '../../services/static-sim'
import type { Translate } from '../../services/contactText'
import { utilisationRgb, utilisationCss, UNSUPPORTED_COLOR, NEUTRAL_COLOR, SUPPORT_COLOR, JOINT_COLOR, WALL_COLOR } from '../../services/static-calc'
import { MAX_LOADS_PER_BOARD } from '../../utils/validateProject'
import { HTML_Z_RANGE } from '../canvasTheme'
import type { Board } from '../../types/furniture'
import {
  fieldGeometry, contourGeometry, boxCentre, frameOf, nodeNear, nodeWorld, place, displacement, type Rgba, type Vec
} from './staticFieldGeometry'
import { useDesignLocked } from '../../hooks/useDesignLocked'
import { assemblyCounts } from '../../utils/activeParts'
import { STATE_COLORS } from '../../utils/stateColors'
import { breaksAt, labelRank, markKind, quietState, sagGoverns, staticLabel } from '../../utils/staticMarks'
import { clampCentre, placeLabels, type Point2D, type Size2D } from '../layout/layoutRules'
import { formatPlain } from '../../utils/units'

/** The heat map sits this far outside the board; polygonOffset does the rest against z-fighting. */
const INFLATE_MM = 0.3
/** Contour lines lie this far above the heat map. */
const CONTOUR_LIFT_MM = 0.6
/** Contour levels: 25 / 50 / 75 / 100 % of the scale. */
export const CONTOUR_LEVELS = [0.25, 0.5, 0.75, 1] as const
/**
 * Opacity follows the value: parts that carry little stay see-through, so the stressed
 * ones stand out and parts behind them stay visible.
 */
const MIN_ALPHA = 0.62
const SOLID_FROM = 0.5
const UNSUPPORTED_ALPHA = 0.75
const NEUTRAL_ALPHA = 0.22
/** Outline crease angle: the box edges, not the element edges. */
const EDGE_ANGLE_DEG = 25
// the outline of a part that breaks or warns: the state colours (utils/stateColors, decision 0181); the heat map
// itself is a scale of utilisation, not a state (services/static-calc)
const BREAK_COLOR = STATE_COLORS.critical.screen
const WARNING_COLOR = STATE_COLORS.warning.screen
const SELECTED_COLOR = '#3b82f6'
/** The load path of the part chosen in the statics view (level 2): its outline */
const PATH_COLOR = '#38bdf8'
/** Outside that path the parts step back: flat, faint */
const OFF_PATH_ALPHA = 0.1
const HOTSPOT_COLOR = '#fafafa'
const HOTSPOT_HALO = '#18181b'
/** Support markers: this share of the board's longest side, within these limits (mm). */
const SUPPORT_SHARE = 0.012
const SUPPORT_MIN_MM = 5
const SUPPORT_MAX_MM = 14
const LOAD_COLOR = '#f4f4f5'
const CONTOUR_COLOR = '#09090b'
/** Drawn after the boards, so the heat map tints them. */
const HEAT_RENDER_ORDER = 2
const MARKER_RENDER_ORDER = 10
/** A placed load is a patch of this size (mm), as large as fits on a smaller board. */
export const LOAD_PATCH_MM = 100
/** Load arrow: head and shaft length, mm. */
const ARROW_HEAD_MM = 24
const ARROW_SHAFT_MM = 110
/** The label stands this far (px) above its hot-spot ring. */
const LABEL_CLEARANCE_PX = 26
/** A label keeps this far from the edges of its view (px) */
const EDGE_PX = 6
/** The diameter of a quiet marker on the model (px) */
const MARKER_PX = 10
/** A click that moved further than this (px) was a drag, not a placement. */
const CLICK_SLOP_PX = 4
/** Overlay meshes take no pointer events unless a load is being placed: picking and dragging stay with the boards. */
const noRaycast = (): void => {}

const heatAlpha = (v: number): number => MIN_ALPHA + (1 - MIN_ALPHA) * Math.min(1, Math.max(0, v) / SOLID_FROM)
const fmt = (v: number, lang: string, digits = 1): string => formatPlain(v, lang, { digits })
// an appliance placeholder is not rated itself (decision 0411): drawn flat and neutral, as when it had no row
const isRated = (r: BoardStatic): boolean => r.status !== 'unsupported' && r.status !== 'notChecked' && !r.appliance
const isLying = (r: BoardStatic): boolean => r.field.axes[1] === 'z'

function heatRgba(v: number): Rgba {
  const [r, g, b] = utilisationRgb(v)
  const c = new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace)
  return { r: c.r, g: c.g, b: c.b, a: heatAlpha(v) }
}

/** Colour of a board's outline and label accent. */
function accentColor(r: BoardStatic): string {
  if (r.status === 'unsupported') return UNSUPPORTED_COLOR
  if (r.status === 'notChecked' || r.appliance) return NEUTRAL_COLOR
  if (r.status === 'critical') return BREAK_COLOR
  if (r.status === 'warning') return WARNING_COLOR
  return utilisationCss(r.uMax)
}

/** Selects a part by its id, in the assembly that stores it (a click on its label). */
function selectPart(boardId: string): void {
  const assembly = useProjectStore.getState().project.assemblies.find((a) => a.boards.some((b) => b.id === boardId))
  if (assembly) useUIStore.getState().selectBoard(assembly.id, boardId)
}

/** Places a load (one undo step) where a lying board's top was clicked. */
// design-lock-ok: called only while placing a load, which the assembly workspace switches off
function placeLoad(boardId: string, point: THREE.Vector3, kg: number): void {
  const { project, updateBoard } = useProjectStore.getState()
  for (const assembly of project.assemblies) {
    const board = assembly.boards.find((b) => b.id === boardId)
    if (!board) continue
    const local = worldToFace(board, { x: point.x, z: point.z })
    if (!local || (board.loads?.length ?? 0) >= MAX_LOADS_PER_BOARD) return
    const w = Math.min(LOAD_PATCH_MM, board.width), d = Math.min(LOAD_PATCH_MM, board.depth)
    const clamp = (v: number, hi: number): number => Math.round(Math.min(hi, Math.max(0, v)))
    const load = { id: crypto.randomUUID(), x: clamp(local.x - w / 2, board.width - w), z: clamp(local.z - d / 2, board.depth - d), kg, w, d }
    updateBoard(assembly.id, board.id, { loads: [...(board.loads ?? []), load] })
    return
  }
}

/** Ring at the hot spot, always facing the camera and drawn over everything. */
function HotSpot({ boardId, position, radius, breaks }: { boardId: string; position: Vec; radius: number; breaks: boolean }) {
  const ring = useMemo(() => new THREE.RingGeometry(radius * 0.62, radius, 40), [radius])
  const halo = useMemo(() => new THREE.RingGeometry(radius * 0.5, radius * 1.14, 40), [radius])
  const dot = useMemo(() => new THREE.CircleGeometry(radius * 0.2, 20), [radius])
  useEffect(() => () => { ring.dispose(); halo.dispose(); dot.dispose() }, [ring, halo, dot])
  const color = breaks ? BREAK_COLOR : HOTSPOT_COLOR
  return (
    <Billboard position={position} userData={{ staticHotspot: boardId }}>
      <mesh geometry={halo} renderOrder={MARKER_RENDER_ORDER} raycast={noRaycast}>
        <meshBasicMaterial color={HOTSPOT_HALO} transparent opacity={0.55} depthTest={false} depthWrite={false} />
      </mesh>
      <mesh geometry={ring} renderOrder={MARKER_RENDER_ORDER + 1} raycast={noRaycast}>
        <meshBasicMaterial color={color} transparent depthTest={false} depthWrite={false} />
      </mesh>
      <mesh geometry={dot} renderOrder={MARKER_RENDER_ORDER + 1} raycast={noRaycast}>
        <meshBasicMaterial color={color} transparent depthTest={false} depthWrite={false} />
      </mesh>
    </Billboard>
  )
}

/**
 * The supported nodes of the selected board in their final contact state: a small cone
 * under each, pointing at the board (the usual support symbol), a square on a joint, and a
 * yellow diamond where a wall fixing holds it, drawn over everything.
 */
function Supports({ r, scale }: { r: BoardStatic; scale: number }) {
  const span = Math.max(r.box.x1 - r.box.x0, r.box.y1 - r.box.y0, r.box.z1 - r.box.z0)
  const size = Math.min(SUPPORT_MAX_MM, Math.max(SUPPORT_MIN_MM, SUPPORT_SHARE * span))
  return (
    <>
      <SupportMarkers r={r} scale={scale} size={size} kind={1} />
      <SupportMarkers r={r} scale={scale} size={size} kind={2} />
      <WallMarkers r={r} size={size} />
    </>
  )
}

/** One kind of support marker: 1 resting contacts (cones), 2 joints (squares). */
function SupportMarkers({ r, scale, size, kind }: { r: BoardStatic; scale: number; size: number; kind: 1 | 2 }) {
  const points = useMemo(() => {
    const f = frameOf(r), fld = r.field, na = fld.a.length
    const out: Vec[] = []
    if (r.model === 'none') return out
    for (let n = 0; n < fld.held.length; n++) {
      if (fld.held[n] !== kind) continue
      const [da, db, dc] = displacement(r, f, n, scale)
      const a = fld.a[n % na] + da, b = fld.b[Math.floor(n / na)] + db
      // below the bottom face of a lying board, below the node of a standing one
      out.push(f.C === 'y' ? place(f, a, b, f.c0 - size + dc) : place(f, a, b - size, (f.c0 + f.c1) / 2))
    }
    return out
  }, [r, scale, size])
  const geometry = useMemo(
    () => (kind === 1 ? new THREE.ConeGeometry(size * 0.6, size * 1.6, 12) : new THREE.BoxGeometry(size, size, size)),
    [size, kind]
  )
  const mesh = useMemo(() => {
    const material = new THREE.MeshBasicMaterial({ color: kind === 1 ? SUPPORT_COLOR : JOINT_COLOR, transparent: true, depthTest: false, depthWrite: false })
    const m = new THREE.InstancedMesh(geometry, material, Math.max(1, points.length))
    const mat = new THREE.Matrix4()
    points.forEach((p, k) => m.setMatrixAt(k, mat.makeTranslation(p[0], p[1], p[2])))
    m.count = points.length
    m.renderOrder = MARKER_RENDER_ORDER
    m.raycast = noRaycast
    m.userData = { staticSupports: r.boardId, kind: kind === 1 ? 'contact' : 'joint', count: points.length }
    return m
  }, [geometry, points, r.boardId, kind])
  useEffect(() => () => { (mesh.material as THREE.Material).dispose(); mesh.dispose() }, [mesh])
  useEffect(() => () => geometry.dispose(), [geometry])
  return <primitive object={mesh} />
}

/**
 * Where a wall fixing holds the selected board (decision 0091): at the forces it hands to the wall (BoardStatic.reactions
 * with `wall`), a diamond in the wall's colour, apart from the joints' squares (static-fe marks those nodes 3, not 2).
 */
function WallMarkers({ r, size }: { r: BoardStatic; size: number }) {
  const points = useMemo(() => {
    const seen = new Set<string>()
    const out: Vec[] = []
    for (const x of r.reactions) {
      if (!x.wall) continue
      const key = [x.x, x.y, x.z].map((v) => Math.round(v)).join(',')
      if (seen.has(key)) continue
      seen.add(key)
      out.push([x.x, x.y, x.z])
    }
    return out
  }, [r])
  const geometry = useMemo(() => new THREE.OctahedronGeometry(size * 0.7), [size])
  const mesh = useMemo(() => {
    const material = new THREE.MeshBasicMaterial({ color: WALL_COLOR, transparent: true, depthTest: false, depthWrite: false })
    const m = new THREE.InstancedMesh(geometry, material, Math.max(1, points.length))
    const mat = new THREE.Matrix4()
    points.forEach((p, k) => m.setMatrixAt(k, mat.makeTranslation(p[0], p[1], p[2])))
    m.count = points.length
    m.renderOrder = MARKER_RENDER_ORDER
    m.raycast = noRaycast
    m.userData = { staticSupports: r.boardId, kind: 'wall', count: points.length }
    return m
  }, [geometry, points, r.boardId])
  useEffect(() => () => { (mesh.material as THREE.Material).dispose(); mesh.dispose() }, [mesh])
  useEffect(() => () => geometry.dispose(), [geometry])
  return points.length ? <primitive object={mesh} /> : null
}

/** Where on the model a part's mark stands, and whether its hot spot gets a ring */
interface MarkPlace {
  /** The ring at the maximum: only under a label (a part that fails, the selected one, one on the load path) */
  hot: boolean
  hotPos: Vec
  /** The point the label stands above (its hot spot, or above the part), and how far above (px) */
  labelAt: Vec
  lift: number
  /** The point of a marker: the maximum of a rated part, else the middle of the part */
  markerAt: Vec
}

function markPlace(r: BoardStatic, mode: StaticResultType, scale: number, label: boolean): MarkPlace {
  const rated = isRated(r)
  const target = mode === 'deflection' || sagGoverns(r) ? r.sagAt : r.maxAt
  const hotPos = nodeWorld(r, nodeNear(r, target), scale, isLying(r) ? 'hi' : 'mid')
  const hot = rated && label && r.model !== 'none'
  const centre = boxCentre(r)
  return {
    hot, hotPos,
    labelAt: hot ? hotPos : [centre[0], r.box.y1 + 14, centre[2]],
    lift: hot ? LABEL_CLEARANCE_PX : 0,
    markerAt: rated && r.model !== 'none' ? hotPos : centre
  }
}

interface BoardHeatProps {
  result: BoardStatic
  scale: number
  mode: StaticResultType
  /** Upper end of the colour range; null = the board's own maximum */
  rangeTop: number | null
  contours: boolean
  selected: boolean
  placing: boolean
  placeKg: number
  material: THREE.Material
  /** The statics view shows a load path (level 2): 'path' a part on it, 'off' one outside it; missing: none shown */
  focus?: 'path' | 'off'
  /** This view draws the labels: in the four-view layout only the 3D quadrant does, so each shows once (S30) */
  labels: boolean
  /** Where its mark stands; the ring at its maximum when it has a label */
  at: MarkPlace | null
}

/** Values divided by `top`, the upper end of the colour range (unchanged for 1 or nothing to scale by). */
function toRange(values: ArrayLike<number>, top: number): ArrayLike<number> {
  if (!(top > 0) || top === 1) return values
  const out = new Float32Array(values.length)
  for (let i = 0; i < values.length; i++) out[i] = values[i] / top
  return out
}

function BoardHeat({ result: r, scale, mode, rangeTop, contours, selected, placing, placeKg, material, focus, labels, at }: BoardHeatProps) {
  // outside the load path shown in the statics view a part is drawn flat and faint, without a label
  const off = focus === 'off'
  const rated = isRated(r) && !off
  const raw = mode === 'stress' ? r.field.u : r.field.sag
  // Colour range 0 … rangeTop (model / board maximum, or 1 = absolute); null = this board's own maximum
  const values = useMemo(() => {
    let top = rangeTop
    if (top === null) { top = 0; for (let i = 0; i < raw.length; i++) if (raw[i] > top) top = raw[i] }
    return toRange(raw, top)
  }, [raw, rangeTop])
  const geometry = useMemo(() => {
    if (!rated) {
      const flat = new THREE.Color(r.status === 'unsupported' && !off ? UNSUPPORTED_COLOR : NEUTRAL_COLOR)
      const a = off ? OFF_PATH_ALPHA : r.status === 'unsupported' ? UNSUPPORTED_ALPHA : NEUTRAL_ALPHA
      return fieldGeometry(r, { values: new Float32Array(r.field.u.length), scale: 0, inflate: INFLATE_MM, color: () => ({ r: flat.r, g: flat.g, b: flat.b, a }) })
    }
    return fieldGeometry(r, { values, scale, inflate: INFLATE_MM, color: heatRgba })
  }, [r, scale, rated, values, off])
  const outline = useMemo(() => new THREE.EdgesGeometry(geometry, EDGE_ANGLE_DEG), [geometry])
  const lines = useMemo(
    () => (rated && contours && r.model !== 'none' ? contourGeometry(r, values, CONTOUR_LEVELS, scale, INFLATE_MM + CONTOUR_LIFT_MM) : null),
    [r, rated, contours, values, scale]
  )
  useEffect(() => () => geometry.dispose(), [geometry])
  useEffect(() => () => outline.dispose(), [outline])
  useEffect(() => () => lines?.dispose(), [lines])

  const centre = boxCentre(r)
  const accent = accentColor(r)
  // the hot spot: the maximum of what the map shows (where a board critical by its sag sags most), under its label
  const showHot = rated && !!at?.hot
  const span = Math.max(r.box.x1 - r.box.x0, r.box.z1 - r.box.z0, r.box.y1 - r.box.y0)
  const radius = Math.min(28, Math.max(9, 0.035 * span))
  const breaks = breaksAt(r, mode)

  const pick = placing ? THREE.Mesh.prototype.raycast : noRaycast
  const onPointerDown = placing
    ? (e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); e.nativeEvent.stopPropagation() }
    : undefined
  const onClick = placing
    ? (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation()
      if (e.delta > CLICK_SLOP_PX || !isLying(r) || !e.face || e.face.normal.y < 0.5) return
      placeLoad(r.boardId, e.point, placeKg)
    }
    : undefined

  return (
    <>
      <mesh
        geometry={geometry}
        material={material}
        position={centre}
        renderOrder={HEAT_RENDER_ORDER}
        raycast={pick}
        onPointerDown={onPointerDown}
        onClick={onClick}
        userData={{ staticBoardId: r.boardId, status: r.status, mode, focus: focus ?? null }}
      />
      <lineSegments geometry={outline} position={centre} renderOrder={HEAT_RENDER_ORDER} raycast={noRaycast} userData={{ staticOutline: r.boardId, focus: focus ?? null }}>
        <lineBasicMaterial color={focus === 'path' ? PATH_COLOR : selected ? SELECTED_COLOR : accent} transparent opacity={off ? 0.15 : rated || focus === 'path' ? 0.95 : 0.6} depthWrite={false} />
      </lineSegments>
      {lines && (
        <lineSegments geometry={lines} position={centre} renderOrder={HEAT_RENDER_ORDER + 1} raycast={noRaycast} userData={{ staticContours: r.boardId }}>
          <lineBasicMaterial color={CONTOUR_COLOR} transparent opacity={0.5} depthWrite={false} />
        </lineSegments>
      )}
      {showHot && at && <HotSpot boardId={r.boardId} position={at.hotPos} radius={radius} breaks={breaks} />}
      {selected && rated && <Supports r={r} scale={scale} />}
      {labels && selected && (r.gaps || r.air || r.unproven) && <GapMarkers r={r} />}
    </>
  )
}

/** One part's mark on the model (decision 0285): its label (loud) or marker (quiet), its text, where it stands */
interface StaticMark {
  id: string
  kind: 'label' | 'marker'
  text: string
  /** Everything it has to say: a label's tooltip */
  full: string
  /** The colour of a marker, and of a label's edge */
  color: string
  /** A label's text in the critical colour: it breaks */
  breaks: boolean
  path: boolean
  /** A label's 'loud'; a marker's state colour */
  state: 'warning' | 'unknown' | 'loud'
  at: MarkPlace
}

const inCamera = new THREE.Vector3()
const projected = new THREE.Vector3()
/** A point of the room on the view, px from its top left; null behind the camera or outside the view */
function onView(p: Vec, camera: THREE.Camera, size: Size2D): Point2D | null {
  inCamera.set(p[0], p[1], p[2]).applyMatrix4(camera.matrixWorldInverse)
  if (inCamera.z >= 0 && !(camera as THREE.OrthographicCamera).isOrthographicCamera) return null
  projected.set(p[0], p[1], p[2]).project(camera)
  const x = ((projected.x + 1) / 2) * size.width, y = ((1 - projected.y) / 2) * size.height
  return x >= 0 && x <= size.width && y >= 0 && y <= size.height ? { x, y } : null
}

/** The fullscreen layer of the marks sits on the view as it is, whatever the camera does */
const coverView = (_el: THREE.Object3D, _camera: THREE.Camera, size: { width: number; height: number }): number[] => [size.width / 2, size.height / 2]
const stop = (e: React.SyntheticEvent): void => e.stopPropagation()

/** The look of a label (loud) and of the text a marker opens on hover */
function labelStyle(m: StaticMark): React.CSSProperties {
  return {
    background: 'rgba(24,24,27,0.92)',
    color: m.breaks ? STATE_COLORS.critical.soft : '#f4f4f5',
    borderLeft: `3px solid ${m.path ? PATH_COLOR : m.color}`,
    borderRadius: 4,
    padding: '2px 7px',
    fontSize: 11,
    fontWeight: 600,
    lineHeight: '16px',
    boxShadow: '0 2px 10px rgba(0,0,0,0.45)',
    whiteSpace: 'nowrap',
    userSelect: 'none'
  }
}

/**
 * The marks of the statics on the model, in one layer over the view (decision 0285). The labels take their places in
 * the order of utils/staticMarks labelRank, each centred above its hot spot and kept inside the view; one that would
 * cover a label placed before it moves a row up or down, or gives way to a marker (components/layout/layoutRules
 * placeLabels, as the key dimensions do, decision 0250). A marker is a small dot in its state's colour on the part; the
 * pointer on it opens its text above it, and a click on a mark selects its part. Placed again only when the camera,
 * the view or the marks change.
 */
function StaticMarks({ marks, placing }: { marks: StaticMark[]; placing: boolean }) {
  const [hovered, setHovered] = useState<string | null>(null)
  useEffect(() => { if (hovered && !marks.some((m) => m.id === hovered)) setHovered(null) }, [marks, hovered])
  const labelEls = useRef(new Map<string, HTMLDivElement>())
  const dotEls = useRef(new Map<string, HTMLSpanElement>())
  const hoverEl = useRef<HTMLDivElement>(null)
  // each label's size, measured once per text: the layer places them every time the camera moves
  const sizes = useRef(new Map<string, { text: string; size: Size2D }>())
  const seen = useRef<{ m: number[]; w: number; h: number; marks: StaticMark[] | null; hovered: string | null }>({ m: [], w: 0, h: 0, marks: null, hovered: null })
  const order = useMemo(() => marks.filter((m) => m.kind === 'label').map((m) => m.id), [marks])
  const byId = useMemo(() => new Map(marks.map((m) => [m.id, m])), [marks])

  useFrame(({ camera, size }) => {
    camera.updateMatrixWorld()
    const m = [...camera.matrixWorld.elements, ...camera.projectionMatrix.elements]
    const s = seen.current
    if (s.marks === marks && s.hovered === hovered && s.w === size.width && s.h === size.height && m.every((v, i) => v === s.m[i])) return
    seen.current = { m, w: size.width, h: size.height, marks, hovered }
    const items = order.map((id) => {
      const mark = byId.get(id)!
      const el = labelEls.current.get(id)
      let known = sizes.current.get(id)
      if (el && (!known || known.text !== mark.text || known.size.width === 0)) {
        known = { text: mark.text, size: { width: el.offsetWidth, height: el.offsetHeight } }
        sizes.current.set(id, known)
      }
      const box = known?.size ?? { width: 0, height: 0 }
      const p = onView(mark.at.labelAt, camera, size)
      return { id, size: box, anchor: p && { x: p.x, y: p.y - mark.at.lift - box.height / 2 } }
    })
    const at = placeLabels(items, size, { margin: EDGE_PX })
    const gaveWay = new Set<string>()
    for (const { id, size: box } of items) {
      const el = labelEls.current.get(id)
      const p = at.get(id) ?? null
      if (!p) gaveWay.add(id)
      if (!el) continue
      el.dataset.placed = p ? 'true' : 'false'
      el.style.visibility = p ? 'visible' : 'hidden'
      if (p) el.style.transform = `translate(${Math.round(p.x - box.width / 2)}px, ${Math.round(p.y - box.height / 2)}px)`
    }
    let hoverAt: Point2D | null = null
    for (const mark of marks) {
      const dot = dotEls.current.get(mark.id)
      if (!dot) continue
      // a label that found room needs no marker; one that gave way leaves its marker
      const p = mark.kind === 'marker' || gaveWay.has(mark.id) ? onView(mark.at.markerAt, camera, size) : null
      dot.style.visibility = p ? 'visible' : 'hidden'
      if (p) dot.style.transform = `translate(${Math.round(p.x - MARKER_PX / 2)}px, ${Math.round(p.y - MARKER_PX / 2)}px)`
      if (mark.id === hovered) hoverAt = p
    }
    const card = hoverEl.current
    if (card) {
      card.style.visibility = hoverAt ? 'visible' : 'hidden'
      if (hoverAt) {
        const box = { width: card.offsetWidth, height: card.offsetHeight }
        const [x, y] = clampCentre(hoverAt.x, hoverAt.y - MARKER_PX - box.height / 2, box, size, EDGE_PX)
        card.style.transform = `translate(${Math.round(x - box.width / 2)}px, ${Math.round(y - box.height / 2)}px)`
      }
    }
  })
  const keepLabel = useCallback((id: string) => (el: HTMLDivElement | null) => { if (el) labelEls.current.set(id, el); else labelEls.current.delete(id) }, [])
  const keepDot = useCallback((id: string) => (el: HTMLSpanElement | null) => { if (el) dotEls.current.set(id, el); else dotEls.current.delete(id) }, [])
  const leave = (id: string) => () => setHovered((h) => (h === id ? null : h))
  const shown = hovered ? byId.get(hovered) : undefined
  const pointer = placing ? 'none' : 'auto'
  return (
    <Html fullscreen calculatePosition={coverView} style={{ pointerEvents: 'none' }} zIndexRange={HTML_Z_RANGE}>
      {marks.map((m) => (
        <span
          key={`dot:${m.id}`}
          ref={keepDot(m.id)}
          data-testid="static-marker"
          data-board-id={m.id}
          data-state={m.state}
          data-loud={m.kind === 'label' ? 'true' : 'false'}
          aria-label={m.text}
          onPointerEnter={() => setHovered(m.id)}
          onPointerLeave={leave(m.id)}
          onClick={(e) => { e.stopPropagation(); selectPart(m.id) }}
          onPointerDown={stop} onPointerUp={stop} onPointerMove={stop} onDoubleClick={stop} onContextMenu={stop}
          style={{
            position: 'absolute', left: 0, top: 0, visibility: 'hidden', zIndex: 1,
            width: MARKER_PX, height: MARKER_PX, borderRadius: '50%', boxSizing: 'border-box',
            background: m.color, border: '2px solid rgba(24,24,27,0.9)', boxShadow: '0 0 0 1px rgba(244,244,245,0.35)',
            pointerEvents: pointer, cursor: 'pointer'
          }}
        />
      ))}
      {marks.filter((m) => m.kind === 'label').map((m) => (
        <div
          key={`label:${m.id}`}
          ref={keepLabel(m.id)}
          data-testid="static-label"
          data-board-id={m.id}
          data-loud="true"
          data-path={m.path ? 'true' : undefined}
          title={m.full}
          // a click on the label selects its part (the overlay itself never takes clicks)
          onClick={(e) => { e.stopPropagation(); selectPart(m.id) }}
          onPointerDown={stop} onPointerUp={stop} onPointerMove={stop} onDoubleClick={stop} onContextMenu={stop}
          style={{ ...labelStyle(m), position: 'absolute', left: 0, top: 0, visibility: 'hidden', zIndex: 2, pointerEvents: pointer, cursor: 'pointer' }}
        >
          {m.text}
        </div>
      ))}
      <div
        ref={hoverEl}
        data-testid="static-marker-text"
        data-board-id={shown?.id}
        style={{ ...(shown ? labelStyle(shown) : {}), position: 'absolute', left: 0, top: 0, zIndex: 3, pointerEvents: 'none', visibility: 'hidden', display: shown ? 'block' : 'none' }}
      >
        {shown?.text}
      </div>
    </Html>
  )
}

/**
 * What the selected board's supports are counted across, where it is, with its width: a gap
 * something explains (glue bed, hardware: light), air that carries nothing (dark), and a joint
 * across air (amber, a mistake), and an end contact nothing holds (amber: no support). services/static-sim
 * SupportGap, SupportAir and UnprovenSupport.
 */
function GapMarkers({ r }: { r: BoardStatic }) {
  const { t, i18n } = useTranslation()
  const mm = (v: number): string => fmt(v, i18n.language)
  const marks = [
    ...(r.gaps ?? []).map((g) => ({ at: g.at, kind: 'gap', text: t(g.because === 'glued' ? 'sim.gapGlued' : g.because === 'bed' ? 'sim.gapBed' : 'sim.gapBridged', { mm: mm(g.mm) }) })),
    ...(r.air ?? []).map((a) => ({
      at: a.at,
      kind: a.kind === 'joint' ? 'jointAir' : 'air',
      text: a.kind === 'joint' ? t('sim.jointAirShort', { type: t(`joints.${a.jointType}`), mm: mm(a.mm) }) : t('sim.airShort', { mm: mm(a.mm) })
    })),
    // an end reaching in without a groove, a groove the outputs cannot cut (decision 0090): said by its kind
    ...(r.unproven ?? []).map((u) => ({ at: u.at, kind: 'jointAir', contact: u.kind, text: u.kind === 'overlap' || u.kind === 'grooveFault'
      ? `${t('sim.unprovenShort', { class: t(`sim.contact.class.${u.class ?? 'unknown'}`) })} · ${t(`sim.unprovenKindShort.${u.kind}`)}`
      : t('sim.unprovenShort', { class: t(`sim.contact.class.${u.class ?? 'unknown'}`) }) }))
  ]
  const look = {
    gap: { background: 'rgba(244,244,245,0.9)', color: '#3f3f46', border: '1px solid #a1a1aa' },
    air: { background: 'rgba(24,24,27,0.92)', color: '#e4e4e7', border: '1px dashed #a1a1aa' },
    jointAir: { background: 'rgba(24,24,27,0.92)', color: STATE_COLORS.warning.soft, border: `1px solid ${WARNING_COLOR}` }
  } as const
  return (
    <>
      {marks.map((m, i) => (
        <Html key={i} position={[m.at.x, m.at.y, m.at.z]} zIndexRange={HTML_Z_RANGE} style={{ pointerEvents: 'none', whiteSpace: 'nowrap' }}>
          <div
            data-testid="static-gap"
            data-kind={m.kind}
            data-contact={'contact' in m ? m.contact : undefined}
            style={{ transform: 'translate(-50%, -50%)', ...look[m.kind as keyof typeof look], borderRadius: 3, padding: '0 5px', fontSize: 10, fontWeight: 600, lineHeight: '15px', userSelect: 'none' }}
          >
            {m.text}
          </div>
        </Html>
      ))}
    </>
  )
}

/** One placed load: a downward arrow onto its patch, with its weight. */
function LoadArrow({ board, load, r, scale, labels }: { board: Board; load: NonNullable<Board['loads']>[number]; r: BoardStatic; scale: number; labels: boolean }) {
  const { t } = useTranslation()
  const corners = useMemo(() => {
    const map = faceToWorld(board)
    if (!map) return null
    return [[load.x, load.z], [load.x + load.w, load.z], [load.x + load.w, load.z + load.d], [load.x, load.z + load.d]].map(([px, pz]) => map(px, pz))
  }, [board, load.x, load.z, load.w, load.d])
  const outline = useMemo(() => {
    if (!corners) return null
    const cx = corners.reduce((s, p) => s + p.x, 0) / 4, cz = corners.reduce((s, p) => s + p.z, 0) / 4
    return new THREE.BufferGeometry().setFromPoints(corners.map((p) => new THREE.Vector3(p.x - cx, 0.8, p.z - cz)))
  }, [corners])
  useEffect(() => () => outline?.dispose(), [outline])
  if (!corners || !outline) return null
  const cx = corners.reduce((s, p) => s + p.x, 0) / 4, cz = corners.reduce((s, p) => s + p.z, 0) / 4
  const dy = isLying(r) ? displacement(r, frameOf(r), nodeNear(r, { x: cx, y: r.box.y1, z: cz }), scale)[2] : 0
  return (
    <group position={[cx, r.box.y1 + INFLATE_MM + dy, cz]} userData={{ staticLoadArrow: load.id, boardId: board.id, kg: load.kg }}>
      <mesh position={[0, ARROW_HEAD_MM / 2, 0]} rotation={[Math.PI, 0, 0]} renderOrder={MARKER_RENDER_ORDER} raycast={noRaycast}>
        <coneGeometry args={[7, ARROW_HEAD_MM, 18]} />
        <meshBasicMaterial color={LOAD_COLOR} transparent depthTest={false} depthWrite={false} />
      </mesh>
      <mesh position={[0, ARROW_HEAD_MM + ARROW_SHAFT_MM / 2, 0]} renderOrder={MARKER_RENDER_ORDER} raycast={noRaycast}>
        <cylinderGeometry args={[1.8, 1.8, ARROW_SHAFT_MM, 8]} />
        <meshBasicMaterial color={LOAD_COLOR} transparent depthTest={false} depthWrite={false} />
      </mesh>
      <lineLoop geometry={outline} renderOrder={MARKER_RENDER_ORDER} raycast={noRaycast}>
        <lineBasicMaterial color={LOAD_COLOR} transparent depthTest={false} depthWrite={false} />
      </lineLoop>
      {labels && (
        <Html position={[0, ARROW_HEAD_MM + ARROW_SHAFT_MM + 4, 0]} zIndexRange={HTML_Z_RANGE} style={{ pointerEvents: 'none', whiteSpace: 'nowrap' }}>
          <div
            data-testid="static-load-label"
            data-board-id={board.id}
            style={{
              transform: 'translate(-50%, -100%)',
              background: 'rgba(244,244,245,0.95)', color: '#18181b', borderRadius: 3,
              padding: '0 5px', fontSize: 10, fontWeight: 700, lineHeight: '15px', userSelect: 'none'
            }}
          >
            {t('sim.loadArrow', { kg: load.kg })}
          </div>
        </Html>
      )}
    </group>
  )
}

/** Arrows for every load placed on a visible board. */
function PlacedLoads({ results, scale, labels }: { results: Map<string, BoardStatic>; scale: number; labels: boolean }) {
  const assemblies = useProjectStore((s) => s.project.assemblies)
  const hidden = useViewHidden()
  return (
    <>
      {assemblies.filter(assemblyCounts).flatMap((a) => a.boards.flatMap((b) => {
        const r = hidden.has(b.id) ? undefined : results.get(b.id)
        // only lying boards carry placed loads (services/static-sim.ts ownLoads)
        if (!r || !b.loads?.length || !isLying(r)) return []
        return b.loads.map((l) => <LoadArrow key={l.id} board={b} load={l} r={r} scale={scale} labels={labels} />)
      }))}
    </>
  )
}

/** Esc (or switching statics off) leaves the "Last setzen" mode; the canvas shows a crosshair meanwhile. */
function usePlacementMode(placing: boolean): void {
  const gl = useThree((s) => s.gl)
  useEffect(() => {
    if (!placing) return
    const canvas = gl.domElement
    const before = canvas.style.cursor
    canvas.style.cursor = 'crosshair'
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.preventDefault()   // handled: the global Esc (deselect) must not run as well
      useStaticStore.getState().setPlacingLoad(false)
    }
    window.addEventListener('keydown', onKey, true)
    return () => { window.removeEventListener('keydown', onKey, true); canvas.style.cursor = before }
  }, [placing, gl])
  useEffect(() => () => useStaticStore.getState().setPlacingLoad(false), [])
}

/** Heat map of the load simulation, drawn on the boards. */
function StaticHeatMap() {
  // worked out in the background (store/useCheckRuns, decision 0260): the last run stays drawn until the next is there
  const sim = useStaticSimulation()
  return sim ? <StaticHeatMapOf sim={sim} /> : null
}

function StaticHeatMapOf({ sim }: { sim: StaticSimulation }) {
  const { t, i18n } = useTranslation()
  const showDeformation = useStaticStore((s) => s.showDeformation)
  const mode = useStaticStore((s) => s.resultType)
  const contours = useStaticStore((s) => s.showContours)
  const scaleMode = useStaticStore((s) => s.scaleMode)
  // placing a load changes the design: never in the assembly workspace (store/designLock.ts)
  const locked = useDesignLocked()
  const placing = useStaticStore((s) => s.placingLoad) && !locked
  const placeKg = useStaticStore((s) => s.placeKg)
  const selectedBoardIds = useUIStore((s) => s.selectedBoardIds)
  // the simulation covers the whole furniture; parts the assembly step view hides get no colour
  const hidden = useViewHidden()
  // in the four-view layout the labels are drawn in the 3D quadrant only, so each shows once (S30)
  const forcedView = useContext(CanvasViewContext)
  const labels = forcedView === null || forcedView === '3d'
  // the load path the statics view shows (level 2 and 3): the part chosen and the parts its load goes through
  const focusId = useUIStore((s) => (s.showStaticSummary && s.staticFocus.level > 1 ? s.staticFocus.boardId : null))
  const path = useMemo(() => (focusId && sim.results.has(focusId) ? chainIds(loadChain(sim, focusId)) : null), [sim, focusId])
  usePlacementMode(placing)
  // One material for all boards: colour and opacity come per vertex
  const material = useMemo(() => new THREE.MeshLambertMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -4
  }), [])
  useEffect(() => () => material.dispose(), [material])

  const scale = showDeformation ? DEFORMATION_SCALE : 0
  const modelMax = useMemo(() => modelFieldMax(sim, mode), [sim, mode])
  const rangeTop = scaleMode === 'absolute' ? 1 : scaleMode === 'model' ? modelMax : null
  const shown = useMemo(() => [...sim.results.values()].filter((r) => !hidden.has(r.boardId)), [sim, hidden])
  // what each part says on the model (utils/staticMarks, decision 0285): a label for what fails, the selected part and
  // the load path; a marker for what is quiet; the labels in the order they take their places
  const marks = useMemo(() => {
    const lang = i18n.language
    const tr: Translate = (k, p) => t(k, p ?? {})
    const ranked: { r: BoardStatic; selected: boolean; onPath: boolean; mark: StaticMark }[] = []
    for (const r of shown) {
      const onPath = !!path?.has(r.boardId)
      if (path && !onPath) continue
      const selected = selectedBoardIds.includes(r.boardId)
      const full = staticLabel(r, selected || onPath, mode, tr, lang)
      const kind = markKind(r, full, { selected, onPath })
      if (!kind || full === null) continue
      const loud = kind === 'label'
      // the label of what fails says what fails, and counts what is quiet about the part; the selected part and the
      // load path say it all, but why a part is not checked in a few words: the whole sentence is on hover
      const text = (!loud ? null : staticLabel(r, selected || onPath, mode, tr, lang, selected || onPath ? { short: true } : { quietAsCount: true })) ?? full
      const state = loud ? 'loud' : quietState(r)
      ranked.push({ r, selected, onPath, mark: {
        id: r.boardId, kind, text, full, path: onPath,
        color: loud ? accentColor(r) : STATE_COLORS[state === 'warning' ? 'warning' : 'unknown'].screen,
        breaks: breaksAt(r, mode),
        state,
        at: markPlace(r, mode, scale, loud)
      } })
    }
    return ranked.sort((a, b) => (a.mark.kind === b.mark.kind ? labelRank(a, b) : a.mark.kind === 'label' ? -1 : 1)).map((x) => x.mark)
  }, [shown, path, selectedBoardIds, mode, scale, t, i18n.language])
  const placeOf = useMemo(() => new Map(marks.map((m) => [m.id, m.at])), [marks])
  return (
    <group name="static-heatmap" userData={{ simulationMs: sim.durationMs, solved: sim.solved, labels }}>
      {shown.map((r) => (
        <BoardHeat
          key={r.boardId}
          result={r}
          scale={scale}
          mode={mode}
          rangeTop={rangeTop}
          contours={contours}
          selected={selectedBoardIds.includes(r.boardId)}
          placing={placing}
          placeKg={placeKg}
          material={material}
          focus={path ? (path.has(r.boardId) ? 'path' : 'off') : undefined}
          labels={labels}
          at={placeOf.get(r.boardId) ?? null}
        />
      ))}
      {labels && marks.length > 0 && <StaticMarks marks={marks} placing={placing} />}
      <PlacedLoads results={sim.results} scale={scale} labels={labels} />
    </group>
  )
}

/**
 * Static overlay: the 2D load simulation as an FE-style field on the boards (stress or
 * deflection), contour lines, a ring and label at the maximum of each board that fails,
 * a marker on each part with something quiet to say, the supports of the selected board,
 * placed loads as arrows, optionally the deformed shape.
 */
export function StaticOverlay3D() {
  const showStaticOverlay = useUIStore((s) => s.showStaticOverlay)
  return showStaticOverlay ? <StaticHeatMap /> : null
}
