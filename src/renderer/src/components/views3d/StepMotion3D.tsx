import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { useUIStore } from '../../store/useUIStore'
import { motionProgress, startsMotion, type MotionPart, type StepMotion } from '../../utils/stepMotion'

/** A material faded for a part that appears in its place, with what it was before */
interface Faded { material: THREE.Material; transparent: boolean; opacity: number }
/** A part of a running motion: its mesh in this view once it is there, and its place */
interface Moving extends MotionPart { mesh: THREE.Mesh | null; home: THREE.Vector3; faded: Faded[]; done: boolean }
interface Running { t0: number; total: number; parts: Moving[] }

/** Makes a part's own materials see-through and invisible, and says what they were: the body and the edges drawn over
 *  it (views3d/Board3D gives a part of the shown step edge materials of its own; the shared ones are never on it) */
function fadeOut(mesh: THREE.Mesh): Faded[] {
  const out: Faded[] = []
  const take = (m: THREE.Material | THREE.Material[] | undefined): void => {
    for (const one of Array.isArray(m) ? m : m ? [m] : []) {
      out.push({ material: one, transparent: one.transparent, opacity: one.opacity })
      one.transparent = true
      one.opacity = 0
      one.needsUpdate = true
    }
  }
  take(mesh.material)
  for (const child of mesh.children) if ((child as THREE.LineSegments).isLineSegments) take((child as THREE.LineSegments).material)
  return out
}

/** Puts a part where the model has it, as it looks there, at once */
function settle(p: Moving): void {
  p.done = true
  if (!p.mesh) return
  if (p.from) {
    p.mesh.position.copy(p.home)
    // what picks a part reads its place in the room: it is right before the next frame draws it
    p.mesh.updateMatrixWorld(true)
  }
  for (const f of p.faded) {
    f.material.opacity = f.opacity
    f.material.transparent = f.transparent
    f.material.needsUpdate = true
  }
  p.faded = []
}

/**
 * The motion of the shown step's parts (decision 0351): when a step is shown after an earlier one, its parts start a
 * little way out along the way they come in by and move into place, in the order the insertion check gives, the whole
 * within MOTION_CAP_MS (utils/stepMotion). A part without a way the check found does not move: it fades in where it
 * stands. A motion without parts — the check has not arrived — plays nothing. Stepping back plays nothing; the replay
 * button of the timeline plays the shown step again, whatever the switch says.
 *
 * Visual only. It moves the meshes the 3D view already has (found by their name, the part's id) and nothing else:
 * - the model, the selection and what the view hides are untouched — a part is selected, framed, snapped to and listed
 *   where the model has it, and the step's numbers and arrows stand at its place from the start;
 * - a pointer press or a key ends it at once, before anything reads the press: every part is in place, with its own
 *   look, when the click picks or the key acts;
 * - any change of the step, the plan or the model ends it the same way, and so does leaving the view;
 * - no printed or drawn picture reads the view's scene (utils/assemblySnapshots, utils/assemblyLinePictures draw from
 *   the model), so none can catch a part on its way.
 * Per frame it sets positions and opacities through refs; no state, no geometry, no check.
 */
export function StepMotion3D({ index, motion }: { index: number; motion: StepMotion }) {
  const scene = useThree((s) => s.scene)
  const gl = useThree((s) => s.gl)
  const on = useUIStore((s) => s.showStepMotion)
  const replay = useUIStore((s) => s.stepReplay)
  const running = useRef<Running | null>(null)
  const live = useRef({ motion, on })
  live.current = { motion, on }
  const before = useRef<{ index: number; replay: number } | null>(null)

  const finish = useCallback((): void => {
    const r = running.current
    if (!r) return
    running.current = null
    for (const p of r.parts) if (!p.done) settle(p)
    delete gl.domElement.dataset.stepMotion
  }, [gl])
  const start = useCallback((): void => {
    const { parts, total } = live.current.motion
    if (parts.length === 0) return
    running.current = { t0: performance.now(), total, parts: parts.map((p) => ({ ...p, mesh: null, home: new THREE.Vector3(), faded: [], done: false })) }
    // the canvas says that parts are on their way, for whoever looks at it from outside (a test, a capture)
    gl.domElement.dataset.stepMotion = 'running'
  }, [gl])

  // whatever the motion was made from changes, or the view goes: everything in place
  useLayoutEffect(() => finish, [motion, finish])
  // a step shown after an earlier one plays, if the switch says so; the replay button plays the shown step in any case
  useLayoutEffect(() => {
    const was = before.current
    before.current = { index, replay }
    finish()
    if (!was) return
    if (replay !== was.replay || (live.current.on && startsMotion(was.index, index))) start()
  }, [index, replay, finish, start])
  // a pointer press or a key ends it at once — asked on the window before anything else hears of the press
  useEffect(() => {
    const end = (): void => finish()
    window.addEventListener('pointerdown', end, true)
    window.addEventListener('keydown', end, true)
    return () => {
      window.removeEventListener('pointerdown', end, true)
      window.removeEventListener('keydown', end, true)
    }
  }, [finish])

  useFrame(() => {
    const r = running.current
    if (!r) return
    const elapsed = performance.now() - r.t0
    // the meshes of the step's parts, once the view has them (they mount with the step)
    if (r.parts.some((p) => !p.mesh)) {
      const wanted = new Map(r.parts.filter((p) => !p.mesh).map((p) => [p.id, p]))
      scene.traverse((o) => {
        const p = wanted.get(o.name)
        if (!p || p.mesh || !(o as THREE.Mesh).isMesh) return
        p.mesh = o as THREE.Mesh
        p.home.copy(o.position)
        if (!p.from) p.faded = fadeOut(p.mesh)
      })
    }
    let open = false
    for (const p of r.parts) {
      if (p.done) continue
      if (!p.mesh) { open = true; continue }
      const k = motionProgress(p.delay, elapsed)
      if (k >= 1) { settle(p); continue }
      open = true
      if (p.from) p.mesh.position.set(p.home.x + p.from[0] * (1 - k), p.home.y + p.from[1] * (1 - k), p.home.z + p.from[2] * (1 - k))
      else for (const f of p.faded) f.material.opacity = f.opacity * k
    }
    if (!open || elapsed >= r.total) finish()
  })
  return null
}
