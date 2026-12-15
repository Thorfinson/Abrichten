import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { useUIStore } from '../../store/useUIStore'
import { startsMotion } from '../../utils/stepMotion'
import { driveProgress, fixingPlay, headAt, SCREW_TURNS, type Fixing, type FixingPlay } from '../../utils/stepFixings'
import { CANVAS } from '../canvasTheme'

/** The shapes of a fixing, made once and scaled: a shank, a head, and the slot that shows a screw turning */
const ROD = new THREE.CylinderGeometry(1, 1, 1, 12)
const SLOT = new THREE.BoxGeometry(1, 1, 1)
/** Drawn over the model, so a fixing shows inside its part, how deep it goes and into which part (as the joint light
 *  of a step's count is drawn, views3d/StepPicture3D); in the workspace's hue, never a state's colour */
const look = (color: string, opacity: number): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({ color, depthTest: false, depthWrite: false, transparent: true, opacity })
const BODY = look(CANVAS.wsAssembly, 0.95)
const BODY_DIM = look(CANVAS.wsAssembly, 0.22)
const MARK = look('#500724', 0.95)
const MARK_DIM = look('#500724', 0.22)
const NO_RAY = (): void => {}
const UP = new THREE.Vector3(0, 1, 0)

interface Running { t0: number; play: FixingPlay }

/** One fixing in its place: its head on the face it goes in through, its shank along `into`; the inner group turns */
function FixingBody({ f, dim, outer, inner }: { f: Fixing; dim: boolean; outer: (g: THREE.Group | null) => void; inner: (g: THREE.Group | null) => void }) {
  // local +y points out of the part, so the shank lies along −y from the head
  const turn = useMemo(() => new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(-f.into[0], -f.into[1], -f.into[2])), [f.into])
  const r = f.diameter / 2
  const nail = f.type === 'nail'
  const headR = nail ? f.diameter * 1.1 : f.diameter
  const headH = Math.max(0.8, f.diameter * 0.45)
  return (
    <group ref={outer} position={f.head} quaternion={turn} name="step-fixing" userData={{ jointId: f.jointId, fastenerId: f.fastenerId, type: f.type, line: f.line }}>
      <group ref={inner}>
        <mesh geometry={ROD} material={dim ? BODY_DIM : BODY} position={[0, -f.length / 2, 0]} scale={[r, f.length, r]} renderOrder={1001} raycast={NO_RAY} />
        <mesh geometry={ROD} material={dim ? BODY_DIM : BODY} position={[0, headH / 2, 0]} scale={[headR, headH, headR]} renderOrder={1001} raycast={NO_RAY} />
        {!nail && <mesh geometry={SLOT} material={dim ? MARK_DIM : MARK} position={[0, headH + 0.05, 0]} scale={[headR * 1.6, 0.1, Math.max(0.4, f.diameter * 0.22)]} renderOrder={1002} raycast={NO_RAY} />}
      </group>
    </group>
  )
}

/**
 * The fixings of the shown step where they go (decision 0454): each screw and nail at the place the drilling list gives
 * it, drawn over the model in the workspace's hue (utils/stepFixings). When the step's parts move in (decision 0351)
 * the fixings follow them: once the last part is in place, the screws turn in and the nails are driven, one after the
 * other in the order of the step's list, the whole within a few seconds. The hand move of a line of fasteners (level 3)
 * shows that line: its fixings lit, the others faint, and its fixings go in once more where the motion is on.
 *
 * Visual only, as the motion of the parts: nothing is picked through it, no state is written per frame, a pointer press
 * or a key ends it with every fixing in its place, and no printed or drawn picture reads it. While it plays the canvas
 * says so (data-step-fixing="running").
 */
export function StepFixings3D({ index, fixings, after, focusLine }: { index: number; fixings: readonly Fixing[]; after: number; focusLine: number | null }) {
  const gl = useThree((s) => s.gl)
  const on = useUIStore((s) => s.showStepMotion)
  const replay = useUIStore((s) => s.stepReplay)
  const outers = useRef<(THREE.Group | null)[]>([])
  const inners = useRef<(THREE.Group | null)[]>([])
  const running = useRef<Running | null>(null)
  const live = useRef({ fixings, after, on })
  live.current = { fixings, after, on }
  const before = useRef<{ index: number; replay: number } | null>(null)

  /** Every fixing in its place, as the model has it */
  const settle = useCallback((): void => {
    live.current.fixings.forEach((f, i) => {
      const o = outers.current[i], n = inners.current[i]
      if (o) { o.visible = true; o.position.set(f.head[0], f.head[1], f.head[2]) }
      if (n) n.rotation.y = 0
    })
  }, [])
  const finish = useCallback((): void => {
    if (!running.current) return
    running.current = null
    settle()
    delete gl.domElement.dataset.stepFixing
  }, [gl, settle])
  const start = useCallback((after: number, only: number | null): void => {
    const play = fixingPlay(live.current.fixings, after, only)
    if (play.total <= 0) return
    running.current = { t0: performance.now(), play }
    gl.domElement.dataset.stepFixing = 'running'
  }, [gl])

  // what the fixings were made from changes, or the view goes: everything in place
  useLayoutEffect(() => finish, [fixings, finish])
  // the step's play: after its parts, as their motion plays (forward from a step shown before, or the replay button)
  useLayoutEffect(() => {
    const was = before.current
    before.current = { index, replay }
    finish()
    if (!was) return
    if (replay !== was.replay || (live.current.on && startsMotion(was.index, index))) start(live.current.after, null)
  }, [index, replay, finish, start])
  // the hand move of a line: that line goes in once more, where the motion is on (leaving it stops nothing: another
  // step shown at the same time plays its own)
  useLayoutEffect(() => {
    if (focusLine === null) return
    finish()
    if (live.current.on) start(0, focusLine)
  }, [focusLine, finish, start])
  // a pointer press or a key ends it at once, before anything else hears of the press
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
    if (elapsed >= r.play.total) { finish(); return }
    live.current.fixings.forEach((f, i) => {
      const delay = r.play.delay[i]
      const o = outers.current[i], n = inners.current[i]
      if (delay === null || delay === undefined || !o) return
      // waiting for its turn: not there yet
      o.visible = elapsed >= delay
      const k = driveProgress(f.type, delay, elapsed)
      const [x, y, z] = headAt(f, k)
      o.position.set(x, y, z)
      if (n && f.type !== 'nail') n.rotation.y = -k * SCREW_TURNS * Math.PI * 2
    })
  })

  return (
    <>
      {fixings.map((f, i) => (
        <FixingBody key={`${f.jointId}|${f.fastenerId}|${i}`} f={f} dim={focusLine !== null && f.line !== focusLine}
          outer={(g) => { outers.current[i] = g }} inner={(g) => { inners.current[i] = g }} />
      ))}
    </>
  )
}
