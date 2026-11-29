import * as THREE from 'three'
import type { Project, StepView } from '../types/furniture'
import { activeAssemblies } from './activeParts'
import { boardStepState, type AssemblyPlan, type StepState } from './assemblySteps'
import { buildBoardGeometry } from './boardGeometry'
import type { InstructionImages } from './assemblyInstructions'
import { stepViewDirection } from './stepView'
import { insertionArrows, type InsertArrow } from './insertionArrows'
import { DASHED_PARTS_MAX, markColor, markRadius, stepPictureMarks, type PictureMark } from './stepPictureMarks'

/** Picture size in CSS pixels; rendered at twice that for print. */
const WIDTH = 900
const HEIGHT = 600

const STYLE: Record<Exclude<StepState, 'hidden' | 'unplanned'>, { fill?: string; edge: string }> = {
  normal:  { edge: '#374151' },
  earlier: { fill: '#eceef1', edge: '#a3a9b3' },   // already in place: light grey
  current: { edge: '#111827' }                     // this step: in its own colour, dark outline
}

/** One picture: each part's state, from where it looks (utils/stepView) and what it frames */
interface Shot {
  stateOf: (id: string) => StepState
  view?: StepView
  /** How the shown step's parts come in (utils/insertionArrows, decision 0212), drawn over the parts */
  arrows?: InsertArrow[]
  /** Where a fastener of the step is out of reach (utils/stepPictureMarks, decision 0217), drawn over the parts */
  marks?: PictureMark[]
}

/**
 * Draws pictures off screen with the boards as the 3D view builds them (buildBoardGeometry, same position and
 * rotation). Each picture looks from its view's direction (the fixed one: from the front right, a little from above)
 * and frames the whole model, or with `frame: 'step'` the parts it shows. Null without WebGL.
 */
function renderShots(project: Project, shots: Shot[], markRadiusMm = 12): (string | undefined)[] | null {
  let renderer: THREE.WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  } catch {
    return null
  }
  const disposables: { dispose: () => void }[] = []
  try {
    renderer.setPixelRatio(2)
    renderer.setSize(WIDTH, HEIGHT, false)
    renderer.setClearColor('#ffffff', 1)

    const scene = new THREE.Scene()
    scene.add(new THREE.AmbientLight(0xffffff, 1.6))
    const key = new THREE.DirectionalLight(0xffffff, 1.8)
    key.position.set(500, 800, 500)
    const fill = new THREE.DirectionalLight(0xffffff, 0.7)
    fill.position.set(-300, 400, -300)
    scene.add(key, fill)

    const parts = activeAssemblies(project).flatMap((a) => a.boards).map((board) => {
      const geometry = buildBoardGeometry(board)
      const edges = new THREE.EdgesGeometry(geometry)
      const surface = new THREE.MeshStandardMaterial({ color: board.color, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
      const line = new THREE.LineBasicMaterial()
      // the same edges once more, dashed and drawn through everything: shown for the step's own parts only, so the
      // edges another part hides read as dashed lines (decision 0217)
      const dashed = new THREE.LineDashedMaterial({ dashSize: 14, gapSize: 11, depthTest: false, depthWrite: false })
      disposables.push(geometry, edges, surface, line, dashed)
      const mesh = new THREE.Mesh(geometry, surface)
      mesh.position.set(board.position.x + board.width / 2, board.position.y + board.height / 2, board.position.z + board.depth / 2)
      mesh.rotation.set(...([board.rotation.x, board.rotation.y, board.rotation.z].map((d) => (d * Math.PI) / 180) as [number, number, number]))
      mesh.add(new THREE.LineSegments(edges, line))
      const through = new THREE.LineSegments(edges, dashed)
      through.computeLineDistances()
      through.renderOrder = 5
      mesh.add(through)
      scene.add(mesh)
      return { id: board.id, color: board.color, mesh, surface, line, dashed, through }
    })
    if (parts.length === 0) return shots.map(() => undefined)

    const whole = new THREE.Box3().setFromObject(scene).getBoundingSphere(new THREE.Sphere())
    const camera = new THREE.PerspectiveCamera(30, WIDTH / HEIGHT, 1, 1)

    const markGeometry = new THREE.SphereGeometry(1, 20, 14)
    disposables.push(markGeometry)
    const shot = ({ stateOf, view, arrows = [], marks = [] }: Shot): string => {
      // the marks of this picture only: a disc of the state's colour on a white one, never hidden by a part
      const dots = marks.flatMap((m) => [{ r: markRadiusMm * 1.35, color: '#ffffff', order: 11 }, { r: markRadiusMm, color: markColor(m), order: 12 }].map(({ r, color, order }) => {
        const material = new THREE.MeshBasicMaterial({ color, depthTest: false, depthWrite: false })
        const dot = new THREE.Mesh(markGeometry, material)
        dot.scale.setScalar(r)
        dot.position.set(...m.at)
        dot.renderOrder = order
        scene.add(dot)
        return { dot, material }
      }))
      // the arrows of this picture only: dark, never hidden by a part
      const drawn = arrows.map((a) => {
        const from = new THREE.Vector3(...a.from), to = new THREE.Vector3(...a.to)
        const length = from.distanceTo(to)
        const helper = new THREE.ArrowHelper(to.clone().sub(from).normalize(), from, length, 0x111827, length * 0.32, length * 0.16)
        for (const m of [helper.line.material, helper.cone.material] as THREE.Material[]) { m.depthTest = false; m.depthWrite = false }
        helper.line.renderOrder = 10
        helper.cone.renderOrder = 10
        scene.add(helper)
        return helper
      })
      const shown = new THREE.Box3()
      const dashes = parts.filter((p) => stateOf(p.id) === 'current').length <= DASHED_PARTS_MAX
      for (const p of parts) {
        const state = stateOf(p.id)
        // the pictures never show a part not planned yet (that is the view's, utils/assemblySteps boardStepState)
        p.mesh.visible = state !== 'hidden' && state !== 'unplanned'
        if (state === 'hidden' || state === 'unplanned') continue
        const style = STYLE[state]
        p.surface.color.set(style.fill ?? p.color)
        p.line.color.set(style.edge)
        p.through.visible = dashes && state === 'current'
        p.dashed.color.set(style.edge)
        if (view?.frame === 'step') shown.expandByObject(p.mesh)
      }
      const sphere = view?.frame === 'step' && !shown.isEmpty() ? shown.getBoundingSphere(new THREE.Sphere()) : whole
      const dir = new THREE.Vector3(...stepViewDirection(view))
      const distance = (sphere.radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2))) * 1.05
      camera.position.copy(sphere.center).addScaledVector(dir, distance)
      // looking straight up or down: another up, so the view has a defined turn
      camera.up.set(0, 1, 0)
      if (Math.abs(dir.y) > 0.999) camera.up.set(0, 0, -Math.sign(dir.y))
      camera.near = Math.max(1, distance - sphere.radius * 2)
      camera.far = distance + sphere.radius * 2
      camera.lookAt(sphere.center)
      camera.updateProjectionMatrix()
      renderer.render(scene, camera)
      for (const helper of drawn) { scene.remove(helper); helper.dispose() }
      for (const { dot, material } of dots) { scene.remove(dot); material.dispose() }
      return renderer.domElement.toDataURL('image/png')
    }
    return shots.map(shot)
  } catch {
    return null
  } finally {
    for (const d of disposables) d.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }
}

/**
 * Pictures for the assembly instruction: the whole model, then each step — earlier steps grey, the step's own parts in
 * colour, later parts left out. A step without a view of its own has the fixed view, framed on the whole model, so the
 * pages read as one sequence; a step with one (AssemblyStep.view, decision 0184) is seen from where it says and framed
 * as it says. A step's picture shows with an arrow how its parts come in (utils/insertionArrows). Without WebGL there
 * are no pictures (the document still prints).
 */
export function renderAssemblySnapshots(project: Project, plan: AssemblyPlan): InstructionImages {
  const steps = project.assemblySteps
  const out = renderShots(project, [
    { stateOf: () => 'normal' },
    ...plan.steps.map((s) => ({
      stateOf: (id: string) => boardStepState(steps, s.index, id), view: s.step.view,
      arrows: insertionArrows(project, plan, s.index), marks: stepPictureMarks(project, plan, s.index)
    }))
  ], markRadius(plan))
  if (!out) return { steps: plan.steps.map(() => undefined) }
  return { overview: out[0], steps: out.slice(1) }
}

/**
 * One picture of step `index` in its view, for the step panel; `focus`: parts drawn in their colour with a dark outline,
 * the rest of what stands grey — the picture of a hand move (one part, or the two parts of a joint). Undefined without
 * WebGL or without the step.
 */
export function renderStepPicture(project: Project, plan: AssemblyPlan, index: number, focus?: readonly string[]): string | undefined {
  const step = plan.steps[index]
  if (!step) return undefined
  const steps = project.assemblySteps
  const only = focus?.length ? new Set(focus) : null
  const stateOf = (id: string): StepState => {
    const s = boardStepState(steps, index, id)
    if (!only || s === 'hidden') return s
    return only.has(id) ? 'current' : 'earlier'
  }
  // the picture of a hand move shows how its parts come in, each with its own arrow; the step's picture all of them
  return renderShots(project, [{
    stateOf, view: step.step.view, arrows: insertionArrows(project, plan, index, focus?.length ? focus : undefined), marks: stepPictureMarks(project, plan, index)
  }], markRadius(plan))?.[0]
}
