import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { CopyShader } from 'three/examples/jsm/shaders/CopyShader.js'
import { useProjectStore } from '../../../store/useProjectStore'
import { useUIStore } from '../../../store/useUIStore'
import { useViewHidden } from '../../../hooks/useViewHidden'
import type { Board, Material, Project } from '../../../types/furniture'
import { activeAssemblies } from '../../../utils/activeParts'
import type { AABB3D } from '../../../utils/collision'
import { getMaterialById } from '../../../data/materials'
import { finishOf } from '../../../utils/surfaceFinish'
import { partLooks, withoutLook } from '../../../utils/realisticLooks'
import { partsExtent } from '../../../utils/roomDrawing'
import { buildEnvironment } from './environment'
import { HAZE_RADII, LIGHT_RIGS, sceneRadius, type LightRig } from './lightRigs'
import { buildPartGeometry, localFront, patternOffset } from './partGeometry'
import { FULL_QUALITY, HOPELESS_MS, LOWEST_TIER, MEASURED_FRAMES, QUALITY_TIERS, SKIPPED_FRAMES, nextTier, type Quality } from './quality'
import { RealisticRoom, roomDrawn } from './RealisticRoom'
import { remembered, scene as sceneBridge, useRealisticStatus } from './status'
import { disposeSurfaces, materialOf, setSharpness } from './surfaces'

/**
 * The realistic look of the 3D view (spec 12): the parts that count, as built — each face and edge in its material's
 * look under its finish, the grain along the part —, the room as a room, light from all round and one main light with
 * soft shadows, and the darkening where parts meet. It draws in the working view's canvas with the working view's
 * camera, in place of the working content (components/UnifiedCanvas.tsx): no selection glow, no state colour, no
 * label, grid or gizmo is part of it. A click on a part selects it, which goes back to the working look
 * (store/useUIStore viewLook).
 *
 * This file and what it imports from this folder are a part of the build of their own, loaded when the look is first
 * chosen (components/views3d/RealisticLook.tsx).
 *
 * **It draws when something changed**, not on every frame: the camera, the size, the model, the light. A still view
 * costs nothing. **It lowers its own quality** on a machine that does not draw it smoothly (quality.ts), and says so
 * (status.ts, shown by RealisticControls.tsx).
 */

/** The depth the contact darkening looks round a point, mm */
const CONTACT_RADIUS_MM = 170
/** Up to this many pixels a picture's edges are smoothed by several samples a pixel (2560 × 1440 is within) */
const SMOOTHED_UP_TO_PX = 4_500_000

/** Where the light is set up for (the parts), and the box the contact darkening is worked out in (the parts and the room) */
interface Bounds { centre: THREE.Vector3; radius: number; box: THREE.Box3 | null }

const boxOf = (b: AABB3D): THREE.Box3 => new THREE.Box3(new THREE.Vector3(b.minX, b.minY, b.minZ), new THREE.Vector3(b.maxX, b.maxY, b.maxZ))

function boundsOf(extent: AABB3D | null, room: readonly AABB3D[]): Bounds {
  if (!extent) return { centre: new THREE.Vector3(0, 400, 0), radius: 1000, box: null }
  const parts = boxOf(extent)
  const box = parts.clone()
  for (const b of room) box.union(boxOf(b))
  return { centre: parts.getCenter(new THREE.Vector3()), radius: sceneRadius(extent), box: box.expandByScalar(CONTACT_REACH_MM) }
}

/** The main light for these bounds at this quality: where it stands, what its shadow covers, how soft its edge is */
function placeSun(sun: THREE.DirectionalLight, rig: LightRig, bounds: Bounds, q: Quality): void {
  const { centre, radius } = bounds
  const from = new THREE.Vector3(...rig.from).normalize()
  sun.color.set(rig.sun.color)
  sun.intensity = rig.sun.intensity
  sun.position.copy(centre).addScaledVector(from, radius * 4)
  sun.target.position.copy(centre)
  sun.target.updateMatrixWorld()
  sun.castShadow = q.shadowMap > 0
  if (!sun.castShadow) {
    // no shadows at this quality: their picture is let go (a saved picture makes its own)
    sun.shadow.map?.dispose()
    sun.shadow.map = null
    sun.shadow.mapSize.set(0, 0)
    return
  }
  const cam = sun.shadow.camera
  const reach = radius * 1.04
  cam.left = -reach; cam.right = reach; cam.top = reach; cam.bottom = -reach
  // the parts lie 3 to 5 radii from the light; the floor and the walls that take their shadow may lie further
  cam.near = radius * 2
  cam.far = radius * 14
  cam.updateProjectionMatrix()
  if (sun.shadow.mapSize.x !== q.shadowMap) {
    sun.shadow.mapSize.set(q.shadowMap, q.shadowMap)
    sun.shadow.map?.dispose()
    sun.shadow.map = null
  }
  const texelMm = (reach * 2) / q.shadowMap
  sun.shadow.radius = Math.max(1, Math.min(6, rig.shadowSoftnessMm / texelMm))
  sun.shadow.bias = -0.0003
  sun.shadow.normalBias = texelMm * 1.6
}

/** What a frame typically took: the mean without the slowest one, which may be the window's other work */
function typicalMs(samples: readonly number[]): number {
  const kept = [...samples].sort((a, b) => a - b).slice(0, Math.max(1, samples.length - 1))
  return kept.reduce((s, v) => s + v, 0) / kept.length
}

// the pass's lengths are the scene's, millimetres: what lies further than `thickness` in front of or behind a point
// does not darken it
const AO_PARAMETERS = { radius: CONTACT_RADIUS_MM, distanceExponent: 1.3, thickness: CONTACT_RADIUS_MM * 1.5, scale: 1.25, samples: 30, distanceFallOff: 1, screenSpaceRadius: false }
/** The smoothing of the darkening: over how many pixels, and how far two points may lie apart across a surface (mm)
 *  and still be smoothed together */
const AO_SMOOTHING = { radius: 9, rings: 3, samples: 24, depthPhi: 30 }
/** How far round the parts and the room the darkening is worked out, mm: far off, on a floor that runs to the horizon,
 *  the picture's depth is too coarse for it */
const CONTACT_REACH_MM = 600

/** The passes of one picture: the scene, the contact darkening over it, and the colours as the screen takes them */
function makeComposer(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, width: number, height: number): { composer: EffectComposer; contact: GTAOPass } {
  // edges smoothed by four samples a pixel; a very large picture has pixels enough, and its memory is better spent on them
  const target = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples: width * height > SMOOTHED_UP_TO_PX ? 0 : 4 })
  const composer = new EffectComposer(gl, target)
  // the size given is in pixels of the picture, whatever the screen's own ratio is
  composer.setPixelRatio(1)
  composer.addPass(new RenderPass(scene, camera))
  const contact = new GTAOPass(scene, camera, width, height)
  contact.updateGtaoMaterial(AO_PARAMETERS)
  contact.updatePdMaterial(AO_SMOOTHING)
  composer.addPass(contact)
  composer.addPass(new OutputPass())
  return { composer, contact }
}

function disposeComposer(composer: EffectComposer): void {
  for (const pass of composer.passes) pass.dispose?.()
  composer.renderTarget1.dispose()
  composer.renderTarget2.dispose()
}

/**
 * Light, shadow and the drawing itself: sets the renderer up for the look (tone mapping, shadows) and puts it back
 * when the look is left, holds the passes, draws when something changed, measures and lowers the quality, and makes
 * the picture "Save picture" asks for.
 */
function Rig({ extent, room, rig, change }: { extent: AABB3D | null; room: readonly AABB3D[]; rig: LightRig; change: React.RefObject<number> }) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  const bounds = useMemo(() => boundsOf(extent, room), [extent, room])
  const sun = useMemo(() => new THREE.DirectionalLight(), [])
  const tier = useRef(Math.min(LOWEST_TIER, remembered.tier))
  const live = useRef({ bounds, rig })
  live.current = { bounds, rig }

  // the renderer as the look needs it; as it was when the look is left (the working view is drawn without tone mapping)
  useLayoutEffect(() => {
    const before = {
      toneMapping: gl.toneMapping, exposure: gl.toneMappingExposure,
      shadows: gl.shadowMap.enabled, shadowType: gl.shadowMap.type, autoUpdate: gl.shadowMap.autoUpdate,
      background: scene.background, environment: scene.environment, fog: scene.fog, environmentIntensity: scene.environmentIntensity
    }
    setSharpness(gl.capabilities.getMaxAnisotropy())
    useRealisticStatus.setState({ ready: false, tier: tier.current })
    return () => {
      gl.toneMapping = before.toneMapping
      gl.toneMappingExposure = before.exposure
      gl.shadowMap.enabled = before.shadows
      gl.shadowMap.type = before.shadowType
      gl.shadowMap.autoUpdate = before.autoUpdate
      gl.shadowMap.needsUpdate = true
      scene.background = before.background
      scene.environment = before.environment
      scene.environmentIntensity = before.environmentIntensity
      scene.fog = before.fog
      sun.shadow.map?.dispose()
      sun.dispose()
      disposeSurfaces()
      sceneBridge.snapshot = null
      useRealisticStatus.setState({ ready: false })
    }
  }, [gl, scene, sun])

  // the light from all round, the backdrop and the haze the plain floor ends in, per light setting
  useLayoutEffect(() => {
    const env = buildEnvironment(gl, rig)
    scene.environment = env.texture
    scene.environmentIntensity = rig.sky.intensity
    scene.background = new THREE.Color(rig.background)
    change.current++
    return () => { env.dispose() }
  }, [gl, scene, rig, change])
  useLayoutEffect(() => {
    scene.fog = new THREE.Fog(rig.background, bounds.radius * HAZE_RADII.from, bounds.radius * HAZE_RADII.to)
    placeSun(sun, rig, bounds, QUALITY_TIERS[tier.current])
    change.current++
  }, [scene, sun, rig, bounds, change])

  // the passes, at the size of the view
  const passes = useMemo(() => makeComposer(gl, scene, camera, 4, 4), [gl, scene, camera])
  useEffect(() => () => disposeComposer(passes.composer), [passes])
  const applied = useRef({ width: 0, height: 0, ratio: 0 })

  /** Everything a frame needs set before it is drawn, at this quality: the renderer, the main light, the passes */
  const prepare = useCallback((q: Quality): void => {
    gl.toneMapping = THREE.NeutralToneMapping
    gl.toneMappingExposure = live.current.rig.exposure
    gl.shadowMap.type = THREE.PCFShadowMap
    gl.shadowMap.autoUpdate = false
    if (gl.shadowMap.enabled !== q.shadowMap > 0) { gl.shadowMap.enabled = q.shadowMap > 0; gl.shadowMap.needsUpdate = true }
    placeSun(sun, live.current.rig, live.current.bounds, q)
  }, [gl, sun])

  // what was last drawn: the camera, the size, the model's and the light's changes
  const seen = useRef({ change: -1, camera: new Float32Array(32), shown: false })
  const pace = useRef({ last: 0, lastFrame: -2, skip: SKIPPED_FRAMES, samples: [] as number[], hopeless: 0, warm: SKIPPED_FRAMES + MEASURED_FRAMES })
  const frame = useRef(0)

  useEffect(() => {
    // a window that was hidden says nothing about how fast it draws
    const reset = (): void => { pace.current.samples = []; pace.current.skip = SKIPPED_FRAMES; pace.current.lastFrame = -2 }
    document.addEventListener('visibilitychange', reset)
    return () => document.removeEventListener('visibilitychange', reset)
  }, [])

  const lowerTo = useCallback((next: number): void => {
    if (next === tier.current) return
    tier.current = next
    remembered.tier = next
    useRealisticStatus.setState({ tier: next })
    pace.current.samples = []
    pace.current.skip = SKIPPED_FRAMES
    gl.shadowMap.needsUpdate = true
    change.current++
  }, [gl, change])
  useEffect(() => {
    sceneBridge.lower = (to) => lowerTo(Math.max(tier.current, Math.min(LOWEST_TIER, Math.round(to))))
    return () => { sceneBridge.lower = null }
  }, [lowerTo])

  useFrame((state) => {
    frame.current++
    const cam = state.camera
    cam.updateMatrixWorld()
    const m = seen.current.camera
    let moved = false
    for (let i = 0; i < 16; i++) {
      if (m[i] !== cam.matrixWorld.elements[i]) { m[i] = cam.matrixWorld.elements[i]; moved = true }
      if (m[16 + i] !== cam.projectionMatrix.elements[i]) { m[16 + i] = cam.projectionMatrix.elements[i]; moved = true }
    }
    const changed = seen.current.change !== change.current
    const p = pace.current
    if (!moved && !changed && p.warm <= 0) return
    const q = QUALITY_TIERS[tier.current]
    prepare(q)
    if (changed) gl.shadowMap.needsUpdate = true
    seen.current.change = change.current

    const ratio = gl.getPixelRatio() * q.scale
    const a = applied.current
    if (a.width !== state.size.width || a.height !== state.size.height || a.ratio !== ratio) {
      passes.composer.setPixelRatio(ratio)
      passes.composer.setSize(state.size.width, state.size.height)
      applied.current = { width: state.size.width, height: state.size.height, ratio }
    }
    // the darkening is worked out round the parts; without a part there is nothing to darken
    const round = live.current.bounds.box
    passes.contact.enabled = q.contact && round !== null
    if (round) passes.contact.setSceneClipBox(round)
    passes.composer.render()
    sceneBridge.frames++
    if (!seen.current.shown) { seen.current.shown = true; useRealisticStatus.setState({ ready: true }) }

    // how long a frame takes, from frames drawn one after the other; the first ones compile and upload
    const now = performance.now()
    const interval = now - p.last
    const consecutive = p.lastFrame === frame.current - 1
    p.last = now
    p.lastFrame = frame.current
    if (p.warm > 0) p.warm--
    if (!consecutive || tier.current >= LOWEST_TIER) return
    if (p.skip > 0) { p.skip--; return }
    // two such frames in a row: no graphics card draws this. One alone may be the window's other work.
    if (interval >= HOPELESS_MS) { if (++p.hopeless >= 2) lowerTo(LOWEST_TIER); return }
    p.hopeless = 0
    p.samples.push(interval)
    if (p.samples.length < MEASURED_FRAMES) return
    const next = nextTier(tier.current, typicalMs(p.samples))
    p.samples = []
    // lowered while the look was settling in: look again at once, the next tier may still be too much
    if (next !== tier.current) { p.warm = SKIPPED_FRAMES + MEASURED_FRAMES; lowerTo(next) }
  }, 1)

  // "Save picture": the same scene and camera, drawn once in full at the size asked for
  useEffect(() => {
    sceneBridge.snapshot = (width, height) => {
      const limit = gl.capabilities.maxTextureSize
      if (!(width > 0 && height > 0) || width > limit || height > limit) throw new Error(`${width} × ${height} px`)
      const cam = camera as THREE.PerspectiveCamera
      const aspect = cam.aspect
      const target = gl.getRenderTarget()
      const shot = makeComposer(gl, scene, cam, width, height)
      const out = new THREE.WebGLRenderTarget(width, height)
      const copy = new FullScreenQuad(new THREE.ShaderMaterial({
        uniforms: THREE.UniformsUtils.clone(CopyShader.uniforms), vertexShader: CopyShader.vertexShader, fragmentShader: CopyShader.fragmentShader,
        depthTest: false, depthWrite: false
      }))
      const pixels = new Uint8Array(width * height * 4)
      try {
        prepare(FULL_QUALITY)
        gl.shadowMap.needsUpdate = true
        if (cam.isPerspectiveCamera) { cam.aspect = width / height; cam.updateProjectionMatrix() }
        shot.composer.renderToScreen = false
        const round = live.current.bounds.box
        shot.contact.enabled = round !== null
        if (round) shot.contact.setSceneClipBox(round)
        shot.composer.render()
        ;(copy.material as THREE.ShaderMaterial).uniforms.tDiffuse.value = shot.composer.readBuffer.texture
        gl.setRenderTarget(out)
        copy.render(gl)
        gl.readRenderTargetPixels(out, 0, 0, width, height, pixels)
        // a size the graphics memory cannot hold gives no picture: said, never a black sheet saved as one
        const ctx = gl.getContext()
        if (ctx.getError() === ctx.OUT_OF_MEMORY) throw new Error(`${width} × ${height} px`)
      } finally {
        if (cam.isPerspectiveCamera) { cam.aspect = aspect; cam.updateProjectionMatrix() }
        gl.setRenderTarget(target)
        disposeComposer(shot.composer)
        out.dispose()
        copy.material.dispose()
        copy.dispose()
        // back to the view's own quality, and draw it again
        prepare(QUALITY_TIERS[tier.current])
        gl.shadowMap.needsUpdate = true
        change.current++
      }
      // the renderer reads from the bottom row up; a picture starts at the top
      const rows = new Uint8ClampedArray(width * height * 4)
      for (let y = 0; y < height; y++) rows.set(pixels.subarray((height - 1 - y) * width * 4, (height - y) * width * 4), y * width * 4)
      for (let i = 3; i < rows.length; i += 4) rows[i] = 255
      return rows
    }
    return () => { sceneBridge.snapshot = null }
  }, [gl, scene, camera, prepare, change])

  return (
    <>
      <primitive object={sun} />
      <primitive object={sun.target} />
    </>
  )
}

interface PartProps {
  board: Board
  assemblyId: string
  customMaterials: Material[] | undefined
  roleFinishes: Project['roleFinishes']
  change: React.RefObject<number>
}

/** One part as built: its shape cut into faces, edges and rims, each with the material its look and finish give */
const RealisticPart = memo(function RealisticPart({ board, assemblyId, customMaterials, roleFinishes, change }: PartProps) {
  const material = getMaterialById(board.materialId, customMaterials)
  const finish = finishOf(board, roleFinishes)
  const built = useMemo(() => {
    const looks = partLooks(board, material, finish)
    const shape = buildPartGeometry(board, looks, { front: board.role === 'appliance' ? localFront(board) : null, offset: patternOffset(board.id) })
    return { geometry: shape.geometry, places: shape.places, materials: shape.places.map((p) => materialOf(looks[p].surface)) }
  }, [board, material, finish])
  useEffect(() => () => built.geometry.dispose(), [built])
  useLayoutEffect(() => { change.current++ })
  // a see-through part casts no shadow: a pane of glass would lie on the floor as a black slab
  const solid = built.materials.every((m) => !m.transparent)
  return (
    <mesh
      name={board.id}
      geometry={built.geometry}
      material={built.materials}
      position={[board.position.x + board.width / 2, board.position.y + board.height / 2, board.position.z + board.depth / 2]}
      rotation={[(board.rotation.x * Math.PI) / 180, (board.rotation.y * Math.PI) / 180, (board.rotation.z * Math.PI) / 180]}
      castShadow={solid}
      receiveShadow
      renderOrder={solid ? 0 : 1}
      userData={{ realistic: true, places: built.places }}
      onClick={(e) => {
        // for looking: a click on a part selects it, and selecting goes back to the working look (decision 0369);
        // the end of a drag that turned the camera is no click
        e.stopPropagation()
        if (e.nativeEvent.button !== 0 || e.delta > 4) return
        useUIStore.getState().selectBoard(assemblyId, board.id)
      }}
    />
  )
})

export default function RealisticScene() {
  const assemblies = useProjectStore((s) => s.project.assemblies)
  const customMaterials = useProjectStore((s) => s.project.customMaterials)
  const roleFinishes = useProjectStore((s) => s.project.roleFinishes)
  const room = useProjectStore((s) => s.project.room)
  const hidden = useViewHidden()
  const showRoom = useUIStore((s) => s.showRoom)
  const light = useUIStore((s) => s.realisticLight)
  const rig = LIGHT_RIGS[light]
  /** Counts what changed in the scene: the drawing follows it */
  const change = useRef(0)

  // the parts that count (utils/activeParts), without those the view hides (the eye: hooks/useViewHidden): the same
  // parts the working look shows
  const parts = useMemo(
    () => activeAssemblies({ assemblies }).flatMap((a) => a.boards.filter((b) => !hidden.has(b.id)).map((board) => ({ board, assemblyId: a.id }))),
    [assemblies, hidden]
  )
  const extent = useMemo(() => partsExtent(assemblies), [assemblies])
  const shownRoom = showRoom ? room : undefined
  const roomBoxes = useMemo(() => roomDrawn(shownRoom, extent).map((d) => d.box), [shownRoom, extent])

  // the materials without a look: drawn grey, and named in the view
  const noLook = useMemo(
    () => withoutLook(parts.map((p) => p.board), (id) => getMaterialById(id, customMaterials)).map((x) => ({ id: x.id, name: x.material?.name, nameEn: x.material?.nameEn })),
    [parts, customMaterials]
  )
  useEffect(() => {
    useRealisticStatus.setState({ noLook })
    return () => useRealisticStatus.setState({ noLook: [] })
  }, [noLook])
  useLayoutEffect(() => { change.current++ })
  const onChange = useCallback(() => { change.current++ }, [])

  return (
    <group name="realistic">
      <Rig extent={extent} room={roomBoxes} rig={rig} change={change} />
      {parts.map(({ board, assemblyId }) => (
        <RealisticPart key={board.id} board={board} assemblyId={assemblyId} customMaterials={customMaterials} roleFinishes={roleFinishes} change={change} />
      ))}
      <RealisticRoom room={shownRoom} extent={extent} rig={rig} onChange={onChange} />
    </group>
  )
}
