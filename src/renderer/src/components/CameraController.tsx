import { useEffect, useRef, useMemo } from 'react'
import { useThree, useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { useUIStore, useCanvasView } from '../store/useUIStore'
import { useProjectStore } from '../store/useProjectStore'
import type { ViewMode } from '../types/measurement'
import { fitBounds, fitInsets, type Insets } from './layout/layoutRules'
import { GESTURE_GAP_MS, WheelClassifier, cameraDragFor, installRightPress, wheelPixels, zoomFactor, type CameraDrag } from '../utils/canvasInput'
import { isDragActive } from '../utils/transformLock'
import { isHoveringGizmo } from '../utils/gizmoHover'
import { assemblyCounts } from '../utils/activeParts'

/**
 * Orthographic camera configuration per 2D view.
 * Position is far along the viewing axis; up defines screen-Y.
 */
export interface OrthoConfig {
  position: [number, number, number]
  up: [number, number, number]
}

export const ORTHO_CONFIGS: Record<Exclude<ViewMode, '3d'>, OrthoConfig> = {
  front: { position: [0, 0, 10000], up: [0, 1, 0] },
  side:  { position: [10000, 0, 0], up: [0, 1, 0] },
  top:   { position: [0, 10000, 0], up: [0, 0, -1] }
}

const INITIAL_ORTHO_ZOOM = 2
/** Ortho zoom in screen px per mm: 0.01 shows 100 m across a 1000 px view, 300 shows 3 mm. */
const ORTHO_ZOOM_MIN = 0.01
const ORTHO_ZOOM_MAX = 300
/** Fit view: room around the model for dimension lines (mm); the overlays over the view are left free by insets
 *  (fitInsets, decision 0288) */
export const FIT_PAD_MM = 60
/** Where the 3D view looks from when it frames the model: from the front right, a little above (a direction, not a length) */
export const FIT_3D_FROM: readonly [number, number, number] = [0.6, 0.5, 0.8]
/**
 * What lies over a view and is left free by framing (decision 0288): the overlays the canvas marks `data-canvas-inset`
 * (the HUD, the statics legend, the floating properties card), the tool strip, the assembly timeline and the right
 * column where it lies over the canvas
 */
export const OVERLAYS = '[data-canvas-inset], [role="toolbar"][aria-orientation="vertical"], [data-testid="assembly-timeline"], [data-testid="right-column"][data-mode="overlay"]'
/** Ortho zoom per mouse wheel notch */
const WHEEL_ZOOM_STEP = 1.08
/** 3D: how much nearer one mouse wheel notch brings the camera (as OrbitControls had it: 0.95 of the distance) */
const WHEEL_DOLLY_STEP = 1 / 0.95
/** Pointer travel (px) above which a ⌥-drag swallows the click at its end */
const CLICK_MAX_TRAVEL_PX = 4

const Y_UP = new THREE.Vector3(0, 1, 0)

/**
 * Manages camera switching based on activeView.
 * Orthographic cameras for front/side/top, perspective for 3D.
 * The mouse (utils/canvasInput cameraDragFor, decision 0256): the wheel zooms towards the cursor in every view;
 * a right drag orbits in 3D round the part under the pointer (over empty space the middle of the parts in view)
 * and pans a 2D view; ⇧ + right drag pans; ⌥ + left drag does the same for a trackpad or a one-button mouse; the
 * middle button pans as a fallback. A pan moves the target with the camera. OrbitControls keep the target and
 * the touch gestures; every mouse gesture is taken here.
 * Trackpad (utils/canvasInput): two-finger scroll pans, pinch zooms towards
 * the cursor, ⌥ + scroll orbits in 3D.
 */
export function CameraController({ orbitRef, containerRef }: {
  orbitRef?: React.RefObject<any>
  /** The element around the R3F canvas (UnifiedCanvas) — ⌥-drag listens there */
  containerRef?: React.RefObject<HTMLDivElement | null>
}) {
  const activeView = useCanvasView()
  const fitViewTrigger = useUIStore((s) => s.fitViewTrigger)
  const { set, size, camera: defaultCamera, gl, scene } = useThree()
  const perspCameraRef = useRef<THREE.PerspectiveCamera | null>(null)

  // Always-current canvas size — avoids stale closure in fitView effect (critical in quad mode)
  const sizeRef = useRef(size)
  useEffect(() => { sizeRef.current = size }, [size])

  // Persist zoom and pan target per ortho view across tab switches
  const viewState = useRef<Record<string, { zoom: number; target: THREE.Vector3 }>>({
    front: { zoom: INITIAL_ORTHO_ZOOM, target: new THREE.Vector3(0, 0, 0) },
    side:  { zoom: INITIAL_ORTHO_ZOOM, target: new THREE.Vector3(0, 0, 0) },
    top:   { zoom: INITIAL_ORTHO_ZOOM, target: new THREE.Vector3(0, 0, 0) }
  })

  // Pan drag tracking
  const panDrag = useRef({ active: false, startX: 0, startY: 0, startTarget: new THREE.Vector3() })

  // Create one orthographic camera per 2D view
  const orthoCameras = useMemo(() => {
    const cams: Record<string, THREE.OrthographicCamera> = {}
    for (const [key, config] of Object.entries(ORTHO_CONFIGS)) {
      const cam = new THREE.OrthographicCamera(
        -size.width / 2, size.width / 2,
        size.height / 2, -size.height / 2,
        1, 20000
      )
      cam.position.set(...config.position)
      cam.up.set(...config.up)
      cam.lookAt(0, 0, 0)
      cam.zoom = INITIAL_ORTHO_ZOOM
      cam.updateProjectionMatrix()
      cams[key] = cam
    }
    return cams
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Save perspective camera on first render
  useEffect(() => {
    if (defaultCamera instanceof THREE.PerspectiveCamera) {
      perspCameraRef.current = defaultCamera
    }
  }, [defaultCamera])

  // Update ortho frustum on resize
  useEffect(() => {
    for (const cam of Object.values(orthoCameras)) {
      cam.left = -size.width / 2
      cam.right = size.width / 2
      cam.top = size.height / 2
      cam.bottom = -size.height / 2
      cam.updateProjectionMatrix()
    }
  }, [size, orthoCameras])

  // Every view is framed the first time it is shown after a project load (decision 0278): a load frames the view
  // that is active, and each other view keeps the project it was last framed for, so its first showing frames it
  // and a later one finds it as the person left it. A controller that mounts before any load (the start) counts
  // its views as framed: nothing was loaded to frame; one that mounts after a load (a layout switch) frames on
  // mount (below) and on each first showing.
  const framedFor = useRef<Partial<Record<ViewMode, string>> | null>(null)
  if (framedFor.current === null) {
    const id = useProjectStore.getState().project.id
    framedFor.current = useUIStore.getState().fitViewTrigger === 0 ? { front: id, side: id, top: id, '3d': id } : {}
  }
  const markFramed = (): void => { framedFor.current![activeView] = useProjectStore.getState().project.id }

  // Switch camera when activeView changes
  useEffect(() => {
    if (activeView === '3d') {
      if (perspCameraRef.current) {
        set({ camera: perspCameraRef.current })
      }
    } else {
      const cam = orthoCameras[activeView]
      if (cam) {
        const vs = viewState.current[activeView]
        cam.zoom = vs.zoom
        cam.updateProjectionMatrix()
        set({ camera: cam })
      }
    }
    // the first showing of this view since the project was loaded: frame the model, as the load did the view then active
    if (framedFor.current![activeView] !== useProjectStore.getState().project.id) {
      framed.current = null
      frameNow()
    }
  }, [activeView, set, orthoCameras]) // eslint-disable-line react-hooks/exhaustive-deps

  // Keep ortho camera positioned at target + view offset each frame
  useFrame(() => {
    if (activeView === '3d') return
    const cam = orthoCameras[activeView]
    const config = ORTHO_CONFIGS[activeView as Exclude<ViewMode, '3d'>]
    const vs = viewState.current[activeView]
    if (!cam || !config || !vs) return

    // Camera sits at target + the view direction offset
    cam.position.set(
      vs.target.x + config.position[0],
      vs.target.y + config.position[1],
      vs.target.z + config.position[2]
    )
    cam.lookAt(vs.target)
    cam.updateProjectionMatrix()
  })

  // Fit-to-view: triggered by UIStore.fitViewTrigger increment — by F, the
  // palette and every project load (App). Also runs when this controller
  // mounts after a trigger (layout switch), so a new quadrant starts framed.
  // A load frames the active view here; the others on their first showing (framedFor above).
  // An empty project frames the first metre from the origin.
  // A frame request (UIStore.frameParts: a row of the statics view) frames only those parts, the same way.
  const framed = useRef<string[] | null>(null)
  const fitBoundsNow = () => {
    const boards = useProjectStore.getState().project.assemblies.filter(assemblyCounts).flatMap((a) => a.boards)
    const only = framed.current ? new Set(framed.current) : null
    const chosen = only ? boards.filter((b) => only.has(b.id)) : boards
    return fitBounds(chosen.length ? chosen : boards)
  }

  /** How far framing keeps the model from each side of this view (px): the overlays over it, measured now */
  const viewInsets = (): Insets => {
    const canvas = gl.domElement
    const r = canvas.getBoundingClientRect()
    const area = canvas.closest('[data-canvas-area]')
    const rects = area ? [...area.querySelectorAll(OVERLAYS)].map((el) => el.getBoundingClientRect()).filter((b) => b.width > 0 && b.height > 0) : []
    return fitInsets({ left: r.left, top: r.top, right: r.right, bottom: r.bottom }, rects)
  }

  /** Frames the model with the orbit camera; false while OrbitControls don't drive it yet. The model fits the view
   *  less its insets, centred in what they leave free. */
  const fit3d = (): boolean => {
    const controls = orbitRef?.current
    if (!controls || controls.object !== perspCameraRef.current) return false
    const { minX, maxX, minY, maxY, minZ, maxZ } = fitBoundsNow()
    const centerX = (minX + maxX) / 2
    const centerY = (minY + maxY) / 2
    const centerZ = (minZ + maxZ) / 2
    const spanMax = Math.max(maxX - minX, maxY - minY, maxZ - minZ)
    const radius = spanMax / 2 + FIT_PAD_MM
    // as far as the whole view would need, farther by what the insets take of its height (or width, when narrower)
    const { width: w, height: h } = sizeRef.current
    const inset = viewInsets()
    const usableW = Math.max(1, w - inset.left - inset.right), usableH = Math.max(1, h - inset.top - inset.bottom)
    const camDist = Math.max(500, radius * 2.5) * (w > 0 && h > 0 ? Math.max(1, h / Math.min(usableH, usableW)) : 1)
    const offset = new THREE.Vector3(...FIT_3D_FROM).multiplyScalar(camDist)
    // the middle of the model lies in the middle of what the insets leave free
    const cam = controls.object as THREE.PerspectiveCamera
    const perPx = h > 0 ? (2 * offset.length() * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))) / h : 0
    const forward = offset.clone().negate().normalize()
    const right = new THREE.Vector3().crossVectors(forward, Y_UP).normalize()
    const up = new THREE.Vector3().crossVectors(right, forward)
    const shift = right.multiplyScalar(-((inset.left - inset.right) / 2) * perPx).addScaledVector(up, ((inset.top - inset.bottom) / 2) * perPx)
    controls.target.set(centerX, centerY, centerZ).add(shift)
    controls.object.position.copy(controls.target).add(offset)
    controls.update()
    return true
  }

  // A 3D fit requested in the same tick as the switch to 3D (e.g. a project
  // load that also picks the 3D view) finds OrbitControls still bound to the
  // previous ortho camera; it waits here until they drive the orbit camera.
  const pendingFit3d = useRef(false)
  useFrame(() => {
    if (pendingFit3d.current && activeView === '3d' && fit3d()) pendingFit3d.current = false
  })

  useEffect(() => {
    if (fitViewTrigger === 0) return
    framed.current = null
    frameNow()
  }, [fitViewTrigger]) // eslint-disable-line react-hooks/exhaustive-deps

  // Framing the parts a row of the statics view asks for (S31): in every view, as F frames the model
  // (a request made before this view existed is not repeated: a new quadrant starts with the whole model)
  const frameRequest = useUIStore((s) => s.frameRequest)
  const frameSeen = useRef(frameRequest.n)
  useEffect(() => {
    if (frameRequest.n === frameSeen.current) return
    frameSeen.current = frameRequest.n
    framed.current = frameRequest.ids
    frameNow()
  }, [frameRequest.n]) // eslint-disable-line react-hooks/exhaustive-deps

  /** Frames what fitBoundsNow gives: the model, or the parts of a frame request */
  function frameNow(): void {
    markFramed()
    if (activeView === '3d') {
      pendingFit3d.current = !fit3d()
      return
    }
    pendingFit3d.current = false

    const { minX, maxX, minY, maxY, minZ, maxZ } = fitBoundsNow()
    const centerX = (minX + maxX) / 2
    const centerY = (minY + maxY) / 2
    const centerZ = (minZ + maxZ) / 2
    const pad = FIT_PAD_MM

    let spanA: number, spanB: number, tX: number, tY: number, tZ: number
    if (activeView === 'front') {
      spanA = maxX - minX + pad * 2; spanB = maxY - minY + pad * 2
      tX = centerX; tY = centerY; tZ = 0
    } else if (activeView === 'side') {
      spanA = maxZ - minZ + pad * 2; spanB = maxY - minY + pad * 2
      tX = 0; tY = centerY; tZ = centerZ
    } else {
      spanA = maxX - minX + pad * 2; spanB = maxZ - minZ + pad * 2
      tX = centerX; tY = 0; tZ = centerZ
    }
    // the view less what lies over it (decision 0288): the model fits what the insets leave free, in its middle
    const currentSize = sizeRef.current
    const inset = viewInsets()
    const usableW = Math.max(1, currentSize.width - inset.left - inset.right)
    const usableH = Math.max(1, currentSize.height - inset.top - inset.bottom)
    const newZoom = Math.max(ORTHO_ZOOM_MIN, Math.min(ORTHO_ZOOM_MAX,
      Math.min(usableW / spanA, usableH / spanB)
    ))
    const vs = viewState.current[activeView]
    vs.target.set(tX, tY, tZ)
    vs.zoom = newZoom
    const cam = orthoCameras[activeView]
    if (cam) {
      cam.zoom = newZoom
      cam.updateProjectionMatrix()
      syncOrtho(activeView)
      panOrthoBy(activeView, (inset.left - inset.right) / 2, (inset.top - inset.bottom) / 2)
    }
  }

  /** NDC of a client position on this canvas */
  const toNdc = (clientX: number, clientY: number): THREE.Vector2 => {
    const rect = gl.domElement.getBoundingClientRect()
    return new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    )
  }

  /** Put an ortho camera at its view target now, not only next frame — so a
   *  second wheel event in the same frame unprojects with the moved camera. */
  const syncOrtho = (view: Exclude<ViewMode, '3d'>): void => {
    const cam = orthoCameras[view]
    const config = ORTHO_CONFIGS[view]
    const { target } = viewState.current[view]
    cam.position.set(target.x + config.position[0], target.y + config.position[1], target.z + config.position[2])
    cam.lookAt(target)
    cam.updateMatrixWorld()
  }

  /** Ortho: zoom by `factor`, keeping the world point under the cursor in place. */
  const zoomOrthoAt = (view: Exclude<ViewMode, '3d'>, factor: number, clientX: number, clientY: number): void => {
    const cam = orthoCameras[view]
    const vs = viewState.current[view]
    const ndc = toNdc(clientX, clientY)
    const before = new THREE.Vector3(ndc.x, ndc.y, 0).unproject(cam)
    cam.zoom = Math.max(ORTHO_ZOOM_MIN, Math.min(ORTHO_ZOOM_MAX, cam.zoom * factor))
    cam.updateProjectionMatrix()
    const after = new THREE.Vector3(ndc.x, ndc.y, 0).unproject(cam)
    vs.target.add(before.sub(after))
    vs.zoom = cam.zoom
    syncOrtho(view)
  }

  /** Ortho: move the view as if the content were dragged by (dx, dy) screen px. */
  const panOrthoBy = (view: Exclude<ViewMode, '3d'>, dx: number, dy: number): void => {
    const cam = orthoCameras[view]
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0).normalize()
    const up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1).normalize()
    viewState.current[view].target
      .addScaledVector(right, -dx / cam.zoom)
      .addScaledVector(up, dy / cam.zoom)
    syncOrtho(view)
  }

  /** OrbitControls while they drive the orbit camera, else null. */
  const orbitControls = (): any => {
    const c = orbitRef?.current
    return c && c.object === perspCameraRef.current && c.enabled !== false ? c : null
  }

  /** The parts that count as this scene draws them: the meshes named after a board, shown */
  const partMeshes = (): THREE.Object3D[] => {
    const ids = new Set(useProjectStore.getState().project.assemblies.filter(assemblyCounts).flatMap((a) => a.boards.map((b) => b.id)))
    const out: THREE.Object3D[] = []
    scene.traverseVisible((o) => { if ((o as THREE.Mesh).isMesh && ids.has(o.name)) out.push(o) })
    return out
  }

  /** 3D: the ray through a client position, and the nearest point of a part on it (null over empty space) */
  const rayAt = (cam: THREE.Camera, clientX: number, clientY: number): { ray: THREE.Ray; hit: THREE.Vector3 | null } => {
    const caster = new THREE.Raycaster()
    caster.setFromCamera(toNdc(clientX, clientY), cam)
    const first = caster.intersectObjects(partMeshes(), false)[0]
    return { ray: caster.ray, hit: first ? first.point.clone() : null }
  }

  /** 3D: what an orbit turns round (decision 0256): the part under the pointer; over empty space the middle of the
   *  parts in view; with none in view, the target (the middle of the view). */
  const orbitPivot = (c: any, clientX: number, clientY: number): THREE.Vector3 => {
    const cam = c.object as THREE.PerspectiveCamera
    const { hit } = rayAt(cam, clientX, clientY)
    if (hit) return hit
    cam.updateMatrixWorld()
    const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse))
    const seen = new THREE.Box3()
    for (const m of partMeshes()) {
      const b = new THREE.Box3().setFromObject(m)
      if (frustum.intersectsBox(b)) seen.union(b)
    }
    return seen.isEmpty() ? c.target.clone() : seen.getCenter(new THREE.Vector3())
  }

  /** 3D: how far in front of the camera a pan grabs: the part under the pointer, else the target */
  const panDepth = (c: any, clientX: number, clientY: number): number => {
    const cam = c.object as THREE.PerspectiveCamera
    const { hit } = rayAt(cam, clientX, clientY)
    const dir = cam.getWorldDirection(new THREE.Vector3())
    const depth = hit ? hit.clone().sub(cam.position).dot(dir) : 0
    return depth > 1 ? depth : cam.position.distanceTo(c.target)
  }

  /**
   * 3D: orbit by a drag of (dx, dy) px round `pivot`: the camera and the target turn about the vertical through the
   * pivot and about the camera's horizontal axis through it, so the pivot stays where it is on the screen. As fast
   * as OrbitControls turn; the view never tips over the top or the bottom.
   */
  const orbitAround = (pivot: THREE.Vector3, dx: number, dy: number): void => {
    const c = orbitControls()
    if (!c) return
    const cam = c.object as THREE.PerspectiveCamera
    const h = gl.domElement.clientHeight || 1
    const offset = cam.position.clone().sub(c.target)
    const r = offset.length() || 1
    const phi = Math.acos(THREE.MathUtils.clamp(offset.y / r, -1, 1))
    const eps = 1e-3
    const lo = Math.max(c.minPolarAngle ?? 0, eps), hi = Math.min(c.maxPolarAngle ?? Math.PI, Math.PI - eps)
    const dPhi = THREE.MathUtils.clamp(phi - (2 * Math.PI * dy) / h, lo, hi) - phi
    const dTheta = -(2 * Math.PI * dx) / h
    const across = new THREE.Vector3().crossVectors(Y_UP, offset)
    const turn = new THREE.Quaternion().setFromAxisAngle(Y_UP, dTheta)
    if (across.lengthSq() > 1e-12) turn.multiply(new THREE.Quaternion().setFromAxisAngle(across.normalize(), dPhi))
    cam.position.sub(pivot).applyQuaternion(turn).add(pivot)
    c.target.sub(pivot).applyQuaternion(turn).add(pivot)
    c.update()
  }

  /** 3D: pan by a drag of (dx, dy) px — camera and target move together, so what lies `depth` mm in front of the
   *  camera (the target's distance when not given) follows the pointer. */
  const pan3d = (dx: number, dy: number, depth?: number): void => {
    const c = orbitControls()
    if (!c) return
    const cam = c.object as THREE.PerspectiveCamera
    const h = gl.domElement.clientHeight || 1
    const perPx = (2 * (depth ?? cam.position.distanceTo(c.target)) * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))) / h
    const move = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion).multiplyScalar(-dx * perPx)
      .addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion), dy * perPx)
    cam.position.add(move)
    c.target.add(move)
    c.update()
  }

  /** 3D: dolly by `factor` towards the point under the cursor — the part there, else the plane through the target.
   *  Camera and target scale about that point, so it stays under the cursor and the view keeps its direction. */
  const dolly3dAt = (factor: number, clientX: number, clientY: number): void => {
    const c = orbitControls()
    if (!c) return
    const cam = c.object as THREE.PerspectiveCamera
    const dist = cam.position.distanceTo(c.target)
    const { ray, hit } = rayAt(cam, clientX, clientY)
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(cam.getWorldDirection(new THREE.Vector3()), c.target)
    const p = hit ?? ray.intersectPlane(plane, new THREE.Vector3()) ?? c.target.clone()
    let s = Math.max(c.minDistance, Math.min(c.maxDistance, dist / factor)) / dist
    // never nearer the point zoomed at than the nearest distance the camera keeps
    const toP = cam.position.distanceTo(p)
    if (toP * s < c.minDistance) s = Math.min(1, c.minDistance / Math.max(toP, 1e-6))
    const k = 1 - s
    if (!Number.isFinite(k) || Math.abs(k) < 1e-9) return
    // Scaling camera and target about p keeps the view direction and p under the cursor
    cam.position.lerp(p, k)
    c.target.lerp(p, k)
    c.update()
  }

  // ⌥ + two-finger scroll orbits round the point under the pointer where the gesture starts (decision 0256)
  const wheelPivot = useRef<{ at: number; p: THREE.Vector3 } | null>(null)

  // Wheel: a mouse notch zooms towards the cursor in every view (ortho: a zoom step, 3D: a dolly towards the
  // part under it); trackpad gestures pan, orbit or zoom (canvasInput). Capture phase, so every wheel event is
  // taken before OrbitControls' own wheel listener on the same canvas.
  const wheelClassifier = useMemo(() => new WheelClassifier(), [])
  useEffect(() => {
    const canvas = gl.domElement

    const onWheel = (e: WheelEvent) => {
      const intent = wheelClassifier.classify(e, useUIStore.getState().inputDevice, activeView)
      e.preventDefault()
      e.stopImmediatePropagation()
      if (intent === 'wheel') {
        if (e.deltaY === 0) return
        if (activeView === '3d') dolly3dAt(e.deltaY < 0 ? WHEEL_DOLLY_STEP : 1 / WHEEL_DOLLY_STEP, e.clientX, e.clientY)
        else zoomOrthoAt(activeView, e.deltaY < 0 ? WHEEL_ZOOM_STEP : 1 / WHEEL_ZOOM_STEP, e.clientX, e.clientY)
        return
      }
      const { dx, dy } = wheelPixels(e)
      if (intent === 'zoom') {
        const f = zoomFactor(dy)
        if (activeView === '3d') dolly3dAt(f, e.clientX, e.clientY)
        else zoomOrthoAt(activeView, f, e.clientX, e.clientY)
        return
      }
      // A drag in progress (gizmo, board, marquee, ⌥-drag): a pan or orbit —
      // e.g. the momentum of the last scroll — would pull the view from under it
      if (isDragActive() || e.buttons !== 0) return
      // Scrolling moves the view, i.e. the content goes the other way
      if (intent === 'orbit') {
        const c = orbitControls()
        if (!c) return
        const last = wheelPivot.current
        const p = last && e.timeStamp - last.at < GESTURE_GAP_MS ? last.p : orbitPivot(c, e.clientX, e.clientY)
        wheelPivot.current = { at: e.timeStamp, p }
        orbitAround(p, -dx, -dy)
      } else if (activeView === '3d') pan3d(-dx, -dy)
      else panOrthoBy(activeView, -dx, -dy)
    }

    canvas.addEventListener('wheel', onWheel, { passive: false, capture: true })
    return () => canvas.removeEventListener('wheel', onWheel, { capture: true })
  }, [activeView, gl, orthoCameras]) // eslint-disable-line react-hooks/exhaustive-deps

  // A drag that moves the camera (canvasInput.cameraDragFor, decision 0256): a right drag, ⇧ + right drag, the
  // middle button, ⌥ + left drag.
  // 3D: taken in the capture phase, before R3F, TransformControls and OrbitControls see it. ⌥ + left is stopped
  // there (no selection, no gizmo) unless it starts on a TransformControls handle; a right or middle press goes
  // on to the scene, which leaves it alone, so the board's context menu still knows the press (a right press
  // that does not move opens it, canvasInput RightPress). An orbit turns round the point under the pointer when
  // the drag starts; a pan grabs the part under it.
  // 2D: ⌥ + left is taken only when it reaches the container, i.e. no board or gizmo stopped it (⌥ on a board
  // still drags it without snapping); the right and middle buttons pan in the effect below.
  useEffect(() => {
    const container = containerRef?.current
    if (!container) return
    const canvas = gl.domElement
    installRightPress(window)
    let drag: {
      kind: CameraDrag; pointerId: number; x: number; y: number; travel: number; cursor: string
      /** 3D: what an orbit turns round, and how far in front of the camera a pan grabs */
      pivot?: THREE.Vector3; depth?: number
    } | null = null
    let swallowClick = false

    const onMove = (e: PointerEvent): void => {
      if (!drag || e.pointerId !== drag.pointerId) return
      const dx = e.clientX - drag.x
      const dy = e.clientY - drag.y
      drag.x = e.clientX
      drag.y = e.clientY
      drag.travel += Math.abs(dx) + Math.abs(dy)
      if (dx === 0 && dy === 0) return
      if (activeView !== '3d') panOrthoBy(activeView, dx, dy)
      else if (drag.kind === 'orbit' && drag.pivot) orbitAround(drag.pivot, dx, dy)
      else pan3d(dx, dy, drag.depth)
    }
    const end = (): void => {
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerup', onUp)
      document.removeEventListener('pointercancel', onUp)
      if (!drag) return
      try { canvas.releasePointerCapture(drag.pointerId) } catch { /* already released */ }
      canvas.style.cursor = drag.cursor
      drag = null
    }
    let leftDrag = false
    function onUp(e: PointerEvent): void {
      if (!drag || e.pointerId !== drag.pointerId) return
      // 3D ⌥ + left: R3F never saw the press, so its click must not land either
      swallowClick = leftDrag && (activeView === '3d' || drag.travel > CLICK_MAX_TRAVEL_PX)
      end()
    }
    const begin = (e: PointerEvent, kind: CameraDrag): void => {
      const c = activeView === '3d' ? orbitControls() : null
      drag = {
        kind, pointerId: e.pointerId, x: e.clientX, y: e.clientY, travel: 0, cursor: canvas.style.cursor,
        ...(c && kind === 'orbit' ? { pivot: orbitPivot(c, e.clientX, e.clientY) } : {}),
        ...(c && kind === 'pan' ? { depth: panDepth(c, e.clientX, e.clientY) } : {})
      }
      leftDrag = e.button === 0
      try { canvas.setPointerCapture(e.pointerId) } catch { /* pointer already gone */ }
      canvas.style.cursor = 'grabbing'
      document.addEventListener('pointermove', onMove)
      document.addEventListener('pointerup', onUp)
      document.addEventListener('pointercancel', onUp)
    }

    const onDownCapture = (e: PointerEvent): void => {
      swallowClick = false
      if (activeView !== '3d' || drag || e.target !== canvas) return
      const kind = cameraDragFor(e, '3d')
      if (!kind || isDragActive() || !orbitControls()) return
      if (e.button === 0) {
        if (isHoveringGizmo()) return
        e.stopPropagation()
        e.preventDefault()
      } else if (e.button === 1) {
        e.preventDefault() // no autoscroll
      }
      begin(e, kind)
    }
    const onDownBubble = (e: PointerEvent): void => {
      if (activeView === '3d' || drag || e.target !== canvas || e.button !== 0) return
      const kind = cameraDragFor(e, activeView)
      if (!kind || isDragActive()) return
      begin(e, kind)
    }
    const onClickCapture = (e: MouseEvent): void => {
      if (!swallowClick) return
      swallowClick = false
      e.stopPropagation()
      e.preventDefault()
    }

    container.addEventListener('pointerdown', onDownCapture, true)
    container.addEventListener('pointerdown', onDownBubble)
    container.addEventListener('click', onClickCapture, true)
    return () => {
      container.removeEventListener('pointerdown', onDownCapture, true)
      container.removeEventListener('pointerdown', onDownBubble)
      container.removeEventListener('click', onClickCapture, true)
      end()
    }
  }, [activeView, gl, orthoCameras, containerRef]) // eslint-disable-line react-hooks/exhaustive-deps

  // Right- and middle-button pan for ortho views (cameraDragFor: both pan there, with or without ⇧)
  useEffect(() => {
    const canvas = gl.domElement

    const onPointerDown = (e: PointerEvent) => {
      if (activeView === '3d') return
      if (e.button === 0 || cameraDragFor(e, activeView) !== 'pan') return
      e.preventDefault()
      const vs = viewState.current[activeView]
      panDrag.current = {
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        startTarget: vs.target.clone()
      }
      canvas.setPointerCapture(e.pointerId)
    }

    const onPointerMove = (e: PointerEvent) => {
      if (!panDrag.current.active) return
      if (activeView === '3d') return
      const cam = orthoCameras[activeView]
      if (!cam) return

      const dx = e.clientX - panDrag.current.startX
      const dy = e.clientY - panDrag.current.startY
      // Convert pixel delta to world units
      const worldPerPx = 1 / cam.zoom
      // Pan in camera-local axes
      const right = new THREE.Vector3()
      const up = new THREE.Vector3()
      cam.getWorldDirection(new THREE.Vector3())
      right.setFromMatrixColumn(cam.matrixWorld, 0).normalize()
      up.setFromMatrixColumn(cam.matrixWorld, 1).normalize()

      const vs = viewState.current[activeView]
      vs.target.copy(panDrag.current.startTarget)
        .addScaledVector(right, -dx * worldPerPx)
        .addScaledVector(up, dy * worldPerPx)
    }

    const onPointerUp = () => {
      panDrag.current.active = false
    }

    // Suppress right-click context menu on canvas in ortho views
    const onContextMenu = (e: Event) => {
      if (activeView !== '3d') {
        e.preventDefault()
      }
    }

    canvas.addEventListener('pointerdown', onPointerDown)
    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerup', onPointerUp)
    canvas.addEventListener('contextmenu', onContextMenu)
    return () => {
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('contextmenu', onContextMenu)
    }
  }, [activeView, gl, orthoCameras])

  return null
}
